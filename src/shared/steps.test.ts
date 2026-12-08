import { describe, expect, it } from "vitest";
import { isPreviousResponse, newMessages, stepEnd, videoSegment } from "./steps";
import type { Message, Step } from "./types";

const text = (role: string, value: string): Message => ({ role, parts: [{ type: "text", text: value }], toolCalls: [] });

function step(overrides: Partial<Step> = {}): Step {
  return {
    index: 1,
    spanId: "s1",
    name: "llm",
    startTime: "2026-12-07T10:00:10.000Z",
    endTime: "2026-12-07T10:00:12.000Z",
    status: "OK",
    input: [],
    output: [],
    actions: [],
    attributes: {},
    ...overrides,
  };
}

describe("newMessages", () => {
  const system = text("system", "rules");
  const task = text("user", "task");

  it("treats everything but the system prompt as new in the first step", () => {
    const result = newMessages(undefined, [system, task]);

    expect(result).toEqual([{ index: 1, message: task }]);
  });

  it("returns only messages the previous step did not have", () => {
    const answer = text("assistant", "click");
    const state2 = text("user", "state 2");

    const result = newMessages([system, task, text("user", "state 1")], [system, task, text("user", "state 1"), answer, state2]);

    expect(result.map((r) => r.index)).toEqual([3, 4]);
  });

  it("counts repeated identical messages", () => {
    const same = text("user", "same");

    expect(newMessages([same], [same, same]).map((r) => r.index)).toEqual([1]);
  });
});

describe("isPreviousResponse", () => {
  it("recognises the previous step's output repeated as history", () => {
    const answer = text("assistant", "click");

    expect(isPreviousResponse(answer, step({ output: [answer] }))).toBe(true);
    expect(isPreviousResponse(text("assistant", "other"), step({ output: [answer] }))).toBe(false);
  });
});

describe("videoSegment", () => {
  it("spans from the step start to the end of its last action, relative to the video start", () => {
    const s = step({
      actions: [{ name: "click", arguments: {}, status: "OK", startTime: "2026-12-07T10:00:12.100Z", endTime: "2026-12-07T10:00:13.500Z" }],
    });

    expect(stepEnd(s)).toBe("2026-12-07T10:00:13.500Z");
    expect(videoSegment(s, { url: "v.mp4", start: "2026-12-07T10:00:00.000Z" })).toEqual({ start: 10, end: 13.5 });
  });

  it("clamps steps that start before the video to zero", () => {
    expect(videoSegment(step(), { url: "v.mp4", start: "2026-12-07T10:00:11.000Z" })).toEqual({ start: 0, end: 1 });
  });
});
