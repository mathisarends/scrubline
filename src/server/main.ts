import { existsSync, readFileSync } from "node:fs";
import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { createApp } from "./app";
import { loadConfig } from "./config";
import { DefaultMediaResolver } from "./media";
import { PhoenixAdapter } from "./phoenix/adapter";
import { PhoenixClient } from "./phoenix/client";

const config = loadConfig();
const adapter = new PhoenixAdapter(new PhoenixClient({ baseUrl: config.phoenixUrl, apiKey: config.phoenixApiKey }));
const app = createApp({ adapter, media: new DefaultMediaResolver(config.media), defaultProject: config.defaultProject });

// Media of the bundled demo run (see scripts/seed-demo.ts).
app.use("/demo-media/*", serveStatic({ root: "./demo/media", rewriteRequestPath: (p) => p.replace(/^\/demo-media/, "") }));

// The built frontend, when present (pnpm build). In development Vite serves it.
if (existsSync("dist/index.html")) {
  const indexHtml = readFileSync("dist/index.html", "utf8");
  app.use("/*", serveStatic({ root: "./dist" }));
  app.get("*", (c) => (c.req.path.startsWith("/api/") ? c.notFound() : c.html(indexHtml)));
}

adapter.ensureAnnotationConfigs().catch((error: unknown) => {
  console.warn(`Could not register annotation configs in Phoenix: ${error instanceof Error ? error.message : String(error)}`);
});

serve({ fetch: app.fetch, port: config.port }, (info) => {
  console.log(`scrubline server on http://localhost:${info.port} (Phoenix: ${config.phoenixUrl}, project: ${config.defaultProject})`);
});
