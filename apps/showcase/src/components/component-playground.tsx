"use client";

import { useState, type ReactNode } from "react";
import type { CatalogEntry } from "../lib/catalog";
import { CodeSnippet, CopyButtonInline } from "./code-snippet";
import { ComponentPreview, type PreviewState } from "./component-preview";

type StageTab = "preview" | "code";
type Viewport = "desktop" | "tablet" | "mobile";
type UsageTab = "controlled" | "connected";

const STATE_SUPPORTED = new Set([
  "streaming-message",
  "tool-call-card",
  "reasoning-block",
  "connector-status-bar",
]);

export function ComponentPlayground({
  component,
  installSlot,
}: {
  component: CatalogEntry;
  installSlot?: ReactNode;
}) {
  const [stageTab, setStageTab] = useState<StageTab>("preview");
  const [viewport, setViewport] = useState<Viewport>("desktop");
  const [previewState, setPreviewState] = useState<PreviewState>("default");
  const [replayKey, setReplayKey] = useState(0);
  const [usageTab, setUsageTab] = useState<UsageTab>("controlled");

  const hasConnected = component.slug !== "theme-provider";
  const hasStates = STATE_SUPPORTED.has(component.slug);

  const controlledCode = [
    "import { " + component.name + ' } from "@avrel/ui/' + component.slug + '";',
    'import "@avrel/ui/styles.css";',
    "",
    "export function Example() {",
    "  return <" + component.name + " /* props */ />;",
    "}",
  ].join("\n");

  const connectedCode = [
    'import { AvrelProvider } from "@avrel/adapters";',
    "import { Connected" + component.name + ' } from "@avrel/ui/' + component.slug + '/connected";',
    'import "@avrel/ui/styles.css";',
    "",
    "export function ConnectedExample() {",
    "  return (",
    '    <AvrelProvider baseUrl="https://api.avrelkit.com" transport="sse" threadId="thr_1">',
    "      <Connected" + component.name + " />",
    "    </AvrelProvider>",
    "  );",
    "}",
  ].join("\n");

  return (
    <>
      <section className="playground" aria-labelledby="preview-heading">
        <h2 id="preview-heading" className="sr-only">
          Interactive preview
        </h2>
        <div className="playground__toolbar">
          <div className="segmented" role="tablist" aria-label="Stage view">
            <button
              type="button"
              role="tab"
              aria-selected={stageTab === "preview"}
              data-active={stageTab === "preview" ? "true" : undefined}
              className="segmented__btn"
              onClick={() => setStageTab("preview")}
            >
              Preview
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={stageTab === "code"}
              data-active={stageTab === "code" ? "true" : undefined}
              className="segmented__btn"
              onClick={() => setStageTab("code")}
            >
              Code
            </button>
          </div>

          <div className="playground__controls">
            {stageTab === "preview" && hasStates ? (
              <div className="segmented" role="group" aria-label="Component state">
                {component.slug === "streaming-message" ? (
                  <button
                    type="button"
                    className="segmented__btn"
                    onClick={() => {
                      setPreviewState("default");
                      setReplayKey((k) => k + 1);
                    }}
                  >
                    ↻ Replay stream
                  </button>
                ) : null}
                <button
                  type="button"
                  className="segmented__btn"
                  aria-pressed={previewState === "default"}
                  data-active={previewState === "default" ? "true" : undefined}
                  onClick={() => setPreviewState("default")}
                >
                  Complete
                </button>
                <button
                  type="button"
                  className="segmented__btn"
                  aria-pressed={previewState === "streaming"}
                  data-active={previewState === "streaming" ? "true" : undefined}
                  onClick={() => {
                    setPreviewState("streaming");
                    setReplayKey((k) => k + 1);
                  }}
                >
                  {component.slug === "reasoning-block" ? "Thinking" : "Streaming"}
                </button>
                {component.slug !== "reasoning-block" ? (
                  <button
                    type="button"
                    className="segmented__btn"
                    aria-pressed={previewState === "error"}
                    data-active={previewState === "error" ? "true" : undefined}
                    onClick={() => setPreviewState("error")}
                  >
                    Error
                  </button>
                ) : null}
              </div>
            ) : null}

            {stageTab === "preview" ? (
              <div
                className="segmented playground__viewports"
                role="group"
                aria-label="Viewport size"
              >
                {(["desktop", "tablet", "mobile"] as const).map((vp) => (
                  <button
                    key={vp}
                    type="button"
                    className="segmented__btn"
                    aria-pressed={viewport === vp}
                    data-active={viewport === vp ? "true" : undefined}
                    onClick={() => setViewport(vp)}
                  >
                    {vp === "desktop" ? "Desktop" : vp === "tablet" ? "Tablet" : "Mobile"}
                  </button>
                ))}
              </div>
            ) : null}

            <CopyButtonInline text={controlledCode} label="Copy" />
          </div>
        </div>

        {stageTab === "preview" ? (
          <div className="playground__stage">
            <div className={"playground__frame playground__frame--" + viewport}>
              <ComponentPreview
                slug={component.slug}
                variant="full"
                previewState={previewState}
                replayKey={replayKey}
              />
            </div>
          </div>
        ) : (
          <div className="playground__code-wrap">
            <CodeSnippet label="TSX" language="tsx" code={controlledCode} nested />
          </div>
        )}
      </section>

      {installSlot}

      <section className="docs-section" id="usage" aria-labelledby="usage-heading">
        <div className="docs-section__row">
          <h2 id="usage-heading">Usage</h2>
          {hasConnected ? (
            <div className="segmented" role="tablist" aria-label="Usage mode">
              <button
                type="button"
                role="tab"
                aria-selected={usageTab === "controlled"}
                data-active={usageTab === "controlled" ? "true" : undefined}
                className="segmented__btn"
                onClick={() => setUsageTab("controlled")}
              >
                Controlled
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={usageTab === "connected"}
                data-active={usageTab === "connected" ? "true" : undefined}
                className="segmented__btn"
                onClick={() => setUsageTab("connected")}
              >
                Connected
              </button>
            </div>
          ) : null}
        </div>
        <CodeSnippet
          label={usageTab === "controlled" ? "Controlled TSX" : "Connected TSX"}
          language="tsx"
          code={usageTab === "controlled" || !hasConnected ? controlledCode : connectedCode}
        />
      </section>
    </>
  );
}
