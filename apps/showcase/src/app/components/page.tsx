import type { Metadata } from "next";
import { Suspense } from "react";
import { Gallery } from "../../components/gallery";

export const metadata: Metadata = { title: "Components" };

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
