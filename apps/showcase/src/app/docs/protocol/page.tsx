import type { Metadata } from "next";
import { AVREL_EVENT_TYPES } from "@avrel/protocol";
import { CodeSnippet } from "../../../components/code-snippet";
import { DocsLayout } from "../../../components/docs-layout";
import { ProtocolExplorer } from "../../../components/protocol-explorer";
import { readFixture, readScenarioTraces } from "../../../lib/fixtures-server";
import { SCENARIOS } from "../../../lib/scenarios";
import { pageMetadata } from "../../../lib/seo";

export const metadata: Metadata = pageMetadata({
  title: "Protocol",
  description:
    "Inspect canonical Avrel v1 streaming protocol events, JSON payloads, and SSE/WebSocket transport contracts.",
  path: "/docs/protocol",
});

const TOC = [
  { id: "explorer", label: "Trace explorer" },
  { id: "events", label: "Event types" },
  { id: "transports", label: "Transports" },
] as const;

export default function DocsProtocolPage() {
  const traces = [
    ...readScenarioTraces().map((t) => ({
      id: t.id,
      title: SCENARIOS[t.id].title,
      jsonl: t.jsonl,
    })),
    { id: "edge-cases", title: "Edge cases", jsonl: readFixture("edge-cases.jsonl") },
  ];

  return (
    <DocsLayout
      toc={TOC}
      prev={{ href: "/docs", label: "Documentation", eyebrow: "Get Started" }}
      next={{ href: "/demo", label: "Demo", eyebrow: "Try it live" }}
    >
      <article className="doc-article">
        <header className="doc-header">
          <p className="eyebrow">Docs · Avrel protocol v1</p>
          <h1>Protocol</h1>
          <p className="doc-header__lead">
            Inspect the canonical events recorded in each trace. Every event is validated against
            the shared TypeScript &amp; Pydantic schema.
          </p>
        </header>

        <section className="docs-section" id="explorer">
          <ProtocolExplorer traces={traces} />
        </section>

        <section className="docs-section" id="events">
          <h2>Event types</h2>
          <ul className="event-pill-list">
            {AVREL_EVENT_TYPES.map((type) => (
              <li key={type}>
                <code>{type}</code>
              </li>
            ))}
          </ul>
        </section>

        <section className="docs-section" id="transports">
          <h2>Transports</h2>
          <div className="arch-grid arch-grid--two">
            <div className="arch-card">
              <span className="arch-card__tag">HTTP/2</span>
              <h3>SSE + POST</h3>
              <CodeSnippet
                label="HTTP endpoints"
                language="http"
                code={
                  "POST /avrel/runs\nGET  /avrel/runs/{run_id}/stream\nPOST /avrel/hitl/{request_id}\nPOST /avrel/runs/{run_id}/cancel"
                }
              />
            </div>
            <div className="arch-card">
              <span className="arch-card__tag">Full-duplex</span>
              <h3>WebSocket</h3>
              <CodeSnippet
                label="WebSocket endpoint"
                language="http"
                code={"WS /avrel/ws?thread_id={thread_id}&last_event_id={event_id}"}
              />
            </div>
          </div>
        </section>
      </article>
    </DocsLayout>
  );
}
