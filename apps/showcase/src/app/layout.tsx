import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "@avrel/ui/styles.css";
import "./globals.css";
import { Shell } from "../components/shell";

const SITE_URL = (process.env["AVREL_PUBLIC_URL"] || "https://avrelkit.com").replace(/\/$/, "");

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: "Avrel — Agentic UI components", template: "%s · Avrel" },
  description:
    "Open-source React primitives and a resumable streaming protocol for building agentic interfaces that reason, act, and ask.",
  alternates: { canonical: "/" },
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "any" },
      { url: "/icon.svg", type: "image/svg+xml" },
    ],
  },
  openGraph: {
    type: "website",
    siteName: "Avrel",
    title: "Avrel — Agentic UI components",
    description:
      "Open-source React primitives and a resumable streaming protocol for building agentic interfaces that reason, act, and ask.",
    url: "/",
    images: [
      {
        url: "/og.png",
        width: 1200,
        height: 630,
        alt: "Avrel — Agentic UI components and streaming protocol",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "Avrel — Agentic UI components",
    description:
      "Open-source React primitives and a resumable streaming protocol for building agentic interfaces.",
    images: ["/og.png"],
  },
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
