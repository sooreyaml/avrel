import type { Metadata } from "next";
import Link from "next/link";
import { CodeSnippet } from "../../components/code-snippet";
import { DocsLayout } from "../../components/docs-layout";
import { HomeInstall } from "../../components/home-install";
import { pageMetadata } from "../../lib/seo";

export const metadata: Metadata = pageMetadata({
  title: "Documentation",
  description:
    "Install @avrel/ui via npm or the shadcn-compatible CLI, connect SSE/WebSocket backends, inspect the protocol, customize themes, and self-host.",
  path: "/docs",
});

const connectedExample = [
  '"use client";',
  "",
  'import { AvrelProvider } from "@avrel/adapters";',
  'import { ConnectedComposer } from "@avrel/ui/composer/connected";',
  'import { ConnectedMessageThread } from "@avrel/ui/message-thread/connected";',
  'import { ThemeProvider } from "@avrel/ui/theme-provider";',
  'import "@avrel/ui/styles.css";',
  "",
  "export function AgentChat() {",
  "  return (",
  '    <ThemeProvider theme="minimal" mode="light">',
  '      <AvrelProvider baseUrl="https://api.avrelkit.com" transport="sse" threadId="thread-1">',
  "        <ConnectedMessageThread />",
  "        <ConnectedComposer />",
  "      </AvrelProvider>",
  "    </ThemeProvider>",
  "  );",
  "}",
].join("\n");

const TOC = [
  { id: "install", label: "Install with npm" },
  { id: "cli", label: "Copy with CLI" },
  { id: "connected", label: "Connected agent" },
  { id: "backend", label: "Reference backend" },
  { id: "theming", label: "Theming" },
  { id: "self-hosting", label: "Self-hosting" },
] as const;

export default function DocsPage() {
  return (
    <DocsLayout
      toc={TOC}
      next={{
        href: "/docs/protocol",
        label: "Protocol",
        eyebrow: "Get Started",
      }}
    >
      <article className="doc-article">
        <header className="doc-header">
          <p className="eyebrow">Documentation</p>
          <h1>Get started with Avrel</h1>
          <p className="doc-header__lead">
            Install the packages or copy component source into any Next.js or Vite application.
          </p>
        </header>

        <section className="docs-section" id="install">
          <h2>1. Install with npm</h2>
          <CodeSnippet
            label="pnpm / npm"
            language="bash"
            code="pnpm add @avrel/ui @avrel/adapters @avrel/protocol"
          />
        </section>

        <section className="docs-section" id="cli">
          <h2>Or copy components with the CLI</h2>
          <HomeInstall />
          <CodeSnippet
            label="Manage installed components"
            language="bash"
            code={"npx avrel list\nnpx avrel diff approval-card"}
          />
          <p className="doc-prose">
            The public registry index is served at{" "}
            <a className="inline-link" href="/r/index.json">
              /r/index.json
            </a>
            .
          </p>
        </section>

        <section className="docs-section" id="connected">
          <h2>2. Render a connected agent</h2>
          <p className="doc-prose">
            Use <code>transport="ws"</code> to connect over WebSockets. Import from{" "}
            <code>@avrel/ui/controlled</code> if you only need controlled components. Explore every
            canonical event in the{" "}
            <Link className="inline-link" href="/docs/protocol">
              Protocol reference
            </Link>
            .
          </p>
          <CodeSnippet label="TSX" language="tsx" code={connectedExample} />
        </section>

        <section className="docs-section" id="backend">
          <h2>3. Run a reference backend</h2>
          <CodeSnippet
            label="Python (FastAPI)"
            language="bash"
            code={
              "cd examples/backends\nuv sync\nuv run uvicorn fastapi_raw_sdk.app:app --host 127.0.0.1 --port 8000"
            }
          />
          <p className="doc-prose">
            Browse the live SSE and WebSocket backend examples in{" "}
            <a
              className="inline-link"
              href="https://github.com/sooreyaml/avrel/tree/main/examples/backends"
              target="_blank"
              rel="noreferrer"
            >
              examples/backends on GitHub
            </a>
            , or try a guided run directly in the{" "}
            <Link className="inline-link" href="/demo">
              interactive Demo
            </Link>
            .
          </p>
        </section>

        <section className="docs-section" id="theming">
          <h2>Theming</h2>
          <p className="doc-prose">
            Avrel ships with <strong>Minimal</strong> (light-first with a clean dark pair),{" "}
            <strong>Studio</strong>, and <strong>Terminal</strong> presets. Open the palette icon in
            the top bar to live-edit tokens and copy the generated CSS.
          </p>
        </section>

        <section className="docs-section" id="self-hosting">
          <h2>Self-hosting</h2>
          <p className="doc-prose">
            The Showcase, Storybook, and optional FastAPI reference backend run as Docker containers
            behind Coolify and Traefik. The browser Demo works completely offline with zero API
            keys.
          </p>
        </section>
      </article>
    </DocsLayout>
  );
}
