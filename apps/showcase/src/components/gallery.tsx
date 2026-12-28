"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { COMPONENTS, LAYERS } from "../lib/catalog";
import { CopyButtonInline } from "./code-snippet";
import { ComponentPreview } from "./component-preview";

export function Gallery() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const query = params.get("q") ?? "";
  const layer = params.get("layer") ?? "all";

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

  return (
    <div className="gallery">
      <div className="gallery-toolbar">
        <div className="filter-chips" role="group" aria-label="Filter by layer">
          <button
            type="button"
            className="filter-chip"
            aria-pressed={layer === "all"}
            data-active={layer === "all" ? "true" : undefined}
            onClick={() => update("layer", "all")}
          >
            All ({COMPONENTS.length})
          </button>
          {LAYERS.map((l) => (
            <button
              key={l}
              type="button"
              className="filter-chip"
              aria-pressed={layer === l}
              data-active={layer === l ? "true" : undefined}
              onClick={() => update("layer", l)}
            >
              {l}
            </button>
          ))}
        </div>

        <label className="gallery-search" htmlFor="component-search">
          <span className="sr-only">Search components</span>
          <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <circle cx="7.25" cy="7.25" r="4.75" stroke="currentColor" strokeWidth="1.5" />
            <path
              d="M10.75 10.75L13.75 13.75"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
            />
          </svg>
          <input
            id="component-search"
            type="search"
            value={query}
            onChange={(e) => update("q", e.target.value)}
            placeholder="Filter components…"
          />
        </label>
      </div>

      <p className="gallery-count" role="status">
        Showing {filtered.length} of {COMPONENTS.length} components
      </p>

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
            <article className="gallery-card" key={c.slug}>
              <div className="gallery-card__stage" aria-label={c.name + " live preview"}>
                <div className="gallery-card__stage-inner">
                  <ComponentPreview slug={c.slug} variant="mini" />
                </div>
              </div>
              <div className="gallery-card__body">
                <div className="gallery-card__meta">
                  <span className="gallery-card__layer">{c.layer}</span>
                  <CopyButtonInline
                    text={"npx avrel add " + c.slug}
                    label="CLI"
                    className="gallery-card__cli"
                  />
                </div>
                <h2 className="gallery-card__title">
                  <Link href={"/components/" + c.slug}>{c.name}</Link>
                </h2>
                <p className="gallery-card__desc">{c.description}</p>
              </div>
              <div className="gallery-card__footer">
                <Link className="gallery-card__link" href={"/components/" + c.slug}>
                  Open playground →
                </Link>
                <a className="gallery-card__json" href={"/r/" + c.slug + ".json"}>
                  JSON
                </a>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
