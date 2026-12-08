import { describe, expect, it } from "vitest";
import { ANNOTATION_DEFINITIONS } from "../shared/annotations";
import { annotationTexts, locationLabel, messages, valueTitle } from "./i18n";

const en = messages("en");
const de = messages("de");

describe("location labels", () => {
  it("names the place of a finding in the active language", () => {
    expect(locationLabel(en, 1, { kind: "screenshot", imageUrl: "x.png", rect: { x: 0, y: 0, w: 1, h: 1 } })).toBe("Step 1 · Screenshot");
    expect(locationLabel(en, 3, { kind: "state", lines: [6, 11] })).toBe("Step 3 · State · lines 6–11");
    expect(locationLabel(en, 3, { kind: "state", lines: [4, 4] })).toBe("Step 3 · State · line 4");
    expect(locationLabel(de, 3, { kind: "state", lines: [6, 11] })).toBe("Step 3 · Zustand · Zeilen 6–11");
    expect(locationLabel(de, 3, { kind: "tool_call", callIndex: 0, name: "scroll", param: "amount" })).toBe("Step 3 · Tool-Call · amount");
    expect(locationLabel(en, 2, { kind: "tool_call", callIndex: 0, name: "click" })).toBe("Step 2 · Tool call · click");
  });
});

describe("annotation titles", () => {
  it("has a title for every value of every annotation the UI shows, in both languages", () => {
    for (const def of ANNOTATION_DEFINITIONS.filter((d) => d.kind !== "flag")) {
      for (const t of [en, de]) {
        expect(annotationTexts(t, def.name).title).not.toBe(def.name);
        for (const value of def.values) expect(annotationTexts(t, def.name).values[value.label]).toBeTruthy();
      }
    }
  });

  it("falls back to the raw label for unknown values", () => {
    expect(valueTitle(en, "finding", "wrong_action")).toBe("Wrong action");
    expect(valueTitle(de, "finding", "wrong_action")).toBe("Falsche Aktion");
    expect(valueTitle(en, "finding", "something_new")).toBe("something_new");
  });
});
