import { useEffect, useSyncExternalStore } from "react";

/**
 * Per-viewer UI preferences (theme, collapsed sidebar, panel widths). Stored in
 * localStorage when available; everything works without it.
 */

export type ThemeSetting = "dark" | "light" | "system";

const KEYS = { theme: "scrubline.theme", sidebar: "scrubline.sidebar-collapsed", panels: "scrubline.run-panels" } as const;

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
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

function usePreference(key: string): [string | null, (value: string) => void] {
  const value = useSyncExternalStore(subscribe, () => memory.get(key) ?? read(key));
  const set = (next: string) => {
    memory.set(key, next);
    write(key, next);
    listeners.forEach((l) => l());
  };
  return [value, set];
}

const darkQuery = () => window.matchMedia("(prefers-color-scheme: dark)");

export function resolveTheme(setting: ThemeSetting): "dark" | "light" {
  if (setting === "system") return darkQuery().matches ? "dark" : "light";
  return setting;
}

export function useTheme(): [ThemeSetting, (value: ThemeSetting) => void] {
  const [raw, set] = usePreference(KEYS.theme);
  const setting: ThemeSetting = raw === "light" || raw === "system" ? raw : "dark";

  useEffect(() => {
    const apply = () => {
      document.documentElement.dataset.theme = resolveTheme(setting);
    };
    apply();
    if (setting !== "system") return;
    const query = darkQuery();
    query.addEventListener("change", apply);
    return () => query.removeEventListener("change", apply);
  }, [setting]);

  return [setting, set];
}

export function useSidebarCollapsed(): [boolean, (value: boolean) => void] {
  const [raw, set] = usePreference(KEYS.sidebar);
  return [raw === "1", (value) => set(value ? "1" : "0")];
}

/** Widths in px the viewer dragged the run page's panels to; unset means the default. */
export interface PanelWidths {
  trace?: number;
  step?: number;
}

const width = (value: unknown) => (typeof value === "number" && Number.isFinite(value) && value > 0 ? Math.round(value) : undefined);

export function usePanelWidths(): [PanelWidths, (value: PanelWidths) => void] {
  const [raw, set] = usePreference(KEYS.panels);
  let parsed: Record<string, unknown> = {};
  try {
    parsed = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
  } catch {
    // Unreadable value: fall back to the defaults.
  }
  const widths: PanelWidths = {};
  const trace = width(parsed.trace);
  const step = width(parsed.step);
  if (trace) widths.trace = trace;
  if (step) widths.step = step;
  return [widths, (value) => set(JSON.stringify(value))];
}
