import { afterEach, describe, expect, it } from "vitest";
import { fileName, formatClock, formatDateTime, formatDay, formatDuration, formatInt, formatNumber, formatScore, formatTokens, setFormatLocale, shortId, stripScheme } from "./format";

afterEach(() => setFormatLocale("en"));

describe("English formatting (default)", () => {
  it("formats durations in seconds, switching to minutes from 60 s", () => {
    expect(formatDuration(40_400)).toBe("40.4 s");
    expect(formatDuration(850)).toBe("0.9 s");
    expect(formatDuration(72_000)).toBe("1:12.0");
  });

  it("formats timeline positions with tenths", () => {
    expect(formatClock(12.8)).toBe("0:12.8");
    expect(formatClock(0)).toBe("0:00.0");
    expect(formatClock(59.96)).toBe("1:00.0");
  });

  it("formats numbers, tokens and scores", () => {
    expect(formatInt(3412)).toBe("3,412");
    expect(formatTokens(30_100)).toBe("30.1 k");
    expect(formatTokens(940)).toBe("940");
    expect(formatScore(0.82)).toBe("0.82");
    expect(formatScore(1, 1)).toBe("1.0");
    expect(formatNumber(1.5)).toBe("1.5");
    expect(formatNumber(2)).toBe("2");
  });

  it("names days relative to today and uses a 24-hour clock", () => {
    const now = new Date(2026, 11, 7, 9, 0);
    expect(formatDay(new Date(2026, 11, 7, 0, 5), now)).toBe("Today");
    expect(formatDay(new Date(2026, 11, 6, 23, 59), now)).toBe("Yesterday");
    expect(formatDay(new Date(2026, 10, 30, 12, 0), now)).toBe("Mon, Nov 30, 2026");
    expect(formatDateTime(new Date(2026, 11, 7, 20, 41).toISOString())).toBe("Dec 7, 2026, 20:41");
  });
});

describe("German formatting", () => {
  it("uses decimal commas and dotted thousands", () => {
    setFormatLocale("de");
    expect(formatDuration(40_400)).toBe("40,4 s");
    expect(formatClock(12.8)).toBe("0:12,8");
    expect(formatInt(3412)).toBe("3.412");
    expect(formatTokens(30_100)).toBe("30,1 k");
    expect(formatScore(0.82)).toBe("0,82");
    expect(formatNumber(1.5)).toBe("1,5");
  });

  it("names days relative to today", () => {
    setFormatLocale("de");
    const now = new Date(2026, 11, 7, 9, 0);
    expect(formatDay(new Date(2026, 11, 7, 0, 5), now)).toBe("Heute");
    expect(formatDay(new Date(2026, 11, 6, 23, 59), now)).toBe("Gestern");
    expect(formatDay(new Date(2026, 10, 30, 12, 0), now)).toContain("30.11.2026");
    expect(formatDateTime(new Date(2026, 11, 7, 20, 41).toISOString())).toBe("07.12.2026, 20:41");
  });
});

describe("ids, URLs and media paths", () => {
  it("shortens them", () => {
    expect(shortId("7f3a94f7fdc2abce2a804a6f71b4c21e")).toBe("7f3a…c21e");
    expect(stripScheme("https://example.test/catalog")).toBe("example.test/catalog");
    expect(fileName("http://localhost:8787/demo-media/step-03.png")).toBe("step-03.png");
    expect(fileName("s3://bucket/runs/a%20b.png")).toBe("a b.png");
    expect(fileName("data:image/png;base64,AAAA")).toBeNull();
  });
});
