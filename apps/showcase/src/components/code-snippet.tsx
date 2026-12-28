"use client";

import { useState, type MouseEvent } from "react";
import { Icon } from "@avrel/ui/primitives";
import { CodeBlock } from "@avrel/ui/streaming-message";

export const REGISTRY_BASE_URL = "https://avrelkit.com/r";

export function useOrigin(): string {
  return "https://avrelkit.com";
}

export function CopyButtonInline({
  text,
  label = "Copy",
  className = "",
}: {
  text: string;
  label?: string;
  className?: string;
}) {
  const [copied, setCopied] = useState(false);

  async function handleCopy(event: MouseEvent<HTMLButtonElement>) {
    event.stopPropagation();
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard unavailable.
    }
  }

  return (
    <button
      type="button"
      onClick={(event) => void handleCopy(event)}
      className={`copy-btn ${copied ? "copy-btn--copied" : ""} ${className}`.trim()}
      aria-label={copied ? "Copied to clipboard" : label}
    >
      <Icon name={copied ? "check" : "copy"} size={14} />
      <span>{copied ? "Copied" : label}</span>
    </button>
  );
}

export function CodeSnippet({
  label,
  code,
  language,
  nested = false,
}: {
  label: string;
  code: string;
  language: string;
  nested?: boolean;
}) {
  return (
    <div className="code-block">
      <CodeBlock code={code} language={language} title={label} nested={nested} />
    </div>
  );
}

type PackageManager = "pnpm" | "npm" | "yarn" | "bun" | "shadcn";

export function InstallSnippets({ slug }: { slug: string }) {
  const [pm, setPm] = useState<PackageManager>("pnpm");

  const commands: Record<PackageManager, string> = {
    pnpm: `pnpm dlx avrel add ${slug}`,
    npm: `npx avrel add ${slug}`,
    yarn: `yarn dlx avrel add ${slug}`,
    bun: `bunx avrel add ${slug}`,
    shadcn: `npx shadcn@latest add ${REGISTRY_BASE_URL}/${slug}.json`,
  };

  return (
    <div className="install-tabs">
      <CodeBlock
        code={commands[pm]}
        language="bash"
        showLineNumbers={false}
        headerContent={
          <div className="install-tabs__list" role="tablist" aria-label="Package manager">
            {(["pnpm", "npm", "yarn", "bun", "shadcn"] as const).map((item) => (
              <button
                key={item}
                type="button"
                role="tab"
                aria-selected={pm === item}
                data-active={pm === item ? "true" : undefined}
                className="install-tabs__tab"
                onClick={() => setPm(item)}
              >
                {item}
              </button>
            ))}
          </div>
        }
      />
    </div>
  );
}
