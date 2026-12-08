import { FINDING, RUN_ARCHIVED, RUN_TASK_COMPLETED, STEP_PLAUSIBILITY } from "./annotations";
import { durationMs, stepEnd } from "./steps";
import type { Annotation, Run, RunAnnotations, SpanStatus, Step } from "./types";

/**
 * How a run ended, as shown on badges:
 * - success: the agent finished and the task really is done ("Erfolg")
 * - wrong:   the agent claims success, but the human verdict disagrees ("Falsch")
 * - aborted: the agent gave up, crashed or hit a limit ("Abbruch")
 */
export type RunOutcome = "success" | "wrong" | "aborted";

/** What the run overview needs from one step. Small enough to cache per trace. */
export interface StepDigest {
  spanId: string;
  index: number;
  /** From the step start to the end of its last action. */
  durationMs: number;
  status: SpanStatus;
}

export interface RunDigest {
  steps: StepDigest[];
  /** The last screenshot the agent saw, if any. */
  screenshot: string | null;
  /** The `success` flag of the agent's final `done` action; null when it never finished. */
  agentSuccess: boolean | null;
  tokens: number;
}

export interface Verdict {
  name: string;
  label: string | null;
  score: number | null;
  explanation: string | null;
}

export interface StepSummary extends StepDigest {
  findings: number;
  /** Human plausibility label, if rated. */
  rating: string | null;
}

export interface RunSummary {
  run: Run;
  title: string;
  durationMs: number;
  steps: StepSummary[];
  screenshot: string | null;
  agentSuccess: boolean | null;
  tokens: number;
  /** Human verdict on whether the task was completed. */
  human: Verdict | null;
  /** True once a human rated a step, added a marking or judged the run. */
  humanTouched: boolean;
  findingCount: number;
  outcome: RunOutcome;
  archived: boolean;
}

const DONE_ACTIONS = new Set(["done", "finish", "task_complete", "complete_task"]);

/** The agent's final verdict on its own run, from its last `done`-style action. */
export function agentSuccess(steps: Step[]): boolean | null {
  for (let i = steps.length - 1; i >= 0; i--) {
    const actions = steps[i]!.actions;
    for (let k = actions.length - 1; k >= 0; k--) {
      const action = actions[k]!;
      if (!DONE_ACTIONS.has(action.name.toLowerCase())) continue;
      const args = action.arguments;
      const flag = typeof args === "object" && args !== null ? (args as Record<string, unknown>).success : undefined;
      return typeof flag === "boolean" ? flag : true;
    }
  }
  return null;
}

/** URL of the last image the agent was shown. */
export function lastScreenshot(steps: Step[]): string | null {
  for (let i = steps.length - 1; i >= 0; i--) {
    const input = steps[i]!.input;
    for (let m = input.length - 1; m >= 0; m--) {
      const parts = input[m]!.parts;
      for (let p = parts.length - 1; p >= 0; p--) {
        const part = parts[p]!;
        if (part.type === "image") return part.url;
      }
    }
  }
  return null;
}

export function digestSteps(steps: Step[]): RunDigest {
  return {
    steps: steps.map((s) => ({
      spanId: s.spanId,
      index: s.index,
      durationMs: durationMs(s.startTime, stepEnd(s)),
      status: s.status === "ERROR" || s.actions.some((a) => a.status === "ERROR") ? "ERROR" : s.status,
    })),
    screenshot: lastScreenshot(steps),
    agentSuccess: agentSuccess(steps),
    tokens: steps.reduce((sum, s) => sum + (s.tokens?.total ?? (s.tokens?.prompt ?? 0) + (s.tokens?.completion ?? 0)), 0),
  };
}

const latest = (rows: Annotation[]) => rows.reduce<Annotation | undefined>((a, b) => (!a || b.updatedAt > a.updatedAt ? b : a), undefined);

const toVerdict = (a: Annotation | undefined): Verdict | null =>
  a ? { name: a.name, label: a.label, score: a.score, explanation: a.explanation } : null;

export function humanVerdict(runAnnotations: Annotation[]): Verdict | null {
  return toVerdict(latest(runAnnotations.filter((a) => a.annotatorKind === "HUMAN" && a.name === RUN_TASK_COMPLETED.name && a.label !== null)));
}

/** "Teilweise" (0.5) is not a completed task. */
export const HUMAN_PASS = 0.75;

/**
 * A run only counts as a success when the agent finished it and nobody
 * contradicts it: the human verdict wins over the agent's own claim.
 * Automated evaluations (LLM judges) are not taken into account for now.
 */
export function runOutcome(input: { status: SpanStatus; agentSuccess: boolean | null; human: Verdict | null }): RunOutcome {
  if (input.status === "ERROR" || input.agentSuccess !== true) return "aborted";
  if (input.human?.score != null) return input.human.score >= HUMAN_PASS ? "success" : "wrong";
  return "success";
}

export function isArchived(runAnnotations: Annotation[]): boolean {
  return latest(runAnnotations.filter((a) => a.name === RUN_ARCHIVED.name))?.label === "archived";
}

export function runTitle(run: Run): string {
  const title = run.metadata.title;
  if (typeof title === "string" && title.trim()) return title.trim();
  const firstLine = run.input?.trim().split("\n")[0];
  return firstLine || run.name;
}

export function summarizeRun(run: Run, digest: RunDigest, annotations: RunAnnotations): RunSummary {
  const human = humanVerdict(annotations.run);
  const steps = digest.steps.map((s): StepSummary => {
    const rows = annotations.steps[s.spanId] ?? [];
    const rating = latest(rows.filter((a) => a.name === STEP_PLAUSIBILITY.name && a.annotatorKind === "HUMAN"));
    return { ...s, findings: rows.filter((a) => a.name === FINDING.name).length, rating: rating?.label ?? null };
  });
  // Archiving is housekeeping, not a review.
  const humanTouched =
    annotations.run.some((a) => a.annotatorKind === "HUMAN" && a.name !== RUN_ARCHIVED.name) ||
    Object.values(annotations.steps).some((rows) => rows.some((a) => a.annotatorKind === "HUMAN"));

  return {
    run,
    title: runTitle(run),
    durationMs: durationMs(run.startTime, run.endTime),
    steps,
    screenshot: digest.screenshot,
    agentSuccess: digest.agentSuccess,
    tokens: digest.tokens,
    human,
    humanTouched,
    findingCount: steps.reduce((n, s) => n + s.findings, 0),
    outcome: runOutcome({ status: run.status, agentSuccess: digest.agentSuccess, human }),
    archived: isArchived(annotations.run),
  };
}
