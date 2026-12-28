import type { Metadata } from "next";
import { Suspense } from "react";
import { Gallery } from "../../components/gallery";
import { pageMetadata } from "../../lib/seo";

export const metadata: Metadata = pageMetadata({
  title: "Components",
  description:
    "Browse all 16 accessible Avrel React primitives across Chat & Streaming, Execution, Human-in-the-Loop, and Surfaces & Theme.",
  path: "/components",
});

export default function ComponentsPage() {
  return (
    <div className="page-container gallery-page">
      <div className="page-heading">
        <p className="eyebrow">Component gallery</p>
        <h1>Components</h1>
        <p className="lead">
          Sixteen accessible React primitives for streaming chat, execution traces,
          human-in-the-loop approvals, and rich surfaces.
        </p>
      </div>
      <Suspense fallback={<p className="muted">Loading components…</p>}>
        <Gallery />
      </Suspense>
    </div>
  );
}
