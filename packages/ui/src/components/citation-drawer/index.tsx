"use client";

import { forwardRef, useEffect, useRef, useState, type ReactElement, type ReactNode } from "react";

import { cn } from "../../lib/cn.js";
import { useMediaQuery } from "../../lib/hooks.js";
import { safeExternalUrl } from "../../lib/interaction.js";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "../../primitives/dialog.js";
import { ErrorBanner } from "../../primitives/surface.js";
import { Icon } from "../../primitives/icons.js";

export interface AvrelCitationSource {
  id: string;
  index: number;
  title?: string;
  sourceUrl?: string;
  snippet?: string;
  /** Optional text within the snippet to highlight. */
  highlight?: string;
}

export interface CitationDrawerProps {
  citations: readonly AvrelCitationSource[];
  activeId?: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title?: string;
  /** Optional trigger; focus returns to it when the drawer closes. */
  trigger?: ReactElement;
  error?: string | null;
  className?: string;
  id?: string;
}

function highlightSnippet(snippet: string, highlight?: string): ReactNode {
  if (!highlight) return snippet;
  const index = snippet.toLowerCase().indexOf(highlight.toLowerCase());
  if (index < 0) return snippet;
  return (
    <>
      {snippet.slice(0, index)}
      <mark className="avrel-citation-drawer__mark">
        {snippet.slice(index, index + highlight.length)}
      </mark>
      {snippet.slice(index + highlight.length)}
    </>
  );
}

export const CitationDrawer = forwardRef<HTMLDivElement, CitationDrawerProps>(
  function CitationDrawer(
    { citations, activeId, open, onOpenChange, title = "Sources", trigger, error, className, id },
    ref,
  ) {
    const mobile = useMediaQuery("(max-width: 767px)");
    const items = useRef(new Map<string, HTMLLIElement>());
    const previousFocus = useRef<HTMLElement | null>(null);
    const [opened, setOpened] = useState(0);

    useEffect(() => {
      if (!open || activeId === undefined) return;
      const element = items.current.get(activeId);
      if (!element) return;
      const reduced =
        typeof window.matchMedia === "function" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (typeof element.scrollIntoView === "function") {
        element.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "nearest" });
      }
    }, [open, activeId, citations, opened]);

    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        {trigger ? <DialogTrigger asChild>{trigger}</DialogTrigger> : null}
        <DialogContent
          ref={ref}
          id={id}
          variant="citation"
          closeLabel="Close sources"
          className={cn("avrel-citation-drawer", className)}
          data-avrel-component="citation-drawer"
          data-state={activeId !== undefined ? "focused-citation" : "open"}
          data-presentation={mobile ? "bottom-sheet" : "drawer"}
          onOpenAutoFocus={() => {
            const active = document.activeElement;
            if (active instanceof HTMLElement && active !== document.body) {
              previousFocus.current = active;
            }
            setOpened((value) => value + 1);
          }}
          onCloseAutoFocus={(event) => {
            const previous = previousFocus.current;
            previousFocus.current = null;
            if (previous?.isConnected) {
              event.preventDefault();
              previous.focus();
            }
          }}
        >
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            {citations.length} {citations.length === 1 ? "source" : "sources"} cited
          </DialogDescription>
          {error ? <ErrorBanner>{error}</ErrorBanner> : null}
          {citations.length === 0 ? (
            !error ? (
              <p className="avrel-panel-text">No sources cited yet.</p>
            ) : null
          ) : (
            <ol className="avrel-citation-drawer__list">
              {citations.map((citation) => {
                const url = safeExternalUrl(citation.sourceUrl);
                const active = citation.id === activeId;
                return (
                  <li
                    key={citation.id}
                    ref={(element) => {
                      if (element) items.current.set(citation.id, element);
                      else items.current.delete(citation.id);
                    }}
                    className="avrel-citation-drawer__item"
                    data-citation-id={citation.id}
                    data-active={active ? "true" : undefined}
                    aria-current={active ? "true" : undefined}
                  >
                    <div className="avrel-citation-drawer__heading">
                      <span className="avrel-citation-drawer__index">
                        <span className="avrel-visually-hidden">Source </span>
                        {citation.index}
                      </span>
                      {url ? (
                        <a
                          className="avrel-citation-drawer__link"
                          href={url}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          <span>{citation.title || new URL(url).hostname}</span>
                          <Icon name="externalLink" size={16} />
                          <span className="avrel-visually-hidden"> (opens in a new tab)</span>
                        </a>
                      ) : (
                        <span className="avrel-citation-drawer__title">
                          {citation.title || "Untitled source"}
                        </span>
                      )}
                    </div>
                    {citation.snippet ? (
                      <blockquote className="avrel-citation-drawer__snippet">
                        {highlightSnippet(citation.snippet, citation.highlight)}
                      </blockquote>
                    ) : null}
                    {url ? (
                      <span className="avrel-citation-drawer__url">
                        <Icon name="globe" size={16} />
                        {new URL(url).hostname}
                      </span>
                    ) : citation.sourceUrl ? (
                      <span className="avrel-citation-drawer__blocked">Link unavailable</span>
                    ) : null}
                  </li>
                );
              })}
            </ol>
          )}
        </DialogContent>
      </Dialog>
    );
  },
);
