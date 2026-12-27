import pc from "picocolors";
import { detectConfig, readConfig } from "../config.js";
import { clientFor, type CommonOptions, type Context } from "../context.js";
import { exists } from "../fs.js";
import { destination } from "../render.js";

const LAYER_ORDER = [
  "Theme",
  "Chat & Streaming",
  "Execution",
  "Human-in-the-loop",
  "Rich Surfaces",
  "Other",
];

export async function list(ctx: Context, options: CommonOptions): Promise<number> {
  const saved = readConfig(ctx.cwd);
  const config = saved ?? detectConfig(ctx.cwd);
  const client = clientFor(ctx, options, saved?.registry);
  const catalog = await client.catalog();
  const components = catalog.filter((item) =>
    item.meta?.avrel
      ? item.meta.avrel.kind === "component"
      : item.type === "registry:ui" || item.type === "registry:component",
  );
  const entries = components.map((item) => {
    const files = item.files ?? [];
    const own = files.filter((file) => {
      if (item.meta?.avrel?.kind === "component") {
        return file.path.startsWith("packages/ui/src/components/" + item.name + "/");
      }
      return true;
    });
    const checked = own.length > 0 ? own : files;
    const installed =
      checked.length > 0 && checked.every((file) => exists(ctx.cwd, destination(file, config)));
    return {
      name: item.name,
      title: item.title ?? item.name,
      description: item.description ?? "",
      layer: item.meta?.avrel?.layer ?? item.categories?.[0] ?? "Other",
      installed,
    };
  });

  if (options.json) {
    ctx.log(JSON.stringify(entries, null, 2));
    return 0;
  }
  if (entries.length === 0) {
    ctx.log("No components found in the registry.");
    return 0;
  }
  const layers = [...new Set(entries.map((e) => e.layer))].sort((a, b) => {
    const ai = LAYER_ORDER.indexOf(a);
    const bi = LAYER_ORDER.indexOf(b);
    return (
      (ai < 0 ? LAYER_ORDER.length : ai) - (bi < 0 ? LAYER_ORDER.length : bi) || a.localeCompare(b)
    );
  });
  for (const layer of layers) {
    ctx.log(pc.bold(layer));
    for (const entry of entries.filter((e) => e.layer === layer)) {
      ctx.log(
        "  " +
          entry.name.padEnd(24) +
          (entry.installed ? pc.green("installed") : pc.dim("not installed")),
      );
    }
  }
  return 0;
}
