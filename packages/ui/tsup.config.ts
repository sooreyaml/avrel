import { cpSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { defineConfig } from "tsup";

const components = [
  "theme-provider",
  "streaming-message",
  "message-thread",
  "composer",
  "thread-sidebar",
  "reasoning-block",
  "tool-call-card",
  "plan-tracker",
  "subagent-activity",
  "approval-card",
  "question-card",
  "draft-review-card",
  "inline-form-card",
  "artifact-pane",
  "citation-drawer",
  "connector-status-bar",
];
const connected = [
  "streaming-message",
  "message-thread",
  "composer",
  "thread-sidebar",
  "reasoning-block",
  "tool-call-card",
  "plan-tracker",
  "subagent-activity",
  "approval-card",
  "question-card",
  "draft-review-card",
  "inline-form-card",
  "artifact-pane",
  "citation-drawer",
  "connector-status-bar",
];

const entry: Record<string, string> = {
  index: "src/index.ts",
  controlled: "src/controlled.ts",
  connected: "src/connected.ts",
  "tailwind-preset": "src/tailwind-preset.ts",
  "lib/cn": "src/lib/cn.ts",
  primitives: "src/primitives/index.ts",
};
for (const name of components) entry[name] = `src/components/${name}/index.tsx`;
for (const name of connected) entry[`${name}/connected`] = `src/components/${name}/connected.tsx`;

export default defineConfig([
  {
    entry,
    format: ["esm"],
    platform: "browser",
    target: "es2022",
    outDir: "dist",
    clean: true,
    splitting: true,
    sourcemap: true,
    dts: false,
    external: [/^react($|\/)/, /^react-dom($|\/)/, "@avrel/adapters", "@avrel/protocol"],
    esbuildOptions(options) {
      options.jsx = "automatic";
      options.logOverride = { "module-level-directive": "silent" };
    },
    async onSuccess() {
      const read = (file: string) => readFileSync(resolve("src", file), "utf8");
      const files = [
        "tokens/base.css",
        "themes/code.css",
        "themes/minimal.css",
        "themes/studio.css",
        "themes/terminal.css",
        "primitives/primitives.css",
        "components/streaming-message/streaming-message.css",
        "components/message-thread/message-thread.css",
        "components/composer/composer.css",
        "components/thread-sidebar/thread-sidebar.css",
        "components/reasoning-block/reasoning-block.css",
        "components/tool-call-card/tool-call-card.css",
        "components/plan-tracker/plan-tracker.css",
        "components/subagent-activity/subagent-activity.css",
        "components/approval-card/approval-card.css",
        "components/question-card/question-card.css",
        "components/draft-review-card/draft-review-card.css",
        "components/inline-form-card/inline-form-card.css",
        "components/artifact-pane/artifact-pane.css",
        "components/citation-drawer/citation-drawer.css",
        "components/connector-status-bar/connector-status-bar.css",
      ];
      const markClient = (dir: string): void => {
        for (const item of readdirSync(dir, { withFileTypes: true })) {
          const file = resolve(dir, item.name);
          if (item.isDirectory()) markClient(file);
          else if (item.name.endsWith(".js") && file !== resolve("dist/tailwind-preset.js")) {
            const code = readFileSync(file, "utf8");
            const stripped = code
              .replace(/^["']use client["'];?\s*/, "")
              .replace(/(\/\/# sourceMappingURL=\S+\s*)\/\/# sourceMappingURL=\S+\s*$/, "$1");
            writeFileSync(file, '"use client";\n' + stripped);
          }
        }
      };
      markClient("dist");
      mkdirSync("dist/themes", { recursive: true });
      mkdirSync("dist/tokens", { recursive: true });
      for (const name of ["minimal", "studio", "terminal"]) {
        writeFileSync(
          "dist/themes/" + name + ".css",
          read("themes/code.css") + "\n" + read("themes/" + name + ".css"),
        );
      }
      cpSync("src/tokens/base.css", "dist/tokens/base.css");
      writeFileSync("dist/styles.css", files.map(read).join("\n"));
      for (const name of components) {
        mkdirSync(resolve("dist/components", name), { recursive: true });
        cpSync(
          resolve("src/components", name, "manifest.json"),
          resolve("dist/components", name, "manifest.json"),
        );
      }
    },
  },
]);
