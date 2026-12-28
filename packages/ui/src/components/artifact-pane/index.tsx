"use client";

import {
  forwardRef,
  lazy,
  useId,
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from "react";

import { cn } from "../../lib/cn.js";
import { Icon } from "../../primitives/icons.js";
import { useControllableState, useMediaQuery } from "../../lib/hooks.js";
import type { AvrelElementProps } from "../../lib/interaction.js";
import { Button } from "../../primitives/controls.js";
import { Checkbox } from "../../primitives/checkbox.js";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "../../primitives/dialog.js";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../../primitives/tabs.js";
import { CopyButton, ErrorBanner, panelClass, StatusBadge } from "../../primitives/surface.js";

import type { CodeTheme } from "../streaming-message/highlighter.js";
import { LazyDiff } from "../draft-review-card/lazy-diff.js";
import { languageFromFilename } from "../../lib/code-language.js";
import { HtmlSandbox } from "./html-sandbox.js";

const LazyMarkdown = lazy(() =>
  import("../streaming-message/index.js").then((module) => ({ default: module.StreamingMessage })),
);

const CodeBlock = lazy(() =>
  import("../streaming-message/code-block.js").then((module) => ({ default: module.CodeBlock })),
);

export type AvrelArtifactKind = "code" | "markdown" | "html" | "diff";
export type AvrelArtifactMode = "code" | "preview" | "diff";

export interface AvrelArtifact {
  id: string;
  kind: AvrelArtifactKind;
  title: string;
  content: string;
  language?: string | null;
  filename?: string | null;
  status?: "streaming" | "complete";
}

export interface ArtifactPaneProps extends Omit<AvrelElementProps, "onSelect"> {
  artifacts: readonly AvrelArtifact[];
  activeId?: string;
  onSelect?: (id: string) => void;
  onClose?: () => void;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  mode?: AvrelArtifactMode;
  onModeChange?: (mode: AvrelArtifactMode) => void;
  resizable?: boolean;
  defaultWidthPercent?: number;
  minWidthPercent?: number;
  maxWidthPercent?: number;
  onWidthChange?: (width: number) => void;
  codeTheme?: CodeTheme;
  error?: string | null;
  /** Main content displayed beside the artifact pane on desktop. */
  children?: ReactNode;
}

const MIN = 20;
const MAX = 80;

function resolveArtifact(
  artifacts: readonly AvrelArtifact[],
  activeId: string | undefined,
  previousId: string | undefined,
): AvrelArtifact | undefined {
  return (
    (activeId !== undefined ? artifacts.find((a) => a.id === activeId) : undefined) ??
    (previousId !== undefined ? artifacts.find((a) => a.id === previousId) : undefined) ??
    artifacts[0]
  );
}

function defaultMode(kind: AvrelArtifactKind): AvrelArtifactMode {
  switch (kind) {
    case "code":
      return "code";
    case "markdown":
    case "html":
      return "preview";
    case "diff":
      return "diff";
  }
}

const EXTENSION: Record<AvrelArtifactKind, string> = {
  code: "txt",
  markdown: "md",
  html: "html",
  diff: "diff",
};
const MIME: Record<AvrelArtifactKind, string> = {
  code: "text/plain",
  markdown: "text/markdown",
  html: "text/html",
  diff: "text/x-diff",
};

export function artifactFilename(artifact: AvrelArtifact): string {
  const raw = artifact.filename || artifact.title || "artifact";
  let cleaned = "";
  for (const char of raw) {
    cleaned += char.charCodeAt(0) < 32 || /[\\/:*?"<>|]/.test(char) ? "_" : char;
  }
  cleaned = cleaned.replace(/^\.+/, "").trim() || "artifact";
  if (artifact.filename) return cleaned;
  return `${cleaned}.${EXTENSION[artifact.kind]}`;
}

function useBatchedArtifact(content: string, id: string | undefined, streaming: boolean): string {
  const [state, setState] = useState({ content, id });
  if (!streaming && (state.content !== content || state.id !== id)) {
    setState({ content, id });
  }
  const latest = useRef({ content, id });
  const frame = useRef<number | null>(null);

  useEffect(() => {
    latest.current = { content, id };
    if (!streaming || typeof requestAnimationFrame !== "function") {
      if (frame.current !== null) cancelAnimationFrame(frame.current);
      frame.current = null;
      return;
    }
    if (frame.current === null) {
      frame.current = requestAnimationFrame(() => {
        frame.current = null;
        setState(latest.current);
      });
    }
  }, [content, id, streaming]);

  useEffect(
    () => () => {
      if (frame.current !== null) cancelAnimationFrame(frame.current);
    },
    [],
  );

  if (!streaming || state.id !== id || typeof requestAnimationFrame !== "function") return content;
  return state.content;
}

export const ArtifactPane = forwardRef<HTMLElement, ArtifactPaneProps>(function ArtifactPane(
  {
    artifacts,
    activeId,
    onSelect,
    onClose,
    open: openProp,
    onOpenChange,
    mode: modeProp,
    onModeChange,
    resizable = true,
    defaultWidthPercent = 45,
    minWidthPercent = MIN,
    maxWidthPercent = MAX,
    onWidthChange,
    codeTheme,
    error,
    children,
    className,
    ...rest
  },
  ref,
) {
  const mobile = useMediaQuery("(max-width: 767px)");
  const [open, setOpen] = useControllableState(openProp, true, onOpenChange);
  const [fullscreen, setFullscreen] = useState(false);
  const [selected, setSelected] = useState<string | undefined>(undefined);
  const [localMode, setLocalMode] = useState<{ id: string; mode: AvrelArtifactMode } | null>(null);
  const [autoTail, setAutoTail] = useState(true);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);

  const min = Math.max(0, Math.min(minWidthPercent, maxWidthPercent));
  const max = Math.min(100, Math.max(minWidthPercent, maxWidthPercent));
  const clamp = useCallback(
    (value: number) => Math.round(Math.min(max, Math.max(min, value))),
    [min, max],
  );
  const [width, setWidth] = useState(() =>
    clamp(Number.isFinite(defaultWidthPercent) ? defaultWidthPercent : 45),
  );

  const artifact = resolveArtifact(artifacts, activeId, selected);
  const streaming = artifact?.status === "streaming";
  const content = useBatchedArtifact(artifact?.content ?? "", artifact?.id, streaming);
  const layout = useRef<HTMLDivElement | null>(null);
  const viewport = useRef<HTMLDivElement | null>(null);
  const restoreFocus = useRef<HTMLElement | null>(null);
  const reopen = useRef<HTMLButtonElement | null>(null);

  const mode: AvrelArtifactMode =
    modeProp ??
    (artifact && localMode?.id === artifact.id
      ? localMode.mode
      : defaultMode(artifact?.kind ?? "code"));

  useEffect(() => {
    const element = viewport.current;
    if (element && streaming && autoTail) element.scrollTop = element.scrollHeight;
  }, [content, streaming, autoTail, fullscreen, mobile]);

  const resize = (next: number) => {
    const value = clamp(next);
    setWidth(value);
    onWidthChange?.(value);
  };

  const close = () => {
    setFullscreen(false);
    setOpen(false);
    onClose?.();
  };

  const rememberFocus = () => {
    const active = document.activeElement;
    restoreFocus.current = active instanceof HTMLElement ? active : null;
  };

  const select = (id: string) => {
    setSelected(id);
    setLocalMode(null);
    setDownloadError(null);
    onSelect?.(id);
  };

  const setMode = (next: AvrelArtifactMode) => {
    if (artifact) setLocalMode({ id: artifact.id, mode: next });
    onModeChange?.(next);
  };

  const download = () => {
    if (!artifact) return;
    try {
      const blob = new Blob([artifact.content], {
        type: `${MIME[artifact.kind]};charset=utf-8`,
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = artifactFilename(artifact);
      link.rel = "noopener";
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 0);
      setDownloadError(null);
    } catch {
      setDownloadError("Unable to download this artifact.");
    }
  };

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.focus();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    setDragging(true);
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!dragging) return;
    const rect = layout.current?.getBoundingClientRect();
    if (!rect || rect.width === 0) return;
    resize(((rect.right - event.clientX) / rect.width) * 100);
  };
  const endDrag = (event: PointerEvent<HTMLDivElement>) => {
    if (!dragging) return;
    if (event.currentTarget.hasPointerCapture?.(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    setDragging(false);
  };
  const onSeparatorKey = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = event.shiftKey ? 10 : 2;
    switch (event.key) {
      case "ArrowLeft":
        resize(width + step);
        break;
      case "ArrowRight":
        resize(width - step);
        break;
      case "Home":
        resize(min);
        break;
      case "End":
        resize(max);
        break;
      default:
        return;
    }
    event.preventDefault();
  };

  const overlay = mobile || fullscreen;
  const state = !open
    ? "closed"
    : fullscreen
      ? "fullscreen"
      : mobile
        ? "mobile-sheet"
        : error
          ? "error"
          : streaming
            ? "streaming"
            : artifact
              ? "ready"
              : "empty";

  const renderContent = (item: AvrelArtifact): ReactNode => {
    if (mode === "diff" && item.kind === "diff") {
      return (
        <LazyDiff
          content={content}
          label={`Diff for ${item.title || "artifact"}`}
          {...(item.language ? { language: item.language } : {})}
          {...(item.filename ? { filename: item.filename } : {})}
        />
      );
    }
    if (mode === "preview" && item.kind === "html") {
      return <HtmlSandbox html={content} title={`Preview of ${item.title || "HTML artifact"}`} />;
    }
    if (mode === "preview" && item.kind === "markdown") {
      return (
        <Suspense fallback={<pre className="avrel-panel-code">{content}</pre>}>
          <LazyMarkdown content={content} isStreaming={streaming} />
        </Suspense>
      );
    }
    const language =
      item.language ||
      (item.kind === "html"
        ? "html"
        : item.kind === "markdown"
          ? "markdown"
          : item.kind === "diff"
            ? "diff"
            : languageFromFilename(item.filename));
    const filename = item.filename || (languageFromFilename(item.title) ? item.title : "");
    return (
      <Suspense fallback={<pre className="avrel-panel-code">{content}</pre>}>
        <CodeBlock
          code={content}
          language={language}
          isOpen={streaming}
          nested
          {...(filename ? { filename } : {})}
          {...(codeTheme ? { codeTheme } : {})}
        />
      </Suspense>
    );
  };

  const instanceId = useId();

  const body = (
    <>
      <div className="avrel-artifact-pane__header">
        <div className="avrel-artifact-pane__heading">
          <h3 className="avrel-panel-title">Artifacts</h3>
          {streaming ? (
            <StatusBadge tone="running" pulse>
              Streaming
            </StatusBadge>
          ) : null}
        </div>
        {artifact ? (
          <div className="avrel-artifact-pane__modes" role="group" aria-label="Artifact view">
            {artifact.kind !== "code" ? (
              <Button
                size="sm"
                variant={mode !== "code" ? "primary" : "ghost"}
                className="avrel-artifact-pane__mode-btn"
                aria-pressed={mode !== "code"}
                onClick={() => setMode(defaultMode(artifact.kind))}
              >
                {artifact.kind === "diff" ? "Diff" : "Preview"}
              </Button>
            ) : null}
            <Button
              size="sm"
              variant={mode === "code" ? "primary" : "ghost"}
              className="avrel-artifact-pane__mode-btn"
              aria-pressed={mode === "code"}
              onClick={() => setMode("code")}
            >
              Source
            </Button>
          </div>
        ) : null}
        <div className="avrel-artifact-pane__toolbar" role="toolbar" aria-label="Artifact actions">
          {artifact ? (
            <>
              <CopyButton getText={() => artifact.content} label="Copy artifact" iconOnly />
              <Button
                size="icon"
                variant="ghost"
                className="avrel-artifact-pane__icon-btn"
                aria-label="Download artifact"
                title="Download artifact"
                onClick={download}
              >
                <Icon name="download" size={14} />
              </Button>
            </>
          ) : null}
          <Button
            size="icon"
            variant="ghost"
            className="avrel-artifact-pane__icon-btn"
            aria-label={fullscreen ? "Exit fullscreen" : "Fullscreen"}
            title={fullscreen ? "Exit fullscreen" : "Fullscreen"}
            aria-pressed={fullscreen}
            onClick={() => {
              if (!fullscreen) rememberFocus();
              setFullscreen((value) => !value);
            }}
          >
            <Icon name="expand" size={14} />
          </Button>
          <Button
            size="icon"
            variant="ghost"
            className="avrel-artifact-pane__icon-btn"
            aria-label={fullscreen && !mobile ? "Exit fullscreen" : "Close artifacts"}
            title={fullscreen && !mobile ? "Exit fullscreen" : "Close artifacts"}
            onClick={() => {
              if (fullscreen && !mobile) setFullscreen(false);
              else close();
            }}
          >
            <Icon name="close" size={16} />
          </Button>
        </div>
      </div>

      {error ? <ErrorBanner>{error}</ErrorBanner> : null}
      {downloadError ? <ErrorBanner>{downloadError}</ErrorBanner> : null}

      {artifact ? (
        <Tabs className="avrel-artifact-pane__tabs" value={artifact.id} onValueChange={select}>
          {artifacts.length > 1 ? (
            <TabsList aria-label="Artifacts" className="avrel-artifact-pane__tablist">
              {artifacts.map((item) => (
                <TabsTrigger
                  key={item.id}
                  value={item.id}
                  className="avrel-artifact-pane__tab"
                  title={item.title || "Untitled artifact"}
                >
                  <Icon
                    name={item.kind === "code" || item.kind === "diff" ? "code" : "file"}
                    size={16}
                  />
                  <span>{item.title || "Untitled artifact"}</span>
                </TabsTrigger>
              ))}
            </TabsList>
          ) : null}
          <TabsContent value={artifact.id} className="avrel-artifact-pane__tabpanel">
            {streaming ? (
              <div className="avrel-artifact-pane__viewbar">
                <div className="avrel-artifact-pane__tail">
                  <Checkbox
                    id={instanceId}
                    checked={autoTail}
                    onCheckedChange={(checked) => setAutoTail(checked === true)}
                  />
                  <label htmlFor={instanceId}>Auto-tail</label>
                </div>
              </div>
            ) : null}
            {/* eslint-disable jsx-a11y/no-noninteractive-tabindex */}
            <div
              tabIndex={0}
              ref={viewport}
              className="avrel-artifact-pane__content"
              data-mode={mode}
              role="region"
              aria-label={`${artifact.title || "Artifact"} content`}
              onScroll={(event) => {
                if (!streaming || !autoTail) return;
                const el = event.currentTarget;
                if (el.scrollHeight - el.scrollTop - el.clientHeight > 48) setAutoTail(false);
              }}
            >
              {renderContent(artifact)}
            </div>
            {/* eslint-enable jsx-a11y/no-noninteractive-tabindex */}
          </TabsContent>
        </Tabs>
      ) : !error ? (
        <p className="avrel-panel-text">No artifacts yet.</p>
      ) : null}
    </>
  );

  const portal = overlay ? (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          if (fullscreen && !mobile) setFullscreen(false);
          else close();
        }
      }}
    >
      <DialogContent
        ref={ref as never}
        {...(rest as object)}
        variant="artifact"
        hideClose
        closeLabel={fullscreen && !mobile ? "Exit fullscreen" : "Close artifacts"}
        className={cn(panelClass("artifact-pane", className), "avrel-artifact-pane--overlay")}
        data-avrel-component="artifact-pane"
        data-state={state}
        data-presentation={fullscreen ? "fullscreen" : "mobile-sheet"}
        onCloseAutoFocus={(event) => {
          const target = restoreFocus.current;
          if (target?.isConnected) {
            event.preventDefault();
            target.focus();
          } else if (reopen.current) {
            event.preventDefault();
            reopen.current.focus();
          }
          restoreFocus.current = null;
        }}
      >
        <DialogTitle className="avrel-visually-hidden">Artifacts</DialogTitle>
        <DialogDescription className="avrel-visually-hidden">
          View, copy, or download artifacts created by the agent.
        </DialogDescription>
        {body}
      </DialogContent>
    </Dialog>
  ) : null;

  if (!open) {
    return (
      <div className="avrel-artifact-pane__layout" ref={layout}>
        {children !== undefined ? (
          <div className="avrel-artifact-pane__main">{children}</div>
        ) : null}
        <div
          className="avrel-artifact-pane__closed"
          data-avrel-component="artifact-pane"
          data-state="closed"
        >
          <Button
            ref={reopen}
            size="sm"
            onClick={() => {
              rememberFocus();
              setOpen(true);
            }}
          >
            Open artifacts{artifacts.length ? ` (${artifacts.length})` : ""}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div
      className="avrel-artifact-pane__layout"
      ref={layout}
      data-dragging={dragging ? "true" : undefined}
    >
      {children !== undefined ? <div className="avrel-artifact-pane__main">{children}</div> : null}
      {overlay ? (
        portal
      ) : (
        <section
          {...rest}
          ref={ref}
          aria-label={rest["aria-label"] ?? "Artifacts"}
          className={panelClass("artifact-pane", className)}
          style={{
            ...rest.style,
            ...(resizable || children !== undefined
              ? { flexBasis: `${width}%`, flexGrow: children === undefined ? 1 : 0 }
              : {}),
          }}
          data-avrel-component="artifact-pane"
          data-state={state}
          data-presentation="split"
        >
          {!overlay && resizable ? (
            // A focusable separator is an interactive widget according to WAI-ARIA.
            /* eslint-disable jsx-a11y/no-noninteractive-element-interactions, jsx-a11y/no-noninteractive-tabindex */
            <div
              tabIndex={0}
              className="avrel-artifact-pane__separator"
              role="separator"
              aria-label="Resize artifact pane"
              aria-orientation="vertical"
              aria-valuemin={min}
              aria-valuemax={max}
              aria-valuenow={width}
              aria-valuetext={`Artifact pane ${width}%`}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={endDrag}
              onPointerCancel={endDrag}
              onKeyDown={onSeparatorKey}
            />
          ) : /* eslint-enable jsx-a11y/no-noninteractive-element-interactions, jsx-a11y/no-noninteractive-tabindex */

          null}
          {body}
        </section>
      )}
    </div>
  );
});

export { HtmlSandbox, buildSandboxDocument, ARTIFACT_HTML_CSP } from "./html-sandbox.js";
