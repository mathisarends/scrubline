/** German number and time formatting, as used throughout the UI ("40,4 s", "0:12,8", "3.412"). */

const LOCALE = "de-DE";

const decimal1 = new Intl.NumberFormat(LOCALE, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const decimal2 = new Intl.NumberFormat(LOCALE, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const integer = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 0 });

/** 40400 → "40,4 s", 72000 → "1:12,0" (minutes once a minute is reached), 850 → "0,9 s". */
export function formatDuration(ms: number): string {
  const seconds = Math.max(0, ms) / 1000;
  if (seconds < 60) return `${decimal1.format(seconds)} s`;
  return formatClock(seconds);
}

/** Video/timeline position: 12.8 → "0:12,8". */
export function formatClock(seconds: number): string {
  const tenths = Math.round(Math.max(0, seconds) * 10);
  const minutes = Math.floor(tenths / 600);
  const rest = (tenths - minutes * 600) / 10;
  return `${minutes}:${decimal1.format(rest).padStart(4, "0")}`;
}

/** 30100 → "30,1 k", 940 → "940". */
export function formatTokens(count: number): string {
  if (count < 1000) return integer.format(count);
  return `${decimal1.format(count / 1000)} k`;
}

export function formatInt(value: number): string {
  return integer.format(value);
}

/** 0.82 → "0,82"; scores in lists use one decimal ("1,0"). */
export function formatScore(score: number, digits: 1 | 2 = 2): string {
  return (digits === 1 ? decimal1 : decimal2).format(score);
}

/** "07.12.2026, 20:41" */
export function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString(LOCALE, { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

/** "20:41" */
export function formatTimeOfDay(iso: string): string {
  return new Date(iso).toLocaleTimeString(LOCALE, { hour: "2-digit", minute: "2-digit" });
}

/** "Heute", "Gestern" or "Mo., 30.11.2026" for day group headers. */
export function formatDay(day: Date, now = new Date()): string {
  const startOf = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diff = Math.round((startOf(now) - startOf(day)) / 86_400_000);
  if (diff === 0) return "Heute";
  if (diff === 1) return "Gestern";
  return day.toLocaleDateString(LOCALE, { weekday: "short", day: "2-digit", month: "2-digit", year: "numeric" });
}

/** Local calendar day key, e.g. "2026-12-07". */
export function dayKey(iso: string): string {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** 7f3a94f7…c21e → "7f3a…c21e". */
export function shortId(id: string): string {
  return id.length > 10 ? `${id.slice(0, 4)}…${id.slice(-4)}` : id;
}

export function truncate(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

/** "https://shopfront.test/p/x" → "shopfront.test/p/x" */
export function stripScheme(url: string): string {
  return url.replace(/^[a-z][a-z0-9+.-]*:\/\//i, "");
}

/** Last path segment of a media URL: ".../step-03.png" → "step-03.png". */
export function fileName(url: string): string {
  if (url.startsWith("data:")) return "eingebettetes Bild";
  try {
    const path = new URL(url, "http://x").pathname;
    return decodeURIComponent(path.split("/").filter(Boolean).pop() ?? url);
  } catch {
    return url;
  }
}

export function plural(count: number, one: string, many: string): string {
  return `${formatInt(count)} ${count === 1 ? one : many}`;
}

export function prettyJson(value: unknown): string {
  return typeof value === "string" ? value : JSON.stringify(value, null, 2);
}

/** Compact display of a tool argument value: strings quoted, objects as JSON. */
export function formatArgValue(value: unknown): string {
  if (typeof value === "string") return JSON.stringify(value);
  if (value === null || typeof value !== "object") return String(value);
  return JSON.stringify(value);
}
