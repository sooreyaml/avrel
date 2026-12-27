import { z } from "zod";
import {
  registryItemSchema as officialItemSchema,
  registrySchema as officialRegistrySchema,
} from "@shadcn/registry/schema";

export const itemNameSchema = z
  .string()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Expected a kebab-case registry item name");

export const manifestSchema = z
  .object({
    name: itemNameSchema,
    type: z.enum(["registry:ui", "registry:component", "registry:lib", "registry:hook"]),
    dependencies: z.array(z.string().min(1)).default([]),
    devDependencies: z.array(z.string().min(1)).default([]),
    registryDependencies: z.array(itemNameSchema).default([]),
    cssVars: z.array(z.string().regex(/^--avrel-/)).default([]),
    peerDependencies: z.array(z.string().min(1)).default([]),
  })
  .strict();

export type ComponentManifest = z.infer<typeof manifestSchema>;

export type CssValue = string | CssTree | CssValue[];
export interface CssTree {
  [key: string]: CssValue;
}

export interface RegistryFile {
  path: string;
  content: string;
  type: "registry:component" | "registry:lib" | "registry:ui" | "registry:file";
  target: string;
}

export interface AvrelMeta {
  kind: "component" | "connected" | "shared" | "theme";
  layer?: string;
  component?: string;
  theme?: string;
  /** Direct modular dependencies. Published component payloads also embed their closure for shadcn. */
  registryDependencies: string[];
  /** Maps each file target to the modular registry item that owns it. */
  owners: Record<string, string>;
  [key: string]: unknown;
}

export interface RegistryItem {
  $schema?: string;
  name: string;
  type: "registry:ui" | "registry:component" | "registry:lib" | "registry:hook" | "registry:theme";
  title?: string;
  description?: string;
  dependencies: string[];
  devDependencies: string[];
  registryDependencies: string[];
  files: RegistryFile[];
  css?: CssTree;
  cssVars?: {
    light?: Record<string, string>;
    dark?: Record<string, string>;
    theme?: Record<string, string>;
  };
  categories?: string[];
  docs?: string;
  meta: { avrel: AvrelMeta };
}

export interface Registry {
  $schema: string;
  name: string;
  homepage: string;
  items: Array<Omit<RegistryItem, "files"> & { files: Array<Omit<RegistryFile, "content">> }>;
}

export function validateItem(item: unknown): void {
  const result = officialItemSchema.safeParse(item);
  if (!result.success) {
    const name =
      typeof item === "object" && item !== null && "name" in item ? String(item.name) : "<unknown>";
    throw new Error(`Invalid shadcn registry item ${name}: ${result.error.message}`);
  }
}

export function validateRegistry(registry: unknown): void {
  const result = officialRegistrySchema.safeParse(registry);
  if (!result.success) {
    throw new Error(`Invalid shadcn registry: ${result.error.message}`);
  }
}
