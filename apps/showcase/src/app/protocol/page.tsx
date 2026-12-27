import type { Metadata } from "next";
import { AVREL_EVENT_TYPES } from "@avrel/protocol";
import { ProtocolExplorer } from "../../components/protocol-explorer";
import { CodeSnippet } from "../../components/code-snippet";
import { readFixture, readScenarioTraces } from "../../lib/fixtures-server";
import { SCENARIOS } from "../../lib/scenarios";

export const metadata: Metadata = { title: "Protocol explorer" };

export default function ProtocolPage() {
  const traces = [
    ...readScenarioTraces().map((t) => ({
      id: t.id,
      title: SCENARIOS[t.id].title,
      jsonl: t.jsonl,
    })),
    { id: "edge-cases", title: "Edge cases", jsonl: readFixture("edge-cases.jsonl") },
  ];
  return (
    <>
      <div className="page-heading">
        <p className="eyebrow">Avrel protocol v1</p>
        <h1>Protocol explorer</h1>
        <p className="lead">
          Inspect the canonical events recorded in each trace. Every event is validated against the
          shared protocol.
        </p>
      </div>
      <ProtocolExplorer traces={traces} />
      <section className="section">
        <h2>Event types</h2>
        <ul className="tag-list">
          {AVREL_EVENT_TYPES.map((type) => (
            <li key={type}>
              <code>{type}</code>
            </li>
          ))}
        </ul>
      </section>
      <section className="section">
        <h2>Transports</h2>
        <div className="card-grid card-grid--two">
          <div className="panel">
            <h3>SSE + POST</h3>
            <CodeSnippet
              label="HTTP endpoints"
              code={
                "POST /avrel/runs\nGET  /avrel/runs/{run_id}/stream\nPOST /avrel/hitl/{request_id}\nPOST /avrel/runs/{run_id}/cancel"
              }
            />
          </div>
          <div className="panel">
            <h3>WebSocket</h3>
            <CodeSnippet
              label="WebSocket endpoint"
              code={"WS /avrel/ws?thread_id={thread_id}&last_event_id={event_id}"}
            />
          </div>
        </div>
      </section>
    </>
  );
}
