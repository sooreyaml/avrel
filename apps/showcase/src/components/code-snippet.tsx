"use client";

import { useState } from "react";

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

  async function handleCopy() {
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
      onClick={() => void handleCopy()}
      className={`copy-btn ${copied ? "copy-btn--copied" : ""} ${className}`.trim()}
      aria-label={copied ? "Copied to clipboard" : label}
    >
      {copied ? (
        <>
          <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <path
              d="M3.5 8.5L6.5 11.5L12.5 4.5"
              stroke="currentColor"
              strokeWidth="1.75"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          <span>Copied</span>
        </>
      ) : (
        <>
          <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <rect
              x="5.5"
              y="5.5"
              width="7.5"
              height="7.5"
              rx="1.5"
              stroke="currentColor"
              strokeWidth="1.4"
            />
            <path
              d="M10.5 5.5V4C10.5 3.17 9.83 2.5 9 2.5H4C3.17 2.5 2.5 3.17 2.5 4V9C2.5 9.83 3.17 10.5 4 10.5H5.5"
              stroke="currentColor"
              strokeWidth="1.4"
            />
          </svg>
          <span>{label}</span>
        </>
      )}
    </button>
  );
}

export function CodeSnippet({ label, code }: { label: string; code: string }) {
  return (
    <div className="code-block">
      <div className="code-block__header">
        <span className="code-block__label">{label}</span>
        <CopyButtonInline text={code} label="Copy" />
      </div>
      <pre className="code-block__pre">
        <code>{code}</code>
      </pre>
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
      <div className="install-tabs__bar" role="tablist" aria-label="Package manager">
        <div className="install-tabs__list">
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
        <CopyButtonInline text={commands[pm]} label="Copy" />
      </div>
      <pre className="install-tabs__code">
        <code>{commands[pm]}</code>
      </pre>
    </div>
  );
}
