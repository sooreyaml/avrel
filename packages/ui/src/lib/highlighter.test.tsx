import { render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import DiffViewer from "../components/draft-review-card/diff-viewer.js";
import { CodeBlock } from "../primitives/code-block.js";
import { languageFromFilename } from "./code-language.js";
import { highlightCode, type HighlightKind } from "./highlighter.js";

const tick = String.fromCharCode(96);

const cases: Array<[string, string, Array<[string, HighlightKind]>]> = [
  [
    "tsx",
    [
      'import { useState } from "react";',
      "// comment",
      "interface Props { name: string }",
      "const pattern = /ab+c/gi;",
      "const message = " + tick + "hello " + "$" + "{name}" + tick + ";",
      'export const App = () => <div className="x"><Button /></div>;',
    ].join("\n"),
    [
      ["import", "keyword"],
      ["useState", "variable"],
      ["react", "string"],
      ["// comment", "comment"],
      ["Props", "type"],
      ["/ab+c/gi", "operator"],
      ["hello", "string"],
      ["div", "variable"],
      ["className", "number"],
      ["Button", "type"],
    ],
  ],
  [
    "typescript",
    "const count: number = 3;",
    [
      ["const", "keyword"],
      ["number", "type"],
      ["3", "number"],
    ],
  ],
  [
    "javascript",
    "export function load() { return fetch('url'); }",
    [
      ["load", "function"],
      ["url", "string"],
    ],
  ],
  [
    "python",
    "# note\ndef run(self):\n    return True",
    [
      ["# note", "comment"],
      ["def", "keyword"],
      ["run", "function"],
      ["self", "variable"],
      ["True", "number"],
    ],
  ],
  [
    "json",
    '{"name": "Ada", "count": 2, "active": false}',
    [
      ['"name"', "variable"],
      ['"Ada"', "string"],
      ["2", "number"],
      ["false", "number"],
    ],
  ],
  [
    "shell",
    "# install\npnpm dlx avrel add composer --yes && echo $HOME",
    [
      ["# install", "comment"],
      ["pnpm", "function"],
      ["--yes", "number"],
      ["&&", "operator"],
      ["HOME", "variable"],
    ],
  ],
  [
    "css",
    "/* card */\n.card { color: red; margin: 12px; }",
    [
      ["/* card */", "comment"],
      ["color", "variable"],
      ["12px", "number"],
    ],
  ],
  [
    "html",
    '<!-- page -->\n<div class="card">Hello</div>',
    [
      ["<!-- page -->", "comment"],
      ["div", "variable"],
      ["class", "number"],
      ["card", "string"],
    ],
  ],
  [
    "markdown",
    "# Heading\n\nSome **bold** and " +
      tick +
      "code" +
      tick +
      ".\n\n" +
      tick.repeat(3) +
      "js\nconst answer = 1;\n" +
      tick.repeat(3),
    [
      ["Heading", "variable"],
      ["bold", "keyword"],
      ["code", "string"],
      ["const", "keyword"],
    ],
  ],
  [
    "ts",
    [
      "export async function streamRun(threadId: string) {",
      "  const res = await fetch('/avrel/runs/' + threadId + '/stream');",
      "  return res.body?.getReader();",
      "}",
    ].join("\n"),
    [
      ["streamRun", "function"],
      ["fetch", "function"],
      ["/avrel/runs/", "string"],
    ],
  ],
];

describe("One Dark Pro syntax highlighting", () => {
  it.each(cases)(
    "accurately highlights %s and preserves the source",
    async (language, code, expected) => {
      const lines = await highlightCode(code, language);
      expect(lines).not.toBeNull();
      expect(lines!.map((line) => line.map((token) => token.content).join("")).join("\n")).toBe(
        code,
      );
      const tokens = lines!.flat();
      for (const [text, kind] of expected) {
        expect(
          tokens.some((token) => token.kind === kind && token.content.includes(text)),
          language + ": expected " + JSON.stringify(text) + " to be " + kind,
        ).toBe(true);
      }
    },
    30000,
  );

  it("returns null for unknown languages and infers file extensions", async () => {
    expect(await highlightCode("plain", "not-a-language")).toBeNull();
    expect(languageFromFilename("src/retry.ts")).toBe("typescript");
    expect(languageFromFilename("README.md")).toBe("markdown");
    expect(languageFromFilename("LICENSE")).toBe("");
    expect(languageFromFilename(undefined)).toBe("");
  });

  it("renders stable lines before and after highlighting", async () => {
    const code = 'const value = "<b>safe</b>";\n\n// done';
    const { container } = render(
      <CodeBlock code={code} language="ts" filename="value.ts" nested />,
    );
    const block = container.querySelector(".avrel-code-block")!;
    expect(container.querySelectorAll(".avrel-code-block__line")).toHaveLength(3);
    await waitFor(() => expect(block.getAttribute("data-state")).toBe("highlighted"), {
      timeout: 15000,
    });
    expect(container.querySelector("pre > code")?.textContent).toBe(code);
    expect(container.querySelector(".avrel-code-block__language")?.textContent).toBe("value.ts");
    expect(block.getAttribute("data-nested")).toBe("true");
    expect(container.querySelector("b")).toBeNull();
  }, 30000);

  it("highlights diffs using the language of each changed file", async () => {
    const content = [
      "diff --git a/app.py b/app.py",
      "--- a/app.py",
      "+++ b/app.py",
      "@@ -1,2 +1,2 @@",
      "-value = False",
      "+value = True",
      " # keep",
      "diff --git a/data.json b/data.json",
      "--- a/data.json",
      "+++ b/data.json",
      "@@ -1 +1 @@",
      '-{"a": 1}',
      '+{"a": 2}',
    ].join("\n");
    const { container } = render(<DiffViewer content={content} />);
    await waitFor(
      () => {
        const comments = Array.from(container.querySelectorAll('[data-syntax="comment"]')).map(
          (node) => node.textContent,
        );
        expect(comments).toContain("# keep");
      },
      { timeout: 15000 },
    );
    expect(screen.getByText("2 additions")).toBeDefined();
    expect(screen.getByText("2 deletions")).toBeDefined();
    expect(
      container.querySelector('.avrel-diff-viewer__stat--add [aria-hidden="true"]')?.textContent,
    ).toBe("+2");
    expect(
      container.querySelector('.avrel-diff-viewer__stat--remove [aria-hidden="true"]')?.textContent,
    ).toBe("-2");
    const jsonKey = Array.from(container.querySelectorAll('[data-syntax="variable"]')).some(
      (node) => node.textContent === '"a"',
    );
    expect(jsonKey).toBe(true);
  }, 30000);
});
