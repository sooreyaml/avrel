import { Node, Project, ScriptKind, ts, type SourceFile } from "ts-morph";

export interface ModuleReference {
  specifier: string;
  start: number;
  end: number;
}

const project = new Project({
  useInMemoryFileSystem: true,
  skipAddingFilesFromTsConfig: true,
  skipFileDependencyResolution: true,
  compilerOptions: { allowJs: true },
});
let counter = 0;

function parse(content: string, filename: string): SourceFile {
  counter += 1;
  const ext = filename.endsWith(".tsx")
    ? ".tsx"
    : filename.endsWith(".jsx")
      ? ".jsx"
      : filename.endsWith(".js") || filename.endsWith(".mjs")
        ? ".js"
        : ".ts";
  const file = project.createSourceFile(`/virtual-${counter}${ext}`, content, {
    overwrite: true,
    scriptKind:
      ext === ".tsx"
        ? ScriptKind.TSX
        : ext === ".jsx"
          ? ScriptKind.JSX
          : ext === ".js"
            ? ScriptKind.JS
            : ScriptKind.TS,
  });
  const diagnostics = (
    file.compilerNode as ts.SourceFile & {
      parseDiagnostics?: readonly ts.Diagnostic[];
    }
  ).parseDiagnostics;
  if (diagnostics && diagnostics.length > 0) {
    const messages = diagnostics
      .map((d) => ts.flattenDiagnosticMessageText(d.messageText, "\n"))
      .join("; ");
    project.removeSourceFile(file);
    throw new Error(`Failed to parse ${filename}: ${messages}`);
  }
  return file;
}

function collect(file: SourceFile, filename: string): ModuleReference[] {
  const refs: ModuleReference[] = [];
  const add = (node: Node | undefined, required: boolean): void => {
    if (node && (Node.isStringLiteral(node) || Node.isNoSubstitutionTemplateLiteral(node))) {
      refs.push({ specifier: node.getLiteralValue(), start: node.getStart(), end: node.getEnd() });
    } else if (required && node) {
      throw new Error(`Unsupported non-literal module specifier in ${filename}: ${node.getText()}`);
    }
  };
  file.forEachDescendant((node) => {
    if (Node.isImportDeclaration(node) || Node.isExportDeclaration(node)) {
      add(node.getModuleSpecifier(), true);
    } else if (Node.isImportEqualsDeclaration(node)) {
      const ref = node.getModuleReference();
      if (Node.isExternalModuleReference(ref)) add(ref.getExpression(), true);
    } else if (Node.isImportTypeNode(node)) {
      const arg = node.getArgument();
      if (Node.isLiteralTypeNode(arg)) add(arg.getLiteral(), true);
    } else if (Node.isCallExpression(node)) {
      const expr = node.getExpression();
      if (
        expr.getKind() === ts.SyntaxKind.ImportKeyword ||
        (Node.isIdentifier(expr) && expr.getText() === "require")
      ) {
        const arg = node.getArguments()[0];
        // Computed dynamic imports are left untouched unless they are literal module references.
        add(arg, false);
      }
    }
  });
  return refs.sort((a, b) => a.start - b.start);
}

export function getModuleReferences(content: string, filename = "file.tsx"): ModuleReference[] {
  const file = parse(content, filename);
  try {
    return collect(file, filename);
  } finally {
    project.removeSourceFile(file);
  }
}

/** Rewrite only module specifiers, preserving comments, strings, and directives byte-for-byte. */
export function rewriteModules(
  content: string,
  filename: string,
  rewrite: (specifier: string) => string,
): string {
  const refs = getModuleReferences(content, filename);
  let output = content;
  for (const ref of [...refs].reverse()) {
    const next = rewrite(ref.specifier);
    if (next !== ref.specifier) {
      output = output.slice(0, ref.start) + JSON.stringify(next) + output.slice(ref.end);
    }
  }
  return output;
}

export function packageName(specifier: string): string {
  const parts = specifier.split("/");
  return specifier.startsWith("@") ? parts.slice(0, 2).join("/") : (parts[0] ?? specifier);
}
