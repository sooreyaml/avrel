import path from "node:path";
import {
  aliasForPath,
  configSchema,
  detectConfig,
  planAliasSetup,
  readConfig,
  THEMES,
  type AvrelConfig,
  type PlannedWrite,
  type Theme,
} from "../config.js";
import {
  canPrompt,
  clientFor,
  commitWrites,
  installDependencies,
  registryOption,
  type CommonOptions,
  type Context,
} from "../context.js";
import { exists, jsonText, normalizeRelative, readText, safePath, toPosix } from "../fs.js";
import { isPackageManager } from "../pm.js";
import { renderItems } from "../render.js";
import {
  combineTheme,
  isThemeFile,
  planEntryStyles,
  planStyles,
  readInjectedTheme,
} from "../styles.js";

function themeOf(value: string): Theme {
  if ((THEMES as readonly string[]).includes(value)) return value as Theme;
  throw new Error("Unknown theme: " + value + ". Choose one of: " + minimalChoices());
}

function minimalChoices(): string {
  return THEMES.join(", ");
}

export async function init(ctx: Context, options: CommonOptions): Promise<number> {
  const cwd = ctx.cwd;
  if (!exists(cwd, "package.json")) throw new Error("No package.json found in " + cwd);
  const saved = readConfig(cwd);
  const config: AvrelConfig = structuredClone(saved ?? detectConfig(cwd));

  let theme = options.theme !== undefined ? themeOf(options.theme) : (saved?.theme ?? "minimal");
  if (options.theme === undefined && !saved && canPrompt(ctx, options)) {
    theme = themeOf(await ctx.select("Choose an Avrel theme", THEMES, "minimal"));
  }
  config.theme = theme;

  if (options.packageManager !== undefined) {
    if (!isPackageManager(options.packageManager))
      throw new Error("Unknown package manager: " + options.packageManager);
    config.packageManager = options.packageManager;
  }
  if (options.componentsDir !== undefined) {
    config.paths.components = normalizeRelative(options.componentsDir);
    config.aliases.components = aliasForPath(cwd, config.paths.components, config);
  }
  if (options.utilsPath !== undefined) {
    let utils = normalizeRelative(options.utilsPath);
    if (!/\.tsx?$/.test(utils)) utils += ".ts";
    config.paths.utils = utils;
    config.aliases.utils = aliasForPath(cwd, utils, config);
  }
  if (options.css !== undefined) config.tailwind.css = normalizeRelative(options.css);

  const explicitRegistry = registryOption(options);
  const client = clientFor(ctx, options, saved?.registry);
  if (explicitRegistry !== undefined) {
    const location = client.location;
    if (/^https?:\/\//i.test(location) || location.startsWith("file://")) {
      config.registry = location;
    } else {
      const rel = toPosix(path.relative(cwd, location));
      config.registry =
        rel && !rel.startsWith("..") && !path.isAbsolute(rel) ? "./" + rel : location;
    }
  }

  const requested = ["theme-" + theme];
  if (config.tailwind.version === 3) requested.push("avrel-tailwind-preset");
  const items = await client.resolve(requested);
  const rendered = renderItems(cwd, items, config);

  const writes: PlannedWrite[] = [];
  const conflicts: string[] = [];
  const existingTheme = readInjectedTheme(cwd, config);
  const nextTheme = combineTheme(rendered, config);
  if (existingTheme && existingTheme.content !== nextTheme) {
    conflicts.push(config.tailwind.css);
  }

  for (const file of rendered) {
    if (isThemeFile(file)) continue;
    const current = readText(cwd, file.path);
    if (current !== undefined && current !== file.content) conflicts.push(file.path);
    writes.push({ path: file.path, content: file.content });
  }

  if (
    saved &&
    (saved.paths.components !== config.paths.components || saved.paths.utils !== config.paths.utils)
  ) {
    if (saved.installed.length > 0)
      throw new Error(
        "Cannot change Avrel paths after installing components. Move the installed files and update avrel.json manually.",
      );
  }

  let overwrite = Boolean(options.overwrite);
  if (conflicts.length > 0 && !overwrite && canPrompt(ctx, options)) {
    overwrite = await ctx.confirm(
      "Overwrite existing Avrel configuration in " + conflicts.join(", ") + "?",
      false,
    );
  }
  if (conflicts.length > 0 && !overwrite) {
    ctx.error(
      "Initialization conflicts with existing files:\n" +
        conflicts.map((c) => "  - " + c).join("\n"),
    );
    ctx.error("No files were changed. Re-run with --overwrite to replace them.");
    return 1;
  }

  const aliasPlan = planAliasSetup(cwd, config);
  writes.push(...aliasPlan.writes);
  const warnings = [...aliasPlan.warnings];

  const styles = planStyles(cwd, config, rendered, { replaceTheme: overwrite, theme });
  if (styles) writes.push(styles);

  const entry = planEntryStyles(cwd, config);
  if (entry.write) writes.push(entry.write);
  if (entry.warning) warnings.push(entry.warning);

  if (config.tailwind.version === 3) {
    const tw = planTailwindV3(cwd, config);
    if (tw.write) writes.push(tw.write);
    if (tw.warning) warnings.push(tw.warning);
  }

  const parsed = configSchema.parse(config);
  writes.push({ path: "avrel.json", content: jsonText(parsed) });

  let withAdapters = options.withAdapters ?? false;
  if (options.withAdapters === undefined && !saved && canPrompt(ctx, options)) {
    withAdapters = await ctx.confirm(
      "Install @avrel/protocol and @avrel/adapters for connected components?",
      false,
    );
  }

  if (options.dryRun) {
    for (const write of writes) ctx.log("Would write " + write.path);
  } else {
    commitWrites(cwd, writes);
  }

  const dependencies = withAdapters ? ["@avrel/protocol", "@avrel/adapters"] : [];
  await installDependencies(ctx, config.packageManager, dependencies, [], options);

  for (const warning of warnings) ctx.error("Warning: " + warning);
  ctx.log(
    (options.dryRun ? "Would initialize" : "Initialized") +
      " Avrel (" +
      config.framework +
      ", " +
      (config.tailwind.version === 0 ? "no Tailwind" : "Tailwind v" + config.tailwind.version) +
      ", " +
      config.packageManager +
      ", " +
      config.theme +
      " theme).",
  );
  return 0;
}

function planTailwindV3(
  cwd: string,
  config: AvrelConfig,
): { write?: PlannedWrite; warning?: string } {
  const file = config.tailwind.config;
  const preset = path.posix.join(config.paths.lib, "avrel/tailwind-preset");
  if (!file) {
    return {
      warning:
        "No Tailwind v3 config found. Add " + preset + " to the presets of your Tailwind config.",
    };
  }
  safePath(cwd, file);
  const text = readText(cwd, file) ?? "";
  if (text.includes("avrelTailwindPreset")) return {};

  let spec = toPosix(path.posix.relative(path.posix.dirname(file), preset));
  if (!spec.startsWith(".")) spec = "./" + spec;
  const isCjs = file.endsWith(".cjs") || /module\.exports\s*=/.test(text);
  const isEsm = /\bexport\s+default\b/.test(text);
  const match = isCjs
    ? /module\.exports\s*=\s*\{/.exec(text)
    : isEsm
      ? /export\s+default\s*(?:satisfies\s+\w+\s*)?\{/.exec(text)
      : null;
  const contentGlob = "./" + config.paths.components + "/**/*.{ts,tsx}";
  const warning = {
    warning: "Add " + preset + " to presets and " + contentGlob + " to content in " + file + ".",
  };
  if (!match) return warning;

  const insertAt = match.index + match[0].length;
  let updated = text;
  // Only handle simple configs without existing presets; preserve existing preset arrays.
  const presets = /\bpresets\s*:\s*\[/.exec(updated);
  if (presets) {
    const at = presets.index + presets[0].length;
    updated = updated.slice(0, at) + "avrelTailwindPreset, " + updated.slice(at);
  } else if (/\bpresets\b/.test(updated)) {
    return warning;
  } else {
    updated =
      updated.slice(0, insertAt) + "\n  presets: [avrelTailwindPreset]," + updated.slice(insertAt);
  }
  const content = /\bcontent\s*:\s*\[/.exec(updated);
  if (content) {
    const at = content.index + content[0].length;
    updated = updated.slice(0, at) + JSON.stringify(contentGlob) + ", " + updated.slice(at);
  } else {
    return warning;
  }
  const declaration = isCjs
    ? "const { avrelTailwindPreset } = require(" + JSON.stringify(spec) + ");\n"
    : "import { avrelTailwindPreset } from " + JSON.stringify(spec) + ";\n";
  return { write: { path: file, content: declaration + updated } };
}
