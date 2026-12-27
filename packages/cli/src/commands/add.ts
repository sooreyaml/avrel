import { configSchema, requireConfig, THEMES, type PlannedWrite, type Theme } from "../config.js";
import {
  canPrompt,
  clientFor,
  commitWrites,
  installDependencies,
  type CommonOptions,
  type Context,
} from "../context.js";
import { jsonText, readText, safePath } from "../fs.js";
import { renderItems } from "../render.js";
import type { RegistryClient } from "../registry.js";
import {
  combineTheme,
  isThemeFile,
  planEntryStyles,
  planStyles,
  readInjectedTheme,
} from "../styles.js";
import { unifiedDiff } from "../unified-diff.js";
import { planAliasSetup } from "../config.js";

export async function allComponents(client: RegistryClient): Promise<string[]> {
  const catalog = await client.catalog();
  return catalog
    .filter((item) =>
      item.meta?.avrel
        ? item.meta.avrel.kind === "component"
        : item.type === "registry:ui" || item.type === "registry:component",
    )
    .map((item) => item.name);
}

export async function add(
  ctx: Context,
  requested: readonly string[],
  options: CommonOptions,
): Promise<number> {
  const cwd = ctx.cwd;
  const config = structuredClone(requireConfig(cwd));
  const client = clientFor(ctx, options, config.registry);
  if (options.overwrite && options.skipConflicts)
    throw new Error("Use either --overwrite or --skip-conflicts, not both");

  let names = [
    ...new Set(
      requested
        .flatMap((name) => name.split(","))
        .map((name) => name.trim())
        .filter(Boolean),
    ),
  ];
  if (options.all) {
    if (names.length > 0) throw new Error("Pass component names or --all, not both");
    names = await allComponents(client);
  }
  if (names.length === 0) throw new Error("Specify at least one component or use --all");

  if (options.connected) {
    const catalog = await client.catalog();
    const available = new Set(catalog.map((item) => item.name));
    names = names.map((name) => (available.has(name + "-connected") ? name + "-connected" : name));
  }

  const explicitThemes = names.filter((name) => THEMES.some((theme) => name === "theme-" + theme));
  if (explicitThemes.length > 1) throw new Error("Choose only one theme at a time");
  let theme = config.theme;
  if (explicitThemes[0]) {
    const candidate = explicitThemes[0].slice("theme-".length);
    if (!(THEMES as readonly string[]).includes(candidate))
      throw new Error("Unknown theme: " + candidate);
    theme = candidate as Theme;
  }
  config.theme = theme;
  const selected = "theme-" + theme;

  const items = await client.resolve(names, (dependency) =>
    dependency === "theme-minimal" ||
    dependency === "theme-studio" ||
    dependency === "theme-terminal"
      ? selected
      : dependency,
  );
  const rendered = renderItems(cwd, items, config);
  const writes: PlannedWrite[] = [];
  const conflicts: Array<{ path: string; diff: string }> = [];
  const skipped = new Set<string>();
  let unchanged = 0;

  for (const file of rendered) {
    if (isThemeFile(file)) continue;
    const current = readText(cwd, file.path);
    if (
      current === file.content ||
      (file.path === config.paths.utils &&
        current !== undefined &&
        current.endsWith("\n\n" + file.content))
    ) {
      unchanged += 1;
    } else if (current === undefined) {
      writes.push({ path: file.path, content: file.content });
    } else if (
      file.path === config.paths.utils &&
      !/\b(?:export\s+(?:async\s+)?(?:function|const|let|class)\s+cn\b|export\s*\{[^}]*\bcn\b[^}]*\})/.test(
        current,
      )
    ) {
      // Preserve an existing utility module and append Avrel's cn helper.
      writes.push({ path: file.path, content: current.trimEnd() + "\n\n" + file.content });
    } else {
      conflicts.push({ path: file.path, diff: unifiedDiff(file.path, current, file.content) });
    }
  }

  const existingTheme = readInjectedTheme(cwd, config);
  const themeFiles = rendered.filter(isThemeFile);
  let replaceTheme = false;
  if (existingTheme && themeFiles.length > 0) {
    const upstream = combineTheme(themeFiles, config);
    if (existingTheme.content !== upstream) {
      conflicts.push({
        path: config.tailwind.css,
        diff: unifiedDiff(config.tailwind.css, existingTheme.content, upstream),
      });
    }
  }

  const approved = new Set<string>();
  if (options.overwrite) {
    for (const conflict of conflicts) approved.add(conflict.path);
  } else if (conflicts.length > 0) {
    for (const conflict of conflicts) {
      ctx.error(conflict.diff.trimEnd());
      if (canPrompt(ctx, options)) {
        if (await ctx.confirm("Overwrite " + conflict.path + "?", false))
          approved.add(conflict.path);
        else skipped.add(conflict.path);
      } else if (options.skipConflicts) {
        skipped.add(conflict.path);
      }
    }
    const unresolved = conflicts.filter((c) => !approved.has(c.path) && !skipped.has(c.path));
    if (unresolved.length > 0) {
      ctx.error(
        "Conflicting files: " +
          unresolved.map((c) => c.path).join(", ") +
          "\nNo files were changed. Use --overwrite to replace them or --skip-conflicts to keep local files.",
      );
      return 1;
    }
  }

  for (const conflict of conflicts) {
    if (!approved.has(conflict.path)) continue;
    if (conflict.path === config.tailwind.css) {
      replaceTheme = true;
    } else {
      const file = rendered.find((f) => f.path === conflict.path);
      if (file) writes.push({ path: file.path, content: file.content });
    }
  }

  if (skipped.has(config.tailwind.css) && theme !== requireConfig(cwd).theme) {
    config.theme = requireConfig(cwd).theme;
  }

  const styles = planStyles(cwd, config, rendered, { replaceTheme, theme: config.theme });
  if (styles) writes.push(styles);

  const aliases = planAliasSetup(cwd, config);
  writes.push(...aliases.writes);
  const entry = planEntryStyles(cwd, config);
  if (entry.write) writes.push(entry.write);

  config.installed = [...new Set([...config.installed, ...items.map((item) => item.name)])]
    .filter((name) => {
      // Keep only the active theme in the installed list.
      if (THEMES.some((candidate) => name === "theme-" + candidate))
        return name === "theme-" + config.theme;
      return true;
    })
    .sort();
  writes.push({ path: "avrel.json", content: jsonText(configSchema.parse(config)) });

  const dependencies = [...new Set(items.flatMap((item) => item.dependencies))].sort();
  const devDependencies = [...new Set(items.flatMap((item) => item.devDependencies))].sort();

  if (options.dryRun) {
    for (const write of writes) ctx.log("Would write " + write.path);
    await installDependencies(ctx, config.packageManager, dependencies, devDependencies, options);
    return 0;
  }

  // Validate every destination before installing dependencies or writing files.
  for (const write of writes) safePath(cwd, write.path);

  await installDependencies(ctx, config.packageManager, dependencies, devDependencies, options);
  commitWrites(cwd, writes);

  for (const warning of [...aliases.warnings, ...(entry.warning ? [entry.warning] : [])])
    ctx.error("Warning: " + warning);
  for (const file of skipped) ctx.log("Skipped " + file);
  const added = writes.filter((w) => rendered.some((f) => f.path === w.path)).length;
  ctx.log(
    "Added " +
      names.join(", ") +
      " (" +
      items.length +
      " registry items, " +
      added +
      " files written, " +
      unchanged +
      " unchanged).",
  );
  return 0;
}
