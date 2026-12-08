import { ChevronDown, Undo2 } from "lucide-react";
import { Fragment, type ReactNode } from "react";
import { STEP_PLAUSIBILITY } from "../../shared/annotations";
import { useConfig, useHealth } from "../api";
import { annotationTexts, LANGUAGES, useT } from "../i18n";
import { DEFAULT_LOCALE, DEFAULT_THEME, useLocale, usePanelWidths, useSidebarCollapsed, useTheme, type ThemeSetting } from "../preferences";
import { Link } from "../router";
import { AppShell, projectPath } from "../shell/AppShell";
import { tip } from "../tooltip";

export function SettingsPage({ project }: { project: string }) {
  const t = useT();
  return (
    <AppShell
      project={project}
      breadcrumb={
        <>
          <Link to={projectPath(project)}>{project}</Link>
          <span className="breadcrumb__sep">/</span>
          <span className="breadcrumb__current">{t.settings.title}</span>
        </>
      }
    >
      <div className="settings">
        <header className="settings__header">
          <h1 className="page-title">{t.settings.title}</h1>
          <p className="muted">{t.settings.intro}</p>
        </header>
        <GeneralSection />
        <RunViewSection />
        <ShortcutsSection />
        <ConnectionSection />
      </div>
    </AppShell>
  );
}

/* --- Layout primitives ------------------------------------------------------ */

function SettingsSection({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  return (
    <section className="settings-section">
      <header className="settings-section__header">
        <h2 className="settings-section__title">{title}</h2>
        {description && <p className="settings-section__description">{description}</p>}
      </header>
      <div className="settings-group">{children}</div>
    </section>
  );
}

interface SettingsRowProps {
  title: ReactNode;
  description?: ReactNode;
  /** Shown next to the title while the value differs from its default. */
  onReset?: (() => void) | undefined;
  /** Keeps a small control next to the text on narrow screens. */
  inline?: boolean;
  /** Tighter row for lists (keyboard shortcuts); implies inline. */
  compact?: boolean;
  children?: ReactNode;
}

function SettingsRow({ title, description, onReset, inline = false, compact = false, children }: SettingsRowProps) {
  const t = useT();
  return (
    <div className={`settings-row${inline || compact ? " settings-row--inline" : ""}${compact ? " settings-row--compact" : ""}`}>
      <div className="settings-row__text">
        <div className="settings-row__title">
          <h3>{title}</h3>
          {onReset && (
            <button type="button" className="settings-row__reset" onClick={onReset} aria-label={t.settings.reset} {...tip(t.settings.reset)}>
              <Undo2 aria-hidden />
            </button>
          )}
        </div>
        {description && <p className="settings-row__description">{description}</p>}
      </div>
      {children && <div className="settings-row__control">{children}</div>}
    </div>
  );
}

function Select<T extends string>({ value, options, label, onChange }: { value: T; options: { value: T; title: string }[]; label: string; onChange: (value: T) => void }) {
  return (
    <span className="settings-select">
      <select className="select" value={value} aria-label={label} onChange={(e) => onChange(e.target.value as T)}>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.title}
          </option>
        ))}
      </select>
      <ChevronDown aria-hidden />
    </span>
  );
}

function Switch({ checked, onChange, label }: { checked: boolean; onChange: (value: boolean) => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label} className="switch" onClick={() => onChange(!checked)}>
      <span className="switch__thumb" />
    </button>
  );
}

/* --- Sections ------------------------------------------------------------------ */

const THEMES: ThemeSetting[] = ["system", "light", "dark"];

function GeneralSection() {
  const t = useT();
  const [locale, setLocale] = useLocale();
  const [theme, setTheme] = useTheme();

  return (
    <SettingsSection title={t.settings.general}>
      <SettingsRow title={t.settings.language} description={t.settings.languageDescription} onReset={locale !== DEFAULT_LOCALE ? () => setLocale(DEFAULT_LOCALE) : undefined}>
        <Select value={locale} options={LANGUAGES} label={t.settings.language} onChange={setLocale} />
      </SettingsRow>
      <SettingsRow title={t.settings.theme} description={t.settings.themeDescription} onReset={theme !== DEFAULT_THEME ? () => setTheme(DEFAULT_THEME) : undefined}>
        <Select value={theme} options={THEMES.map((value) => ({ value, title: t.settings.themes[value] }))} label={t.settings.theme} onChange={setTheme} />
      </SettingsRow>
    </SettingsSection>
  );
}

function RunViewSection() {
  const t = useT();
  const [panels, setPanels] = usePanelWidths();
  const [collapsed, setCollapsed] = useSidebarCollapsed();
  const custom = panels.trace !== undefined || panels.step !== undefined;

  return (
    <SettingsSection title={t.settings.runView} description={t.settings.runViewDescription}>
      <SettingsRow title={t.settings.columns} description={t.settings.columnsDescription} onReset={custom ? () => setPanels({}) : undefined}>
        <span className={`settings-value num${custom ? "" : " muted"}`}>{custom ? t.settings.columnsCustom(panels.trace, panels.step) : t.settings.columnsDefault}</span>
      </SettingsRow>
      <SettingsRow title={t.settings.sidebar} description={t.settings.sidebarDescription} onReset={collapsed ? () => setCollapsed(false) : undefined} inline>
        <Switch checked={collapsed} onChange={setCollapsed} label={t.settings.sidebar} />
      </SettingsRow>
    </SettingsSection>
  );
}

function ShortcutsSection() {
  const t = useT();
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
    { action: s.seekFar, hint: t.settings.timelineFocused, keys: [[k.shift, "←"], [k.shift, "→"]] },
    { action: s.ends, hint: t.settings.timelineFocused, keys: [[k.home], [k.end]] },
    { action: s.resize, hint: t.settings.edgeFocused, keys: [["←"], ["→"]] },
  ];

  return (
    <SettingsSection title={t.settings.shortcuts} description={t.settings.shortcutsDescription}>
      {rows.map((row) => (
        <SettingsRow key={row.action} title={row.action} description={row.hint} compact>
          <span className="shortcut">
            {row.keys.map((combo, i) => (
              <span key={i} className="shortcut__combo">
                {combo.map((key, j) => (
                  <Fragment key={j}>
                    {j > 0 && <span className="shortcut__plus">+</span>}
                    <kbd className="kbd">{key}</kbd>
                  </Fragment>
                ))}
              </span>
            ))}
          </span>
        </SettingsRow>
      ))}
    </SettingsSection>
  );
}

function ConnectionSection() {
  const t = useT();
  const health = useHealth();
  const config = useConfig();
  const ok = health.data?.ok === true;
  const state = health.isLoading ? "pending" : ok ? "ok" : "down";
  const backend = health.data?.backend ?? "Phoenix";
  const status = state === "pending" ? t.settings.checking : ok ? t.settings.connected : t.settings.unreachable;

  return (
    <SettingsSection title={t.settings.connection} description={t.settings.connectionDescription}>
      <SettingsRow title={backend} description={ok || state === "pending" ? t.settings.live : (health.data?.error ?? health.error?.message)}>
        <span className="status-pill" data-state={state}>
          <span className="status-pill__dot" aria-hidden />
          {status}
          {ok && health.data?.version && <span className="status-pill__version num">{health.data.version}</span>}
        </span>
      </SettingsRow>
      <SettingsRow title={t.settings.defaultProject} description={t.settings.defaultProjectDescription}>
        <span className="settings-value mono">{config.data?.defaultProject ?? "–"}</span>
      </SettingsRow>
    </SettingsSection>
  );
}
