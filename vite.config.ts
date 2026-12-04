import { resolve } from "node:path";
import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

const r = (p: string) => resolve(import.meta.dirname, p);

/**
 * Two-pass build:
 *  1. default mode  -> popup + options (HTML/React) + background (ES module service worker)
 *  2. --mode content -> content script as a single self-contained IIFE
 *     (MV3 content scripts are classic scripts: no static ES imports / shared chunks).
 */
export default defineConfig(({ mode }) => {
  const alias = { "@": r("src") };

  if (mode === "content") {
    return {
      resolve: { alias },
      build: {
        outDir: "dist",
        emptyOutDir: false,
        sourcemap: true,
        lib: {
          entry: r("src/content/index.ts"),
          formats: ["iife" as const],
          name: "LeetCodeGitHubSyncContent",
          fileName: () => "content.js",
        },
      },
    };
  }

  return {
    plugins: [react(), tailwindcss()],
    resolve: { alias },
    build: {
      outDir: "dist",
      emptyOutDir: true,
      sourcemap: true,
      rollupOptions: {
        input: {
          popup: r("src/popup/index.html"),
          options: r("src/options/index.html"),
          background: r("src/background/index.ts"),
        },
        output: {
          entryFileNames: (chunk) =>
            chunk.name === "background" ? "background.js" : "assets/[name]-[hash].js",
        },
      },
    },
    test: {
      environment: "node",
      include: ["tests/**/*.test.ts", "src/**/*.test.ts"],
    },
  };
});
