"use client";
import { CodeSnippet, useOrigin } from "./code-snippet";

export function HomeInstall() {
  const origin = useOrigin();
  return (
    <CodeSnippet
      label="Quick start"
      code={
        "npx avrel init --registry-url " +
        origin +
        "/r\nnpx avrel add streaming-message composer approval-card"
      }
    />
  );
}
