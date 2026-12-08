import { MutationObserver, type QueryObserverOptions } from "@tanstack/query-core";
import { ARCHIVE_IDENTIFIER, FINDING, RUN_ARCHIVED, type AnnotationDefinition } from "../shared/annotations";
import type { FindingInput } from "../shared/findings";
import type { RunSummary } from "../shared/summary";
import type { Annotation, AnnotationInput, ProjectSummary, Run, RunAnnotations, Step } from "../shared/types";
import { queryClient } from "./queries";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, init);
  const body = response.status === 204 ? {} : await response.json().catch(() => ({}));
  if (!response.ok) throw new ApiError(response.status, (body as { error?: string }).error ?? response.statusText);
  return body as T;
}

const json = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { "content-type": "application/json" },
  body: JSON.stringify(body),
});

const enc = encodeURIComponent;

export interface Health {
  ok: boolean;
  backend?: string;
  version?: string | null;
  error?: string;
}

export function configQuery() {
  return {
    queryKey: ["config"],
    queryFn: () => request<{ defaultProject: string; annotations: AnnotationDefinition[] }>("/api/config"),
    staleTime: Infinity,
  };
}

export function healthQuery() {
  return {
    queryKey: ["health"],
    queryFn: () => request<Health>("/api/health"),
    refetchInterval: 30_000,
  };
}

export function projectsQuery() {
  return { queryKey: ["projects"], queryFn: () => request<ProjectSummary[]>("/api/projects"), staleTime: 60_000 };
}

/** Root spans only: cheap, used for previous/next run navigation. */
export function runsQuery(project: string) {
  return {
    queryKey: ["runs", project],
    queryFn: () => request<Run[]>(`/api/projects/${enc(project)}/runs?limit=500`),
    staleTime: 30_000,
  };
}

/** Runs started since `since`, or with `archived` only the archived runs, of any age. */
export function runSummariesQuery(project: string, { since, archived }: { since: string | null; archived: boolean }): QueryObserverOptions<RunSummary[]> {
  const query = archived ? "&archived=1" : since ? `&since=${enc(since)}` : "";
  return {
    queryKey: ["run-summaries", project, archived ? "archived" : since],
    queryFn: () => request<RunSummary[]>(`/api/projects/${enc(project)}/run-summaries?limit=500${query}`),
    placeholderData: (previous) => previous,
  };
}

export function runQuery(project: string, traceId: string) {
  return {
    queryKey: ["run", project, traceId],
    queryFn: () => request<Run>(`/api/projects/${enc(project)}/runs/${enc(traceId)}`),
  };
}

export function stepsQuery(project: string, traceId: string) {
  return {
    queryKey: ["steps", project, traceId],
    queryFn: () => request<Step[]>(`/api/projects/${enc(project)}/runs/${enc(traceId)}/steps`),
    // Finished runs do not change; annotations are fetched separately.
    staleTime: 5 * 60_000,
  };
}

const annotationsKey = (project: string, traceId: string) => ["annotations", project, traceId];

export function annotationsQuery(project: string, traceId: string, steps: Step[] | undefined) {
  const spanIds = steps?.map((s) => s.spanId) ?? [];
  return {
    queryKey: annotationsKey(project, traceId),
    queryFn: () =>
      request<RunAnnotations>(`/api/projects/${enc(project)}/runs/${enc(traceId)}/annotations?spanIds=${spanIds.map(enc).join(",")}`),
    enabled: steps !== undefined,
  };
}

function pending(input: Pick<Annotation, "name" | "label" | "score" | "explanation" | "identifier" | "metadata">, targetId: string): Annotation {
  const now = new Date().toISOString();
  return { id: `pending-${Math.random().toString(36).slice(2)}`, annotatorKind: "HUMAN", createdAt: now, updatedAt: now, targetId, ...input };
}

/** Runs an optimistic change on the cached annotations and rolls it back on error. */
function optimistic(key: unknown[], change: (current: RunAnnotations) => RunAnnotations) {
  return async () => {
    await queryClient.cancelQueries({ queryKey: key });
    const previous = queryClient.getQueryData<RunAnnotations>(key);
    if (previous) queryClient.setQueryData<RunAnnotations>(key, change(previous));
    return { previous };
  };
}

function annotationMutation<V>(project: string, traceId: string, send: (vars: V) => Promise<unknown>, change: (current: RunAnnotations, vars: V) => RunAnnotations) {
  const key = annotationsKey(project, traceId);
  return new MutationObserver(queryClient, {
    mutationFn: send,
    onMutate: (vars: V) => optimistic(key, (current) => change(current, vars))(),
    onError: (_error, _vars, context) => {
      if (context?.previous) queryClient.setQueryData(key, context.previous);
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: key });
      void queryClient.invalidateQueries({ queryKey: ["run-summaries", project] });
    },
  });
}

const ratingBody = (input: AnnotationInput) => ({ label: input.label, score: input.score, explanation: input.explanation });

export function annotateStepMutation(project: string, traceId: string) {
  return annotationMutation(
    project,
    traceId,
    ({ spanId, input }: { spanId: string; input: AnnotationInput }) =>
      request(`/api/steps/${enc(spanId)}/annotations/${enc(input.name)}`, json("PUT", ratingBody(input))),
    (current, { spanId, input }) => {
      const others = (current.steps[spanId] ?? []).filter((a) => !(a.name === input.name && a.annotatorKind === "HUMAN"));
      return { ...current, steps: { ...current.steps, [spanId]: [...others, pending({ ...input, identifier: "", metadata: {} }, spanId)] } };
    },
  );
}

export function annotateRunMutation(project: string, traceId: string) {
  return annotationMutation(
    project,
    traceId,
    (input: AnnotationInput) => request(`/api/runs/${enc(traceId)}/annotations/${enc(input.name)}`, json("PUT", ratingBody(input))),
    (current, input) => {
      const others = current.run.filter((a) => !(a.name === input.name && a.annotatorKind === "HUMAN"));
      return { ...current, run: [...others, pending({ ...input, identifier: "", metadata: {} }, traceId)] };
    },
  );
}

export function createFindingMutation(project: string, traceId: string) {
  return annotationMutation(
    project,
    traceId,
    ({ spanId, input }: { spanId: string; input: FindingInput }) => request<{ id: string }>(`/api/steps/${enc(spanId)}/findings`, json("POST", input)),
    (current, { spanId, input }) => {
      const row = pending(
        { name: FINDING.name, label: input.category, score: null, explanation: input.explanation, identifier: `pending-${Date.now()}`, metadata: { location: input.location } },
        spanId,
      );
      return { ...current, steps: { ...current.steps, [spanId]: [...(current.steps[spanId] ?? []), row] } };
    },
  );
}

export function deleteFindingMutation(project: string, traceId: string) {
  return annotationMutation(
    project,
    traceId,
    (identifier: string) => request(`/api/projects/${enc(project)}/findings/${enc(identifier)}`, { method: "DELETE" }),
    (current, identifier) => ({
      ...current,
      steps: Object.fromEntries(
        Object.entries(current.steps).map(([spanId, rows]) => [spanId, rows.filter((a) => !(a.name === FINDING.name && (a.identifier || a.id) === identifier))]),
      ),
    }),
  );
}

/**
 * Archives or restores a run. Updates every cached run list of the project and
 * the run's annotations right away, and rolls both back if saving fails.
 */
export function archiveRunMutation(project: string) {
  const listKey = ["run-summaries", project];
  return new MutationObserver(queryClient, {
    mutationFn: ({ traceId, archived }: { traceId: string; archived: boolean }) =>
      request(`/api/runs/${enc(traceId)}/archive`, json("PUT", { archived })),
    onMutate: async ({ traceId, archived }) => {
      const runKey = annotationsKey(project, traceId);
      await Promise.all([queryClient.cancelQueries({ queryKey: listKey }), queryClient.cancelQueries({ queryKey: runKey })]);
      const lists = queryClient.getQueriesData<RunSummary[]>({ queryKey: listKey });
      const annotations = queryClient.getQueryData<RunAnnotations>(runKey);

      queryClient.setQueriesData<RunSummary[]>({ queryKey: listKey }, (rows) => rows?.map((s) => (s.run.traceId === traceId ? { ...s, archived } : s)));
      if (annotations) {
        const value = RUN_ARCHIVED.values.find((v) => v.label === (archived ? "archived" : "active"))!;
        const row = pending({ name: RUN_ARCHIVED.name, label: value.label, score: value.score ?? null, explanation: null, identifier: ARCHIVE_IDENTIFIER, metadata: {} }, traceId);
        queryClient.setQueryData<RunAnnotations>(runKey, { ...annotations, run: [...annotations.run.filter((a) => a.name !== RUN_ARCHIVED.name), row] });
      }
      return { lists, annotations, runKey };
    },
    onError: (_error, _vars, context) => {
      for (const [key, data] of context?.lists ?? []) queryClient.setQueryData(key, data);
      if (context?.annotations) queryClient.setQueryData(context.runKey, context.annotations);
    },
    onSettled: (_data, _error, { traceId }) => {
      void queryClient.invalidateQueries({ queryKey: listKey });
      void queryClient.invalidateQueries({ queryKey: annotationsKey(project, traceId) });
    },
  });
}

/** Browser-loadable URL for a media URL stored in a span (bucket URLs are signed by the server). */
export function mediaSrc(url: string): string {
  return /^(https?:|data:|\/)/i.test(url) ? url : `/api/media?url=${enc(url)}`;
}
