"use client";

import { AVREL_EVENT_TYPES } from "@avrel/protocol";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { COMPONENTS } from "../lib/catalog";
import { SCENARIOS, SCENARIO_IDS } from "../lib/scenarios";

interface SearchItem {
  id: string;
  group: "Pages" | "Components" | "Scenarios" | "Protocol";
  title: string;
  subtitle: string;
  href: string;
}

const STATIC_PAGES: SearchItem[] = [
  {
    id: "page-home",
    group: "Pages",
    title: "Overview",
    subtitle: "Landing page and interactive agent stage",
    href: "/",
  },
  {
    id: "page-docs",
    group: "Pages",
    title: "Documentation",
    subtitle: "Install, connected setup, theming, and self-hosting",
    href: "/docs",
  },
  {
    id: "page-components",
    group: "Pages",
    title: "Components Gallery",
    subtitle: "Browse all 16 agentic UI components",
    href: "/components",
  },
  {
    id: "page-workspace",
    group: "Pages",
    title: "Workspace",
    subtitle: "Interactive replay & live backend workbench",
    href: "/workspace",
  },
  {
    id: "page-protocol",
    group: "Pages",
    title: "Protocol Explorer",
    subtitle: "Avrel v1 streaming events, SSE & WebSocket",
    href: "/protocol",
  },
];

export function CommandSearch() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const items = useMemo<SearchItem[]>(() => {
    const compItems: SearchItem[] = COMPONENTS.map((c) => ({
      id: "comp-" + c.slug,
      group: "Components",
      title: c.name,
      subtitle: `${c.layer} · ${c.description}`,
      href: "/components/" + c.slug,
    }));
    const scenarioItems: SearchItem[] = SCENARIO_IDS.map((id) => ({
      id: "scen-" + id,
      group: "Scenarios",
      title: SCENARIOS[id].title,
      subtitle: SCENARIOS[id].description,
      href: "/workspace?scenario=" + id,
    }));
    const protoItems: SearchItem[] = AVREL_EVENT_TYPES.slice(0, 12).map((evt) => ({
      id: "evt-" + evt,
      group: "Protocol",
      title: evt,
      subtitle: "Avrel v1 canonical protocol event",
      href: "/protocol#events",
    }));
    return [...STATIC_PAGES, ...compItems, ...scenarioItems, ...protoItems];
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items.slice(0, 14);
    return items
      .filter((item) =>
        (item.title + " " + item.subtitle + " " + item.group).toLowerCase().includes(q),
      )
      .slice(0, 14);
  }, [items, query]);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((prev) => !prev);
      } else if (e.key === "Escape" && open) {
        setOpen(false);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setQuery("");
      setActiveIndex(0);
    }
  }

  useEffect(() => {
    if (open) {
      const timer = window.setTimeout(() => inputRef.current?.focus(), 10);
      return () => window.clearTimeout(timer);
    }
  }, [open]);

  function navigate(href: string) {
    setOpen(false);
    router.push(href);
  }

  return (
    <>
      <button
        type="button"
        className="cmd-trigger"
        onClick={() => setOpen(true)}
        aria-label="Search documentation and components (Command K)"
      >
        <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <circle cx="7.25" cy="7.25" r="4.75" stroke="currentColor" strokeWidth="1.5" />
          <path
            d="M10.75 10.75L13.75 13.75"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
        </svg>
        <span className="cmd-trigger__text">Search…</span>
        <kbd className="cmd-trigger__kbd">⌘K</kbd>
      </button>

      {open ? (
        <div
          className="cmd-backdrop"
          role="presentation"
          onClick={(e) => {
            if (e.target === e.currentTarget) setOpen(false);
          }}
        >
          <div className="cmd-dialog" role="dialog" aria-modal="true" aria-label="Search Avrel">
            <div className="cmd-dialog__input-row">
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                <circle cx="7.25" cy="7.25" r="4.75" stroke="currentColor" strokeWidth="1.5" />
                <path
                  d="M10.75 10.75L13.75 13.75"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                />
              </svg>
              <input
                ref={inputRef}
                type="search"
                className="cmd-dialog__input"
                placeholder="Search components, docs, scenarios, protocol events…"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setActiveIndex(0);
                }}
                onKeyDown={(e) => {
                  if (e.key === "ArrowDown") {
                    e.preventDefault();
                    setActiveIndex((i) => Math.min(filtered.length - 1, i + 1));
                  } else if (e.key === "ArrowUp") {
                    e.preventDefault();
                    setActiveIndex((i) => Math.max(0, i - 1));
                  } else if (e.key === "Enter" && filtered[activeIndex]) {
                    e.preventDefault();
                    navigate(filtered[activeIndex]!.href);
                  }
                }}
              />
              <button
                type="button"
                className="cmd-dialog__esc"
                onClick={() => setOpen(false)}
                aria-label="Close search"
              >
                ESC
              </button>
            </div>
            <div className="cmd-dialog__list" role="listbox" aria-label="Search results">
              {filtered.length === 0 ? (
                <p className="cmd-dialog__empty">No matches for “{query}”.</p>
              ) : (
                filtered.map((item, idx) => (
                  <button
                    key={item.id}
                    type="button"
                    role="option"
                    aria-selected={idx === activeIndex}
                    data-active={idx === activeIndex ? "true" : undefined}
                    className="cmd-dialog__item"
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => navigate(item.href)}
                  >
                    <span className="cmd-dialog__item-main">
                      <span className="cmd-dialog__item-title">{item.title}</span>
                      <span className="cmd-dialog__item-sub">{item.subtitle}</span>
                    </span>
                    <span className="cmd-dialog__item-group">{item.group}</span>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
