import { requireConfig } from "../config.js";
import { clientFor, type CommonOptions, type Context } from "../context.js";
import { readText } from "../fs.js";
import { renderItems } from "../render.js";
import { combineTheme, isThemeFile, readInjectedTheme } from "../styles.js";
import { unifiedDiff } from "../unified-diff.js";

export async function diff(
  ctx: Context,
  components: readonly string[],
  options: CommonOptions,
): Promise<number> {
  const cwd = ctx.cwd;
  const config = requireConfig(cwd);
  const client = clientFor(ctx, options, config.registry);
  const requested = components.length > 0 ? [...components] : [...config.installed];
  if (requested.length === 0 && components.length === 0) {
    // Allow diffing the theme created by init even before any component is added.
    requested.push("theme-" + config.theme);
  }

  const selected = "theme-" + config.theme;
  const items = await client.resolve(requested, (dependency) =>
    ["theme-minimal", "theme-studio", "theme-terminal"].includes(dependency)
      ? selected
      : dependency,
  );
  const files = renderItems(cwd, items, config);
  const changes: Array<{ path: string; status: "modified" | "missing"; diff: string }> = [];

  for (const file of files) {
    if (isThemeFile(file)) continue;
    const local = readText(cwd, file.path);
    if (local === file.content) continue;
    if (
      file.path === config.paths.utils &&
      local !== undefined &&
      local.endsWith("\n\n" + file.content)
    ) {
      continue;
    }
    changes.push({
      path: file.path,
      status: local === undefined ? "missing" : "modified",
      diff: unifiedDiff(file.path, local, file.content),
    });
  }

  const themeFiles = files.filter(isThemeFile);
  if (themeFiles.length > 0) {
    const local = readInjectedTheme(cwd, config)?.content;
    const upstream = combineTheme(themeFiles, config);
    if (local !== upstream) {
      changes.push({
        path: config.tailwind.css,
        status: local === undefined ? "missing" : "modified",
        diff: unifiedDiff(config.tailwind.css, local, upstream),
      });
    }
  }

  if (options.json) {
    ctx.log(JSON.stringify({ changed: changes.length, files: changes }, null, 2));
  } else if (changes.length === 0) {
    ctx.log("No differences from the upstream registry.");
  } else {
    for (const change of changes) ctx.log(change.diff.trimEnd());
  }
  return options.exitCode && changes.length > 0 ? 1 : 0;
}
