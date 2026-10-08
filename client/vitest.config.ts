// Vitest config — reuses the Vite plugins so tests see the app exactly as the
// dev server builds it. Run with `bun run test`.
import { defineConfig, mergeConfig } from "vitest/config";
import viteConfig from "./vite.config.ts";

export default mergeConfig(
  viteConfig,
  defineConfig({
    test: {
      environment: "jsdom",
      setupFiles: ["./src/test/setup.ts"],
      include: [
        "src/**/*.test.{ts,tsx}",
        // shared/ has its own node_modules — list its folders so package tests aren't picked up.
        "../shared/*.test.ts",
        "../shared/{company,demo,exam,types,validation}/**/*.test.ts",
      ],
      css: false,
      // The longest form test takes ~5 s when every file runs in parallel.
      testTimeout: 15_000,
      // Node's fetch needs an absolute URL; MSW answers it (src/test/msw/server.ts).
      env: { VITE_API_BASE_URL: "http://localhost/api" },
    },
  })
);
