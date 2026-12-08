import { defineConfig } from "vite";

const server = `http://localhost:${process.env.PORT ?? 8787}`;

export default defineConfig({
  server: {
    port: 5173,
    proxy: {
      "/api": server,
      "/demo-media": server,
    },
  },
  build: { outDir: "dist" },
});
