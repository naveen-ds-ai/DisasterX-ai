import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    globals: false,
    coverage: {
      provider: "v8",
      thresholds: {
        lines: 60,
        statements: 60,
        branches: 45,
        functions: 65,
        "src/lib/security/auth.ts": {
          lines: 85,
          statements: 80,
          branches: 75,
          functions: 85,
        },
        "src/lib/security/csrf.ts": {
          lines: 80,
          statements: 80,
          branches: 75,
          functions: 100,
        },
        "src/lib/security/rate-limit.ts": {
          lines: 65,
          statements: 65,
          branches: 55,
          functions: 80,
        },
        "src/lib/security/secrets.ts": {
          lines: 80,
          statements: 75,
          branches: 55,
          functions: 100,
        },
      },
    },
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
});
