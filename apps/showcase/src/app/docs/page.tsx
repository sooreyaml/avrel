import type { Metadata } from "next";
import Link from "next/link";
import { CodeSnippet } from "../../components/code-snippet";
import { HomeInstall } from "../../components/home-install";

export const metadata: Metadata = { title: "Documentation" };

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
  '      <AvrelProvider baseUrl="http://localhost:8000" transport="sse" threadId="thread-1">',
  "        <ConnectedMessageThread />",
  "        <ConnectedComposer />",
  "      </AvrelProvider>",
  "    </ThemeProvider>",
  "  );",
  "}",
].join("\n");

export default function DocsPage() {
  return (
    <article className="docs">
      <div className="page-heading">
        <p className="eyebrow">Documentation</p>
        <h1>Get started with Avrel</h1>
        <p className="lead">
          Install the packages or copy component source into a Next.js or Vite application.
        </p>
      </div>
      <section className="section">
        <h2>1. Install with npm</h2>
        <CodeSnippet label="npm" code="npm install @avrel/ui @avrel/adapters @avrel/protocol" />
      </section>
      <section className="section">
        <h2>Or copy components with the CLI</h2>
        <HomeInstall />
        <CodeSnippet
          label="Manage installed components"
          code={"npx avrel list\nnpx avrel diff approval-card"}
        />
        <p>
          The public registry is available at{" "}
          <a className="text-link" href="/r/index.json">
            /r/index.json
          </a>
          .
        </p>
      </section>
      <section className="section">
        <h2>2. Render a connected agent</h2>
        <p>
          Use <code>transport="ws"</code> to connect over WebSockets. Import from{" "}
          <code>@avrel/ui/controlled</code> if you only need controlled components.
        </p>
        <CodeSnippet label="TSX" code={connectedExample} />
      </section>
      <section className="section">
        <h2>3. Run a reference backend</h2>
        <CodeSnippet
          label="Python"
          code={
            "cd examples/backends\nuv sync\nuv run uvicorn fastapi_raw_sdk.app:app --host 127.0.0.1 --port 8000"
          }
        />
        <p>
          Open the{" "}
          <Link className="text-link" href="/workspace">
            workspace
          </Link>
          , enter the backend URL, and choose <strong>Live backend</strong>.
        </p>
      </section>
      <section className="section">
        <h2>Theming</h2>
        <p>
          Avrel includes Minimal, Studio, and Terminal presets, each with light and dark modes. Use{" "}
          <strong>Customize theme</strong> in the header to edit tokens and copy the resulting CSS.
        </p>
      </section>
      <section className="section">
        <h2>Self-hosting</h2>
        <p>
          The Showcase, Storybook, and optional reference backend run as Docker containers behind
          Coolify and Traefik. Replay mode works without a backend or API keys.
        </p>
      </section>
    </article>
  );
}
