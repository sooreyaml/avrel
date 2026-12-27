import { cpSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { defineConfig } from "tsup";

const components = [
  "approval-card",
  "theme-provider",
  "streaming-message",
  "message-thread",
  "composer",
  "thread-sidebar",
];
const connected = ["streaming-message", "message-thread", "composer", "thread-sidebar"];

const entry: Record<string, string> = {
  index: "src/index.ts",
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
        "themes/minimal.css",
        "themes/studio.css",
        "themes/terminal.css",
        "primitives/primitives.css",
        "components/streaming-message/streaming-message.css",
        "components/message-thread/message-thread.css",
        "components/composer/composer.css",
        "components/thread-sidebar/thread-sidebar.css",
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
        cpSync(`src/themes/${name}.css`, `dist/themes/${name}.css`);
      }
      cpSync("src/tokens/base.css", "dist/tokens/base.css");
      writeFileSync("dist/styles.css", files.map(read).join("\n"));
    },
  },
]);
