import { defineConfig } from "vitest/config";
import preact from "@preact/preset-vite";

// BASE: the path the site is served from. GitHub Pages serves a project site
// at /<repo>/, a custom domain at /. Set it in the deploy workflow.
export default defineConfig({
  base: process.env.BASE ?? "./",
  plugins: [preact()],
  build: { target: "es2022", chunkSizeWarningLimit: 900 },
  test: { environment: "node", include: ["tests/**/*.test.ts"] },
});
