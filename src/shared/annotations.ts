/**
 * Fixed annotation names. They are registered as Phoenix annotation configs at
 * server start so that human scores stay comparable across runs and exports.
 * Labels are stable English slugs (what agents and exports read); the UI shows
 * translated titles for them (web/i18n.tsx). Changing a name starts a new series.
 */

export interface AnnotationValue {
  label: string;
  score: number | null;
}

export interface AnnotationDefinition {
  name: string;
  level: "step" | "run";
  /**
   * "rating": one verdict per target. "finding": any number of markings per step.
   * "flag": a state the UI toggles (archived), written through its own endpoint.
   */
  kind: "rating" | "finding" | "flag";
  /** Registered with the Phoenix annotation config. */
  description: string;
  optimization: "MAXIMIZE" | "NONE";
  values: AnnotationValue[];
}

export const STEP_PLAUSIBILITY: AnnotationDefinition = {
  name: "step_plausibility",
  level: "step",
  kind: "rating",
  description: "Is the response plausible, given the context and screenshots the agent saw in this step?",
  optimization: "MAXIMIZE",
  values: [
    { label: "plausible", score: 1 },
    { label: "questionable", score: 0.5 },
    { label: "implausible", score: 0 },
  ],
};

export const RUN_TASK_COMPLETED: AnnotationDefinition = {
  name: "run_task_completed",
  level: "run",
  kind: "rating",
  description: "Did the run achieve its task?",
  optimization: "MAXIMIZE",
  values: [
    { label: "yes", score: 1 },
    { label: "partially", score: 0.5 },
    { label: "no", score: 0 },
  ],
};

export const RUN_IMPRESSION: AnnotationDefinition = {
  name: "run_impression",
  level: "run",
  kind: "rating",
  description: "How well did the agent behave across the whole run (path, efficiency, persona)?",
  optimization: "MAXIMIZE",
  values: [
    { label: "good", score: 1 },
    { label: "mixed", score: 0.5 },
    { label: "poor", score: 0 },
  ],
};

/** A marking on a concrete place in a step: a screenshot region, state lines, the thought or a tool parameter. */
export const FINDING: AnnotationDefinition = {
  name: "finding",
  level: "step",
  kind: "finding",
  description: "A concrete place in a step that stands out. The location is in the annotation metadata.",
  optimization: "NONE",
  values: [
    { label: "element_missed", score: null },
    { label: "unnecessary_step", score: null },
    { label: "unclear_context", score: null },
    { label: "wrong_action", score: null },
    { label: "wrong_assumption", score: null },
    { label: "other", score: null },
  ],
};

/**
 * Archived runs are kept and listed under "Archive". Un-archiving overwrites the
 * label with "active", so the state is always the run's single row.
 */
export const RUN_ARCHIVED: AnnotationDefinition = {
  name: "run_archived",
  level: "run",
  kind: "flag",
  description: "Keeps the run in the archive.",
  optimization: "NONE",
  values: [
    { label: "archived", score: 1 },
    { label: "active", score: 0 },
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
