import { stepEnd } from "../../shared/steps";
import type { Action, Run, Step } from "../../shared/types";

/** Times in seconds from the run's time origin (the first video frame, else the run start). */
export interface StepTiming {
  start: number;
  /** End of the LLM call. */
  llmEnd: number;
  /** End of the last action. */
  end: number;
}

export function timeOrigin(run: Run): number {
  return Date.parse(run.video?.start ?? run.startTime);
}

const seconds = (iso: string, origin: number) => Math.max(0, (Date.parse(iso) - origin) / 1000);

export function stepTimings(steps: Step[], origin: number): StepTiming[] {
  return steps.map((step) => {
    const start = seconds(step.startTime, origin);
    return { start, llmEnd: Math.max(start, seconds(step.endTime, origin)), end: Math.max(start, seconds(stepEnd(step), origin)) };
  });
}

/**
 * The timeline split into one segment per step without gaps: a step's
 * segment runs until the next step starts, so every moment of the video
 * belongs to exactly one step.
 */
export function displaySegments(timings: StepTiming[], total: number): { start: number; end: number }[] {
  return timings.map((t, i) => ({
    start: i === 0 ? 0 : t.start,
    end: i === timings.length - 1 ? Math.max(total, t.end) : timings[i + 1]!.start,
  }));
}

/** Index of the segment containing `time` (the last one that started). */
export function segmentAt(segments: { start: number; end: number }[], time: number): number {
  let index = 0;
  for (let i = 0; i < segments.length; i++) if (segments[i]!.start <= time + 1e-6) index = i;
  return index;
}

/** The action to show on screen at `time`: the running one, else the next, else the last. */
export function actionAt(step: Step, time: number, origin: number): Action | undefined {
  const withTarget = step.actions.filter((a) => a.target);
  if (withTarget.length === 0) return undefined;
  return withTarget.find((a) => !a.endTime || seconds(a.endTime, origin) >= time) ?? withTarget.at(-1);
}

/** The step's own screenshot: the last image in its input. */
export function stepScreenshot(step: Step): string | undefined {
  for (let m = step.input.length - 1; m >= 0; m--) {
    const image = [...step.input[m]!.parts].reverse().find((p) => p.type === "image");
    if (image && image.type === "image") return image.url;
  }
  return undefined;
}

/** "click" + "Preis aufsteigend", or a short form of the arguments when the span has no label. */
export function actionCaption(action: Action): string {
  if (action.targetLabel) return action.targetLabel;
  const args = action.arguments;
  if (args && typeof args === "object" && !Array.isArray(args)) {
    const entries = Object.entries(args as Record<string, unknown>);
    const first = entries.find(([, v]) => typeof v === "string") ?? entries[0];
    if (first) return typeof first[1] === "string" ? first[1] : `${first[0]} ${JSON.stringify(first[1])}`;
  }
  return "";
}
