"use client";

import { ArrowUpRightIcon } from "@phosphor-icons/react/ArrowUpRight";
import { MagnifyingGlassIcon } from "@phosphor-icons/react/MagnifyingGlass";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { COMPONENTS, LAYERS, type Layer } from "../lib/catalog";
import { CopyButtonInline } from "./code-snippet";
import { ComponentPreview } from "./component-preview";
import { ComponentsShell, type CategoryFilter } from "./components-shell";

const SUMMARIES: Record<string, string> = {
  "streaming-message": "Stream Markdown with highlighted code and citations.",
  composer: "Write prompts with slash commands and attachments.",
  "message-thread": "Follow a conversation with automatic scrolling.",
  "thread-sidebar": "Browse, search, and switch between conversations.",
  "reasoning-block": "Show collapsible reasoning with an elapsed timer.",
  "tool-call-card": "Inspect tool requests, responses, and errors.",
  "plan-tracker": "Track progress through a multi-step plan.",
  "subagent-activity": "Follow delegated agents and their status.",
  "approval-card": "Approve, edit, or deny sensitive actions.",
  "question-card": "Collect answers to clarifying questions inline.",
  "draft-review-card": "Review emails, messages, and code diffs.",
  "inline-form-card": "Collect validated input directly in the thread.",
  "artifact-pane": "Inspect code, Markdown, diffs, and HTML artifacts.",
  "citation-drawer": "View quoted snippets and external sources.",
  "connector-status-bar": "Monitor connection and connector health.",
  "theme-provider": "Apply themes, color modes, and density settings.",
};

function resolveLayer(raw: string | null): CategoryFilter {
  if (!raw || raw === "all") return "all";
  return (LAYERS as readonly string[]).includes(raw) ? (raw as Layer) : "all";
}

export function Gallery() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const query = params.get("q") ?? "";
  const layer = resolveLayer(params.get("layer"));

  function update(key: string, value: string) {
    const next = new URLSearchParams(params.toString());
    if (!value || value === "all") next.delete(key);
    else next.set(key, value);
    const search = next.toString();
    router.replace(pathname + (search ? "?" + search : ""), { scroll: false });
  }

  const filtered = COMPONENTS.filter((c) => {
    const matchesLayer = layer === "all" || c.layer === layer;
    const text = (c.name + " " + c.slug + " " + c.description + " " + c.layer).toLowerCase();
    return matchesLayer && text.includes(query.trim().toLowerCase());
  });

  const heading = layer === "all" ? "All components" : layer;
  const countInCategory =
    layer === "all" ? COMPONENTS.length : COMPONENTS.filter((c) => c.layer === layer).length;

  return (
    <ComponentsShell activeLayer={layer} onSelectLayer={(next) => update("layer", next)}>
      <div className="gallery">
        <header className="gallery-header">
          <p className="eyebrow">Components</p>
          <h1>{heading}</h1>
          <p className="lead">
            {countInCategory} accessible React primitives for streaming chat, execution traces,
            human-in-the-loop approvals, and rich surfaces. Select any card to open it.
          </p>
        </header>

        <div className="gallery-toolbar">
          <label className="gallery-search" htmlFor="component-search">
            <span className="sr-only">Search components</span>
            <MagnifyingGlassIcon size={16} weight="regular" aria-hidden="true" />
            <input
              id="component-search"
              type="search"
              value={query}
              onChange={(e) => update("q", e.target.value)}
              placeholder="Search components…"
            />
          </label>
          <span className="gallery-count" role="status" aria-live="polite">
            {filtered.length} of {COMPONENTS.length}
          </span>
        </div>

        {filtered.length === 0 ? (
          <div className="empty-state">
            <p>No components match “{query || layer}”.</p>
            <button
              type="button"
              className="btn-chassis btn-chassis--grey"
              onClick={() => router.replace(pathname, { scroll: false })}
            >
              Clear filters
            </button>
          </div>
        ) : (
          <div className="gallery-grid">
            {filtered.map((c) => (
              <article className="gallery-card" key={c.slug} data-component={c.slug}>
                <div className="gallery-card__stage" aria-hidden="true" inert={true}>
                  <div className="gallery-card__stage-inner">
                    <ComponentPreview slug={c.slug} variant="mini" />
                  </div>
                </div>
                <div className="gallery-card__body">
                  <div className="gallery-card__meta">
                    <h2 className="gallery-card__title">
                      <Link href={"/components/" + c.slug} className="gallery-card__hit">
                        {c.name}
                      </Link>
                    </h2>
                    <span className="gallery-card__layer">{c.layer}</span>
                  </div>
                  <p className="gallery-card__desc" title={c.description}>
                    {SUMMARIES[c.slug] ?? c.description}
                  </p>
                </div>
                <div className="gallery-card__footer">
                  <CopyButtonInline
                    text={"npx avrel add " + c.slug}
                    label="Copy CLI"
                    className="gallery-card__cli"
                  />
                  <span className="gallery-card__arrow" aria-hidden="true">
                    <ArrowUpRightIcon size={16} weight="regular" />
                  </span>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
    </ComponentsShell>
  );
}
