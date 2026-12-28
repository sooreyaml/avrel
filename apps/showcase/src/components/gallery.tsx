"use client";

import { ArrowUpRightIcon } from "@phosphor-icons/react/ArrowUpRight";
import { MagnifyingGlassIcon } from "@phosphor-icons/react/MagnifyingGlass";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useRef, type KeyboardEvent } from "react";
import { COMPONENTS, LAYERS } from "../lib/catalog";
import { CopyButtonInline } from "./code-snippet";
import { ComponentPreview } from "./component-preview";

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

const FILTERS = ["all", ...LAYERS] as const;

export function Gallery() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const query = params.get("q") ?? "";
  const requested = params.get("layer") ?? "all";
  const layer = (FILTERS as readonly string[]).includes(requested) ? requested : "all";
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);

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

  function onTabKey(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    let next: number;
    switch (event.key) {
      case "ArrowRight":
        next = (index + 1) % FILTERS.length;
        break;
      case "ArrowLeft":
        next = (index - 1 + FILTERS.length) % FILTERS.length;
        break;
      case "Home":
        next = 0;
        break;
      case "End":
        next = FILTERS.length - 1;
        break;
      default:
        return;
    }
    event.preventDefault();
    const value = FILTERS[next];
    if (value !== undefined) {
      update("layer", value);
      tabs.current[next]?.focus();
    }
  }

  return (
    <div className="gallery">
      <div className="gallery-toolbar">
        <div className="filter-chips" role="tablist" aria-label="Filter by category">
          {FILTERS.map((filter, index) => {
            const count =
              filter === "all"
                ? COMPONENTS.length
                : COMPONENTS.filter((c) => c.layer === filter).length;
            const active = layer === filter;
            return (
              <button
                key={filter}
                ref={(element) => {
                  tabs.current[index] = element;
                }}
                id={"gallery-tab-" + index}
                type="button"
                role="tab"
                className="filter-chip"
                aria-selected={active}
                aria-controls="gallery-panel"
                tabIndex={active ? 0 : -1}
                data-active={active ? "true" : undefined}
                onClick={() => update("layer", filter)}
                onKeyDown={(event) => onTabKey(event, index)}
              >
                {filter === "all" ? "All" : filter}{" "}
                <span className="filter-chip__count">({count})</span>
              </button>
            );
          })}
        </div>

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
      </div>

      <p className="sr-only" role="status">
        Showing {filtered.length} of {COMPONENTS.length} components
      </p>

      <div
        id="gallery-panel"
        role="tabpanel"
        aria-labelledby={"gallery-tab-" + FILTERS.findIndex((filter) => filter === layer)}
      >
        {filtered.length === 0 ? (
          <div className="empty-state">
            <p>No components match your filter.</p>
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
                <div
                  className="gallery-card__stage"
                  role="group"
                  aria-label={c.name + " live preview"}
                >
                  <div className="gallery-card__stage-inner">
                    <ComponentPreview slug={c.slug} variant="mini" />
                  </div>
                </div>
                <div className="gallery-card__body">
                  <div className="gallery-card__meta">
                    <h2 className="gallery-card__title">
                      <Link href={"/components/" + c.slug}>{c.name}</Link>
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
                  <Link
                    className="gallery-card__link"
                    href={"/components/" + c.slug}
                    aria-label={"Open " + c.name}
                  >
                    Open
                    <ArrowUpRightIcon size={16} weight="regular" aria-hidden="true" />
                  </Link>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
