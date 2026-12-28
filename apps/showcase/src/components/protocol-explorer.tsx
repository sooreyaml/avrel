"use client";

import { safeParseAvrelEvent, type AvrelEvent } from "@avrel/protocol";
import { Button, Input, Select } from "@avrel/ui/primitives";
import { ErrorBanner, StatusBadge } from "@avrel/ui/primitives";
import { useMemo, useState } from "react";
import { CodeSnippet } from "./code-snippet";

export interface ExplorerTrace {
  id: string;
  title: string;
  jsonl: string;
}

export function ProtocolExplorer({ traces }: { traces: ExplorerTrace[] }) {
  const [traceId, setTraceId] = useState(traces[0]?.id ?? "");
  const [type, setType] = useState("all");
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState(0);

  const parsed = useMemo(() => {
    const trace = traces.find((t) => t.id === traceId);
    const events: AvrelEvent[] = [];
    let invalid = 0;
    for (const line of (trace?.jsonl ?? "").split("\n")) {
      if (!line.trim()) continue;
      try {
        const result = safeParseAvrelEvent(JSON.parse(line) as unknown);
        if (result.success) events.push(result.data);
        else invalid += 1;
      } catch {
        invalid += 1;
      }
    }
    return { events, invalid };
  }, [traces, traceId]);

  const types = useMemo(() => [...new Set(parsed.events.map((e) => e.type))].sort(), [parsed]);
  const filtered = parsed.events.filter(
    (e) =>
      (type === "all" || e.type === type) &&
      (!query.trim() || JSON.stringify(e).toLowerCase().includes(query.trim().toLowerCase())),
  );
  const current = filtered[Math.min(selected, filtered.length - 1)];

  return (
    <div className="protocol-explorer">
      <div className="protocol-explorer__filters">
        <label className="field" htmlFor="protocol-trace">
          <span>Trace</span>
          <Select
            id="protocol-trace"
            value={traceId}
            onChange={(e) => {
              setTraceId(e.target.value);
              setType("all");
              setSelected(0);
            }}
          >
            {traces.map((t) => (
              <option key={t.id} value={t.id}>
                {t.title}
              </option>
            ))}
          </Select>
        </label>
        <label className="field" htmlFor="protocol-type">
          <span>Event type</span>
          <Select
            id="protocol-type"
            value={type}
            onChange={(e) => {
              setType(e.target.value);
              setSelected(0);
            }}
          >
            <option value="all">All event types</option>
            {types.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </Select>
        </label>
        <label className="field" htmlFor="protocol-search">
          <span>Search events</span>
          <Input
            id="protocol-search"
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelected(0);
            }}
            placeholder="Search payload or identifier"
          />
        </label>
      </div>
      {parsed.invalid > 0 ? (
        <ErrorBanner>
          {parsed.invalid} event(s) in this trace failed protocol validation.
        </ErrorBanner>
      ) : null}
      <div className="actions">
        <StatusBadge tone={parsed.invalid ? "error" : "success"}>
          {parsed.events.length} valid protocol v1 events
        </StatusBadge>
        <span className="muted">{filtered.length} shown</span>
      </div>
      {filtered.length === 0 ? (
        <div className="panel empty-state">
          <p>No events match these filters.</p>
          <Button
            onClick={() => {
              setType("all");
              setQuery("");
              setSelected(0);
            }}
          >
            Clear filters
          </Button>
        </div>
      ) : (
        <div className="protocol-explorer__layout">
          <ol className="protocol-list" aria-label="Protocol events">
            {filtered.map((event, index) => (
              <li key={event.event_id + "-" + index}>
                <Button
                  variant="ghost"
                  className="protocol-list__item"
                  aria-pressed={current === event}
                  onClick={() => setSelected(index)}
                >
                  <span className="protocol-list__seq">{event.seq}</span>
                  <code>{event.type}</code>
                </Button>
              </li>
            ))}
          </ol>
          <section className="protocol-detail" aria-label="Selected event">
            {current ? (
              <>
                <h2>
                  <code>{current.type}</code>
                </h2>
                <dl className="protocol-detail__meta">
                  <div>
                    <dt>Run</dt>
                    <dd>
                      <code>{current.run_id}</code>
                    </dd>
                  </div>
                  <div>
                    <dt>Thread</dt>
                    <dd>
                      <code>{current.thread_id}</code>
                    </dd>
                  </div>
                  <div>
                    <dt>Sequence</dt>
                    <dd>{current.seq}</dd>
                  </div>
                </dl>
                <CodeSnippet
                  label="Event JSON"
                  language="json"
                  nested
                  code={JSON.stringify(current, null, 2)}
                />
              </>
            ) : null}
          </section>
        </div>
      )}
    </div>
  );
}
