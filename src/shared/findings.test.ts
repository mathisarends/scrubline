import { describe, expect, it } from "vitest";
import { collectFindings, locationLabel, parseFindingLocation } from "./findings";
import type { Annotation, Step } from "./types";

const step = (index: number): Step => ({
  index,
  spanId: `s${index}`,
  name: "llm",
  startTime: "",
  endTime: "",
  status: "OK",
  input: [],
  output: [],
  actions: [],
  attributes: {},
});

function finding(spanId: string, identifier: string, label: string, location: unknown, createdAt = "2026-12-07T10:00:00Z"): Annotation {
  return {
    id: `id-${identifier}`,
    name: "finding",
    annotatorKind: "HUMAN",
    label,
    score: null,
    explanation: null,
    identifier,
    metadata: { location },
    createdAt,
    updatedAt: createdAt,
    targetId: spanId,
  };
}

describe("parseFindingLocation", () => {
  it("accepts the known kinds and normalises line ranges", () => {
    expect(parseFindingLocation({ kind: "state", lines: [11, 6] })).toEqual({ kind: "state", lines: [6, 11] });
    expect(parseFindingLocation({ kind: "thought", extra: 1 })).toEqual({ kind: "thought" });
    expect(parseFindingLocation({ kind: "tool_call", callIndex: 0, name: "scroll", param: "amount" })).toEqual({
      kind: "tool_call",
      callIndex: 0,
      name: "scroll",
      param: "amount",
    });
  });

  it("rejects rectangles outside the screenshot and malformed input", () => {
    expect(parseFindingLocation({ kind: "screenshot", imageUrl: "a.png", rect: { x: 0.5, y: 0.5, w: 1.2, h: 0.1 } })).toBeNull();
    expect(parseFindingLocation({ kind: "state", lines: [0, 2] })).toBeNull();
    expect(parseFindingLocation({ kind: "tool_call", callIndex: -1, name: "x" })).toBeNull();
    expect(parseFindingLocation("thought")).toBeNull();
  });
});

describe("collectFindings", () => {
  it("numbers markings by step, then by creation, and keeps unknown locations as whole-step markings", () => {
    const steps = [step(1), step(2), step(3)];
    const result = collectFindings(steps, {
      run: [],
      steps: {
        s3: [finding("s3", "c", "wrong_action", { kind: "thought" })],
        s1: [
          finding("s1", "b", "other", { kind: "bogus" }, "2026-12-07T10:00:05Z"),
          finding("s1", "a", "element_missed", { kind: "screenshot", imageUrl: "x.png", rect: { x: 0, y: 0, w: 0.5, h: 0.5 } }, "2026-12-07T10:00:01Z"),
          { ...finding("s1", "", "plausible", null), name: "step_plausibility" },
        ],
      },
    });

    expect(result.map((f) => [f.number, f.id, f.stepIndex, f.title])).toEqual([
      [1, "a", 1, "Element übersehen"],
      [2, "b", 1, "Sonstiges"],
      [3, "c", 3, "Falsche Aktion"],
    ]);
    expect(result[1]!.location).toEqual({ kind: "step" });
    expect(locationLabel(result[0]!)).toBe("Step 1 · Screenshot");
    expect(locationLabel({ ...result[2]!, location: { kind: "state", lines: [6, 11] } })).toBe("Step 3 · Zustand · Zeilen 6–11");
    expect(locationLabel({ ...result[2]!, location: { kind: "tool_call", callIndex: 0, name: "scroll", param: "amount" } })).toBe("Step 3 · Tool-Call · amount");
  });
});
