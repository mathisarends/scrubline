import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { ANNOTATION_DEFINITIONS, findDefinition, FINDING } from "../shared/annotations";
import { parseFindingLocation, type FindingInput } from "../shared/findings";
import type { AnnotationInput } from "../shared/types";
import { NotFoundError, type TraceAdapter } from "./adapter";
import { MediaError, type MediaResolver } from "./media";
import { PhoenixError } from "./phoenix/client";

export interface AppDeps {
  adapter: TraceAdapter;
  media: MediaResolver;
  defaultProject: string;
}

function parseAnnotationInput(name: string, level: "step" | "run", body: unknown): AnnotationInput {
  const def = findDefinition(name);
  if (!def || def.level !== level || def.kind !== "rating") {
    throw new HTTPException(400, { message: `Unknown ${level} annotation "${name}"` });
  }
  const b = (typeof body === "object" && body !== null ? body : {}) as Record<string, unknown>;
  const label = b.label ?? null;
  const explanation = b.explanation ?? null;
  if (label !== null && !def.values.some((v) => v.label === label)) {
    throw new HTTPException(400, { message: `Label must be one of ${def.values.map((v) => v.label).join(", ")}` });
  }
  if (explanation !== null && (typeof explanation !== "string" || explanation.length > 10_000)) {
    throw new HTTPException(400, { message: "explanation must be a string of at most 10000 characters" });
  }
  let score = b.score ?? null;
  if (score === null && label !== null) score = def.values.find((v) => v.label === label)!.score ?? null;
  if (score !== null && (typeof score !== "number" || score < 0 || score > 1)) {
    throw new HTTPException(400, { message: "score must be a number between 0 and 1" });
  }
  if (label === null && score === null && (explanation === null || explanation === "")) {
    throw new HTTPException(400, { message: "Provide a label, a score or an explanation" });
  }
  return { name, label: label as string | null, score: score as number | null, explanation: explanation as string | null };
}

function parseFindingInput(body: unknown): FindingInput {
  const b = (typeof body === "object" && body !== null ? body : {}) as Record<string, unknown>;
  if (typeof b.category !== "string" || !FINDING.values.some((v) => v.label === b.category)) {
    throw new HTTPException(400, { message: `category must be one of ${FINDING.values.map((v) => v.label).join(", ")}` });
  }
  const explanation = b.explanation ?? null;
  if (explanation !== null && (typeof explanation !== "string" || explanation.length > 10_000)) {
    throw new HTTPException(400, { message: "explanation must be a string of at most 10000 characters" });
  }
  const location = parseFindingLocation(b.location);
  if (!location) throw new HTTPException(400, { message: "location is missing or invalid" });
  return { category: b.category, explanation: explanation === "" ? null : (explanation as string | null), location };
}

export function createApp({ adapter, media, defaultProject }: AppDeps) {
  const app = new Hono();

  app.onError((error, c) => {
    if (error instanceof HTTPException) return c.json({ error: error.message }, error.status);
    if (error instanceof NotFoundError) return c.json({ error: error.message }, 404);
    if (error instanceof MediaError) return c.json({ error: error.message }, error.status);
    if (error instanceof PhoenixError) {
      console.error(error.message);
      return c.json({ error: error.message }, error.status === 404 ? 404 : 502);
    }
    console.error(error);
    return c.json({ error: "Internal server error" }, 500);
  });

  const api = new Hono();

  api.get("/config", (c) => c.json({ defaultProject, annotations: ANNOTATION_DEFINITIONS }));

  // Always 200: the UI shows the connection state rather than an error page.
  api.get("/health", async (c) => {
    try {
      return c.json({ ok: true, ...(await adapter.health()) });
    } catch (error) {
      return c.json({ ok: false, error: error instanceof Error ? error.message : String(error) });
    }
  });

  api.get("/projects", async (c) => c.json(await adapter.listProjects()));

  api.get("/projects/:project/runs", async (c) => {
    const limit = Math.min(Math.max(Number(c.req.query("limit") ?? 50) || 50, 1), 500);
    return c.json(await adapter.listRuns(c.req.param("project"), { limit }));
  });

  api.get("/projects/:project/run-summaries", async (c) => {
    const limit = Math.min(Math.max(Number(c.req.query("limit") ?? 100) || 100, 1), 500);
    const since = c.req.query("since");
    const archived = c.req.query("archived") === "1" || c.req.query("archived") === "true";
    if (since !== undefined && Number.isNaN(Date.parse(since))) throw new HTTPException(400, { message: "since must be an ISO date" });
    return c.json(
      await adapter.listRunSummaries(c.req.param("project"), { limit, ...(since && !archived ? { since: new Date(since).toISOString() } : {}), ...(archived ? { archived } : {}) }),
    );
  });

  api.get("/projects/:project/runs/:traceId", async (c) => {
    const run = await adapter.getRun(c.req.param("project"), c.req.param("traceId"));
    if (!run) throw new NotFoundError(`Run ${c.req.param("traceId")} not found`);
    return c.json(run);
  });

  api.get("/projects/:project/runs/:traceId/steps", async (c) =>
    c.json(await adapter.getSteps(c.req.param("project"), c.req.param("traceId"))),
  );

  api.get("/projects/:project/runs/:traceId/annotations", async (c) => {
    const spanIds = (c.req.query("spanIds") ?? "").split(",").filter(Boolean);
    return c.json(await adapter.getAnnotations(c.req.param("project"), c.req.param("traceId"), spanIds));
  });

  api.put("/steps/:spanId/annotations/:name", async (c) => {
    const input = parseAnnotationInput(c.req.param("name"), "step", await c.req.json().catch(() => null));
    await adapter.annotateStep(c.req.param("spanId"), input);
    return c.json({ ok: true });
  });

  api.put("/runs/:traceId/annotations/:name", async (c) => {
    const input = parseAnnotationInput(c.req.param("name"), "run", await c.req.json().catch(() => null));
    await adapter.annotateRun(c.req.param("traceId"), input);
    return c.json({ ok: true });
  });

  api.put("/runs/:traceId/archive", async (c) => {
    const body = (await c.req.json().catch(() => null)) as { archived?: unknown } | null;
    if (typeof body?.archived !== "boolean") throw new HTTPException(400, { message: "archived must be true or false" });
    await adapter.setArchived(c.req.param("traceId"), body.archived);
    return c.json({ ok: true });
  });

  api.post("/steps/:spanId/findings", async (c) => {
    const input = parseFindingInput(await c.req.json().catch(() => null));
    const id = await adapter.createFinding(c.req.param("spanId"), input);
    return c.json({ id }, 201);
  });

  api.delete("/projects/:project/findings/:identifier", async (c) => {
    await adapter.deleteFinding(c.req.param("project"), c.req.param("identifier"));
    return c.body(null, 204);
  });

  api.get("/media", async (c) => {
    const url = c.req.query("url");
    if (!url) throw new HTTPException(400, { message: "url is required" });
    c.header("cache-control", "private, max-age=60");
    return c.redirect(await media.resolve(url), 302);
  });

  app.route("/api", api);
  return app;
}
