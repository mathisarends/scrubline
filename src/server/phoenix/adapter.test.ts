import { describe, expect, it } from "vitest";
import { PhoenixAdapter } from "./adapter";
import { PhoenixClient } from "./client";

interface Call {
  method: string;
  url: URL;
  body: unknown;
  auth: string | null;
}

function fakePhoenix(respond: (call: Call) => { status?: number; body: unknown }) {
  const calls: Call[] = [];
  const fetchImpl = (async (input: URL | string, init?: RequestInit) => {
    const headers = new Headers(init?.headers);
    const call: Call = {
      method: init?.method ?? "GET",
      url: new URL(String(input)),
      body: init?.body ? JSON.parse(String(init.body)) : undefined,
      auth: headers.get("authorization"),
    };
    calls.push(call);
    const { status = 200, body } = respond(call);
    return new Response(typeof body === "string" ? body : JSON.stringify(body), { status });
  }) as typeof fetch;
  const client = new PhoenixClient({ baseUrl: "http://phoenix:6006/", apiKey: "secret", fetch: fetchImpl });
  return { calls, adapter: new PhoenixAdapter(client, { annotationRetryDelaysMs: [1, 1] }) };
}

describe("PhoenixAdapter", () => {
  it("fetches all spans of a trace in start order, following the cursor", async () => {
    const { calls, adapter } = fakePhoenix((call) =>
      call.url.searchParams.get("cursor")
        ? { body: { data: [], next_cursor: null } }
        : { body: { data: [], next_cursor: "page2" } },
    );

    await adapter.getSteps("my project", "abc");

    expect(calls).toHaveLength(2);
    expect(calls[0]!.url.pathname).toBe("/v1/projects/my%20project/spans");
    expect(calls[0]!.url.searchParams.getAll("trace_id")).toEqual(["abc"]);
    expect(calls[0]!.url.searchParams.get("sort")).toBe("start_time");
    expect(calls[0]!.url.searchParams.get("order")).toBe("asc");
    expect(calls[1]!.url.searchParams.get("cursor")).toBe("page2");
    expect(calls[0]!.auth).toBe("Bearer secret");
  });

  it("asks for the root span when loading a run", async () => {
    const { calls, adapter } = fakePhoenix(() => ({ body: { data: [], next_cursor: null } }));

    const run = await adapter.getRun("p", "abc");

    expect(run).toBeNull();
    expect(calls[0]!.url.searchParams.get("parent_id")).toBe("null");
  });

  it("retries a step annotation while the span has not been ingested yet", async () => {
    let attempts = 0;
    const { calls, adapter } = fakePhoenix(() =>
      ++attempts < 3 ? { status: 404, body: "Spans with IDs s1 do not exist." } : { body: { data: [{ id: "a1" }] } },
    );

    await adapter.annotateStep("s1", { name: "step_plausibility", label: "plausible", score: 1, explanation: null });

    expect(calls).toHaveLength(3);
    expect(calls[2]!.url.searchParams.get("sync")).toBe("true");
    expect(calls[2]!.body).toEqual({
      data: [
        {
          span_id: "s1",
          name: "step_plausibility",
          annotator_kind: "HUMAN",
          identifier: "",
          result: { label: "plausible", score: 1, explanation: null },
        },
      ],
    });
  });

  it("gives up after the last retry", async () => {
    const { calls, adapter } = fakePhoenix(() => ({ status: 404, body: "missing" }));

    await expect(adapter.annotateRun("t1", { name: "run_task_completed", label: "yes", score: 1, explanation: null })).rejects.toThrow(
      "Phoenix 404",
    );
    expect(calls).toHaveLength(3);
  });

  it("does not retry other errors", async () => {
    const { calls, adapter } = fakePhoenix(() => ({ status: 422, body: "invalid" }));

    await expect(adapter.annotateStep("s1", { name: "x", label: null, score: 0.5, explanation: null })).rejects.toThrow("Phoenix 422");
    expect(calls).toHaveLength(1);
  });

  it("groups span annotations by span and returns trace annotations for the run", async () => {
    const row = (extra: object) => ({
      id: "id",
      created_at: "",
      updated_at: "2026-12-07T10:00:00Z",
      source: "API",
      user_id: null,
      name: "step_plausibility",
      annotator_kind: "HUMAN",
      result: { label: "plausible", score: 1, explanation: "ok" },
      metadata: {},
      identifier: "",
      ...extra,
    });
    const { calls, adapter } = fakePhoenix((call) =>
      call.url.pathname.endsWith("/span_annotations")
        ? { body: { data: [row({ span_id: "s1" })], next_cursor: null } }
        : { body: { data: [row({ trace_id: "t1", name: "run_task_completed" })], next_cursor: null } },
    );

    const result = await adapter.getAnnotations("p", "t1", ["s1", "s2"]);

    expect(calls.find((c) => c.url.pathname.endsWith("/span_annotations"))!.url.searchParams.getAll("span_ids")).toEqual(["s1", "s2"]);
    expect(result.steps.s1).toMatchObject([{ label: "plausible", score: 1, explanation: "ok", targetId: "s1" }]);
    expect(result.run).toMatchObject([{ name: "run_task_completed", targetId: "t1" }]);
  });

  it("orders annotations saved in the same second by their row id", async () => {
    const row = (n: number) => ({
      id: Buffer.from(`SpanAnnotation:${n}`).toString("base64"),
      created_at: "2026-12-07T10:00:00+00:00",
      updated_at: "2026-12-07T10:00:00+00:00",
      source: "API",
      user_id: null,
      name: "finding",
      annotator_kind: "HUMAN",
      result: { label: "other", score: null, explanation: null },
      metadata: {},
      identifier: `f${n}`,
      span_id: "s1",
    });
    const { adapter } = fakePhoenix((call) =>
      call.url.pathname.endsWith("/span_annotations") ? { body: { data: [row(10), row(9)], next_cursor: null } } : { body: { data: [], next_cursor: null } },
    );

    const result = await adapter.getAnnotations("p", "t1", ["s1"]);

    expect(result.steps.s1!.map((a) => a.identifier)).toEqual(["f9", "f10"]);
  });

  it("builds run summaries and keeps the step digests of finished runs", async () => {
    const span = (id: string, parent: string | null, kind: string, start: number, end: number, attributes: Record<string, unknown> = {}) => ({
      id,
      name: kind.toLowerCase(),
      context: { trace_id: "t1", span_id: id },
      span_kind: kind,
      parent_id: parent,
      start_time: new Date(Date.UTC(2026, 11, 7, 10, 0, start)).toISOString(),
      end_time: new Date(Date.UTC(2026, 11, 7, 10, 0, end)).toISOString(),
      status_code: "OK",
      attributes,
    });
    const root = span("root", null, "AGENT", 0, 10, { metadata: JSON.stringify({ title: "Mondatlas merken" }) });
    const trace = [
      root,
      span("s1", "root", "LLM", 1, 3, { "llm.input_messages.0.message.role": "user", "llm.input_messages.0.message.content": "Aufgabe" }),
      span("a1", "s1", "TOOL", 3, 4, { "tool.name": "done", "input.value": JSON.stringify({ success: true }) }),
    ];
    const { calls, adapter } = fakePhoenix((call) => {
      const path = call.url.pathname;
      if (path.endsWith("/spans")) {
        const data = call.url.searchParams.get("parent_id") === "null" ? [root] : trace;
        return { body: { data, next_cursor: null } };
      }
      if (path.endsWith("/trace_annotations")) {
        return {
          body: {
            data: [{ id: "j", created_at: "", updated_at: "", source: "API", user_id: null, name: "task_success", annotator_kind: "LLM", result: { label: "pass", score: 0.8 }, metadata: {}, identifier: "", trace_id: "t1" }],
            next_cursor: null,
          },
        };
      }
      return { body: { data: [], next_cursor: null } };
    });

    const [summary] = await adapter.listRunSummaries("p", { limit: 10, since: "2026-12-01T00:00:00.000Z" });
    await adapter.listRunSummaries("p", { limit: 10 });

    expect(summary).toMatchObject({ title: "Mondatlas merken", outcome: "success", agentSuccess: true });
    expect(summary!.steps).toHaveLength(1);
    const spanCalls = calls.filter((c) => c.url.pathname.endsWith("/spans"));
    expect(spanCalls[0]!.url.searchParams.get("start_time")).toBe("2026-12-01T00:00:00.000Z");
    // Roots twice, the trace's spans only once.
    expect(spanCalls.filter((c) => c.url.searchParams.getAll("trace_id").includes("t1"))).toHaveLength(1);
    expect(calls.find((c) => c.url.pathname.endsWith("/span_annotations"))!.url.searchParams.getAll("include_annotation_names")).toEqual(["finding", "step_plausibility"]);
  });

  it("lists archived runs by their latest archive state", async () => {
    const mark = (n: number, trace: string, label: string) => ({
      id: Buffer.from(`TraceAnnotation:${n}`).toString("base64"),
      created_at: "2026-12-07T10:00:00+00:00",
      updated_at: "2026-12-07T10:00:00+00:00",
      source: "API",
      user_id: null,
      name: "run_archived",
      annotator_kind: "HUMAN",
      result: { label, score: label === "archived" ? 1 : 0, explanation: null },
      metadata: {},
      identifier: "scrubline-archive",
      trace_id: trace,
    });
    const root = (trace: string, minute: number) => ({
      id: `r-${trace}`,
      name: "agent",
      context: { trace_id: trace, span_id: `r-${trace}` },
      span_kind: "AGENT",
      parent_id: null,
      start_time: new Date(Date.UTC(2026, 10, 1, 10, minute)).toISOString(),
      end_time: new Date(Date.UTC(2026, 10, 1, 10, minute + 1)).toISOString(),
      status_code: "OK",
      attributes: {},
    });
    const { calls, adapter } = fakePhoenix((call) => {
      const path = call.url.pathname;
      const traces = call.url.searchParams.getAll("trace_id");
      if (path.endsWith("/trace_annotations") && call.url.searchParams.get("identifier")) {
        // t2 was archived, then restored; t3 archived after a restore.
        return { body: { data: [mark(1, "t1", "archived"), mark(4, "t2", "active"), mark(2, "t2", "archived"), mark(3, "t3", "active"), mark(5, "t3", "archived")], next_cursor: null } };
      }
      if (path.endsWith("/trace_annotations")) return { body: { data: [mark(1, "t1", "archived"), mark(5, "t3", "archived")], next_cursor: null } };
      if (path.endsWith("/spans") && call.url.searchParams.get("parent_id") === "null") {
        return { body: { data: traces.map((t) => root(t, t === "t1" ? 0 : 5)), next_cursor: null } };
      }
      return { body: { data: [], next_cursor: null } };
    });

    const runs = await adapter.listRunSummaries("p", { limit: 10, archived: true });

    expect(runs.map((r) => [r.run.traceId, r.archived])).toEqual([
      ["t3", true],
      ["t1", true],
    ]);
    const roots = calls.find((c) => c.url.pathname.endsWith("/spans"))!;
    expect(roots.url.searchParams.getAll("trace_id")).toEqual(["t1", "t3"]);
    expect(roots.url.searchParams.get("start_time")).toBeNull();
  });

  it("archives a run as a trace annotation with a fixed identifier", async () => {
    const { calls, adapter } = fakePhoenix(() => ({ body: { data: [{ id: "a1" }] } }));

    await adapter.setArchived("t1", false);

    expect(calls[0]!.url.pathname).toBe("/v1/trace_annotations");
    expect(calls[0]!.body).toEqual({
      data: [
        {
          trace_id: "t1",
          name: "run_archived",
          annotator_kind: "HUMAN",
          identifier: "scrubline-archive",
          result: { label: "active", score: 0, explanation: null },
        },
      ],
    });
  });

  it("reports the Phoenix version as health", async () => {
    const { adapter } = fakePhoenix(() => ({ body: "22.1.0\n" }));

    expect(await adapter.health()).toEqual({ backend: "Phoenix", version: "22.1.0" });
  });
});
