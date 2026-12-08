import type { Action, ActionTarget, Message, Run, SpanStatus, Step, ToolCall } from "../../shared/types";
import { asRecord, flatten, get, num, parseJsonish, SCRUBLINE_ATTRIBUTES, str, unflatten, type Attributes } from "./attributes";
import { parseMessages, structuredActionsOf, toolCallsOf } from "./messages";

/** Backend-neutral span record; adapters map their span format into this. */
export interface SpanRecord {
  traceId: string;
  spanId: string;
  parentId: string | null;
  name: string;
  /** OpenInference span kind: AGENT, LLM, TOOL, CHAIN, ... */
  kind: string;
  startTime: string;
  endTime: string;
  status: SpanStatus;
  statusMessage?: string;
  /** Flat or nested attributes, as the backend returns them. */
  attributes: Attributes;
}

const byStart = (a: SpanRecord, b: SpanRecord) =>
  a.startTime === b.startTime ? 0 : Date.parse(a.startTime) - Date.parse(b.startTime);

export function buildRun(project: string, root: SpanRecord): Run {
  const a = unflatten(root.attributes);
  const videoUrl = str(get(a, SCRUBLINE_ATTRIBUTES.videoUrl));
  const videoStart = str(get(a, SCRUBLINE_ATTRIBUTES.videoStart));
  const sessionId = str(get(a, "session.id"));
  const input = str(get(a, "input.value"));
  const output = str(get(a, "output.value"));
  return {
    project,
    traceId: root.traceId,
    spanId: root.spanId,
    name: root.name,
    kind: root.kind,
    startTime: root.startTime,
    endTime: root.endTime,
    status: root.status,
    ...(root.statusMessage ? { statusMessage: root.statusMessage } : {}),
    ...(sessionId ? { sessionId } : {}),
    ...(input !== undefined ? { input } : {}),
    ...(output !== undefined ? { output } : {}),
    // Without a start time the video cannot be aligned with the steps.
    ...(videoUrl ? { video: { url: videoUrl, start: videoStart ?? root.startTime } } : {}),
    metadata: asRecord(get(a, "metadata")),
  };
}

function hasAncestorOfKind(span: SpanRecord, kinds: string[], index: Map<string, SpanRecord>): boolean {
  let parentId = span.parentId;
  const seen = new Set<string>();
  while (parentId && !seen.has(parentId)) {
    seen.add(parentId);
    const parent = index.get(parentId);
    if (!parent) return false;
    if (kinds.includes(parent.kind)) return true;
    parentId = parent.parentId;
  }
  return false;
}

function ownerStep(span: SpanRecord, steps: SpanRecord[], index: Map<string, SpanRecord>): SpanRecord | undefined {
  const stepIds = new Set(steps.map((s) => s.spanId));
  let parentId = span.parentId;
  const seen = new Set<string>();
  while (parentId && !seen.has(parentId)) {
    if (stepIds.has(parentId)) return index.get(parentId);
    seen.add(parentId);
    parentId = index.get(parentId)?.parentId ?? null;
  }
  // Tools usually run after the LLM span ended, as its sibling: attach the tool
  // to the latest step that started before it.
  const start = Date.parse(span.startTime);
  let owner: SpanRecord | undefined;
  for (const step of steps) {
    if (Date.parse(step.startTime) <= start) owner = step;
  }
  return owner;
}

function targetOf(a: Attributes): ActionTarget | undefined {
  const x = num(get(a, SCRUBLINE_ATTRIBUTES.targetX));
  const y = num(get(a, SCRUBLINE_ATTRIBUTES.targetY));
  if (x === undefined || y === undefined) return undefined;
  const clamp = (v: number) => Math.min(Math.max(v, 0), 1);
  return { x: clamp(x), y: clamp(y) };
}

function actionFromToolSpan(span: SpanRecord): Action {
  const a = unflatten(span.attributes);
  const id = str(get(a, "tool_call.id"));
  const result = str(get(a, "output.value"));
  const target = targetOf(a);
  const targetLabel = str(get(a, SCRUBLINE_ATTRIBUTES.targetLabel));
  return {
    ...(id ? { id } : {}),
    name: str(get(a, "tool.name")) ?? str(get(a, "tool_call.function.name")) ?? span.name,
    arguments: parseJsonish(get(a, "tool_call.function.arguments") ?? get(a, "input.value") ?? {}),
    ...(target ? { target } : {}),
    ...(targetLabel ? { targetLabel } : {}),
    ...(result !== undefined ? { result } : {}),
    status: span.status,
    ...(span.statusMessage ? { statusMessage: span.statusMessage } : {}),
    spanId: span.spanId,
    startTime: span.startTime,
    endTime: span.endTime,
  };
}

/** Pairs the calls the model asked for with the tool spans that executed them. */
export function buildActions(calls: ToolCall[], toolSpans: SpanRecord[]): Action[] {
  const remaining = toolSpans.map(actionFromToolSpan);
  const actions: Action[] = calls.map((call) => {
    let i = call.id ? remaining.findIndex((t) => t.id === call.id) : -1;
    if (i < 0) i = remaining.findIndex((t) => t.name === call.name);
    const executed = i >= 0 ? remaining.splice(i, 1)[0] : undefined;
    if (!executed) {
      return { ...(call.id ? { id: call.id } : {}), name: call.name, arguments: call.arguments, status: "UNSET" };
    }
    return { ...executed, name: call.name, arguments: call.arguments ?? executed.arguments };
  });
  return [...actions, ...remaining];
}

const URL_LINE = /^\s*(?:aktuelle url|current url|url)\s*:\s*(\S+)/im;

/** The page URL from the last browser-state message, for agents that do not set scrubline.page_url. */
function pageUrlFromMessages(input: Message[]): string | undefined {
  for (let i = input.length - 1; i >= 0; i--) {
    const message = input[i]!;
    if (message.role !== "user") continue;
    for (const part of message.parts) {
      if (part.type !== "text") continue;
      const match = URL_LINE.exec(part.text);
      if (match) return match[1];
    }
  }
  return undefined;
}

const MESSAGE_ATTRIBUTE = /^llm\.(input|output)_messages\./;

/**
 * Steps are the outermost LLM spans of a trace, ordered by start time. LLM
 * spans inside a tool (e.g. an extraction tool calling a model) or inside
 * another LLM span (double instrumentation) are not steps of their own.
 */
export function buildSteps(spans: SpanRecord[]): Step[] {
  const index = new Map(spans.map((s) => [s.spanId, s]));
  const llmSpans = spans
    .filter((s) => s.kind === "LLM" && !hasAncestorOfKind(s, ["LLM", "TOOL"], index))
    .sort(byStart);

  const toolsByStep = new Map<string, SpanRecord[]>();
  for (const tool of spans.filter((s) => s.kind === "TOOL").sort(byStart)) {
    if (hasAncestorOfKind(tool, ["TOOL"], index)) continue;
    const owner = ownerStep(tool, llmSpans, index);
    if (!owner) continue;
    const list = toolsByStep.get(owner.spanId) ?? [];
    list.push(tool);
    toolsByStep.set(owner.spanId, list);
  }

  return llmSpans.map((span, i) => {
    const a = unflatten(span.attributes);
    const output = parseMessages(a, "output_messages");
    const calls = toolCallsOf(output);
    const model = str(get(a, "llm.model_name"));
    const tokens = {
      prompt: num(get(a, "llm.token_count.prompt")),
      completion: num(get(a, "llm.token_count.completion")),
      total: num(get(a, "llm.token_count.total")),
    };
    const hasTokens = Object.values(tokens).some((v) => v !== undefined);
    const input = parseMessages(a, "input_messages");
    const pageUrl = str(get(a, SCRUBLINE_ATTRIBUTES.pageUrl)) ?? pageUrlFromMessages(input);
    const attributes = Object.fromEntries(Object.entries(flatten(span.attributes)).filter(([key]) => !MESSAGE_ATTRIBUTE.test(key)));
    return {
      index: i + 1,
      spanId: span.spanId,
      name: span.name,
      startTime: span.startTime,
      endTime: span.endTime,
      status: span.status,
      ...(span.statusMessage ? { statusMessage: span.statusMessage } : {}),
      ...(model ? { model } : {}),
      ...(hasTokens ? { tokens } : {}),
      ...(pageUrl ? { pageUrl } : {}),
      input,
      output,
      actions: buildActions(calls.length > 0 ? calls : structuredActionsOf(output), toolsByStep.get(span.spanId) ?? []),
      attributes,
    };
  });
}
