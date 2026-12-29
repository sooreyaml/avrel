"use client";

import { ArrowUpRightIcon } from "@phosphor-icons/react/ArrowUpRight";
import { MagnifyingGlassIcon } from "@phosphor-icons/react/MagnifyingGlass";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useSyncExternalStore } from "react";
import { COMPONENTS, LAYERS, type ComponentSlug, type Layer } from "../lib/catalog";
import { CopyButtonInline } from "./code-snippet";
import { ComponentPreview } from "./component-preview";
import { ComponentsShell, type CategoryFilter } from "./components-shell";

type TileSize = "hero" | "wide" | "small";

/**
 * Per-category bento arrangement. The hero is the most visual component and
 * renders the full-size live preview; the rest use mixed 2x1 / 1x1 tiles.
 */
const BENTO: Record<Layer, { slug: ComponentSlug; size: TileSize }[]> = {
  "Chat & Streaming": [
    { slug: "message-thread", size: "hero" },
    { slug: "streaming-message", size: "small" },
    { slug: "thread-sidebar", size: "small" },
    { slug: "composer", size: "wide" },
  ],
  Execution: [
    { slug: "plan-tracker", size: "hero" },
    { slug: "reasoning-block", size: "small" },
    { slug: "subagent-activity", size: "small" },
    { slug: "tool-call-card", size: "wide" },
  ],
  "Human-in-the-Loop": [
    { slug: "approval-card", size: "hero" },
    { slug: "question-card", size: "small" },
    { slug: "inline-form-card", size: "small" },
    { slug: "draft-review-card", size: "wide" },
  ],
  "Surfaces & Theme": [
    { slug: "artifact-pane", size: "hero" },
    { slug: "citation-drawer", size: "small" },
    { slug: "theme-provider", size: "small" },
    { slug: "connector-status-bar", size: "wide" },
  ],
};

const LAYER_BLURB: Record<Layer, string> = {
  "Chat & Streaming": "Messages, prompts, and conversation history.",
  Execution: "Reasoning, tool calls, plans, and delegated agents.",
  "Human-in-the-Loop": "Approvals, questions, drafts, and inline forms.",
  "Surfaces & Theme": "Artifacts, citations, connectors, and theming.",
};

const MOBILE_QUERY = "(max-width: 767px)";
function subscribeMobile(callback: () => void) {
  const media = window.matchMedia(MOBILE_QUERY);
  media.addEventListener("change", callback);
  return () => media.removeEventListener("change", callback);
}
/** ArtifactPane turns into a fixed mobile sheet below 768px, so previews use the mini variant there. */
function useMobileViewport(): boolean {
  return useSyncExternalStore(
    subscribeMobile,
    () => window.matchMedia(MOBILE_QUERY).matches,
    () => false,
  );
}

function layerId(layer: Layer): string {
  return "bento-" + layer.toLowerCase().replace(/[^a-z]+/g, "-");
}

function resolveLayer(raw: string | null): CategoryFilter {
  if (!raw || raw === "all") return "all";
  return (LAYERS as readonly string[]).includes(raw) ? (raw as Layer) : "all";
}

function matchesQuery(slug: ComponentSlug, query: string): boolean {
  const c = COMPONENTS.find((entry) => entry.slug === slug);
  if (!c) return false;
  const text = (c.name + " " + c.slug + " " + c.description + " " + c.layer).toLowerCase();
  return text.includes(query);
}

function BentoTile({ slug, size }: { slug: ComponentSlug; size: TileSize }) {
  const c = COMPONENTS.find((entry) => entry.slug === slug);
  const mobile = useMobileViewport();
  if (!c) return null;
  const previewVariant = size === "small" || (mobile && slug === "artifact-pane") ? "mini" : "full";
  return (
    <article
      className={"gallery-card bento-tile bento-tile--" + size}
      data-component={c.slug}
      data-size={size}
    >
      <div className="bento-tile__stage" aria-hidden="true" inert={true}>
        <div className="bento-tile__stage-inner">
          <ComponentPreview slug={c.slug} variant={previewVariant} />
        </div>
      </div>
      <div className="bento-tile__body">
        <div className="bento-tile__text">
          <h3 className="bento-tile__title">
            <Link href={"/components/" + c.slug} className="gallery-card__hit">
              {c.name}
            </Link>
          </h3>
          <p className="bento-tile__desc">{c.description}</p>
        </div>
        <div className="bento-tile__actions">
          <CopyButtonInline
            text={"npx avrel add " + c.slug}
            label="Copy CLI"
            className="gallery-card__cli"
          />
          <span className="gallery-card__arrow" aria-hidden="true">
            <ArrowUpRightIcon size={16} weight="regular" />
          </span>
        </div>
      </div>
    </article>
  );
}

export function BentoGallery() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const layer = resolveLayer(params.get("layer"));
  const query = params.get("q") ?? "";
  const normalizedQuery = query.trim().toLowerCase();

  function update(key: string, value: string) {
    const next = new URLSearchParams(params.toString());
    if (!value || value === "all") next.delete(key);
    else next.set(key, value);
    const search = next.toString();
    router.replace(pathname + (search ? "?" + search : ""), { scroll: false });
  }

  function selectLayer(next: CategoryFilter) {
    update("layer", next);
  }

  const layers = (layer === "all" ? LAYERS : [layer])
    .map((l) => ({
      layer: l,
      tiles: BENTO[l].filter((tile) => matchesQuery(tile.slug, normalizedQuery)),
    }))
    .filter((section) => section.tiles.length > 0);
  const matchCount = layers.reduce((sum, section) => sum + section.tiles.length, 0);
  const countInCategory =
    layer === "all" ? COMPONENTS.length : COMPONENTS.filter((c) => c.layer === layer).length;

  return (
    <ComponentsShell activeLayer={layer} onSelectLayer={selectLayer}>
      <div className="gallery bento-page">
        <header className="gallery-header">
          <p className="eyebrow">Components</p>
          <h1>{layer === "all" ? "All components" : layer}</h1>
          <p className="lead">
            {countInCategory} accessible React primitives for streaming chat, execution traces,
            human-in-the-loop approvals, and rich surfaces. Select any tile to open it.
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
            {matchCount} of {COMPONENTS.length}
          </span>
        </div>

        {matchCount === 0 ? (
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
        ) : null}

        {layers.map(({ layer: l, tiles }) => (
          <section className="bento-section" key={l} aria-labelledby={layerId(l)}>
            <div className="bento-section__head">
              <h2 id={layerId(l)}>{l}</h2>
              <p>{LAYER_BLURB[l]}</p>
            </div>
            <div className="bento-grid">
              {tiles.map((tile) => (
                <BentoTile key={tile.slug} slug={tile.slug} size={tile.size} />
              ))}
            </div>
          </section>
        ))}
      </div>
    </ComponentsShell>
  );
}
