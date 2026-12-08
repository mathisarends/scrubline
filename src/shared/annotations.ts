/**
 * Fixed annotation names. They are registered as Phoenix annotation configs at
 * server start so that human scores stay comparable across runs and exports. Labels are stable English slugs (what agents and exports
 * read); `title` is what the UI shows. Changing a name starts a new series.
 */

export interface AnnotationValue {
  label: string;
  score: number | null;
  title: string;
}

export interface AnnotationDefinition {
  name: string;
  level: "step" | "run";
  /**
   * "rating": one verdict per target. "finding": any number of markings per step.
   * "flag": a state the UI toggles (archived), written through its own endpoint.
   */
  kind: "rating" | "finding" | "flag";
  title: string;
  description: string;
  optimization: "MAXIMIZE" | "NONE";
  values: AnnotationValue[];
}

export const STEP_PLAUSIBILITY: AnnotationDefinition = {
  name: "step_plausibility",
  level: "step",
  kind: "rating",
  title: "Plausibilität",
  description: "Ist die Antwort plausibel – gegeben den Kontext und die Screenshots, die der Agent in diesem Step gesehen hat?",
  optimization: "MAXIMIZE",
  values: [
    { label: "plausible", score: 1, title: "Plausibel" },
    { label: "questionable", score: 0.5, title: "Fragwürdig" },
    { label: "implausible", score: 0, title: "Unplausibel" },
  ],
};

export const RUN_TASK_COMPLETED: AnnotationDefinition = {
  name: "run_task_completed",
  level: "run",
  kind: "rating",
  title: "Aufgabe erfüllt",
  description: "Hat der Run die Aufgabe erreicht?",
  optimization: "MAXIMIZE",
  values: [
    { label: "yes", score: 1, title: "Ja" },
    { label: "partially", score: 0.5, title: "Teilweise" },
    { label: "no", score: 0, title: "Nein" },
  ],
};

export const RUN_IMPRESSION: AnnotationDefinition = {
  name: "run_impression",
  level: "run",
  kind: "rating",
  title: "Gesamteindruck",
  description: "Wie gut hat sich der Agent über den ganzen Run verhalten (Weg, Effizienz, Persona)?",
  optimization: "MAXIMIZE",
  values: [
    { label: "good", score: 1, title: "Gut" },
    { label: "mixed", score: 0.5, title: "Gemischt" },
    { label: "poor", score: 0, title: "Schlecht" },
  ],
};

/** A marking on a concrete place in a step: a screenshot region, state lines, the thought or a tool parameter. */
export const FINDING: AnnotationDefinition = {
  name: "finding",
  level: "step",
  kind: "finding",
  title: "Markierung",
  description: "Eine konkrete Stelle in einem Step, die auffällt. Der Ort steht in den Metadaten der Annotation.",
  optimization: "NONE",
  values: [
    { label: "element_missed", score: null, title: "Element übersehen" },
    { label: "unnecessary_step", score: null, title: "Unnötiger Schritt" },
    { label: "unclear_context", score: null, title: "Kontext unklar" },
    { label: "wrong_action", score: null, title: "Falsche Aktion" },
    { label: "wrong_assumption", score: null, title: "Falsche Annahme" },
    { label: "other", score: null, title: "Sonstiges" },
  ],
};

/**
 * Archived runs are kept and listed under "Archiv". Un-archiving overwrites the
 * label with "active", so the state is always the run's single row.
 */
export const RUN_ARCHIVED: AnnotationDefinition = {
  name: "run_archived",
  level: "run",
  kind: "flag",
  title: "Archiviert",
  description: "Run im Archiv behalten.",
  optimization: "NONE",
  values: [
    { label: "archived", score: 1, title: "Archiviert" },
    { label: "active", score: 0, title: "Nicht archiviert" },
  ],
};

/**
 * Fixed identifier of every run_archived row. Phoenix lists trace annotations
 * only by trace id or identifier; this lets the archive be listed in one query.
 */
export const ARCHIVE_IDENTIFIER = "scrubline-archive";

export const RUN_RATINGS = [RUN_TASK_COMPLETED, RUN_IMPRESSION];

export const ANNOTATION_DEFINITIONS: AnnotationDefinition[] = [STEP_PLAUSIBILITY, ...RUN_RATINGS, FINDING, RUN_ARCHIVED];

export function findDefinition(name: string): AnnotationDefinition | undefined {
  return ANNOTATION_DEFINITIONS.find((d) => d.name === name);
}

export function valueTitle(definition: AnnotationDefinition, label: string | null | undefined): string | undefined {
  return definition.values.find((v) => v.label === label)?.title;
}
