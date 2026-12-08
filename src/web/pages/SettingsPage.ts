import { ChevronDown, Undo2 } from "lucide-static";
import { html, type TemplateResult } from "lit";
import { customElement, property } from "lit/decorators.js";
import type { QueryObserverResult } from "@tanstack/query-core";
import { STEP_PLAUSIBILITY } from "../../shared/annotations";
import { configQuery, healthQuery, type Health } from "../api";
import { LightElement, watch } from "../elements";
import { icon } from "../icons";
import { Query } from "../queries";
import { annotationTexts, LANGUAGES, translations } from "../i18n";
import {
  DEFAULT_LOCALE,
  DEFAULT_THEME,
  getLocale,
  getPanelWidths,
  getSidebarCollapsed,
  getTheme,
  setLocale,
  setPanelWidths,
  setSidebarCollapsed,
  setTheme,
  subscribePreferences,
  type ThemeSetting,
} from "../preferences";
import { followLink, projectPath } from "../router";
import "../shell/AppShell";

@customElement("scrub-settings-page")
class SettingsPage extends LightElement {
  @property({ attribute: false }) props!: { project: string };
  private readonly health = new Query(this, healthQuery);
  private readonly config = new Query(this, configQuery);

  constructor() {
    super();
    watch(this, subscribePreferences);
  }

  protected override render() {
    const { project } = this.props;
    const t = translations();
    return html`<scrub-app-shell
      .props=${{
        project,
        breadcrumb: html`
          <a href=${projectPath(project)} @click=${followLink}>${project}</a>
          <span class="breadcrumb__sep">/</span>
          <span class="breadcrumb__current">${t.settings.title}</span>
        `,
        children: html`
          <div class="settings">
            <header class="settings__header">
              <h1 class="page-title">${t.settings.title}</h1>
              <p class="muted">${t.settings.intro}</p>
            </header>
            ${generalSection()} ${runViewSection()} ${shortcutsSection()} ${connectionSection(this.health.result, this.config.result)}
          </div>
        `,
      }}
    ></scrub-app-shell>`;
  }
}

/* --- Layout primitives ------------------------------------------------------ */

function settingsSection({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: string | TemplateResult | undefined;
}) {
  return html`<section class="settings-section">
    <header class="settings-section__header">
      <h2 class="settings-section__title">${title}</h2>
      ${description ? html`<p class="settings-section__description">${description}</p>` : null}
    </header>
    <div class="settings-group">${children}</div>
  </section>`;
}

interface SettingsRowProps {
  title: string | TemplateResult | undefined;
  description?: string | TemplateResult | undefined;
  /** Shown next to the title while the value differs from its default. */
  onReset?: (() => void) | undefined;
  /** Keeps a small control next to the text on narrow screens. */
  inline?: boolean;
  /** Tighter row for lists (keyboard shortcuts); implies inline. */
  compact?: boolean;
  children?: string | TemplateResult | undefined;
}

function settingsRow({ title, description, onReset, inline = false, compact = false, children }: SettingsRowProps) {
  const t = translations();
  return html`<div class=${`settings-row${inline || compact ? " settings-row--inline" : ""}${compact ? " settings-row--compact" : ""}`}>
    <div class="settings-row__text">
      <div class="settings-row__title">
        <h3>${title}</h3>
        ${
          onReset
            ? html`<button
                type="button"
                class="settings-row__reset"
                @click=${onReset}
                aria-label=${t.settings.reset}
                data-tooltip=${t.settings.reset}
              >
                ${icon(Undo2)}
              </button>`
            : null
        }
      </div>
      ${description ? html`<p class="settings-row__description">${description}</p>` : null}
    </div>
    ${children ? html`<div class="settings-row__control">${children}</div>` : null}
  </div>`;
}

function select<T extends string>({
  value,
  options,
  label,
  onChange,
}: {
  value: T;
  options: { value: T; title: string }[];
  label: string;
  onChange: (value: T) => void;
}) {
  return html`<span class="settings-select">
    <select class="select" aria-label=${label} @change=${(e: Event) => onChange((e.target as HTMLSelectElement).value as T)}>
      ${options.map((o) => html`<option value=${o.value} .selected=${o.value === value}>${o.title}</option>`)}
    </select>
    ${icon(ChevronDown)}
  </span>`;
}

function toggleSwitch({ checked, onChange, label }: { checked: boolean; onChange: (value: boolean) => void; label: string }) {
  return html`<button
    type="button"
    role="switch"
    aria-checked=${checked}
    aria-label=${label}
    class="switch"
    @click=${() => onChange(!checked)}
  >
    <span class="switch__thumb"></span>
  </button>`;
}

/* --- Sections ------------------------------------------------------------------ */

const THEMES: ThemeSetting[] = ["system", "light", "dark"];

function generalSection() {
  const t = translations();
  const locale = getLocale();
  const theme = getTheme();

  return settingsSection({
    title: t.settings.general,
    children: html`
      ${settingsRow({
        title: t.settings.language,
        description: t.settings.languageDescription,
        onReset: locale !== DEFAULT_LOCALE ? () => setLocale(DEFAULT_LOCALE) : undefined,
        children: html` ${select({ value: locale, options: LANGUAGES, label: t.settings.language, onChange: setLocale })} `,
      })}
      ${settingsRow({
        title: t.settings.theme,
        description: t.settings.themeDescription,
        onReset: theme !== DEFAULT_THEME ? () => setTheme(DEFAULT_THEME) : undefined,
        children: html`
          ${select({ value: theme, options: THEMES.map((value) => ({ value, title: t.settings.themes[value] })), label: t.settings.theme, onChange: setTheme })}
        `,
      })}
    `,
  });
}

function runViewSection() {
  const t = translations();
  const panels = getPanelWidths();
  const collapsed = getSidebarCollapsed();
  const custom = panels.trace !== undefined || panels.step !== undefined;

  return settingsSection({
    title: t.settings.runView,
    description: t.settings.runViewDescription,
    children: html`
      ${settingsRow({
        title: t.settings.columns,
        description: t.settings.columnsDescription,
        onReset: custom ? () => setPanelWidths({}) : undefined,
        children: html`
          <span class=${`settings-value num${custom ? "" : " muted"}`}
            >${custom ? t.settings.columnsCustom(panels.trace, panels.step) : t.settings.columnsDefault}</span
          >
        `,
      })}
      ${settingsRow({
        title: t.settings.sidebar,
        description: t.settings.sidebarDescription,
        onReset: collapsed ? () => setSidebarCollapsed(false) : undefined,
        inline: true,
        children: html` ${toggleSwitch({ checked: collapsed, onChange: setSidebarCollapsed, label: t.settings.sidebar })} `,
      })}
    `,
  });
}

function shortcutsSection() {
  const t = translations();
  const s = t.settings.shortcut;
  const k = t.keys;
  const ratings = annotationTexts(t, STEP_PLAUSIBILITY.name).values;

  /** Each entry: alternative key combinations, each a list of keys pressed together. */
  const rows: { action: string; hint?: string; keys: string[][] }[] = [
    { action: s.step, hint: s.stepAlt, keys: [["↑"], ["↓"]] },
    { action: s.play, keys: [[k.space]] },
    { action: s.replay, keys: [["R"]] },
    { action: s.mark, keys: [["M"]] },
    { action: s.rate(STEP_PLAUSIBILITY.values.map((v) => ratings[v.label] ?? v.label)), keys: [["1"], ["2"], ["3"]] },
    { action: s.escape, keys: [[k.esc]] },
    { action: s.saveFinding, keys: [[k.ctrl, k.enter]] },
    { action: s.seek, hint: t.settings.timelineFocused, keys: [["←"], ["→"]] },
    {
      action: s.seekFar,
      hint: t.settings.timelineFocused,
      keys: [
        [k.shift, "←"],
        [k.shift, "→"],
      ],
    },
    { action: s.ends, hint: t.settings.timelineFocused, keys: [[k.home], [k.end]] },
    { action: s.resize, hint: t.settings.edgeFocused, keys: [["←"], ["→"]] },
  ];

  return settingsSection({
    title: t.settings.shortcuts,
    description: t.settings.shortcutsDescription,
    children: html`
      ${rows.map((row) =>
        settingsRow({
          title: row.action,
          description: row.hint,
          compact: true,
          children: html`
            <span class="shortcut">
              ${row.keys.map(
                (combo) =>
                  html`<span class="shortcut__combo">
                    ${combo.map(
                      (key, j) => html`
                        ${j > 0 ? html`<span class="shortcut__plus">+</span>` : null}
                        <kbd class="kbd">${key}</kbd>
                      `,
                    )}
                  </span>`,
              )}
            </span>
          `,
        }),
      )}
    `,
  });
}

function connectionSection(health: QueryObserverResult<Health>, config: QueryObserverResult<{ defaultProject: string }>) {
  const t = translations();
  const ok = health.data?.ok === true;
  const state = health.isLoading ? "pending" : ok ? "ok" : "down";
  const backend = health.data?.backend ?? "Phoenix";
  const status = state === "pending" ? t.settings.checking : ok ? t.settings.connected : t.settings.unreachable;

  return settingsSection({
    title: t.settings.connection,
    description: t.settings.connectionDescription,
    children: html`
      ${settingsRow({
        title: backend,
        description: ok || state === "pending" ? t.settings.live : (health.data?.error ?? health.error?.message),
        children: html`
          <span class="status-pill" data-state=${state}>
            <span class="status-pill__dot" aria-hidden="true"></span>
            ${status} ${ok && health.data?.version ? html`<span class="status-pill__version num">${health.data.version}</span>` : null}
          </span>
        `,
      })}
      ${settingsRow({
        title: t.settings.defaultProject,
        description: t.settings.defaultProjectDescription,
        children: html` <span class="settings-value mono">${config.data?.defaultProject ?? "–"}</span> `,
      })}
    `,
  });
}
