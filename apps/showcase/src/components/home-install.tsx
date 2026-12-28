"use client";

import { useState } from "react";
import { Icon } from "@avrel/ui/primitives";
import { HighlightedCode } from "@avrel/ui/streaming-message";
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
      <code className="cli-pill__cmd">
        <HighlightedCode code={command} language="bash" />
      </code>
      <span className="cli-pill__action">
        <Icon name={copied ? "check" : "copy"} size={14} />
      </span>
    </button>
  );
}

export function HomeInstall() {
  return (
    <CodeSnippet
      label="CLI quick start"
      language="bash"
      code={`npx avrel init --registry-url ${REGISTRY_BASE_URL}\nnpx avrel add streaming-message composer approval-card`}
    />
  );
}
