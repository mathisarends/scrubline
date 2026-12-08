import { createContext, useContext } from "react";
import type { Finding, FindingLocation } from "../../shared/findings";

/** A marking the reviewer started but has not saved yet. */
export interface Draft {
  stepIndex: number;
  spanId: string;
  location: FindingLocation;
  /** Viewport position where the form opens. */
  anchor: { x: number; y: number };
}

export interface MarkingState {
  /** Marking mode: clicks and drags in the context create markings. */
  active: boolean;
  /** Finding highlighted from the list (hover). */
  hot: string | null;
  draft: Draft | null;
  /** Markings per step number. */
  byStep: Map<number, Finding[]>;
  start(draft: Draft): void;
  /** Jump to a finding: select its step and scroll it into view. */
  reveal(finding: Finding): void;
}

export const MarkingContext = createContext<MarkingState>({
  active: false,
  hot: null,
  draft: null,
  byStep: new Map(),
  start: () => {},
  reveal: () => {},
});

export const useMarking = () => useContext(MarkingContext);

/** A finding or the draft, as rendered in the context: the draft has no number yet. */
export interface Highlight {
  id: string;
  number: number | null;
  location: FindingLocation;
}

export function highlightsFor(state: MarkingState, stepIndex: number): Highlight[] {
  const rows: Highlight[] = (state.byStep.get(stepIndex) ?? []).map((f) => ({ id: f.id, number: f.number, location: f.location }));
  if (state.draft && state.draft.stepIndex === stepIndex) rows.push({ id: "draft", number: null, location: state.draft.location });
  return rows;
}

export function MarkNumber({ highlight, small = false }: { highlight: Highlight; small?: boolean }) {
  return (
    <span className={`mark-num${small ? " mark-num--sm" : ""}`} aria-label={highlight.number ? `Markierung ${highlight.number}` : "Neue Markierung"}>
      {highlight.number ?? "+"}
    </span>
  );
}

export function highlightClass(state: MarkingState, highlight: Highlight): string {
  return `is-marked${state.hot === highlight.id ? " is-hot" : ""}${highlight.number === null ? " is-draft" : ""}`;
}
