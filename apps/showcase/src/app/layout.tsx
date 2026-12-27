import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "@avrel/ui/styles.css";
import "./globals.css";
import { Shell } from "../components/shell";

export const metadata: Metadata = {
  title: { default: "Avrel — Agentic UI components", template: "%s · Avrel" },
  description:
    "Open-source UI components and a streaming protocol for building agentic interfaces.",
  icons: { icon: "/icon.svg" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <Shell>{children}</Shell>
      </body>
    </html>
  );
}
