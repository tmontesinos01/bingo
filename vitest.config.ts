import { defineConfig } from "vitest/config";
import path from "node:path";
import fs from "node:fs";

// Carga .env.local para los tests de integración (sin dependencia de dotenv).
function loadEnvLocal(): Record<string, string> {
  const env: Record<string, string> = {};
  try {
    for (const line of fs.readFileSync(path.resolve(__dirname, ".env.local"), "utf8").split("\n")) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (m) env[m[1]] = m[2];
    }
  } catch {
    /* sin .env.local: se saltean los tests de integración */
  }
  return env;
}

export default defineConfig({
  resolve: {
    alias: { "@": path.resolve(__dirname, ".") },
  },
  test: {
    include: ["tests/**/*.test.ts"],
    environment: "node",
    testTimeout: 30000,
    env: loadEnvLocal(),
  },
});
