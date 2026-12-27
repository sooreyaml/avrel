"use client";

import { Button, Input, Select } from "@avrel/ui/primitives";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { COMPONENTS, LAYERS } from "../lib/catalog";
import { ComponentPreview } from "./component-preview";
import { InstallSnippets } from "./code-snippet";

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
    const text = (c.name + " " + c.slug + " " + c.description).toLowerCase();
    return matchesLayer && text.includes(query.trim().toLowerCase());
  });

  return (
    <>
      <div className="gallery-filters">
        <label className="field" htmlFor="component-search">
          <span>Search components</span>
          <Input
            id="component-search"
            type="search"
            value={query}
            onChange={(e) => update("q", e.target.value)}
            placeholder="Search by name or purpose"
          />
        </label>
        <label className="field" htmlFor="component-layer">
          <span>Layer</span>
          <Select
            id="component-layer"
            value={layer}
            onChange={(e) => update("layer", e.target.value)}
          >
            <option value="all">All layers</option>
            {LAYERS.map((l) => (
              <option key={l} value={l}>
                {l}
              </option>
            ))}
          </Select>
        </label>
      </div>
      <p className="muted" role="status">
        {filtered.length} of {COMPONENTS.length} components
      </p>
      {filtered.length === 0 ? (
        <div className="empty-state panel">
          <p>No components match your search.</p>
          <Button onClick={() => router.replace(pathname, { scroll: false })}>Clear filters</Button>
        </div>
      ) : (
        <div className="gallery-grid">
          {filtered.map((c) => (
            <article className="gallery-card" key={c.slug}>
              <p className="eyebrow">{c.layer}</p>
              <h2>
                <Link href={"/components/" + c.slug}>{c.name}</Link>
              </h2>
              <p className="muted">{c.description}</p>
              <LazyPreview slug={c.slug} />
              <div className="gallery-card__footer">
                <Link className="text-link" href={"/components/" + c.slug}>
                  View {c.name} docs
                </Link>
                <a className="text-link" href={"/r/" + c.slug + ".json"}>
                  Registry JSON
                </a>
              </div>
            </article>
          ))}
        </div>
      )}
    </>
  );
}

function LazyPreview({ slug }: { slug: (typeof COMPONENTS)[number]["slug"] }) {
  const [open, setOpen] = useState(false);
  return (
    <details
      className="gallery-card__preview"
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary>Show preview</summary>
      {open ? (
        <div className="gallery-card__content">
          <ComponentPreview slug={slug} />
          <InstallSnippets slug={slug} />
        </div>
      ) : null}
    </details>
  );
}
