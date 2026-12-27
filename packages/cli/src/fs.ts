import {
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";

export function toPosix(value: string): string {
  return value.split(path.sep).join("/");
}

export function normalizeRelative(value: string): string {
  if (
    value.length === 0 ||
    value.includes("\0") ||
    value.includes("\\") ||
    value.startsWith("/") ||
    /^[a-zA-Z]:/.test(value)
  ) {
    throw new Error(`Unsafe path: ${JSON.stringify(value)}`);
  }
  const parts = value.split("/");
  if (parts.includes("..")) throw new Error(`Unsafe path outside the project: ${value}`);
  const normalized = path.posix.normalize(value).replace(/\/+$/, "");
  if (normalized === "." || normalized === "") throw new Error(`Unsafe path: ${value}`);
  return normalized;
}

/** Resolve a project-relative path and reject traversal and symbolic links. */
export function safePath(cwd: string, relative: string): string {
  const normalized = normalizeRelative(relative);
  const root = path.resolve(cwd);
  const full = path.resolve(root, normalized);
  const rel = path.relative(root, full);
  if (rel.startsWith("..") || path.isAbsolute(rel)) throw new Error(`Unsafe path: ${relative}`);
  let current = root;
  for (const part of normalized.split("/")) {
    current = path.join(current, part);
    try {
      if (lstatSync(current).isSymbolicLink())
        throw new Error(
          `Refusing to follow symbolic link: ${toPosix(path.relative(root, current))}`,
        );
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") break;
      throw error;
    }
  }
  return full;
}

export function exists(cwd: string, relative: string): boolean {
  return existsSync(path.join(cwd, relative));
}

export function readText(cwd: string, relative: string): string | undefined {
  const file = safePath(cwd, relative);
  if (!existsSync(file)) return undefined;
  return readFileSync(file, "utf8");
}

export function writeText(cwd: string, relative: string, content: string): void {
  const file = safePath(cwd, relative);
  mkdirSync(path.dirname(file), { recursive: true });
  const temp = `${file}.avrel-${process.pid}.tmp`;
  try {
    writeFileSync(temp, content, { flag: "wx" });
    renameSync(temp, file);
  } catch (error) {
    rmSync(temp, { force: true });
    throw error;
  }
}

export function jsonText(value: unknown): string {
  return JSON.stringify(value, null, 2) + "\n";
}

/** Parse JSON with comments and trailing commas, as used by tsconfig.json. */
export function parseJsonc(text: string, filename = "JSON"): unknown {
  let out = "";
  let i = 0;
  while (i < text.length) {
    const c = text.charAt(i);
    if (c === '"') {
      let j = i + 1;
      while (j < text.length) {
        if (text.charAt(j) === "\\") {
          j += 2;
          continue;
        }
        if (text.charAt(j) === '"') break;
        j += 1;
      }
      out += text.slice(i, j + 1);
      i = j + 1;
    } else if (c === "/" && text.charAt(i + 1) === "/") {
      i += 2;
      while (i < text.length && text.charAt(i) !== "\n") i += 1;
    } else if (c === "/" && text.charAt(i + 1) === "*") {
      const end = text.indexOf("*/", i + 2);
      if (end < 0) throw new Error(`Unterminated comment in ${filename}`);
      i = end + 2;
      out += " ";
    } else {
      out += c;
      i += 1;
    }
  }
  let cleaned = "";
  for (let k = 0; k < out.length; k += 1) {
    const c = out.charAt(k);
    if (c === '"') {
      let j = k + 1;
      while (j < out.length) {
        if (out.charAt(j) === "\\") {
          j += 2;
          continue;
        }
        if (out.charAt(j) === '"') break;
        j += 1;
      }
      cleaned += out.slice(k, j + 1);
      k = j;
      continue;
    }
    if (c === ",") {
      let j = k + 1;
      while (j < out.length && /\s/.test(out.charAt(j))) j += 1;
      if (out.charAt(j) === "}" || out.charAt(j) === "]") continue;
    }
    cleaned += c;
  }
  try {
    return JSON.parse(cleaned.replace(/^\uFEFF/, "")) as unknown;
  } catch (error) {
    throw new Error(
      `Invalid ${filename}: ${error instanceof Error ? error.message : String(error)}`,
      {
        cause: error,
      },
    );
  }
}

export function asRecord(value: unknown, label: string): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value))
    throw new Error(`Expected ${label} to be a JSON object`);
  return value as Record<string, unknown>;
}

export function readJsonObject(cwd: string, relative: string): Record<string, unknown> {
  const text = readText(cwd, relative);
  if (text === undefined) throw new Error(`Missing file: ${relative}`);
  return asRecord(parseJsonc(text, relative), relative);
}
