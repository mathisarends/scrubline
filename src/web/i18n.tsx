import { useEffect, type ReactNode } from "react";
import type { FindingLocation } from "../shared/findings";
import type { RunOutcome } from "../shared/summary";
import { formatInt, plural, setFormatLocale } from "./format";
import { useLocale, type Locale } from "./preferences";

/**
 * UI texts in English (default) and German. Messages are plain strings or
 * functions; `de` must have exactly the shape of `en`. Run content (tasks,
 * thoughts, page text) is shown as recorded and never translated.
 */

const en = {
  common: {
    loading: "Loading…",
    save: "Save",
    cancel: "Cancel",
    done: "Done",
    delete: "Delete",
    close: "Close",
    comment: "Comment",
    retry: "Try again",
    saveFailed: (message: string) => `Couldn't save: ${message}`,
  },
  keys: { space: "Space", ctrl: "Ctrl", home: "Home", end: "End", enter: "Enter", shift: "Shift", esc: "Esc" },

  app: {
    notFound: "Page not found",
    notFoundDetail: "There is nothing at this address.",
    home: "Go to runs",
    serverDown: "Can't reach the scrubline server",
    serverDownDetail: "Check that the server is running, then try again.",
  },
  shell: {
    navigation: "Navigation",
    breadcrumb: "Breadcrumb",
    runs: "Runs",
    archive: "Archive",
    settings: "Settings",
    expand: "Expand",
    collapse: "Collapse",
    project: "Project",
    projectTitle: (name: string) => `Project: ${name}`,
    projects: "Projects",
    projectsFailed: "Couldn't load projects.",
    checking: (backend: string) => `${backend} · checking…`,
    connected: (backend: string, version: string | undefined) => `${backend}${version ? ` ${version}` : ""} · connected`,
    unreachable: (backend: string) => `${backend} · unreachable`,
  },
  outcome: { success: "Success", wrong: "Wrong", aborted: "Aborted" } satisfies Record<RunOutcome, string>,
  spanKind: { agent: "Agent span", llm: "LLM span", tool: "Tool span" },
  archive: {
    archive: "Archive",
    restore: "Remove from archive",
    archived: "archived",
    failed: (message: string) => `Couldn't archive: ${message}`,
  },

  runList: {
    count: (n: number) => plural(n, "run", "runs"),
    outcome: "Outcome",
    statuses: { all: "All", success: "Success", failed: "Failed" },
    range: "Time range",
    ranges: { "24h": "24 h", "7d": "7 days", "30d": "30 days" },
    loadFailed: "Couldn't load runs",
    emptyArchive: "No archived runs",
    emptyRange: "No runs in this time range",
    noMatch: "No matching runs",
    filterHidesAll: "The filter hides every run.",
    archiveHint: "Archive a run from the run list to keep it here.",
    rangeHint: "Pick a longer time range or look in the archive.",
    showAll: "Show all outcomes",
    showMonth: "Show 30 days",
    day: (runs: number, successful: number) => `${plural(runs, "run", "runs")}, ${formatInt(successful)} successful`,
    archivedRuns: "Archived runs",
    duration: "Duration",
    steps: "Steps",
    human: "Human",
    findings: "Findings",
    open: "open",
    stepBar: (steps: number, findings: number) => `${plural(steps, "step", "steps")}, ${plural(findings, "finding", "findings")}`,
  },

  run: {
    previous: "Previous run",
    next: "Next run",
    notFound: "Run not found",
    loadFailed: "Couldn't load run",
    loading: "Loading run…",
    noSteps: "This run has no steps",
    noStepsDetail: "The trace contains no LLM spans.",
    backToRuns: "Back to runs",
    steps: (n: number): string => (n === 1 ? "step" : "steps"),
    tokens: "tokens",
    traceWidth: "Trace column width",
    stepWidth: "Step column width",
    resizeHint: (label: string) => `${label}: drag to resize, double-click to reset`,
  },
  review: {
    rate: "Rate run",
    rated: (done: number, total: number) => `Rated · ${done}/${total}`,
    runPlaceholder: "Overall impression, anything notable…",
    stepPlaceholder: "Why is this step (im)plausible?",
    saveComment: "Save comment",
    automated: "Automated evaluations",
  },
  trace: {
    spans: (n: number) => plural(n, "span", "spans"),
    span: "Span",
    rated: "rated",
    unrated: "not rated",
  },
  player: {
    screenshotAlt: (step: number) => `Screenshot from step ${step}`,
    empty: "No recording or screenshot for this step.",
    play: "Play",
    pause: "Pause",
    stepOf: (step: number, total: number) => `Step ${step} of ${total}`,
    previousStep: "Previous step",
    nextStep: "Next step",
    speed: "Playback speed",
    timeline: "Timeline",
    marked: "Findings in this step",
  },
  step: {
    title: (n: number) => `Step ${n}`,
    model: "Model",
    action: "Action",
    tokensTitle: "Prompt → response",
    mark: "Mark",
    stopMarking: "Stop marking",
    markTitle: "Marking mode",
    tabs: { context: "Context", review: "Review", attributes: "Attributes" },
    bannerTitle: "Marking mode.",
    banner: "Drag a region on a screenshot, drag across lines of a state message, or click a thought or tool parameter.",
  },
  context: {
    title: (n: number) => `What the agent saw in step ${n}`,
    messages: (n: number) => plural(n, "message", "messages"),
    screenshots: (n: number) => plural(n, "screenshot", "screenshots"),
    unaligned: "This step's messages can't be matched to earlier steps. Mark the whole step from the card header, or switch to another step.",
    task: "Task",
    message: "Message",
    systemPrompt: "System prompt",
    approxTokens: (n: number) => `≈ ${formatInt(n)} tokens`,
    markStep: "Mark whole step",
    goTo: (n: number) => `Go to step ${n}`,
    current: "this step",
    state: (elements: number) => `Browser state · ${elements ? `${plural(elements, "interactive element", "interactive elements")}` : "no elements"}`,
    responseFrom: (n: number) => `Response from step ${n}`,
    result: "Result",
    reasoning: "Reasoning",
    toolCalls: (n: number) => (n === 1 ? "Tool call" : `${formatInt(n)} tool calls`),
    emptyResponse: "Empty response.",
    collapse: "Collapse",
    showLines: (n: number) => `Show all ${formatInt(n)} lines`,
  },
  screenshot: {
    unavailable: "Image unavailable",
    embedded: "embedded image",
    enlarge: "Enlarge",
    enlargeLabel: "Enlarge screenshot",
    openOriginal: "Open original",
  },
  findings: {
    title: "Findings",
    count: (n: number) => plural(n, "finding", "findings"),
    empty: "No findings yet. Start marking mode to pin notes to screenshots, state lines, thoughts or tool calls.",
    deleteLabel: (n: number) => `Delete finding ${n}`,
    confirmDelete: (n: number, title: string) => `Delete finding ${n} “${title}”?`,
    storedAs: (name: ReactNode, field: ReactNode) => (
      <>
        Stored as span annotation {name}, location in {field}.
      </>
    ),
    new: "New finding",
    category: "Category",
    commentOptional: "Comment (optional)",
  },
  location: {
    screenshot: "Screenshot",
    thought: "Thought",
    state: "State",
    line: (n: number) => `line ${n}`,
    lines: (from: number, to: number) => `lines ${from}–${to}`,
    toolCall: "Tool call",
  },

  /** Titles of the fixed annotations (see shared/annotations.ts), keyed by name and label. */
  annotations: {
    step_plausibility: {
      title: "Plausibility",
      description: "Is the response plausible, given the context and screenshots the agent saw in this step?",
      values: { plausible: "Plausible", questionable: "Questionable", implausible: "Implausible" } as Record<string, string>,
    },
    run_task_completed: {
      title: "Task completed",
      description: "Did the run achieve its task?",
      values: { yes: "Yes", partially: "Partially", no: "No" } as Record<string, string>,
    },
    run_impression: {
      title: "Overall impression",
      description: "How well did the agent behave across the whole run (path, efficiency, persona)?",
      values: { good: "Good", mixed: "Mixed", poor: "Poor" } as Record<string, string>,
    },
    finding: {
      title: "Finding",
      description: "A concrete place in a step that stands out.",
      values: {
        element_missed: "Missed element",
        unnecessary_step: "Unnecessary step",
        unclear_context: "Unclear context",
        wrong_action: "Wrong action",
        wrong_assumption: "Wrong assumption",
        other: "Other",
      } as Record<string, string>,
    },
  },

  settings: {
    title: "Settings",
    intro: "Preferences for this browser. Ratings and findings are stored in Phoenix.",
    reset: "Reset to default",
    general: "General",
    language: "Language",
    languageDescription: "Language of the interface. Run content is shown as recorded.",
    theme: "Theme",
    themeDescription: "How scrubline looks. Screenshots and video are not affected.",
    themes: { system: "System", light: "Light", dark: "Dark" },
    runView: "Run view",
    runViewDescription: "From 1360 px wide, a run page shows trace, video and step side by side.",
    columns: "Column widths",
    columnsDescription: "Drag the column edges on a run page. Double-click an edge to reset it.",
    columnsDefault: "Default",
    columnsCustom: (trace: number | undefined, step: number | undefined) =>
      [trace && `Trace ${trace} px`, step && `Step ${step} px`].filter(Boolean).join(" · "),
    sidebar: "Collapse sidebar",
    sidebarDescription: "Show only icons in the navigation.",
    shortcuts: "Keyboard shortcuts",
    shortcutsDescription: "On a run page, while no text field has focus.",
    timelineFocused: "Timeline focused",
    edgeFocused: "Column edge focused, Shift for bigger steps",
    shortcut: {
      step: "Previous / next step",
      stepAlt: "Also ← → or J K",
      play: "Play / pause",
      replay: "Replay the current step",
      mark: "Toggle marking mode",
      rate: (values: string[]) => `Rate step: ${values.join(" / ")}`,
      escape: "Discard the finding, then leave marking mode",
      saveFinding: "Save the finding",
      seek: "1 second back / forward",
      seekFar: "5 seconds back / forward",
      ends: "Start / end",
      resize: "Narrower / wider column",
    },
    connection: "Connection",
    connectionDescription: "The browser only talks to the scrubline server; the Phoenix API key stays there.",
    live: "Traces and annotations are read and written live.",
    checking: "Checking…",
    connected: "Connected",
    unreachable: "Unreachable",
    defaultProject: "Default project",
    defaultProjectDescription: "Opens when scrubline starts. Set with PHOENIX_PROJECT_NAME on the server.",
  },
};

export type Messages = typeof en;

const de: Messages = {
  common: {
    loading: "Lädt …",
    save: "Speichern",
    cancel: "Abbrechen",
    done: "Fertig",
    delete: "Löschen",
    close: "Schließen",
    comment: "Kommentar",
    retry: "Erneut versuchen",
    saveFailed: (message) => `Speichern fehlgeschlagen: ${message}`,
  },
  keys: { space: "Leertaste", ctrl: "Strg", home: "Pos1", end: "Ende", enter: "Enter", shift: "Shift", esc: "Esc" },

  app: {
    notFound: "Seite nicht gefunden",
    notFoundDetail: "Unter dieser Adresse gibt es nichts.",
    home: "Zu den Runs",
    serverDown: "Der scrubline-Server ist nicht erreichbar",
    serverDownDetail: "Prüfe, ob der Server läuft, und versuche es erneut.",
  },
  shell: {
    navigation: "Navigation",
    breadcrumb: "Pfad",
    runs: "Runs",
    archive: "Archiv",
    settings: "Einstellungen",
    expand: "Ausklappen",
    collapse: "Einklappen",
    project: "Projekt",
    projectTitle: (name) => `Projekt: ${name}`,
    projects: "Projekte",
    projectsFailed: "Projekte nicht erreichbar.",
    checking: (backend) => `${backend} · prüfe …`,
    connected: (backend, version) => `${backend}${version ? ` ${version}` : ""} · verbunden`,
    unreachable: (backend) => `${backend} · nicht erreichbar`,
  },
  outcome: { success: "Erfolg", wrong: "Falsch", aborted: "Abbruch" },
  spanKind: { agent: "Agent-Span", llm: "LLM-Span", tool: "Tool-Span" },
  archive: {
    archive: "Archivieren",
    restore: "Aus dem Archiv nehmen",
    archived: "archiviert",
    failed: (message) => `Archivieren fehlgeschlagen: ${message}`,
  },

  runList: {
    count: (n) => plural(n, "Run", "Runs"),
    outcome: "Ergebnis",
    statuses: { all: "Alle", success: "Erfolg", failed: "Nicht erfolgreich" },
    range: "Zeitraum",
    ranges: { "24h": "24 Std.", "7d": "7 Tage", "30d": "30 Tage" },
    loadFailed: "Runs konnten nicht geladen werden",
    emptyArchive: "Keine archivierten Runs",
    emptyRange: "Keine Runs in diesem Zeitraum",
    noMatch: "Keine passenden Runs",
    filterHidesAll: "Der Filter blendet alle Runs aus.",
    archiveHint: "Archiviere einen Run in der Run-Liste, um ihn hier zu behalten.",
    rangeHint: "Wähle einen längeren Zeitraum oder sieh im Archiv nach.",
    showAll: "Alle Ergebnisse zeigen",
    showMonth: "30 Tage zeigen",
    day: (runs, successful) => `${plural(runs, "Run", "Runs")}, ${formatInt(successful)} erfolgreich`,
    archivedRuns: "Archivierte Runs",
    duration: "Dauer",
    steps: "Steps",
    human: "Mensch",
    findings: "Markierungen",
    open: "offen",
    stepBar: (steps, findings) => `${plural(steps, "Step", "Steps")}, ${plural(findings, "Markierung", "Markierungen")}`,
  },

  run: {
    previous: "Vorheriger Run",
    next: "Nächster Run",
    notFound: "Run nicht gefunden",
    loadFailed: "Run konnte nicht geladen werden",
    loading: "Run wird geladen …",
    noSteps: "Dieser Run hat keine Steps",
    noStepsDetail: "Im Trace gibt es keine LLM-Spans.",
    backToRuns: "Zurück zu den Runs",
    steps: () => "Steps",
    tokens: "Tokens",
    traceWidth: "Breite der Trace-Spalte",
    stepWidth: "Breite der Step-Spalte",
    resizeHint: (label) => `${label}: ziehen, Doppelklick setzt zurück`,
  },
  review: {
    rate: "Run bewerten",
    rated: (done, total) => `Bewertet · ${done}/${total}`,
    runPlaceholder: "Gesamteindruck, Auffälligkeiten …",
    stepPlaceholder: "Warum ist der Step (un)plausibel?",
    saveComment: "Kommentar speichern",
    automated: "Automatische Bewertungen",
  },
  trace: {
    spans: (n) => plural(n, "Span", "Spans"),
    span: "Span",
    rated: "bewertet",
    unrated: "nicht bewertet",
  },
  player: {
    screenshotAlt: (step) => `Screenshot aus Step ${step}`,
    empty: "Keine Aufnahme und kein Screenshot für diesen Step.",
    play: "Abspielen",
    pause: "Pause",
    stepOf: (step, total) => `Step ${step} von ${total}`,
    previousStep: "Vorheriger Step",
    nextStep: "Nächster Step",
    speed: "Wiedergabegeschwindigkeit",
    timeline: "Zeitleiste",
    marked: "Markierungen in diesem Step",
  },
  step: {
    title: (n) => `Step ${n}`,
    model: "Modell",
    action: "Aktion",
    tokensTitle: "Prompt → Antwort",
    mark: "Markieren",
    stopMarking: "Markieren beenden",
    markTitle: "Markier-Modus",
    tabs: { context: "Kontext", review: "Bewertung", attributes: "Attribute" },
    bannerTitle: "Markier-Modus.",
    banner: "Bereich im Screenshot aufziehen, über Zeilen der Zustandsnachricht ziehen, oder Gedanke bzw. Tool-Parameter anklicken.",
  },
  context: {
    title: (n) => `Was der Agent in Step ${n} gesehen hat`,
    messages: (n) => plural(n, "Nachricht", "Nachrichten"),
    screenshots: (n) => plural(n, "Screenshot", "Screenshots"),
    unaligned:
      "Die Nachrichten dieses Steps lassen sich nicht eindeutig den Steps zuordnen. Markiere hier den ganzen Step über den Kopf der Karte oder wechsle zu einem anderen Step.",
    task: "Aufgabe",
    message: "Nachricht",
    systemPrompt: "System-Prompt",
    approxTokens: (n) => `≈ ${formatInt(n)} Tokens`,
    markStep: "Ganzen Step markieren",
    goTo: (n) => `Zu Step ${n}`,
    current: "dieser Step",
    state: (elements) => `Browser-Zustand · ${elements ? plural(elements, "interaktives Element", "interaktive Elemente") : "keine Elemente"}`,
    responseFrom: (n) => `Antwort aus Step ${n}`,
    result: "Ergebnis",
    reasoning: "Denkprozess",
    toolCalls: (n) => (n === 1 ? "Tool-Call" : `${formatInt(n)} Tool-Calls`),
    emptyResponse: "Leere Antwort.",
    collapse: "Einklappen",
    showLines: (n) => `Alle ${formatInt(n)} Zeilen anzeigen`,
  },
  screenshot: {
    unavailable: "Bild nicht erreichbar",
    embedded: "eingebettetes Bild",
    enlarge: "Vergrößern",
    enlargeLabel: "Screenshot vergrößern",
    openOriginal: "Original öffnen",
  },
  findings: {
    title: "Markierungen",
    count: (n) => plural(n, "Markierung", "Markierungen"),
    empty: "Noch keine Markierungen. Starte den Markier-Modus und hefte Anmerkungen an Screenshots, Zustandszeilen, Gedanken oder Tool-Calls.",
    deleteLabel: (n) => `Markierung ${n} löschen`,
    confirmDelete: (n, title) => `Markierung ${n} „${title}“ löschen?`,
    storedAs: (name, field) => (
      <>
        Gespeichert als Span-Annotation {name}, Ort in {field}.
      </>
    ),
    new: "Neue Markierung",
    category: "Kategorie",
    commentOptional: "Kommentar (optional)",
  },
  location: {
    screenshot: "Screenshot",
    thought: "Gedanke",
    state: "Zustand",
    line: (n) => `Zeile ${n}`,
    lines: (from, to) => `Zeilen ${from}–${to}`,
    toolCall: "Tool-Call",
  },

  annotations: {
    step_plausibility: {
      title: "Plausibilität",
      description: "Ist die Antwort plausibel – gegeben den Kontext und die Screenshots, die der Agent in diesem Step gesehen hat?",
      values: { plausible: "Plausibel", questionable: "Fragwürdig", implausible: "Unplausibel" },
    },
    run_task_completed: {
      title: "Aufgabe erfüllt",
      description: "Hat der Run die Aufgabe erreicht?",
      values: { yes: "Ja", partially: "Teilweise", no: "Nein" },
    },
    run_impression: {
      title: "Gesamteindruck",
      description: "Wie gut hat sich der Agent über den ganzen Run verhalten (Weg, Effizienz, Persona)?",
      values: { good: "Gut", mixed: "Gemischt", poor: "Schlecht" },
    },
    finding: {
      title: "Markierung",
      description: "Eine konkrete Stelle in einem Step, die auffällt.",
      values: {
        element_missed: "Element übersehen",
        unnecessary_step: "Unnötiger Schritt",
        unclear_context: "Kontext unklar",
        wrong_action: "Falsche Aktion",
        wrong_assumption: "Falsche Annahme",
        other: "Sonstiges",
      },
    },
  },

  settings: {
    title: "Einstellungen",
    intro: "Einstellungen für diesen Browser. Bewertungen und Markierungen liegen in Phoenix.",
    reset: "Auf Standard zurücksetzen",
    general: "Allgemein",
    language: "Sprache",
    languageDescription: "Sprache der Oberfläche. Inhalte der Runs bleiben wie aufgezeichnet.",
    theme: "Farbschema",
    themeDescription: "Wie scrubline aussieht. Screenshots und Video bleiben unverändert.",
    themes: { system: "System", light: "Hell", dark: "Dunkel" },
    runView: "Run-Ansicht",
    runViewDescription: "Ab 1360 px Breite zeigt die Run-Seite Trace, Video und Step nebeneinander.",
    columns: "Spaltenbreiten",
    columnsDescription: "Auf der Run-Seite am Spaltenrand ziehen. Doppelklick auf den Rand setzt die Spalte zurück.",
    columnsDefault: "Standard",
    columnsCustom: (trace, step) => [trace && `Trace ${trace} px`, step && `Step ${step} px`].filter(Boolean).join(" · "),
    sidebar: "Seitenleiste einklappen",
    sidebarDescription: "Nur Symbole in der Navigation.",
    shortcuts: "Tastenkürzel",
    shortcutsDescription: "Auf der Run-Seite, solange kein Eingabefeld den Fokus hat.",
    timelineFocused: "Zeitleiste hat den Fokus",
    edgeFocused: "Spaltenrand hat den Fokus, mit Shift in großen Schritten",
    shortcut: {
      step: "Vorheriger / nächster Step",
      stepAlt: "Auch ← → oder J K",
      play: "Abspielen / Pause",
      replay: "Aktuellen Step erneut abspielen",
      mark: "Markier-Modus an / aus",
      rate: (values) => `Step bewerten: ${values.join(" / ")}`,
      escape: "Markierung verwerfen, dann Markier-Modus beenden",
      saveFinding: "Markierung speichern",
      seek: "1 Sekunde zurück / vor",
      seekFar: "5 Sekunden zurück / vor",
      ends: "Anfang / Ende",
      resize: "Spalte schmaler / breiter",
    },
    connection: "Verbindung",
    connectionDescription: "Der Browser spricht nur mit dem scrubline-Server; der API-Schlüssel für Phoenix bleibt dort.",
    live: "Traces und Annotationen werden live gelesen und geschrieben.",
    checking: "Prüfe …",
    connected: "Verbunden",
    unreachable: "Nicht erreichbar",
    defaultProject: "Standard-Projekt",
    defaultProjectDescription: "Öffnet sich beim Start von scrubline. Festgelegt über PHOENIX_PROJECT_NAME auf dem Server.",
  },
};

const MESSAGES: Record<Locale, Messages> = { en, de };

/** Native names, shown the same in every language. */
export const LANGUAGES: { value: Locale; title: string }[] = [
  { value: "en", title: "English" },
  { value: "de", title: "Deutsch" },
];

export function messages(locale: Locale): Messages {
  return MESSAGES[locale];
}

export function useT(): Messages {
  return MESSAGES[useLocale()[0]];
}

/**
 * Applies the language to formatting and <html lang>, and remounts the app when
 * it changes so that every formatted value is rendered again.
 */
export function LocaleRoot({ children }: { children: (locale: Locale) => ReactNode }) {
  const [locale] = useLocale();
  setFormatLocale(locale);
  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);
  return children(locale);
}

type AnnotationTexts = { title: string; description: string; values: Record<string, string> };

/** Title, description and value titles of a fixed annotation; falls back to the raw name and labels. */
export function annotationTexts(t: Messages, name: string): AnnotationTexts {
  const texts = (t.annotations as Record<string, AnnotationTexts | undefined>)[name];
  return texts ?? { title: name, description: "", values: {} };
}

export function valueTitle(t: Messages, name: string, label: string | null | undefined): string | undefined {
  if (!label) return undefined;
  return annotationTexts(t, name).values[label] ?? label;
}

/** "Step 3 · State · lines 6–11" */
export function locationLabel(t: Messages, stepIndex: number, location: FindingLocation): string {
  const step = t.step.title(stepIndex);
  const l = t.location;
  switch (location.kind) {
    case "step":
      return step;
    case "screenshot":
      return `${step} · ${l.screenshot}`;
    case "thought":
      return `${step} · ${l.thought}`;
    case "state": {
      const [from, to] = location.lines;
      return `${step} · ${l.state} · ${from === to ? l.line(from) : l.lines(from, to)}`;
    }
    case "tool_call":
      return `${step} · ${l.toolCall} · ${location.param ?? location.name}`;
  }
}
