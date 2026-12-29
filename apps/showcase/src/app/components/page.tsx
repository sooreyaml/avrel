import type { Metadata } from "next";
import { Suspense } from "react";
import { BentoGallery } from "../../components/bento-gallery";
import { pageMetadata } from "../../lib/seo";

export const metadata: Metadata = pageMetadata({
  title: "Components",
  description:
    "Browse all 16 accessible Avrel React primitives across Chat & Streaming, Execution, Human-in-the-Loop, and Surfaces & Theme.",
  path: "/components",
});

export default function ComponentsPage() {
  return (
    <Suspense
      fallback={
        <div className="page-container">
          <p className="muted">Loading components…</p>
        </div>
      }
    >
      <BentoGallery />
    </Suspense>
  );
}
