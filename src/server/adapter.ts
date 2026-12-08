import type { FindingInput } from "../shared/findings";
import type { RunSummary } from "../shared/summary";
import type { AnnotationInput, ProjectSummary, Run, RunAnnotations, Step } from "../shared/types";

/**
 * The only thing the HTTP API talks to. Phoenix is the first implementation;
 * keeping the frontend behind this seam lets us swap it for Laminar or an own
 * backend later without touching the UI.
 */
export interface TraceAdapter {
  listProjects(): Promise<ProjectSummary[]>;
  /** Most recent runs (root spans) first. */
  listRuns(project: string, options: { limit: number }): Promise<Run[]>;
  /**
   * Runs with outcome, step segments and review state, for the run overview.
   * `archived`: only archived runs, of any age (`since` is ignored).
   */
  listRunSummaries(project: string, options: { limit: number; since?: string; archived?: boolean }): Promise<RunSummary[]>;
  getRun(project: string, traceId: string): Promise<Run | null>;
  getSteps(project: string, traceId: string): Promise<Step[]>;
  getAnnotations(project: string, traceId: string, stepSpanIds: string[]): Promise<RunAnnotations>;
  annotateStep(spanId: string, input: AnnotationInput): Promise<void>;
  annotateRun(traceId: string, input: AnnotationInput): Promise<void>;
  setArchived(traceId: string, archived: boolean): Promise<void>;
  /** Adds a marking to a step; returns its identifier. */
  createFinding(spanId: string, input: FindingInput): Promise<string>;
  deleteFinding(project: string, identifier: string): Promise<void>;
  /** Registers the fixed annotation names with the backend, if it supports that. */
  ensureAnnotationConfigs(): Promise<void>;
  /** Throws when the backend cannot be reached. */
  health(): Promise<BackendHealth>;
}

export interface BackendHealth {
  backend: string;
  version: string | null;
}

export class NotFoundError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "NotFoundError";
  }
}
