import { describe, expect, it } from "vitest";
import type { Message, Step } from "../../shared/types";
import { countElements, groupHistory, isStateText } from "./history";

const text = (role: string, value: string): Message => ({ role, parts: [{ type: "text", text: value }], toolCalls: [] });
const state = (n: number): Message => ({
  role: "user",
  parts: [
    { type: "text", text: `Aktuelle URL: shop.test/${n}` },
    { type: "image", url: `step-0${n}.png` },
  ],
  toolCalls: [],
});
const answer = (n: number): Message => ({ role: "assistant", parts: [{ type: "text", text: `Antwort ${n}` }], toolCalls: [{ id: `c${n}`, name: "click", arguments: { index: n } }] });

function step(index: number, input: Message[], output: Message[] = []): Step {
  return { index, spanId: `s${index}`, name: "llm", startTime: "", endTime: "", status: "OK", input, output, actions: [], attributes: {} };
}

describe("groupHistory", () => {
  it("groups state and answer per earlier step and gives the current step its own output", () => {
    const history = groupHistory(step(3, [text("system", "rules"), text("user", "Aufgabe"), state(1), answer(1), state(2), answer(2), state(3)], [answer(3)]));

    expect(history.system).toHaveLength(1);
    expect(history.preamble.map((m) => m.role)).toEqual(["user"]);
    expect(history.groups.map((g) => g.number)).toEqual([1, 2, 3]);
    expect(history.groups[1]!.response).toEqual(answer(2));
    expect(history.groups[2]!.response).toEqual(answer(3));
    expect(history.aligned).toBe(true);
    expect(history.messageCount).toBe(7);
    expect(history.screenshotCount).toBe(3);
  });

  it("attaches tool results to the group whose calls they answer", () => {
    const result: Message = { role: "tool", parts: [{ type: "text", text: "ok" }], toolCalls: [], toolCallId: "c1" };
    const history = groupHistory(step(2, [text("user", "Aufgabe"), state(1), answer(1), result, state(2)]));

    expect(history.groups[0]!.results).toEqual([result]);
    expect(history.aligned).toBe(true);
  });

  it("starts a group per user message when the agent sends no screenshots", () => {
    const history = groupHistory(step(2, [text("user", "Aufgabe"), text("user", "Zustand 1"), answer(1), text("user", "Zustand 2")]));

    expect(history.preamble).toHaveLength(1);
    expect(history.groups).toHaveLength(2);
    expect(history.aligned).toBe(true);
  });

  it("reports histories that do not line up with the steps", () => {
    const history = groupHistory(step(3, [text("user", "Aufgabe"), state(1), answer(1), state(2)]));

    expect(history.aligned).toBe(false);
  });
});

describe("state messages", () => {
  const sample = ["Aktuelle URL: shop.test", "Tabs: 1", "", "Interaktive Elemente:", "[1]<a>Start</a>", "[3]<input />", "… 17 weitere Elemente"].join("\n");

  it("are recognised by their URL line", () => {
    expect(isStateText(sample)).toBe(true);
    expect(isStateText("Leere Seite. Ich öffne den Shop.")).toBe(false);
  });

  it("count listed and summarised elements", () => {
    expect(countElements(sample)).toBe(19);
    expect(countElements("Interaktive Elemente:\n(keine)")).toBe(0);
    expect(countElements("[1]<a/>\n… 1.204 weitere")).toBe(1205);
  });
});
