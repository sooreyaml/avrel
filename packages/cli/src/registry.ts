import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { z } from "zod";

export const itemName = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);

const fileSchema = z.object({
  path: z.string().min(1),
  content: z.string(),
  type: z.string(),
  target: z.string().optional(),
});

const metaSchema = z
  .object({
    avrel: z
      .object({
        kind: z.enum(["component", "connected", "shared", "theme"]),
        layer: z.string().optional(),
        component: z.string().optional(),
        theme: z.string().optional(),
        registryDependencies: z.array(z.string()).default([]),
        owners: z.record(z.string(), z.string()).default({}),
      })
      .passthrough()
      .optional(),
  })
  .passthrough();

export const registryItemSchema = z
  .object({
    name: itemName,
    type: z.string(),
    title: z.string().optional(),
    description: z.string().optional(),
    dependencies: z.array(z.string()).default([]),
    devDependencies: z.array(z.string()).default([]),
    registryDependencies: z.array(z.string()).default([]),
    files: z.array(fileSchema).default([]),
    categories: z.array(z.string()).optional(),
    meta: metaSchema.optional(),
  })
  .passthrough();

const summarySchema = z
  .object({
    name: itemName,
    type: z.string(),
    title: z.string().optional(),
    description: z.string().optional(),
    categories: z.array(z.string()).optional(),
    registryDependencies: z.array(z.string()).optional(),
    files: z
      .array(
        z
          .object({ path: z.string(), type: z.string(), target: z.string().optional() })
          .passthrough(),
      )
      .optional(),
    meta: metaSchema.optional(),
  })
  .passthrough();

const catalogSchema = z.object({
  name: z.string().optional(),
  items: z.array(summarySchema),
});

export type RegistryItem = z.infer<typeof registryItemSchema>;
export type RegistryFile = z.infer<typeof fileSchema>;
export type RegistrySummary = z.infer<typeof summarySchema>;

export function bundledRegistry(): string | undefined {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const candidates = [
    path.join(here, "registry"),
    // Running from source or from the monorepo build.
    path.resolve(here, "../../../apps/showcase/public/r"),
  ];
  return candidates.find((candidate) => existsSync(path.join(candidate, "registry.json")));
}

export function resolveRegistryLocation(
  cwd: string,
  explicit?: string,
  saved?: string,
  env: NodeJS.ProcessEnv = process.env,
): string {
  const chosen = explicit ?? env.AVREL_REGISTRY_URL ?? saved;
  if (chosen !== undefined && chosen.trim() === "")
    throw new Error("Registry location cannot be empty");
  if (chosen !== undefined) {
    if (/^https?:\/\//i.test(chosen)) {
      const url = new URL(chosen);
      if (url.username || url.password)
        throw new Error("Registry URLs must not contain credentials");
      return chosen;
    }
    if (chosen.startsWith("file://")) return pathToFileURL(fileURLToPath(chosen)).href;
    if (/^[a-z][a-z0-9+.-]*:/i.test(chosen) && !/^[a-z]:[\\/]/i.test(chosen))
      throw new Error(`Unsupported registry protocol: ${chosen}`);
    return path.resolve(cwd, chosen);
  }
  const bundled = bundledRegistry();
  if (bundled) return bundled;
  throw new Error(
    "No registry configured. Pass --registry-url <url-or-path> or set AVREL_REGISTRY_URL.",
  );
}

function isRemote(location: string): boolean {
  return /^https?:\/\//i.test(location);
}

export class RegistryClient {
  private readonly cache = new Map<string, Promise<unknown>>();
  readonly location: string;

  constructor(
    location: string,
    private readonly fetcher: typeof fetch = globalThis.fetch,
  ) {
    this.location = location;
  }

  private resource(name: string): string {
    const loc = this.location;
    if (isRemote(loc)) {
      const url = new URL(loc);
      if (url.pathname.endsWith(".json")) {
        url.pathname = url.pathname.slice(0, url.pathname.lastIndexOf("/") + 1) + name;
      } else {
        url.pathname = url.pathname.replace(/\/+$/, "") + "/" + name;
      }
      return url.href;
    }
    let base = loc.startsWith("file://") ? fileURLToPath(loc) : loc;
    if (base.endsWith(".json")) base = path.dirname(base);
    return path.join(base, name);
  }

  private async load(resource: string): Promise<unknown> {
    const cached = this.cache.get(resource);
    if (cached) return cached;
    const promise = (async () => {
      let text: string;
      if (isRemote(resource)) {
        let response: Response;
        try {
          response = await this.fetcher(resource, {
            headers: { accept: "application/json" },
            signal: AbortSignal.timeout(15000),
          });
        } catch (error) {
          throw new Error(
            `Failed to fetch registry ${resource}: ${error instanceof Error ? error.message : String(error)}`,
            { cause: error },
          );
        }
        if (!response.ok)
          throw new Error(
            `Failed to fetch registry ${resource}: HTTP ${response.status} ${response.statusText}`.trim(),
          );
        text = await response.text();
      } else {
        if (!existsSync(resource) || !statSync(resource).isFile())
          throw new Error(`Registry file not found: ${resource}`);
        text = readFileSync(resource, "utf8");
      }
      try {
        return JSON.parse(text) as unknown;
      } catch (error) {
        throw new Error(`Invalid JSON in registry ${resource}`, { cause: error });
      }
    })();
    this.cache.set(resource, promise);
    return promise;
  }

  async catalog(): Promise<RegistrySummary[]> {
    const primary = this.resource("registry.json");
    let data: unknown;
    try {
      data = await this.load(primary);
    } catch (error) {
      // Older Avrel registries may only publish index.json.
      const message = error instanceof Error ? error.message : String(error);
      if (!message.includes("HTTP 404") && !message.startsWith("Registry file not found"))
        throw error;
      data = await this.load(this.resource("index.json"));
    }
    const parsed = catalogSchema.safeParse(data);
    if (!parsed.success)
      throw new Error(`Invalid registry catalog at ${this.location}: ${parsed.error.message}`);
    const names = new Set<string>();
    for (const item of parsed.data.items) {
      if (names.has(item.name)) throw new Error(`Duplicate registry item: ${item.name}`);
      names.add(item.name);
    }
    return parsed.data.items;
  }

  normalizeDependency(dep: string): string {
    if (itemName.safeParse(dep).success) return dep;
    if (dep.startsWith("@avrel/")) {
      const name = dep.slice("@avrel/".length);
      if (itemName.safeParse(name).success) return name;
    }
    if (isRemote(dep) || dep.startsWith("file://")) return dep;
    if (dep.endsWith(".json") && !isRemote(this.location)) {
      const base = this.location.startsWith("file://")
        ? fileURLToPath(this.location)
        : this.location;
      const dir = base.endsWith(".json") ? path.dirname(base) : base;
      return path.resolve(dir, dep);
    }
    throw new Error(`Unsupported registry dependency: ${dep}`);
  }

  async item(reference: string): Promise<RegistryItem> {
    const ref = this.normalizeDependency(reference);
    const named = itemName.safeParse(ref).success;
    const resource = named
      ? this.resource(`${ref}.json`)
      : ref.startsWith("file://")
        ? fileURLToPath(ref)
        : ref;
    const data = await this.load(resource);
    const parsed = registryItemSchema.safeParse(data);
    if (!parsed.success)
      throw new Error(`Invalid registry item at ${resource}: ${parsed.error.message}`);
    if (named && parsed.data.name !== ref)
      throw new Error(`Registry item mismatch: requested ${ref}, received ${parsed.data.name}`);
    return parsed.data;
  }

  /** Resolve a dependency-first closure. Cycles and missing items fail before any writes. */
  async resolve(
    requested: readonly string[],
    substitute: (name: string) => string = (name) => name,
  ): Promise<RegistryItem[]> {
    const result: RegistryItem[] = [];
    const done = new Set<string>();
    const active: string[] = [];
    const visit = async (reference: string): Promise<void> => {
      const item = await this.item(reference);
      const name = item.name;
      if (active.includes(name))
        throw new Error(`Cyclic registry dependency: ${[...active, name].join(" -> ")}`);
      if (done.has(name)) return;
      active.push(name);
      const dependencies = [
        ...new Set([
          ...item.registryDependencies,
          ...(item.meta?.avrel?.registryDependencies ?? []),
        ]),
      ];
      for (const dep of dependencies) {
        const normalized = this.normalizeDependency(dep);
        let localName = normalized;
        if (isRemote(normalized) || path.isAbsolute(normalized)) {
          const base = path.posix.basename(
            isRemote(normalized) ? new URL(normalized).pathname : normalized,
            ".json",
          );
          localName = base;
        }
        const replacement = substitute(localName);
        await visit(replacement !== localName ? replacement : normalized);
      }
      active.pop();
      done.add(name);
      result.push(item);
    };
    for (const ref of requested) await visit(ref);
    return result;
  }
}
