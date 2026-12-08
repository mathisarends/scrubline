import { Check, Columns3, Keyboard, Monitor, Moon, Palette, Plug, RotateCcw, Sun, Tags, type LucideIcon } from "lucide-react";
import { Fragment, useEffect, useState, type ReactNode } from "react";
import { ANNOTATION_DEFINITIONS, STEP_PLAUSIBILITY, type AnnotationDefinition } from "../../shared/annotations";
import { useConfig, useHealth, useProjects } from "../api";
import { formatScore, plural } from "../format";
import { usePanelWidths, useSidebarCollapsed, useTheme, type ThemeSetting } from "../preferences";
import { Link } from "../router";
import { AppShell, projectPath } from "../shell/AppShell";

const SECTIONS: { id: string; title: string; icon: LucideIcon }[] = [
  { id: "darstellung", title: "Darstellung", icon: Palette },
  { id: "run-ansicht", title: "Run-Ansicht", icon: Columns3 },
  { id: "tastenkuerzel", title: "Tastenkürzel", icon: Keyboard },
  { id: "bewertungen", title: "Bewertungen", icon: Tags },
  { id: "verbindung", title: "Verbindung", icon: Plug },
];

const SECTION_IDS = SECTIONS.map((s) => s.id);

export function SettingsPage({ project }: { project: string }) {
  const active = useActiveSection(SECTION_IDS);

  return (
    <AppShell
      project={project}
      breadcrumb={
        <>
          <Link to={projectPath(project)}>{project}</Link>
          <span className="breadcrumb__sep">/</span>
          <span className="breadcrumb__current">Einstellungen</span>
        </>
      }
    >
      <div className="settings">
        <nav className="settings__toc" aria-label="Abschnitte">
          {SECTIONS.map(({ id, title, icon: Icon }) => (
            <a
              key={id}
              href={`#${id}`}
              className="settings__toc-item"
              aria-current={active === id ? "true" : undefined}
              onClick={(e) => {
                e.preventDefault();
                document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
              }}
            >
              <Icon aria-hidden />
              {title}
            </a>
          ))}
        </nav>

        <div className="settings__body">
          <header className="settings__intro">
            <h1 className="page-title">Einstellungen</h1>
            <p className="muted">Darstellung und Layout gelten für diesen Browser. Bewertungen und Markierungen liegen in Phoenix.</p>
          </header>
          <AppearanceSection />
          <RunViewSection />
          <ShortcutsSection />
          <AnnotationsSection />
          <ConnectionSection />
        </div>
      </div>
    </AppShell>
  );
}

/** The section whose heading was scrolled past last; the last one at the bottom of the page. */
function useActiveSection(ids: string[]): string {
  const [active, setActive] = useState(ids[0]!);
  useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      const atBottom = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2;
      let current = ids[0]!;
      for (const id of ids) {
        const top = document.getElementById(id)?.getBoundingClientRect().top ?? Infinity;
        if (top <= 140) current = id;
      }
      setActive(atBottom ? ids.at(-1)! : current);
    };
    const onScroll = () => {
      frame ||= requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, [ids]);
  return active;
}

function Section({ id, title, description, children }: { id: string; title: string; description: ReactNode; children: ReactNode }) {
  const Icon = SECTIONS.find((s) => s.id === id)!.icon;
  return (
    <section id={id} className="settings-section" aria-labelledby={`${id}-title`}>
      <header className="settings-section__header">
        <h2 id={`${id}-title`} className="settings-section__title">
          <Icon aria-hidden />
          {title}
        </h2>
        <p className="muted">{description}</p>
      </header>
      {children}
    </section>
  );
}

function Row({ title, description, children }: { title: string; description?: ReactNode; children: ReactNode }) {
  return (
    <div className="settings-row">
      <div className="settings-row__text">
        <p className="settings-row__title">{title}</p>
        {description && <p className="settings-row__description">{description}</p>}
      </div>
      <div className="settings-row__control">{children}</div>
    </div>
  );
}

/* --- Darstellung ----------------------------------------------------------- */

const THEMES: { value: ThemeSetting; title: string; description: string; icon: LucideIcon }[] = [
  { value: "dark", title: "Dunkel", description: "Für lange Review-Sessions", icon: Moon },
  { value: "light", title: "Hell", description: "Für helle Umgebungen", icon: Sun },
  { value: "system", title: "System", description: "Folgt dem Betriebssystem", icon: Monitor },
];

function AppearanceSection() {
  const [theme, setTheme] = useTheme();
  return (
    <Section id="darstellung" title="Darstellung" description="Das Farbschema der Oberfläche. Screenshots und Video bleiben unverändert.">
      <div className="theme-cards" role="radiogroup" aria-label="Farbschema">
        {THEMES.map(({ value, title, description, icon: Icon }) => (
          <button key={value} type="button" role="radio" aria-checked={theme === value} className="theme-card" onClick={() => setTheme(value)}>
            <span className="theme-card__preview">
              {value === "system" ? (
                <>
                  <ThemePreview theme="dark" />
                  <ThemePreview theme="light" className="theme-preview--right" />
                </>
              ) : (
                <ThemePreview theme={value} />
              )}
            </span>
            <span className="theme-card__label">
              <Icon aria-hidden />
              <span>
                <strong>{title}</strong>
                <span className="theme-card__description">{description}</span>
              </span>
              {theme === value && <Check className="theme-card__check" aria-hidden />}
            </span>
          </button>
        ))}
      </div>
    </Section>
  );
}

/** A miniature run list, drawn with the real tokens of the given theme. */
function ThemePreview({ theme, className = "" }: { theme: "dark" | "light"; className?: string }) {
  const rows: { tone: string; segments: number[] }[] = [
    { tone: "success", segments: [3, 2, 4, 2, 3] },
    { tone: "danger", segments: [2, 3, 2, 4, 1] },
    { tone: "warning", segments: [4, 2, 3, 2, 2] },
  ];
  return (
    <span className={`theme-scope theme-preview ${className}`} data-theme={theme} aria-hidden>
      <span className="theme-preview__sidebar">
        <span className="theme-preview__brand" />
        <span className="theme-preview__nav is-active" />
        <span className="theme-preview__nav" />
      </span>
      <span className="theme-preview__main">
        <span className="theme-preview__title" />
        <span className="theme-preview__card">
          {rows.map((row) => (
            <span key={row.tone} className="theme-preview__row">
              <span className={`theme-preview__badge theme-preview__badge--${row.tone}`} />
              <span className="theme-preview__bar">
                {row.segments.map((grow, i) => (
                  <span key={i} style={{ flexGrow: grow }} data-last={row.tone !== "success" && i === row.segments.length - 1 ? "" : undefined} />
                ))}
              </span>
            </span>
          ))}
        </span>
      </span>
    </span>
  );
}

/* --- Run-Ansicht ------------------------------------------------------------- */

function RunViewSection() {
  const [panels, setPanels] = usePanelWidths();
  const [collapsed, setCollapsed] = useSidebarCollapsed();
  const custom = [panels.trace && `Trace ${panels.trace} px`, panels.step && `Step-Karte ${panels.step} px`].filter(Boolean);

  return (
    <Section id="run-ansicht" title="Run-Ansicht" description="Ab 1360 px Seitenbreite zeigt die Run-Seite Trace, Video und Step-Karte nebeneinander, darunter zwei Spalten.">
      <div className="card settings-card">
        <Row title="Spaltenbreiten" description="Trace- und Step-Spalte lassen sich auf der Run-Seite am Rand ziehen. Doppelklick auf den Rand setzt eine Spalte zurück.">
          <span className={`settings-value${custom.length ? "" : " muted"}`}>{custom.length ? custom.join(" · ") : "Standard"}</span>
          <button type="button" className="btn btn--sm" disabled={!custom.length} onClick={() => setPanels({})}>
            <RotateCcw aria-hidden />
            Zurücksetzen
          </button>
        </Row>
        <Row title="Seitenleiste einklappen" description="Nur Symbole in der Navigation; mehr Platz für Video und Kontext.">
          <Switch checked={collapsed} onChange={setCollapsed} label="Seitenleiste einklappen" />
        </Row>
      </div>
    </Section>
  );
}

function Switch({ checked, onChange, label }: { checked: boolean; onChange: (value: boolean) => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label} className="switch" onClick={() => onChange(!checked)}>
      <span className="switch__thumb" />
    </button>
  );
}

/* --- Tastenkürzel ------------------------------------------------------------ */

type Shortcut = { keys: string[][]; action: string };

const SHORTCUTS: { title: string; hint?: string; items: Shortcut[] }[] = [
  {
    title: "Run-Seite",
    items: [
      { keys: [["↑"], ["↓"]], action: "Vorheriger / nächster Step (auch ← → oder J K)" },
      { keys: [["Leertaste"]], action: "Abspielen / Pause" },
      { keys: [["R"]], action: "Aktuellen Step erneut abspielen" },
      { keys: [["M"]], action: "Markier-Modus an / aus" },
      { keys: [["1"], ["2"], ["3"]], action: `Step bewerten: ${STEP_PLAUSIBILITY.values.map((v) => v.title).join(" / ")}` },
      { keys: [["Esc"]], action: "Markierung verwerfen, dann Markier-Modus beenden" },
      { keys: [["Strg", "Enter"]], action: "Markierung speichern" },
    ],
  },
  {
    title: "Zeitleiste",
    hint: "mit Fokus",
    items: [
      { keys: [["←"], ["→"]], action: "1 Sekunde zurück / vor" },
      { keys: [["Shift", "←"], ["Shift", "→"]], action: "5 Sekunden zurück / vor" },
      { keys: [["Pos1"], ["Ende"]], action: "Anfang / Ende" },
    ],
  },
  {
    title: "Spaltenrand",
    hint: "mit Fokus",
    items: [
      { keys: [["←"], ["→"]], action: "Spalte schmaler / breiter (mit Shift in großen Schritten)" },
    ],
  },
];

function ShortcutsSection() {
  return (
    <Section id="tastenkuerzel" title="Tastenkürzel" description="Gelten auf der Run-Seite, solange kein Eingabefeld den Fokus hat.">
      <div className="card settings-card">
        {SHORTCUTS.map((group) => (
          <div key={group.title} className="shortcut-group">
            <p className="shortcut-group__title">
              {group.title}
              {group.hint && <span className="muted"> · {group.hint}</span>}
            </p>
            <dl className="shortcut-list">
              {group.items.map((item) => (
                <Fragment key={item.action}>
                  <dt>
                    {item.keys.map((combo, i) => (
                      <span key={i} className="shortcut-combo">
                        {combo.map((key, k) => (
                          <Fragment key={key}>
                            {k > 0 && <span className="muted">+</span>}
                            <kbd className="kbd">{key}</kbd>
                          </Fragment>
                        ))}
                      </span>
                    ))}
                  </dt>
                  <dd>{item.action}</dd>
                </Fragment>
              ))}
            </dl>
          </div>
        ))}
      </div>
    </Section>
  );
}

/* --- Bewertungen ------------------------------------------------------------- */

const KIND_HINTS: Record<AnnotationDefinition["kind"], string> = {
  rating: "Ein Urteil pro Ziel, ein neues ersetzt das alte",
  finding: "Beliebig viele pro Step, mit Ort und Kommentar",
  flag: "Zustand, über die Run-Liste gesetzt",
};

function AnnotationsSection() {
  return (
    <Section
      id="bewertungen"
      title="Bewertungen"
      description="Diese Annotationen schreibt scrubline nach Phoenix. Die Namen sind fest, damit Werte über Runs und Exporte vergleichbar bleiben."
    >
      <div className="card settings-card">
        {ANNOTATION_DEFINITIONS.map((def) => (
          <div key={def.name} className="annotation-def">
            <div className="annotation-def__head">
              <strong>{def.title}</strong>
              <span className="annotation-def__level">{def.level === "step" ? "Step" : "Run"}</span>
              <code className="mono annotation-def__name">{def.name}</code>
            </div>
            <p className="annotation-def__description">
              {def.description} <span className="muted">{KIND_HINTS[def.kind]}.</span>
            </p>
            <div className="annotation-def__values">
              {def.values.map((v) => (
                <span key={v.label} className="value-chip" title={v.label}>
                  {v.title}
                  {v.score !== null && <span className="value-chip__score num">{formatScore(v.score)}</span>}
                </span>
              ))}
            </div>
          </div>
        ))}
      </div>
    </Section>
  );
}

/* --- Verbindung -------------------------------------------------------------- */

function ConnectionSection() {
  const health = useHealth();
  const config = useConfig();
  const projects = useProjects();
  const ok = health.data?.ok === true;
  const state = health.isLoading ? "pending" : ok ? "ok" : "down";
  const backend = health.data?.backend ?? "Phoenix";

  return (
    <Section id="verbindung" title="Verbindung" description="Der Browser spricht nur mit dem scrubline-Server; der API-Schlüssel für Phoenix bleibt dort.">
      <div className="card settings-card">
        <Row title={backend} description={ok ? "Traces und Annotationen werden live gelesen und geschrieben." : (health.data?.error ?? health.error?.message ?? "Verbindung wird geprüft.")}>
          <span className="status-pill" data-state={state}>
            <span className="status-pill__dot" aria-hidden />
            {state === "pending" ? "Prüfe …" : ok ? `Verbunden${health.data?.version ? ` · ${health.data.version}` : ""}` : "Nicht erreichbar"}
          </span>
        </Row>
        <Row title="Standard-Projekt" description="Öffnet sich beim Start von scrubline. Festgelegt über PHOENIX_PROJECT_NAME auf dem Server.">
          <span className="settings-value mono">{config.data?.defaultProject ?? "–"}</span>
        </Row>
        <Row title="Projekte" description="Alle Projekte in Phoenix; wechseln über die Projektauswahl in der Seitenleiste.">
          <span className="settings-value">{projects.data ? plural(projects.data.length, "Projekt", "Projekte") : "–"}</span>
        </Row>
      </div>
    </Section>
  );
}
