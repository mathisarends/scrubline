/**
 * Writes the scrubline demo into Phoenix as OpenInference spans, the way an
 * instrumented browser agent would, plus the review an evaluator would leave:
 *
 *   AGENT root span (task, result, metadata, scrubline.video_url / scrubline.video_start)
 *   └─ LLM span per step (system prompt, full history, screenshot URLs, response, scrubline.page_url)
 *      └─ TOOL span per action (scrubline.target.x / .y / .label)
 *
 * demo/run.json is the main run with a video (timings from demo/media/timeline.json).
 * demo/more-runs.json holds smaller runs for the run overview, screenshots only.
 * Each run gets step ratings, markings (span annotation "finding"), an LLM judge
 * verdict (trace annotation "task_success", as an external evaluator would write
 * it; scrubline does not show it at the moment) and, where given, a human
 * verdict and the archive flag.
 *
 * Usage: pnpm seed:demo [--project scrubline-demo] [--media-base http://localhost:8787/demo-media] [--reset]
 * A real agent would send spans over OTLP; the REST endpoint keeps the demo dependency-free.
 */
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { findDefinition, RUN_TASK_COMPLETED, STEP_PLAUSIBILITY } from "../src/shared/annotations";
import type { FindingLocation } from "../src/shared/findings";
import { loadConfig } from "../src/server/config";
import { PhoenixAdapter } from "../src/server/phoenix/adapter";
import { PhoenixClient, PhoenixError } from "../src/server/phoenix/client";

type Rect = { x: number; y: number; w: number; h: number };
type Point = { x: number; y: number };

/** Markings as written in the demo files; screenshot markings name a page element. */
type DemoLocation =
  | { kind: "step" }
  | { kind: "thought" }
  | { kind: "state"; lines: [number, number] }
  | { kind: "screenshot"; element: string }
  | { kind: "tool_call"; callIndex: number; name: string; param?: string };

interface DemoFinding {
  step: number;
  category: string;
  explanation: string;
  location: DemoLocation;
}

interface MainRunFile {
  name: string;
  id: [string, string];
  startedMinutesAgo: number;
  title: string;
  /** Shown with the "archiviert" tag in the run list and listed under Archiv. */
  archived?: boolean;
  task: string;
  scenario: string;
  persona: string;
  expected: string;
  model: string;
  systemPrompt: string;
  steps: {
    page: string;
    url: string;
    scroll: string;
    elements: string[];
    moreElements: number;
    llmMs: number;
    tokens: { prompt: number; completion: number };
    thought: string;
    actions: { name: string; args: Record<string, unknown>; ms: number; target?: string; label: string; result: string }[];
  }[];
  review: {
    judge: { name: string; label: string; score: number; explanation: string };
    ratings: Record<string, string>;
    findings: DemoFinding[];
  };
}

/** [action, args, target label, page, thought, element key on that page] */
type ShortStep = [string, Record<string, unknown>, string, string, string, string?];

interface MoreRunsFile {
  runs: {
    id: [string, string];
    startedMinutesAgo: number;
    title: string;
    archived?: boolean;
    task: string;
    durationMs: number;
    judge: number;
    judgeExplanation: string;
    product?: string;
    human?: string;
    error?: string;
    ratings?: Record<string, string>;
    steps: ShortStep[];
    findings?: DemoFinding[];
  }[];
}

interface Timeline {
  runStartMs: number;
  runEndMs: number;
  videoDurationMs: number;
  steps: { startMs: number; llmEndMs: number; endMs: number; actions: { startMs: number; endMs: number; target?: Point }[]; screenshot: string }[];
  elements: Record<string, Record<string, Rect>>;
}

/** One run, normalised from either demo file. Times are ms from the run start. */
interface SeedRun {
  traceId: string;
  startedMinutesAgo: number;
  task: string;
  model: string;
  metadata: Record<string, string>;
  archived: boolean;
  video?: string;
  endMs: number;
  error?: string;
  steps: SeedStep[];
  judge: { label: string; score: number; explanation: string };
  human?: string;
  ratings: Record<string, string>;
  findings: DemoFinding[];
}

interface SeedStep {
  page: string;
  url: string;
  scroll: string;
  elements: string[];
  moreElements: number;
  screenshot: string;
  startMs: number;
  llmEndMs: number;
  tokens: { prompt: number; completion: number };
  thought: string;
  actions: { name: string; args: Record<string, unknown>; label: string; result: string; startMs: number; endMs: number; target?: Point }[];
}

interface PageState {
  url: string;
  scroll: string;
  elements: string[];
  moreElements: number;
}

/** What the agent's DOM extraction reports on the pages only the smaller runs visit. */
const EXTRA_PAGES: Record<string, PageState> = {
  product_generic: {
    url: "https://shopfront.test/p/produkt",
    scroll: "0 px darüber, 2.100 px darunter",
    elements: ['[3]<input type="search" />', "[4]<button>Warenkorb</button>", "[31]<button>In den Warenkorb</button>", "[36]<a>Beschreibung</a>", "[38]<a>Technische Daten</a>", "[39]<a>Bewertungen</a>"],
    moreElements: 14,
  },
  cart_generic: {
    url: "https://shopfront.test/warenkorb",
    scroll: "0 px darüber, 0 px darunter",
    elements: ["[4]<button>Warenkorb (1)</button>", "[50]<a>Artikel</a>", '[51]<input type="number" value="1" />', "[52]<button>Entfernen</button>", '[60]<input placeholder="Gutscheincode" />', "[62]<button>Einlösen</button>", "[55]<button>Zur Kasse</button>"],
    moreElements: 6,
  },
  account: {
    url: "https://shopfront.test/konto/adresse",
    scroll: "0 px darüber, 640 px darunter",
    elements: ["[2]<a>Mein Konto</a>", "[4]<button>Warenkorb</button>", '[20]<input value="Alex Berger" />', '[21]<input placeholder="Straße und Hausnummer" />', '[22]<input placeholder="PLZ und Ort" />', "[30]<button>Speichern</button>"],
    moreElements: 9,
  },
  checkout: {
    url: "https://shopfront.test/kasse",
    scroll: "0 px darüber, 900 px darunter",
    elements: ['[21]<input placeholder="Name" />', '[22]<input placeholder="Straße und Hausnummer" />', '[23]<input placeholder="PLZ und Ort" />', '[40]<input type="radio" checked />Standardversand', '[41]<input type="radio" />Expressversand', "[30]<button>Weiter</button>"],
    moreElements: 7,
  },
  orders: {
    url: "https://shopfront.test/konto/bestellungen",
    scroll: "0 px darüber, 1.200 px darunter",
    elements: ["[7]<a>Hilfe</a>", "[40]<a>Bestellung 10482</a>", "[41]<a>Bestellung 10377</a>", "[42]<a>Bestellung 10211</a>", "[45]<button>Problem melden</button>"],
    moreElements: 11,
  },
  compare: {
    url: "https://shopfront.test/vergleich",
    scroll: "0 px darüber, 1.600 px darunter",
    elements: ["[30]<button>Aero Book 14 vergleichen</button>", "[31]<button>Slate 14 vergleichen</button>", "[50]<button>Vergleich anzeigen</button>", "[60]<a>Aero Book 14</a>", "[61]<a>Slate 14</a>"],
    moreElements: 18,
  },
};

const hex = (bytes: number) => randomBytes(bytes).toString("hex");

/** Trace ids keep the demo's short ids ("7f3a…c21e") stable across reseeds. */
const traceIdFor = ([prefix, suffix]: [string, string]) => `${prefix}${hex(12)}${suffix}`;

/** Small deterministic PRNG so the smaller runs get the same timings on every seed. */
function random(seed: string) {
  let a = parseInt(seed.slice(0, 8), 16) || 1;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const center = (r: Rect): Point => ({ x: +(r.x + r.w / 2).toFixed(4), y: +(r.y + r.h / 2).toFixed(4) });

function resultText(name: string, args: Record<string, unknown>, label: string): string {
  switch (name) {
    case "navigate":
      return `Seite geladen: ${String(args.url)}`;
    case "click":
      return `Geklickt: ${label}`;
    case "type":
      return `Eingegeben: ${String(args.text)}`;
    case "scroll":
      return `${String(args.amount)} px nach ${args.direction === "up" ? "oben" : "unten"} gescrollt.`;
    case "go_back":
      return "Zurück zur vorherigen Seite.";
    case "done":
      return "Aufgabe als erledigt markiert.";
    default:
      return "OK";
  }
}

function mainRun(file: MainRunFile, timeline: Timeline): SeedRun {
  if (timeline.steps.length !== file.steps.length) {
    throw new Error("demo/media/timeline.json is out of date: rerun scripts/make_demo_media.py");
  }
  return {
    traceId: traceIdFor(file.id),
    startedMinutesAgo: file.startedMinutesAgo,
    task: file.task,
    model: file.model,
    metadata: {
      title: file.title,
      scenario: file.scenario,
      persona: file.persona,
      expected: file.expected,
      model: file.model,
    },
    archived: file.archived ?? false,
    video: "run.mp4",
    endMs: timeline.runEndMs,
    steps: file.steps.map((s, i) => {
      const t = timeline.steps[i]!;
      return {
        page: s.page,
        url: s.url,
        scroll: s.scroll,
        elements: s.elements,
        moreElements: s.moreElements,
        screenshot: t.screenshot,
        startMs: t.startMs,
        llmEndMs: t.llmEndMs,
        tokens: s.tokens,
        thought: s.thought,
        actions: s.actions.map((a, k) => {
          const ta = t.actions[k]!;
          return { name: a.name, args: a.args, label: a.label, result: a.result, startMs: ta.startMs, endMs: ta.endMs, ...(ta.target ? { target: ta.target } : {}) };
        }),
      };
    }),
    judge: { label: file.review.judge.label, score: file.review.judge.score, explanation: file.review.judge.explanation },
    ratings: file.review.ratings,
    findings: file.review.findings,
  };
}

function smallerRun(run: MoreRunsFile["runs"][number], pages: Record<string, PageState>, timeline: Timeline, model: string): SeedRun {
  const traceId = traceIdFor(run.id);
  const rand = random(run.id.join(""));
  const weights = run.steps.map(([name]) => (name === "done" ? 0.55 : 0.75 + rand() * 0.7));
  const scale = run.durationMs / weights.reduce((a, b) => a + b, 0);

  let clock = 0;
  const steps = run.steps.map(([name, args, label, page, thought, key], i): SeedStep => {
    const state = pages[page];
    if (!state) throw new Error(`demo/more-runs.json: unknown page "${page}"`);
    const total = Math.round(weights[i]! * scale);
    const actionMs = name === "done" ? 100 : Math.round(Math.min(1800, total * (0.15 + rand() * 0.15)));
    const startMs = clock;
    const llmEndMs = startMs + total - actionMs;
    clock = startMs + total;
    const rect = key ? timeline.elements[page]?.[key] : undefined;
    if (key && !rect) throw new Error(`demo/more-runs.json: page "${page}" has no element "${key}"`);
    const url = page === "product_generic" && run.product ? `https://shopfront.test/p/${run.product}` : state.url;
    return {
      page,
      url,
      scroll: state.scroll,
      elements: state.elements,
      moreElements: state.moreElements,
      screenshot: `page-${page}.png`,
      startMs,
      llmEndMs,
      tokens: { prompt: 1900 + i * 420 + Math.round(rand() * 200), completion: 90 + Math.round(rand() * 160) },
      thought,
      actions: [{ name, args, label, result: resultText(name, args, label), startMs: llmEndMs, endMs: clock, ...(rect ? { target: center(rect) } : {}) }],
    };
  });

  return {
    traceId,
    startedMinutesAgo: run.startedMinutesAgo,
    task: run.task,
    model,
    metadata: { title: run.title, model },
    archived: run.archived ?? false,
    endMs: clock,
    ...(run.error ? { error: run.error } : {}),
    steps,
    judge: { label: run.judge >= 0.5 ? "pass" : "fail", score: run.judge, explanation: run.judgeExplanation },
    ...(run.human ? { human: run.human } : {}),
    ratings: run.ratings ?? {},
    findings: run.findings ?? [],
  };
}

type Flat = Record<string, string | number | boolean>;

interface Msg {
  role: string;
  content?: string;
  contents?: { type: "text" | "image"; value: string }[];
  toolCalls?: { id: string; name: string; arguments: string }[];
}

function flattenMessages(prefix: string, messages: Msg[]): Flat {
  const out: Flat = {};
  messages.forEach((m, i) => {
    const p = `${prefix}.${i}.message`;
    out[`${p}.role`] = m.role;
    if (m.content !== undefined) out[`${p}.content`] = m.content;
    m.contents?.forEach((c, j) => {
      const cp = `${p}.contents.${j}.message_content`;
      out[`${cp}.type`] = c.type;
      if (c.type === "image") out[`${cp}.image.image.url`] = c.value;
      else out[`${cp}.text`] = c.value;
    });
    m.toolCalls?.forEach((t, k) => {
      const tp = `${p}.tool_calls.${k}.tool_call`;
      out[`${tp}.id`] = t.id;
      out[`${tp}.function.name`] = t.name;
      out[`${tp}.function.arguments`] = t.arguments;
    });
  });
  return out;
}

/** The browser-state message an agent like Browser Use sends before each step. */
function stateMessage(step: SeedStep): string {
  const lines = [`Aktuelle URL: ${step.url.replace(/^https?:\/\//, "")}`, `Tabs: 1 · Scroll: ${step.scroll}`, "", "Interaktive Elemente:"];
  lines.push(...(step.elements.length ? step.elements : ["(keine)"]));
  if (step.moreElements > 0) lines.push(`… ${step.moreElements} weitere Elemente`);
  return lines.join("\n");
}

const callIdFor = (traceId: string, step: number, call: number) => `toolu_${traceId.slice(0, 6)}_${step}_${call}`;

function buildSpans(run: SeedRun, systemPrompt: string, base: number, mediaBase: string) {
  const at = (ms: number) => new Date(base + ms).toISOString();
  const rootId = hex(8);
  const stepSpanIds: string[] = [];
  const done = run.steps.flatMap((s) => s.actions).find((a) => a.name === "done");
  const spans: unknown[] = [];

  spans.push({
    name: "browser_agent.run",
    context: { trace_id: run.traceId, span_id: rootId },
    span_kind: "AGENT",
    parent_id: null,
    start_time: at(0),
    end_time: at(run.endMs),
    status_code: run.error ? "ERROR" : "OK",
    ...(run.error ? { status_message: run.error } : {}),
    attributes: {
      "input.value": run.task,
      "output.value": done ? String(done.args.text ?? "") : "",
      "session.id": `demo-${run.traceId.slice(0, 8)}`,
      metadata: JSON.stringify(run.metadata),
      ...(run.video ? { "scrubline.video_url": `${mediaBase}/${run.video}`, "scrubline.video_start": at(0) } : {}),
    },
  });

  const history: Msg[] = [
    { role: "system", content: systemPrompt },
    { role: "user", content: run.task },
  ];

  run.steps.forEach((step, i) => {
    const stepId = hex(8);
    stepSpanIds.push(stepId);
    history.push({
      role: "user",
      contents: [
        { type: "text", value: stateMessage(step) },
        { type: "image", value: `${mediaBase}/${step.screenshot}` },
      ],
    });

    const calls = step.actions.map((a, k) => ({ id: callIdFor(run.traceId, i + 1, k + 1), name: a.name, arguments: JSON.stringify(a.args) }));
    const response: Msg = { role: "assistant", content: step.thought, toolCalls: calls };

    spans.push({
      name: "llm.messages.create",
      context: { trace_id: run.traceId, span_id: stepId },
      span_kind: "LLM",
      parent_id: rootId,
      start_time: at(step.startMs),
      end_time: at(step.llmEndMs),
      status_code: "OK",
      attributes: {
        "llm.model_name": run.model,
        "llm.provider": "anthropic",
        "llm.invocation_parameters": JSON.stringify({ temperature: 0, max_tokens: 1024 }),
        "llm.token_count.prompt": step.tokens.prompt,
        "llm.token_count.completion": step.tokens.completion,
        "llm.token_count.total": step.tokens.prompt + step.tokens.completion,
        "scrubline.page_url": step.url,
        ...flattenMessages("llm.input_messages", history),
        ...flattenMessages("llm.output_messages", [response]),
      },
    });

    step.actions.forEach((action, k) => {
      spans.push({
        name: action.name,
        context: { trace_id: run.traceId, span_id: hex(8) },
        span_kind: "TOOL",
        parent_id: stepId,
        start_time: at(action.startMs),
        end_time: at(action.endMs),
        status_code: "OK",
        attributes: {
          "tool.name": action.name,
          "tool_call.id": calls[k]!.id,
          "tool_call.function.name": action.name,
          "tool_call.function.arguments": calls[k]!.arguments,
          "input.value": calls[k]!.arguments,
          "output.value": action.result,
          "scrubline.target.label": action.label,
          ...(action.target ? { "scrubline.target.x": action.target.x, "scrubline.target.y": action.target.y } : {}),
        },
      });
    });

    // The agent keeps its own answers in the history; tool results surface in the next state message.
    history.push(response);
  });

  return { spans, stepSpanIds };
}

function findingLocation(run: SeedRun, finding: DemoFinding, timeline: Timeline, mediaBase: string): FindingLocation {
  const step = run.steps[finding.step - 1];
  if (!step) throw new Error(`Finding points to step ${finding.step}, the run has ${run.steps.length}`);
  const l = finding.location;
  switch (l.kind) {
    case "screenshot": {
      const rect = timeline.elements[step.page]?.[l.element];
      if (!rect) throw new Error(`Page "${step.page}" has no element "${l.element}"`);
      // A little air around the element, like a hand-drawn box.
      const pad = 0.008;
      const x = Math.max(0, rect.x - pad);
      const y = Math.max(0, rect.y - pad);
      const box = { x, y, w: Math.min(1 - x, rect.w + 2 * pad), h: Math.min(1 - y, rect.h + 2 * pad) };
      return { kind: "screenshot", imageUrl: `${mediaBase}/${step.screenshot}`, rect: box };
    }
    case "tool_call":
      return { ...l, toolCallId: callIdFor(run.traceId, finding.step, l.callIndex + 1) };
    default:
      return l;
  }
}

function scoreOf(name: string, label: string): number {
  const value = findDefinition(name)?.values.find((v) => v.label === label);
  if (!value || value.score === null) throw new Error(`Unknown label "${label}" for ${name}`);
  return value.score;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function main() {
  const config = loadConfig();
  const { values } = parseArgs({
    options: {
      project: { type: "string", default: process.env.PHOENIX_PROJECT_NAME ?? "scrubline-demo" },
      "media-base": { type: "string", default: `http://localhost:${config.port}/demo-media` },
      reset: { type: "boolean", default: false },
    },
  });
  const project = values.project!;
  const mediaBase = values["media-base"]!.replace(/\/+$/, "");

  const mainFile = JSON.parse(readFileSync("demo/run.json", "utf8")) as MainRunFile;
  const more = JSON.parse(readFileSync("demo/more-runs.json", "utf8")) as MoreRunsFile;
  const timeline = JSON.parse(readFileSync("demo/media/timeline.json", "utf8")) as Timeline;

  const pages: Record<string, PageState> = { ...EXTRA_PAGES };
  for (const s of mainFile.steps) pages[s.page] ??= { url: s.url, scroll: s.scroll, elements: s.elements, moreElements: s.moreElements };

  const runs = [mainRun(mainFile, timeline), ...more.runs.map((r) => smallerRun(r, pages, timeline, mainFile.model))];

  const client = new PhoenixClient({ baseUrl: config.phoenixUrl, apiKey: config.phoenixApiKey });
  const adapter = new PhoenixAdapter(client, { annotationRetryDelaysMs: [500, 1000, 2000, 4000] });
  const projectPath = `/v1/projects/${encodeURIComponent(project)}`;

  if (values.reset) {
    try {
      await client.request("DELETE", projectPath);
      console.log(`Deleted project "${project}".`);
    } catch (error) {
      if (!(error instanceof PhoenixError) || error.status !== 404) throw error;
    }
  }
  try {
    await client.post("/v1/projects", { name: project, description: "scrubline demo runs" });
  } catch (error) {
    // 409/422 when the project exists already.
    if (!(error instanceof PhoenixError) || error.status >= 500 || error.status === 401 || error.status === 403) throw error;
  }
  await adapter.ensureAnnotationConfigs();

  const now = Date.now();
  const seeded = runs.map((run) => {
    const base = now - run.startedMinutesAgo * 60_000;
    return { run, ...buildSpans(run, mainFile.systemPrompt, base, mediaBase) };
  });
  for (const { spans } of seeded) {
    await client.post(`${projectPath}/spans`, { data: spans });
  }

  // Spans are ingested asynchronously; annotations need their targets to exist.
  for (const { run } of seeded) {
    for (let attempt = 0; !(await adapter.getRun(project, run.traceId)); attempt++) {
      if (attempt > 40) throw new Error(`Run ${run.traceId} did not show up in Phoenix`);
      await sleep(250);
    }
  }

  for (const { run, stepSpanIds } of seeded) {
    await client.post(
      "/v1/trace_annotations",
      {
        data: [
          {
            trace_id: run.traceId,
            name: "task_success",
            annotator_kind: "LLM",
            identifier: "",
            result: run.judge,
          },
        ],
      },
      { sync: true },
    );
    if (run.human) {
      await adapter.annotateRun(run.traceId, { name: RUN_TASK_COMPLETED.name, label: run.human, score: scoreOf(RUN_TASK_COMPLETED.name, run.human), explanation: null });
    }
    for (const [step, label] of Object.entries(run.ratings)) {
      const spanId = stepSpanIds[Number(step) - 1];
      if (!spanId) throw new Error(`Rating for step ${step}, the run has ${run.steps.length}`);
      await adapter.annotateStep(spanId, { name: STEP_PLAUSIBILITY.name, label, score: scoreOf(STEP_PLAUSIBILITY.name, label), explanation: null });
    }
    for (const finding of run.findings) {
      await adapter.createFinding(stepSpanIds[finding.step - 1]!, {
        category: finding.category,
        explanation: finding.explanation,
        location: findingLocation(run, finding, timeline, mediaBase),
      });
    }
    if (run.archived) await adapter.setArchived(run.traceId, true);
    console.log(`Seeded ${run.traceId}  ${run.steps.length} steps  ${run.findings.length} markings${run.archived ? "  archived" : ""}  ${run.metadata.title}`);
  }

  const first = seeded[0]!.run.traceId;
  console.log(`\n${seeded.length} runs in project "${project}".`);
  console.log(`Open: http://localhost:5173/projects/${encodeURIComponent(project)}/runs/${first}`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
