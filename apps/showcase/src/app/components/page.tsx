import type { Metadata } from "next";
import { StackedComponents } from "../../components/stacked-components";
import { pageMetadata } from "../../lib/seo";

export const metadata: Metadata = pageMetadata({
  title: "Components",
  description:
    "Browse all 16 accessible Avrel React primitives across Chat & Streaming, Execution, Human-in-the-Loop, and Surfaces & Theme.",
  path: "/components",
});

export default function ComponentsPage() {
  return <StackedComponents />;
}
