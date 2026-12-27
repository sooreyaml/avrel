import { defineConfig } from "vitest/config";

// Vitest 4 "projects" replaces the deprecated vitest.workspace.ts file.
export default defineConfig({
  test: {
    projects: [
      {
        extends: true,
        test: {
          name: "node",
          environment: "node",
          include: [
            "packages/{protocol,adapters,cli,registry-builder}/{src,tests}/**/*.test.ts",
            "apps/*/{src,stories,tests}/**/*.test.ts",
            "scripts/**/*.test.{ts,mjs}",
          ],
        },
      },
      {
        extends: true,
        test: {
          name: "adapters",
          environment: "jsdom",
          include: ["packages/adapters/{src,tests}/**/*.test.tsx"],
        },
      },
      {
        extends: true,
        test: {
          name: "ui",
          environment: "jsdom",
          include: ["packages/ui/{src,tests}/**/*.test.{ts,tsx}"],
          setupFiles: ["./vitest.setup.ts"],
        },
      },
    ],
  },
});
