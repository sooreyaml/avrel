"use client";

import { ArrowUpRightIcon } from "@phosphor-icons/react/ArrowUpRight";
import { CaretDownIcon } from "@phosphor-icons/react/CaretDown";
import { CheckIcon } from "@phosphor-icons/react/Check";
import { SquaresFourIcon } from "@phosphor-icons/react/SquaresFour";
import { XIcon } from "@phosphor-icons/react/X";
import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { COMPONENTS, LAYERS, type ComponentSlug, type Layer } from "../lib/catalog";
import { useRuntimeConfig } from "./shell";

export type CategoryFilter = "all" | Layer;

function layerHref(layer: CategoryFilter): string {
  return layer === "all" ? "/components" : "/components?layer=" + encodeURIComponent(layer);
}

export function StorybookDetailLink({ slug }: { slug: ComponentSlug }) {
  const config = useRuntimeConfig();
  const base = (config.storybookUrl || "https://storybook.avrelkit.com").replace(/\/$/, "");
  return (
    <a
      href={base}
      target="_blank"
      rel="noreferrer"
      className="btn-chassis btn-chassis--outline btn-chassis--sm"
      data-storybook-slug={slug}
    >
      Open in Storybook
      <ArrowUpRightIcon size={14} weight="regular" aria-hidden="true" />
    </a>
  );
}

function CategorySidebar({
  activeLayer,
  activeSlug,
  onSelectLayer,
}: {
  activeLayer: CategoryFilter;
  activeSlug?: ComponentSlug | undefined;
  onSelectLayer?: ((layer: CategoryFilter) => void) | undefined;
}) {
  const config = useRuntimeConfig();
  const storybookHref = config.storybookUrl || "https://storybook.avrelkit.com";

  return (
    <aside className="components-sidebar" aria-label="Component categories">
      <div className="components-sidebar__inner">
        <p className="components-sidebar__heading">Components</p>
        <ul className="components-sidebar__list">
          <li>
            {onSelectLayer ? (
              <button
                type="button"
                className="components-sidebar__cat"
                data-active={activeLayer === "all" && !activeSlug ? "true" : undefined}
                aria-current={activeLayer === "all" && !activeSlug ? "page" : undefined}
                onClick={() => onSelectLayer("all")}
              >
                <span>All components</span>
                <span className="components-sidebar__count">{COMPONENTS.length}</span>
              </button>
            ) : (
              <Link
                href="/components"
                className="components-sidebar__cat"
                data-active={activeLayer === "all" && !activeSlug ? "true" : undefined}
                aria-current={activeLayer === "all" && !activeSlug ? "page" : undefined}
              >
                <span>All components</span>
                <span className="components-sidebar__count">{COMPONENTS.length}</span>
              </Link>
            )}
          </li>
          {LAYERS.map((layer) => {
            const items = COMPONENTS.filter((c) => c.layer === layer);
            const isLayerActive = activeLayer === layer;
            return (
              <li key={layer} className="components-sidebar__group">
                {onSelectLayer ? (
                  <button
                    type="button"
                    className="components-sidebar__cat"
                    data-active={isLayerActive ? "true" : undefined}
                    aria-current={isLayerActive && !activeSlug ? "page" : undefined}
                    onClick={() => onSelectLayer(layer)}
                  >
                    <span>{layer}</span>
                    <span className="components-sidebar__count">{items.length}</span>
                  </button>
                ) : (
                  <Link
                    href={layerHref(layer)}
                    className="components-sidebar__cat"
                    data-active={isLayerActive ? "true" : undefined}
                    aria-current={isLayerActive && !activeSlug ? "page" : undefined}
                  >
                    <span>{layer}</span>
                    <span className="components-sidebar__count">{items.length}</span>
                  </Link>
                )}
                {isLayerActive ? (
                  <ul className="components-sidebar__sub">
                    {items.map((c) => (
                      <li key={c.slug}>
                        <Link
                          href={"/components/" + c.slug}
                          className="components-sidebar__item"
                          aria-current={activeSlug === c.slug ? "page" : undefined}
                        >
                          {c.name}
                        </Link>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </li>
            );
          })}
        </ul>

        <div className="components-sidebar__foot">
          <a
            href={storybookHref}
            target="_blank"
            rel="noreferrer"
            className="components-sidebar__ext"
          >
            Storybook
            <ArrowUpRightIcon size={13} weight="regular" aria-hidden="true" />
          </a>
        </div>
      </div>
    </aside>
  );
}

function MobileCategoryPicker({
  activeLayer,
  activeSlug,
  activeName,
  onSelectLayer,
}: {
  activeLayer: CategoryFilter;
  activeSlug?: ComponentSlug | undefined;
  activeName?: string | undefined;
  onSelectLayer?: ((layer: CategoryFilter) => void) | undefined;
}) {
  const [open, setOpen] = useState(false);
  const closeBtnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    closeBtnRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const activeCount =
    activeLayer === "all"
      ? COMPONENTS.length
      : COMPONENTS.filter((c) => c.layer === activeLayer).length;

  return (
    <div className="components-mobile-bar">
      <button
        type="button"
        className="components-mobile-bar__btn"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(true)}
      >
        <span className="components-mobile-bar__left">
          <SquaresFourIcon size={16} weight="regular" aria-hidden="true" />
          <span className="components-mobile-bar__label">
            {activeName ? (
              <>
                <span className="components-mobile-bar__crumb">{activeLayer} / </span>
                {activeName}
              </>
            ) : activeLayer === "all" ? (
              "All components"
            ) : (
              activeLayer
            )}
          </span>
        </span>
        <span className="components-mobile-bar__right">
          {!activeName ? <span className="components-sidebar__count">{activeCount}</span> : null}
          <CaretDownIcon size={14} weight="regular" aria-hidden="true" />
        </span>
      </button>

      {open ? (
        <div
          className="components-sheet-backdrop"
          role="presentation"
          onClick={(e) => {
            if (e.target === e.currentTarget) setOpen(false);
          }}
        >
          <div
            className="components-sheet"
            role="dialog"
            aria-modal="true"
            aria-label="Browse component categories"
          >
            <div className="components-sheet__handle" aria-hidden="true" />
            <div className="components-sheet__head">
              <h2>Browse components</h2>
              <button
                ref={closeBtnRef}
                type="button"
                className="icon-btn"
                aria-label="Close category sheet"
                onClick={() => setOpen(false)}
              >
                <XIcon size={16} weight="regular" aria-hidden="true" />
              </button>
            </div>
            <ul className="components-sheet__list">
              <li>
                {onSelectLayer ? (
                  <button
                    type="button"
                    className="components-sheet__cat"
                    data-active={activeLayer === "all" && !activeSlug ? "true" : undefined}
                    onClick={() => {
                      onSelectLayer("all");
                      setOpen(false);
                    }}
                  >
                    <span>All components</span>
                    <span className="components-sheet__meta">
                      <span>{COMPONENTS.length}</span>
                      {activeLayer === "all" && !activeSlug ? (
                        <CheckIcon size={14} weight="bold" aria-hidden="true" />
                      ) : null}
                    </span>
                  </button>
                ) : (
                  <Link
                    href="/components"
                    className="components-sheet__cat"
                    data-active={activeLayer === "all" && !activeSlug ? "true" : undefined}
                    onClick={() => setOpen(false)}
                  >
                    <span>All components</span>
                    <span className="components-sheet__meta">
                      <span>{COMPONENTS.length}</span>
                    </span>
                  </Link>
                )}
              </li>
              {LAYERS.map((layer) => {
                const items = COMPONENTS.filter((c) => c.layer === layer);
                const isLayerActive = activeLayer === layer;
                return (
                  <li key={layer}>
                    {onSelectLayer ? (
                      <button
                        type="button"
                        className="components-sheet__cat"
                        data-active={isLayerActive ? "true" : undefined}
                        onClick={() => {
                          onSelectLayer(layer);
                          setOpen(false);
                        }}
                      >
                        <span>{layer}</span>
                        <span className="components-sheet__meta">
                          <span>{items.length}</span>
                          {isLayerActive ? (
                            <CheckIcon size={14} weight="bold" aria-hidden="true" />
                          ) : null}
                        </span>
                      </button>
                    ) : (
                      <Link
                        href={layerHref(layer)}
                        className="components-sheet__cat"
                        data-active={isLayerActive ? "true" : undefined}
                        onClick={() => setOpen(false)}
                      >
                        <span>{layer}</span>
                        <span className="components-sheet__meta">
                          <span>{items.length}</span>
                          {isLayerActive ? (
                            <CheckIcon size={14} weight="bold" aria-hidden="true" />
                          ) : null}
                        </span>
                      </Link>
                    )}
                    {isLayerActive ? (
                      <ul className="components-sheet__sub">
                        {items.map((c) => (
                          <li key={c.slug}>
                            <Link
                              href={"/components/" + c.slug}
                              className="components-sheet__item"
                              aria-current={activeSlug === c.slug ? "page" : undefined}
                              onClick={() => setOpen(false)}
                            >
                              {c.name}
                            </Link>
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      ) : null}
    </div>
  );
}

export function ComponentsShell({
  activeLayer,
  activeSlug,
  activeName,
  onSelectLayer,
  children,
}: {
  activeLayer: CategoryFilter;
  activeSlug?: ComponentSlug | undefined;
  activeName?: string | undefined;
  onSelectLayer?: ((layer: CategoryFilter) => void) | undefined;
  children: ReactNode;
}) {
  return (
    <div className="components-shell">
      <CategorySidebar
        activeLayer={activeLayer}
        activeSlug={activeSlug}
        onSelectLayer={onSelectLayer}
      />
      <div className="components-main" data-avrel-popover-boundary="">
        <MobileCategoryPicker
          activeLayer={activeLayer}
          activeSlug={activeSlug}
          activeName={activeName}
          onSelectLayer={onSelectLayer}
        />
        {children}
      </div>
    </div>
  );
}
