import { randomUUID } from "node:crypto";
import { ANNOTATION_DEFINITIONS, ARCHIVE_IDENTIFIER, FINDING, RUN_ARCHIVED, STEP_PLAUSIBILITY } from "../../shared/annotations";
import type { FindingInput } from "../../shared/findings";
import { digestSteps, summarizeRun, type RunDigest, type RunSummary } from "../../shared/summary";
import type { Annotation, AnnotationInput, AnnotatorKind, ProjectSummary, Run, RunAnnotations, SpanStatus, Step } from "../../shared/types";
import type { BackendHealth, TraceAdapter } from "../adapter";
import { buildRun, buildSteps, type SpanRecord } from "../openinference/steps";
import {
  PhoenixError,
  type PhoenixAnnotation,
  type PhoenixAnnotationConfig,
  type PhoenixClient,
  type PhoenixProject,
  type PhoenixSpan,
} from "./client";

export interface PhoenixAdapterOptions {
  /**
   * Spans reach Phoenix asynchronously, so annotating right after a run can
   * hit "span does not exist". These are the waits between retries (~3.5 s in total).
   */
  annotationRetryDelaysMs?: number[];
}

const SPAN_PAGE_SIZE = 1000;
const ANNOTATION_ID_CHUNK = 50;
/** Traces whose spans are fetched in one request when building the run overview. */
const TRACE_CHUNK = 10;
/** Step digests kept in memory; a finished run's spans no longer change. */
const DIGEST_CACHE_SIZE = 2000;
/** Step annotations the run overview needs. */
const SUMMARY_STEP_ANNOTATIONS = [FINDING.name, STEP_PLAUSIBILITY.name];

function toStatus(code: string): SpanStatus {
  return code === "OK" || code === "ERROR" ? code : "UNSET";
}

export function toSpanRecord(span: PhoenixSpan): SpanRecord {
  return {
    traceId: span.context.trace_id,
    spanId: span.context.span_id,
    parentId: span.parent_id,
    name: span.name,
    kind: span.span_kind,
    startTime: span.start_time,
    endTime: span.end_time,
    status: toStatus(span.status_code),
    ...(span.status_message ? { statusMessage: span.status_message } : {}),
    attributes: span.attributes ?? {},
  };
}

function toAnnotation(row: PhoenixAnnotation, targetId: string): Annotation {
  return {
    id: row.id,
    name: row.name,
    annotatorKind: row.annotator_kind as AnnotatorKind,
    label: row.result?.label ?? null,
    score: row.result?.score ?? null,
    explanation: row.result?.explanation ?? null,
    identifier: row.identifier,
    metadata: row.metadata ?? {},
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    targetId,
  };
}

/** Phoenix ids are base64 GraphQL ids ("SpanAnnotation:42"); the number gives the insertion order. */
function rowNumber(id: string): number {
  try {
    const n = Number(Buffer.from(id, "base64").toString("utf8").split(":").pop());
    return Number.isFinite(n) ? n : 0;
  } catch {
    return 0;
  }
}

/**
 * Oldest first. created_at only has second precision, so markings saved in
 * the same second are ordered by row id.
 */
function byCreation(rows: PhoenixAnnotation[]): PhoenixAnnotation[] {
  return [...rows].sort((a, b) => a.created_at.localeCompare(b.created_at) || rowNumber(a.id) - rowNumber(b.id));
}

function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export class PhoenixAdapter implements TraceAdapter {
  private readonly retryDelays: number[];
  private readonly digests = new Map<string, RunDigest>();

  constructor(
    private readonly client: PhoenixClient,
    options: PhoenixAdapterOptions = {},
  ) {
    this.retryDelays = options.annotationRetryDelaysMs ?? [500, 1000, 2000];
  }

  private spansPath(project: string): string {
    return `/v1/projects/${encodeURIComponent(project)}/spans`;
  }

  async listProjects(): Promise<ProjectSummary[]> {
    const projects = await this.client.paginate<PhoenixProject>("/v1/projects", { limit: 100 });
    return projects.map((p) => ({ id: p.id, name: p.name }));
  }

  async listRuns(project: string, { limit }: { limit: number }): Promise<Run[]> {
    const page = await this.client.get<{ data: PhoenixSpan[] }>(this.spansPath(project), {
      parent_id: "null",
      sort: "start_time",
      order: "desc",
      limit,
    });
    return page.data.map((span) => buildRun(project, toSpanRecord(span)));
  }

  async listRunSummaries(project: string, { limit, since, archived }: { limit: number; since?: string; archived?: boolean }): Promise<RunSummary[]> {
    const roots = archived
      ? await this.archivedRoots(project, limit)
      : (
          await this.client.get<{ data: PhoenixSpan[] }>(this.spansPath(project), {
            parent_id: "null",
            sort: "start_time",
            order: "desc",
            limit,
            start_time: since,
          })
        ).data;
    const runs = roots.map((span) => buildRun(project, toSpanRecord(span)));
    const digests = await this.digestsFor(project, runs.map((r) => r.traceId));

    const stepToTrace = new Map<string, string>();
    for (const run of runs) for (const step of digests.get(run.traceId)!.steps) stepToTrace.set(step.spanId, run.traceId);
    const base = `/v1/projects/${encodeURIComponent(project)}`;
    const [stepRows, runRows] = await Promise.all([
      this.annotationsByIds(`${base}/span_annotations`, "span_ids", [...stepToTrace.keys()], SUMMARY_STEP_ANNOTATIONS),
      this.annotationsByIds(`${base}/trace_annotations`, "trace_ids", runs.map((r) => r.traceId)),
    ]);

    const byTrace = new Map<string, RunAnnotations>(runs.map((r) => [r.traceId, { run: [], steps: {} }]));
    for (const row of runRows) {
      if (row.trace_id) byTrace.get(row.trace_id)?.run.push(toAnnotation(row, row.trace_id));
    }
    for (const row of stepRows) {
      const traceId = row.span_id ? stepToTrace.get(row.span_id) : undefined;
      if (!traceId) continue;
      (byTrace.get(traceId)!.steps[row.span_id!] ??= []).push(toAnnotation(row, row.span_id!));
    }
    return runs.map((run) => summarizeRun(run, digests.get(run.traceId)!, byTrace.get(run.traceId)!));
  }

  /** Root spans of the archived runs, newest first. */
  private async archivedRoots(project: string, limit: number): Promise<PhoenixSpan[]> {
    const rows = await this.client.paginate<PhoenixAnnotation>(`/v1/projects/${encodeURIComponent(project)}/trace_annotations`, {
      identifier: [ARCHIVE_IDENTIFIER],
      include_annotation_names: [RUN_ARCHIVED.name],
      limit: 1000,
    });
    const state = new Map<string, string | null | undefined>();
    for (const row of byCreation(rows)) if (row.trace_id) state.set(row.trace_id, row.result?.label);
    const ids = [...state].filter(([, label]) => label === "archived").map(([id]) => id);
    const pages = await Promise.all(
      chunk(ids, ANNOTATION_ID_CHUNK).map((part) =>
        this.client.get<{ data: PhoenixSpan[] }>(this.spansPath(project), { trace_id: part, parent_id: "null", limit: part.length }),
      ),
    );
    return pages
      .flatMap((p) => p.data)
      .sort((a, b) => b.start_time.localeCompare(a.start_time))
      .slice(0, limit);
  }

  /** Step digests per trace: cached ones, the rest built from the traces' spans. */
  private async digestsFor(project: string, traceIds: string[]): Promise<Map<string, RunDigest>> {
    const missing = traceIds.filter((id) => !this.digests.has(id));
    for (const ids of chunk(missing, TRACE_CHUNK)) {
      const spans = await this.client.paginate<PhoenixSpan>(this.spansPath(project), {
        trace_id: ids,
        sort: "start_time",
        order: "asc",
        limit: SPAN_PAGE_SIZE,
      }, 50_000);
      const byTrace = new Map<string, SpanRecord[]>(ids.map((id) => [id, []]));
      for (const span of spans) byTrace.get(span.context.trace_id)?.push(toSpanRecord(span));
      // A trace without spans yet is not cached: its spans may still be on their way.
      for (const [id, records] of byTrace) if (records.length) this.remember(id, digestSteps(buildSteps(records)));
    }
    return new Map(traceIds.map((id) => [id, this.digests.get(id) ?? digestSteps([])]));
  }

  private remember(traceId: string, digest: RunDigest) {
    this.digests.delete(traceId);
    this.digests.set(traceId, digest);
    while (this.digests.size > DIGEST_CACHE_SIZE) this.digests.delete(this.digests.keys().next().value!);
  }

  private async annotationsByIds(path: string, key: "span_ids" | "trace_ids", ids: string[], names?: string[]): Promise<PhoenixAnnotation[]> {
    const pages = await Promise.all(
      chunk(ids, ANNOTATION_ID_CHUNK).map((part) =>
        this.client.paginate<PhoenixAnnotation>(path, { [key]: part, include_annotation_names: names, limit: 1000 }),
      ),
    );
    return byCreation(pages.flat());
  }

  async getRun(project: string, traceId: string): Promise<Run | null> {
    const page = await this.client.get<{ data: PhoenixSpan[] }>(this.spansPath(project), {
      trace_id: [traceId],
      parent_id: "null",
      limit: 1,
    });
    const root = page.data[0];
    return root ? buildRun(project, toSpanRecord(root)) : null;
  }

  async getSteps(project: string, traceId: string): Promise<Step[]> {
    // All spans of the trace, not only LLM spans: tool spans become actions and
    // intermediate spans are needed to tell which step a tool belongs to.
    const spans = await this.client.paginate<PhoenixSpan>(this.spansPath(project), {
      trace_id: [traceId],
      sort: "start_time",
      order: "asc",
      limit: SPAN_PAGE_SIZE,
    });
    return buildSteps(spans.map(toSpanRecord));
  }

  async getAnnotations(project: string, traceId: string, stepSpanIds: string[]): Promise<RunAnnotations> {
    const base = `/v1/projects/${encodeURIComponent(project)}`;
    const [stepRows, runRows] = await Promise.all([
      this.annotationsByIds(`${base}/span_annotations`, "span_ids", stepSpanIds),
      this.annotationsByIds(`${base}/trace_annotations`, "trace_ids", [traceId]),
    ]);

    const steps: Record<string, Annotation[]> = {};
    for (const row of stepRows) {
      if (!row.span_id) continue;
      (steps[row.span_id] ??= []).push(toAnnotation(row, row.span_id));
    }
    return {
      run: runRows.filter((r) => r.trace_id).map((r) => toAnnotation(r, r.trace_id!)),
      steps,
    };
  }

  async annotateStep(spanId: string, input: AnnotationInput): Promise<void> {
    await this.postWithRetry("/v1/span_annotations", { span_id: spanId, ...this.annotationBody(input) });
  }

  async annotateRun(traceId: string, input: AnnotationInput): Promise<void> {
    await this.postWithRetry("/v1/trace_annotations", { trace_id: traceId, ...this.annotationBody(input) });
  }

  async setArchived(traceId: string, archived: boolean): Promise<void> {
    const value = RUN_ARCHIVED.values.find((v) => v.label === (archived ? "archived" : "active"))!;
    await this.postWithRetry("/v1/trace_annotations", {
      trace_id: traceId,
      name: RUN_ARCHIVED.name,
      annotator_kind: "HUMAN",
      identifier: ARCHIVE_IDENTIFIER,
      result: { label: value.label, score: value.score, explanation: null },
    });
  }

  async createFinding(spanId: string, input: FindingInput): Promise<string> {
    // Phoenix keeps one annotation per (name, span, identifier): a fresh
    // identifier per marking allows any number of markings on one step.
    const identifier = randomUUID();
    await this.postWithRetry("/v1/span_annotations", {
      span_id: spanId,
      name: FINDING.name,
      annotator_kind: "HUMAN",
      identifier,
      result: { label: input.category, score: null, explanation: input.explanation },
      metadata: { location: input.location },
    });
    return identifier;
  }

  async deleteFinding(project: string, identifier: string): Promise<void> {
    await this.client.request("DELETE", `/v1/projects/${encodeURIComponent(project)}/span_annotations`, {
      query: { name: FINDING.name, identifier, delete_all: true },
    });
  }

  async ensureAnnotationConfigs(): Promise<void> {
    const existing = await this.client.paginate<PhoenixAnnotationConfig>("/v1/annotation_configs", { limit: 100 });
    const names = new Set(existing.map((c) => c.name));
    for (const def of ANNOTATION_DEFINITIONS) {
      if (names.has(def.name)) continue;
      await this.client.post("/v1/annotation_configs", {
        name: def.name,
        type: "CATEGORICAL",
        description: def.description,
        optimization_direction: def.optimization,
        values: def.values.map(({ label, score }) => ({ label, score })),
      });
    }
  }

  async health(): Promise<BackendHealth> {
    return { backend: "Phoenix", version: await this.client.version() };
  }

  private annotationBody(input: AnnotationInput) {
    return {
      name: input.name,
      annotator_kind: "HUMAN",
      // One human verdict per name and target; a later save overwrites it.
      identifier: "",
      result: { label: input.label, score: input.score, explanation: input.explanation },
    };
  }

  private async postWithRetry(path: string, row: Record<string, unknown>): Promise<void> {
    for (let attempt = 0; ; attempt++) {
      try {
        await this.client.post(path, { data: [row] }, { sync: true });
        return;
      } catch (error) {
        const retriable = error instanceof PhoenixError && error.status === 404;
        if (!retriable || attempt >= this.retryDelays.length) throw error;
        await sleep(this.retryDelays[attempt]!);
      }
    }
  }
}
