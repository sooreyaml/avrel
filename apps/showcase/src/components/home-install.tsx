"use client";

import { useState } from "react";
import { CodeSnippet, REGISTRY_BASE_URL } from "./code-snippet";

export function HomeInstallPill({ command = "npx avrel init" }: { command?: string }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(command);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard unavailable.
    }
  }

  return (
    <button
      type="button"
      onClick={() => void copy()}
      className="cli-pill"
      aria-label={copied ? "Copied command" : `Copy ${command}`}
    >
      <span className="cli-pill__prompt" aria-hidden="true">
        $
      </span>
      <code className="cli-pill__cmd">{command}</code>
      <span className="cli-pill__action">
        {copied ? (
          <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <path
              d="M3.5 8.5L6.5 11.5L12.5 4.5"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        ) : (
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
        )}
      </span>
    </button>
  );
}

export function HomeInstall() {
  return (
    <CodeSnippet
      label="CLI quick start"
      code={`npx avrel init --registry-url ${REGISTRY_BASE_URL}\nnpx avrel add streaming-message composer approval-card`}
    />
  );
}
