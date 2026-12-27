import postcss from "postcss";
import type { CssTree } from "./schema.js";

/** Convert CSS into shadcn's structured css field, failing rather than losing duplicate rules. */
export function cssToRegistry(css: string): CssTree {
  const root = postcss.parse(css);
  const convert = (container: postcss.Container): CssTree => {
    const out: CssTree = {};
    for (const node of container.nodes ?? []) {
      let key: string;
      let value: CssTree[string];
      if (node.type === "decl") {
        key = node.prop;
        value = node.value + (node.important ? " !important" : "");
      } else if (node.type === "rule") {
        key = node.selector.replace(/\s*\n\s*/g, " ");
        value = convert(node);
      } else if (node.type === "atrule") {
        key = `@${node.name}${node.params ? " " + node.params : ""}`;
        value = node.nodes ? convert(node) : {};
      } else {
        continue;
      }
      const previous = out[key];
      if (previous === undefined) {
        out[key] = value;
      } else if (
        typeof previous === "object" &&
        !Array.isArray(previous) &&
        typeof value === "object" &&
        !Array.isArray(value)
      ) {
        out[key] = mergeCss(previous, value);
      } else if (previous !== value) {
        throw new Error(`Conflicting duplicate CSS declaration or rule: ${key}`);
      }
    }
    return out;
  };
  return convert(root);
}

export function mergeCss(a: CssTree, b: CssTree): CssTree {
  const out: CssTree = { ...a };
  for (const [key, value] of Object.entries(b)) {
    const previous = out[key];
    if (
      previous !== undefined &&
      typeof previous === "object" &&
      !Array.isArray(previous) &&
      typeof value === "object" &&
      !Array.isArray(value)
    ) {
      out[key] = mergeCss(previous, value);
    } else if (previous !== undefined && previous !== value) {
      throw new Error(`Conflicting CSS entries for ${key}`);
    } else {
      out[key] = value;
    }
  }
  return out;
}

/** Make a non-default preset apply to the document root as well as to scoped providers. */
export function themeForRoot(css: string, theme: string): string {
  if (theme === "minimal") return css;
  const root = postcss.parse(css);
  root.walkRules((rule) => {
    const selectors = rule.selectors;
    const additions: string[] = [];
    for (const selector of selectors) {
      const match = /^\[data-avrel-theme="([a-z]+)"\](.*)$/.exec(selector.trim());
      if (match && match[1] === theme) {
        const candidate = `:root:not([data-avrel-theme], [data-avrel-preset])${match[2] ?? ""}`;
        if (!selectors.includes(candidate)) additions.push(candidate);
      }
    }
    if (additions.length > 0) rule.selectors = [...additions, ...selectors];
  });
  return root.toString();
}

export function themeVariables(base: string, themeCss: string, theme: string) {
  const light: Record<string, string> = {};
  const dark: Record<string, string> = {};
  const mapping: Record<string, string> = {};
  const collect = (css: string): void => {
    const root = postcss.parse(css);
    root.walkDecls((decl) => {
      if (!decl.prop.startsWith("--")) return;
      const parent = decl.parent;
      if (!parent) return;
      const name = decl.prop.slice(2);
      if (parent.type === "atrule" && parent.name === "theme") {
        mapping[name] = decl.value;
        return;
      }
      if (parent.type !== "rule") return;
      const selector = parent.selector;
      const grand = parent.parent;
      if (grand?.type === "atrule" && grand.name === "media") return;
      if (selector.includes('data-avrel-mode="dark"')) dark[name] = decl.value;
      else if (
        selector.includes(":root") ||
        selector.trim().startsWith(`[data-avrel-theme="${theme}"]`)
      ) {
        light[name] = decl.value;
      }
    });
  };
  collect(base);
  collect(themeCss);
  return { light: sortRecord(light), dark: sortRecord(dark), theme: sortRecord(mapping) };
}

function sortRecord(record: Record<string, string>): Record<string, string> {
  return Object.fromEntries(Object.entries(record).sort(([a], [b]) => compare(a, b)));
}

export function compare(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}
