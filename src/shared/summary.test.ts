import { describe, expect, it } from "vitest";
import { agentSuccess, lastScreenshot, runOutcome, summarizeRun, digestSteps, type Verdict } from "./summary";
import type { Action, Annotation, Run, Step } from "./types";

function step(index: number, overrides: Partial<Step> = {}): Step {
  return {
    index,
    spanId: `s${index}`,
    name: "llm",
    startTime: `2026-12-07T10:00:0${index}.000Z`,
    endTime: `2026-12-07T10:00:0${index}.500Z`,
    status: "OK",
    input: [],
    output: [],
    actions: [],
    attributes: {},
    ...overrides,
  };
}

const done = (args: unknown): Action => ({ name: "done", arguments: args, status: "OK" });

const run: Run = {
  project: "p",
  traceId: "t1",
  spanId: "root",
  name: "agent",
  kind: "AGENT",
  startTime: "2026-12-07T10:00:00.000Z",
  endTime: "2026-12-07T10:00:10.000Z",
  status: "OK",
  input: "Lege den Monitor in den Warenkorb.\nMehr Kontext",
  metadata: {},
};

function annotation(overrides: Partial<Annotation>): Annotation {
  return {
    id: Math.random().toString(36),
    name: "x",
    annotatorKind: "HUMAN",
    label: null,
    score: null,
    explanation: null,
    identifier: "",
    metadata: {},
    createdAt: "2026-12-07T10:01:00Z",
    updatedAt: "2026-12-07T10:01:00Z",
    targetId: "t1",
    ...overrides,
  };
}

const verdict = (score: number): Verdict => ({ name: "v", label: null, score, explanation: null });

describe("runOutcome", () => {
  it("calls a run without a successful done action an abort", () => {
    expect(runOutcome({ status: "OK", agentSuccess: null, human: null })).toBe("aborted");
    expect(runOutcome({ status: "OK", agentSuccess: false, human: null })).toBe("aborted");
    expect(runOutcome({ status: "ERROR", agentSuccess: true, human: verdict(1) })).toBe("aborted");
  });

  it("lets the human verdict overrule the agent", () => {
    expect(runOutcome({ status: "OK", agentSuccess: true, human: verdict(0) })).toBe("wrong");
    expect(runOutcome({ status: "OK", agentSuccess: true, human: verdict(1) })).toBe("success");
    expect(runOutcome({ status: "OK", agentSuccess: true, human: null })).toBe("success");
  });

  it("does not count a partially completed task as a success", () => {
    expect(runOutcome({ status: "OK", agentSuccess: true, human: verdict(0.5) })).toBe("wrong");
  });
});

describe("agentSuccess", () => {
  it("reads the success flag of the last done action", () => {
    expect(agentSuccess([step(1, { actions: [done({ success: false })] }), step(2, { actions: [done({ success: true, text: "ok" })] })])).toBe(true);
    expect(agentSuccess([step(1, { actions: [done({ success: false })] })])).toBe(false);
    expect(agentSuccess([step(1, { actions: [done("finished")] })])).toBe(true);
    expect(agentSuccess([step(1, { actions: [{ name: "click", arguments: {}, status: "OK" }] })])).toBeNull();
  });
});

describe("lastScreenshot", () => {
  it("finds the last image the agent was shown", () => {
    const steps = [
      step(1, { input: [{ role: "user", parts: [{ type: "image", url: "a.png" }], toolCalls: [] }] }),
      step(2, {
        input: [
          { role: "user", parts: [{ type: "image", url: "a.png" }], toolCalls: [] },
          { role: "user", parts: [{ type: "text", text: "state" }, { type: "image", url: "b.png" }], toolCalls: [] },
        ],
      }),
    ];
    expect(lastScreenshot(steps)).toBe("b.png");
    expect(lastScreenshot([step(1)])).toBeNull();
  });
});

describe("summarizeRun", () => {
  it("combines steps and annotations into what the run list shows", () => {
    const steps = [step(1), step(2, { actions: [done({ success: true })] })];
    const summary = summarizeRun(run, digestSteps(steps), {
      run: [
        // An automated evaluation does not change the outcome.
        annotation({ name: "task_success", annotatorKind: "LLM", label: "pass", score: 0.9 }),
        annotation({ name: "run_task_completed", label: "no", score: 0 }),
      ],
      steps: {
        s1: [annotation({ name: "step_plausibility", label: "questionable", score: 0.5, targetId: "s1" })],
        s2: [annotation({ name: "finding", label: "wrong_action", identifier: "f1", targetId: "s2" }), annotation({ name: "finding", label: "other", identifier: "f2", targetId: "s2" })],
      },
    });

    expect(summary.title).toBe("Lege den Monitor in den Warenkorb.");
    expect(summary.outcome).toBe("wrong");
    expect(summary.durationMs).toBe(10_000);
    expect(summary.findingCount).toBe(2);
    expect(summary.steps.map((s) => [s.rating, s.findings])).toEqual([
      ["questionable", 0],
      [null, 2],
    ]);
    expect(summary.humanTouched).toBe(true);
  });

  it("prefers metadata.title and reports untouched runs", () => {
    const summary = summarizeRun({ ...run, metadata: { title: "Kurzer Titel" } }, digestSteps([step(1)]), { run: [], steps: {} });

    expect(summary.title).toBe("Kurzer Titel");
    expect(summary.humanTouched).toBe(false);
    expect(summary.outcome).toBe("aborted");
  });

  it("reads the archive state without counting it as a review", () => {
    const archive = (label: string, updatedAt: string) => annotation({ name: "run_archived", label, updatedAt });
    const digest = digestSteps([step(1)]);

    const archived = summarizeRun(run, digest, { run: [archive("active", "2026-12-07T10:01:00Z"), archive("archived", "2026-12-07T10:02:00Z")], steps: {} });
    const restored = summarizeRun(run, digest, { run: [archive("archived", "2026-12-07T10:01:00Z"), archive("active", "2026-12-07T10:02:00Z")], steps: {} });

    expect(archived.archived).toBe(true);
    expect(archived.humanTouched).toBe(false);
    expect(restored.archived).toBe(false);
  });
});
