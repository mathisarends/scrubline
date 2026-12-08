/**
 * Per-viewer UI preferences (language, theme, collapsed sidebar, panel widths).
 * Stored in localStorage when available; everything works without it.
 */

export type ThemeSetting = "dark" | "light" | "system";
export type Locale = "en" | "de";

export const DEFAULT_THEME: ThemeSetting = "dark";
export const DEFAULT_LOCALE: Locale = "en";

const KEYS = {
  locale: "scrubline.locale",
  theme: "scrubline.theme",
  sidebar: "scrubline.sidebar-collapsed",
  panels: "scrubline.run-panels",
} as const;

function read(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string) {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Private mode or blocked storage: the preference lasts for this page view.
  }
}

const listeners = new Set<() => void>();
const memory = new Map<string, string>();
export function subscribePreferences(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function getPreference(key: string): string | null {
  return memory.get(key) ?? read(key);
}

function setPreference(key: string, value: string) {
  if (getPreference(key) === value) return;
  memory.set(key, value);
  write(key, value);
  listeners.forEach((listener) => listener());
}

export function getTheme(): ThemeSetting {
  const raw = getPreference(KEYS.theme);
  return raw === "dark" || raw === "light" || raw === "system" ? raw : DEFAULT_THEME;
}

export function getLocale(): Locale {
  const raw = getPreference(KEYS.locale);
  return raw === "de" || raw === "en" ? raw : DEFAULT_LOCALE;
}

export function getSidebarCollapsed() {
  return getPreference(KEYS.sidebar) === "1";
}

export const setTheme = (value: ThemeSetting) => setPreference(KEYS.theme, value);
export const setLocale = (value: Locale) => setPreference(KEYS.locale, value);
export const setSidebarCollapsed = (value: boolean) => setPreference(KEYS.sidebar, value ? "1" : "0");

/** Widths in px the viewer dragged the run page's panels to; unset means the default. */
export interface PanelWidths {
  trace?: number;
  step?: number;
}

const width = (value: unknown) => (typeof value === "number" && Number.isFinite(value) && value > 0 ? Math.round(value) : undefined);

export function getPanelWidths(): PanelWidths {
  const raw = getPreference(KEYS.panels);
  let parsed: Record<string, unknown> = {};
  try {
    parsed = raw ? (JSON.parse(raw) as Record<string, unknown> | null) ?? {} : {};
  } catch {
    // Unreadable value: fall back to the defaults.
  }
  const widths: PanelWidths = {};
  const trace = width(parsed.trace);
  const step = width(parsed.step);
  if (trace) widths.trace = trace;
  if (step) widths.step = step;
  return widths;
}

export const setPanelWidths = (value: PanelWidths) => setPreference(KEYS.panels, JSON.stringify(value));
