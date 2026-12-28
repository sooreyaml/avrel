import type { Metadata } from "next";
import { Suspense } from "react";
import { DemoExperience } from "../../components/demo-experience";
import { pageMetadata } from "../../lib/seo";

export const metadata: Metadata = pageMetadata({
  title: "Demo",
  description:
    "Pick an agent scenario, press Run, watch streaming, reasoning, plans, and tool calls unfold, and approve, edit, or deny human-in-the-loop actions.",
  path: "/demo",
});

export default function DemoPage() {
  return (
    <Suspense
      fallback={
        <div className="page-container">
          <p className="muted">Loading demo…</p>
        </div>
      }
    >
      <DemoExperience />
    </Suspense>
  );
}
