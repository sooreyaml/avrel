"use client";

import { ArrowUpRightIcon } from "@phosphor-icons/react/ArrowUpRight";
import { CaretDownIcon } from "@phosphor-icons/react/CaretDown";
import { SquaresFourIcon } from "@phosphor-icons/react/SquaresFour";
import { XIcon } from "@phosphor-icons/react/X";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type MouseEvent,
  type ReactNode,
} from "react";
import { COMPONENTS, LAYERS, type ComponentSlug } from "../lib/catalog";
import { useRuntimeConfig } from "./shell";

export function categoryId(layer: string): string {
  return "category-" + layer.toLowerCase().replace(/[^a-z]+/g, "-");
}

const GETTING_STARTED = [
  { href: "/docs", label: "Introduction" },
  { href: "/docs#install", label: "Installation" },
  { href: "/docs#theming", label: "Theming" },
  { href: "/docs/protocol", label: "Protocol" },
  { href: "/demo", label: "Demo" },
] as const;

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

interface SidebarState {
  /** Component highlighted in the sidebar (scroll-spy on /components, current page on detail). */
  activeSlug: ComponentSlug | null;
  /** True on the stacked /components page, where sidebar items are in-page anchors. */
  stacked: boolean;
  onNavigate?: ((slug: ComponentSlug) => void) | undefined;
}

const SidebarContext = createContext<SidebarState>({ activeSlug: null, stacked: false });

function prefersReducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function scrollToComponent(slug: string, updateHash = true): boolean {
  const target = document.getElementById(slug);
  if (!target) return false;
  target.scrollIntoView({ behavior: prefersReducedMotion() ? "auto" : "smooth", block: "start" });
  if (updateHash) history.pushState(null, "", "#" + slug);
  return true;
}

function SidebarNav({ onItemClick }: { onItemClick?: (() => void) | undefined }) {
  const { activeSlug, stacked, onNavigate } = useContext(SidebarContext);
  const pathname = usePathname();
  const config = useRuntimeConfig();
  const storybookHref = config.storybookUrl || "https://storybook.avrelkit.com";

  function handleComponentClick(event: MouseEvent<HTMLAnchorElement>, slug: ComponentSlug) {
    if (!stacked) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0)
      return;
    event.preventDefault();
    onItemClick?.();
    onNavigate?.(slug);
    // Let the mobile sheet close (and release its body scroll lock) before scrolling.
    window.setTimeout(() => scrollToComponent(slug), 80);
  }

  return (
    <div className="components-sidebar__inner">
      <div className="components-sidebar__group">
        <p className="components-sidebar__heading">Getting started</p>
        <ul className="components-sidebar__list">
          {GETTING_STARTED.map((item) => {
            const current = !item.href.includes("#") && pathname === item.href;
            return (
              <li key={item.href}>
                <Link
                  href={item.href}
                  className="components-sidebar__item"
                  aria-current={current ? "page" : undefined}
                  {...(onItemClick ? { onClick: onItemClick } : {})}
                >
                  {item.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </div>

      {LAYERS.map((layer) => (
        <div className="components-sidebar__group" key={layer}>
          <p className="components-sidebar__heading" id={undefined}>
            {layer}
          </p>
          <ul className="components-sidebar__list">
            {COMPONENTS.filter((c) => c.layer === layer).map((c) => {
              const active = activeSlug === c.slug;
              return (
                <li key={c.slug}>
                  <a
                    href={stacked ? "#" + c.slug : "/components#" + c.slug}
                    className="components-sidebar__item"
                    data-slug={c.slug}
                    data-active={active ? "true" : undefined}
                    aria-current={active ? (stacked ? "location" : "page") : undefined}
                    onClick={(event) => handleComponentClick(event, c.slug)}
                  >
                    {c.name}
                  </a>
                </li>
              );
            })}
          </ul>
        </div>
      ))}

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
  );
}

function MobileComponentMenu() {
  const { activeSlug } = useContext(SidebarContext);
  const [open, setOpen] = useState(false);
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const active = COMPONENTS.find((c) => c.slug === activeSlug);

  useEffect(() => {
    if (!open) return;
    closeBtnRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = previous;
    };
  }, [open]);

  const close = useCallback(() => setOpen(false), []);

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
            {active ? (
              <>
                <span className="components-mobile-bar__crumb">{active.layer} / </span>
                {active.name}
              </>
            ) : (
              "Components"
            )}
          </span>
        </span>
        <span className="components-mobile-bar__right">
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
            aria-label="Browse components"
          >
            <div className="components-sheet__handle" aria-hidden="true" />
            <div className="components-sheet__head">
              <h2>Browse components</h2>
              <button
                ref={closeBtnRef}
                type="button"
                className="icon-btn"
                aria-label="Close components menu"
                onClick={() => setOpen(false)}
              >
                <XIcon size={16} weight="regular" aria-hidden="true" />
              </button>
            </div>
            <nav className="components-sheet__nav" aria-label="Components">
              <SidebarNav onItemClick={close} />
            </nav>
          </div>
        </div>
      ) : null}
    </div>
  );
}

export function ComponentsShell({
  activeSlug,
  stacked = false,
  onNavigate,
  children,
}: {
  activeSlug?: ComponentSlug | null | undefined;
  stacked?: boolean;
  onNavigate?: ((slug: ComponentSlug) => void) | undefined;
  children: ReactNode;
}) {
  return (
    <SidebarContext.Provider value={{ activeSlug: activeSlug ?? null, stacked, onNavigate }}>
      <div className="components-shell">
        <aside className="components-sidebar" aria-label="Components navigation">
          <SidebarNav />
        </aside>
        <div className="components-main" data-avrel-popover-boundary="">
          <MobileComponentMenu />
          {children}
        </div>
      </div>
    </SidebarContext.Provider>
  );
}
