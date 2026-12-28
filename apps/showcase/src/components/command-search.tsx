"use client";

import { MagnifyingGlassIcon } from "@phosphor-icons/react/MagnifyingGlass";
import { AVREL_EVENT_TYPES } from "@avrel/protocol";
import { useRouter } from "next/navigation";
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { COMPONENTS } from "../lib/catalog";

type SearchGroup = "Pages" | "Docs" | "Demo scenarios" | "Components" | "Protocol";

interface SearchItem {
  id: string;
  group: SearchGroup;
  title: string;
  subtitle: string;
  href: string;
}

const STATIC_ITEMS: SearchItem[] = [
  {
    id: "page-home",
    group: "Pages",
    title: "Overview",
    subtitle: "Landing page and interactive agent stage",
    href: "/",
  },
  {
    id: "page-components",
    group: "Pages",
    title: "Components",
    subtitle: "Browse all 16 agentic UI components",
    href: "/components",
  },
  {
    id: "page-demo",
    group: "Pages",
    title: "Demo",
    subtitle: "Pick a scenario and watch an agent run",
    href: "/demo",
  },
  {
    id: "doc-intro",
    group: "Docs",
    title: "Introduction",
    subtitle: "What Avrel is and how it fits together",
    href: "/docs",
  },
  {
    id: "doc-install",
    group: "Docs",
    title: "Installation",
    subtitle: "npm, CLI, and shadcn-compatible registry setup",
    href: "/docs#install",
  },
  {
    id: "doc-protocol",
    group: "Docs",
    title: "Protocol",
    subtitle: "Avrel v1 streaming events, SSE & WebSocket",
    href: "/docs/protocol",
  },
  {
    id: "doc-theming",
    group: "Docs",
    title: "Theming",
    subtitle: "Tokens, modes, presets, and density",
    href: "/docs#theming",
  },
  {
    id: "demo-code-review",
    group: "Demo scenarios",
    title: "Code review agent",
    subtitle: "Reviews PR #482, finds a retry bug, asks before pushing a fix",
    href: "/demo?scenario=code-review",
  },
  {
    id: "demo-research",
    group: "Demo scenarios",
    title: "Research agent",
    subtitle: "Searches sources, cites them, asks before publishing a brief",
    href: "/demo?scenario=research",
  },
  {
    id: "demo-email-triage",
    group: "Demo scenarios",
    title: "Email triage",
    subtitle: "Sorts the inbox, drafts replies, asks before sending",
    href: "/demo?scenario=email-triage",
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
    const protoItems: SearchItem[] = AVREL_EVENT_TYPES.slice(0, 12).map((evt) => ({
      id: "evt-" + evt,
      group: "Protocol",
      title: evt,
      subtitle: "Avrel v1 canonical protocol event",
      href: "/docs/protocol#events",
    }));
    return [...STATIC_ITEMS, ...compItems, ...protoItems];
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items.slice(0, 14);
    return items
      .filter((item) =>
        (item.title + " " + item.subtitle + " " + item.group).toLowerCase().includes(q),
      )
      .slice(0, 16);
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
        aria-label="Search documentation, components, and demo (Command K)"
      >
        <MagnifyingGlassIcon size={16} weight="regular" aria-hidden="true" />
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
          <div
            className="cmd-dialog"
            role="dialog"
            aria-modal="true"
            aria-label="Search documentation, components, and demo"
          >
            <div className="cmd-dialog__input-row">
              <MagnifyingGlassIcon size={16} weight="regular" aria-hidden="true" />
              <input
                ref={inputRef}
                type="search"
                className="cmd-dialog__input"
                placeholder="Search docs, components, demo…"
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
                filtered.map((item, idx) => {
                  const prevGroup = idx > 0 ? filtered[idx - 1]?.group : null;
                  const showGroup = item.group !== prevGroup;
                  return (
                    <Fragment key={item.id}>
                      {showGroup ? (
                        <p className="cmd-dialog__group-label" role="presentation">
                          {item.group}
                        </p>
                      ) : null}
                      <button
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
                      </button>
                    </Fragment>
                  );
                })
              )}
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
