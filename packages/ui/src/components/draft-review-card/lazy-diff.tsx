"use client";

import { Component, lazy, Suspense, type ReactNode } from "react";

import { ErrorBanner } from "../../primitives/surface.js";

const LazyDiffViewer = lazy(() => import("./diff-viewer.js"));

class DiffBoundary extends Component<
  { fallback: ReactNode; children: ReactNode },
  { failed: boolean }
> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

export function LazyDiff({
  content,
  label,
  language,
  filename,
}: {
  content: string;
  label?: string;
  language?: string;
  filename?: string;
}): ReactNode {
  return (
    <DiffBoundary
      fallback={
        <div className="avrel-panel-body">
          <ErrorBanner>Unable to load the diff viewer. Showing the raw diff.</ErrorBanner>
          <pre className="avrel-panel-code">{content}</pre>
        </div>
      }
    >
      <Suspense
        fallback={
          <p className="avrel-panel-text" role="status">
            Loading diff…
          </p>
        }
      >
        <LazyDiffViewer
          content={content}
          {...(label ? { label } : {})}
          {...(language ? { language } : {})}
          {...(filename ? { filename } : {})}
        />
      </Suspense>
    </DiffBoundary>
  );
}
