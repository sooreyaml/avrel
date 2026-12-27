"use client";

import { CopyButton } from "@avrel/ui/primitives";
import { useSyncExternalStore } from "react";
import { useRuntimeConfig } from "./shell";

export function CodeSnippet({ code, label }: { code: string; label?: string }) {
  return (
    <div className="code-snippet">
      <div className="code-snippet__header">
        <span>{label ?? "Terminal"}</span>
        <CopyButton getText={() => code} label={"Copy " + (label ?? "command")} />
      </div>
      {/* Keyboard users need to focus the region to scroll long code. */}
      {/* eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex */}
      <pre tabIndex={0}>
        <code>{code}</code>
      </pre>
    </div>
  );
}

const subscribe = () => () => undefined;
export function useOrigin(): string {
  const config = useRuntimeConfig();
  const origin = useSyncExternalStore(
    subscribe,
    () => window.location.origin,
    () => "http://localhost:3000",
  );
  return (config.publicUrl || origin).replace(/\/+$/, "");
}

export function InstallSnippets({ slug }: { slug: string }) {
  const origin = useOrigin();
  return (
    <div className="install-snippets">
      <CodeSnippet
        label="Avrel CLI"
        code={"npx avrel add " + slug + " --registry-url " + origin + "/r"}
      />
      <CodeSnippet label="shadcn CLI" code={"npx shadcn add " + origin + "/r/" + slug + ".json"} />
    </div>
  );
}
