import { describe, expect, it } from "vitest";
import type { AnnotationInput } from "../shared/types";
import type { TraceAdapter } from "./adapter";
import { createApp } from "./app";
import { DefaultMediaResolver } from "./media";

function setup() {
  const saved: { spanId: string; input: AnnotationInput }[] = [];
  const archive: { traceId: string; archived: boolean }[] = [];
  const adapter: TraceAdapter = {
    listProjects: async () => [],
    listRuns: async () => [],
    listRunSummaries: async () => [],
    getRun: async () => null,
    getSteps: async () => [],
    getAnnotations: async () => ({ run: [], steps: {} }),
    annotateStep: async (spanId, input) => {
      saved.push({ spanId, input });
    },
    annotateRun: async () => {},
    setArchived: async (traceId, archived) => {
      archive.push({ traceId, archived });
    },
    createFinding: async () => "f1",
    deleteFinding: async () => {},
    ensureAnnotationConfigs: async () => {},
    health: async () => ({ backend: "Fake", version: "1.0" }),
  };
  const app = createApp({ adapter, media: new DefaultMediaResolver(undefined), defaultProject: "demo" });
  const put = (path: string, body: unknown) =>
    app.request(path, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  return { app, put, saved, archive };
}

describe("annotation API", () => {
  it("fills in the score that belongs to the chosen label", async () => {
    const { put, saved } = setup();

    const response = await put("/api/steps/s1/annotations/step_plausibility", { label: "questionable", explanation: "hm" });

    expect(response.status).toBe(200);
    expect(saved).toEqual([
      { spanId: "s1", input: { name: "step_plausibility", label: "questionable", score: 0.5, explanation: "hm" } },
    ]);
  });

  it("rejects labels, names and scores outside the fixed definitions", async () => {
    const { put, saved } = setup();

    expect((await put("/api/steps/s1/annotations/step_plausibility", { label: "great" })).status).toBe(400);
    expect((await put("/api/steps/s1/annotations/run_task_completed", { label: "yes" })).status).toBe(400);
    expect((await put("/api/steps/s1/annotations/step_plausibility", { score: 2 })).status).toBe(400);
    expect((await put("/api/steps/s1/annotations/step_plausibility", {})).status).toBe(400);
    expect(saved).toEqual([]);
  });

  it("returns 404 for unknown runs", async () => {
    const { app } = setup();

    expect((await app.request("/api/projects/demo/runs/nope")).status).toBe(404);
  });
});

describe("media API", () => {
  it("redirects http URLs unchanged and refuses bucket URLs without credentials", async () => {
    const { app } = setup();

    const direct = await app.request(`/api/media?url=${encodeURIComponent("https://cdn.example/a.png")}`);
    const bucket = await app.request(`/api/media?url=${encodeURIComponent("s3://bucket/a.png")}`);

    expect(direct.status).toBe(302);
    expect(direct.headers.get("location")).toBe("https://cdn.example/a.png");
    expect(bucket.status).toBe(501);
  });
});

describe("run summaries and health", () => {
  it("rejects a since that is not a date", async () => {
    const { app } = setup();

    expect((await app.request("/api/projects/demo/run-summaries?since=gestern")).status).toBe(400);
    expect((await app.request("/api/projects/demo/run-summaries?since=2026-12-01T00:00:00Z")).status).toBe(200);
  });

  it("reports the backend connection without failing the request", async () => {
    const { app } = setup();

    expect(await (await app.request("/api/health")).json()).toEqual({ ok: true, backend: "Fake", version: "1.0" });
  });
});

describe("archive API", () => {
  it("archives and restores runs and rejects anything but a boolean", async () => {
    const { put, archive } = setup();

    expect((await put("/api/runs/t1/archive", { archived: true })).status).toBe(200);
    expect((await put("/api/runs/t1/archive", { archived: false })).status).toBe(200);
    expect((await put("/api/runs/t1/archive", { archived: "yes" })).status).toBe(400);
    expect(archive).toEqual([
      { traceId: "t1", archived: true },
      { traceId: "t1", archived: false },
    ]);
  });
});
