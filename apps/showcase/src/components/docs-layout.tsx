"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";
import { COMPONENTS, LAYERS } from "../lib/catalog";

export interface TocItem {
  id: string;
  label: string;
}

export interface AdjacentLink {
  href: string;
  label: string;
  eyebrow: string;
}

export function DocsLayout({
  children,
  toc = [],
  prev,
  next,
}: {
  children: ReactNode;
  toc?: readonly TocItem[];
  prev?: AdjacentLink | null;
  next?: AdjacentLink | null;
}) {
  const pathname = usePathname();
  const [drawerOpen, setDrawerOpen] = useState(false);

  const sidebarContent = (
    <div className="docs-sidebar__inner">
      <div className="docs-sidebar__group">
        <p className="docs-sidebar__heading">Get Started</p>
        <ul className="docs-sidebar__list">
          <li>
            <Link
              href="/docs"
              className="docs-sidebar__link"
              aria-current={pathname === "/docs" ? "page" : undefined}
              onClick={() => setDrawerOpen(false)}
            >
              Introduction
            </Link>
          </li>
          <li>
            <Link
              href="/components"
              className="docs-sidebar__link"
              aria-current={pathname === "/components" ? "page" : undefined}
              onClick={() => setDrawerOpen(false)}
            >
              All Components
            </Link>
          </li>
          <li>
            <Link
              href="/workspace"
              className="docs-sidebar__link"
              aria-current={pathname === "/workspace" ? "page" : undefined}
              onClick={() => setDrawerOpen(false)}
            >
              Interactive Workspace
            </Link>
          </li>
          <li>
            <Link
              href="/protocol"
              className="docs-sidebar__link"
              aria-current={pathname === "/protocol" ? "page" : undefined}
              onClick={() => setDrawerOpen(false)}
            >
              Protocol Explorer
            </Link>
          </li>
        </ul>
      </div>

      {LAYERS.map((layer) => {
        const layerItems = COMPONENTS.filter((c) => c.layer === layer);
        return (
          <div className="docs-sidebar__group" key={layer}>
            <p className="docs-sidebar__heading">{layer}</p>
            <ul className="docs-sidebar__list">
              {layerItems.map((c) => {
                const href = "/components/" + c.slug;
                return (
                  <li key={c.slug}>
                    <Link
                      href={href}
                      className="docs-sidebar__link"
                      aria-current={pathname === href ? "page" : undefined}
                      onClick={() => setDrawerOpen(false)}
                    >
                      {c.name}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
    </div>
  );

  return (
    <div className="docs-shell">
      <div className="docs-mobile-bar">
        <button
          type="button"
          className="btn-chassis btn-chassis--outline btn-chassis--sm"
          aria-expanded={drawerOpen}
          onClick={() => setDrawerOpen((v) => !v)}
        >
          <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <path
              d="M2.5 4.5H13.5M2.5 8H13.5M2.5 11.5H13.5"
              stroke="currentColor"
              strokeWidth="1.4"
              strokeLinecap="round"
            />
          </svg>
          {drawerOpen ? "Hide menu" : "Docs menu"}
        </button>
      </div>

      <aside
        className={`docs-sidebar ${drawerOpen ? "docs-sidebar--open" : ""}`}
        aria-label="Documentation navigation"
      >
        {sidebarContent}
      </aside>

      <div className="docs-content">
        {children}
        {prev || next ? (
          <nav className="docs-pager" aria-label="Adjacent pages">
            {prev ? (
              <Link href={prev.href} className="docs-pager__card">
                <span className="docs-pager__eyebrow">← {prev.eyebrow}</span>
                <span className="docs-pager__label">{prev.label}</span>
              </Link>
            ) : (
              <div />
            )}
            {next ? (
              <Link href={next.href} className="docs-pager__card docs-pager__card--next">
                <span className="docs-pager__eyebrow">{next.eyebrow} →</span>
                <span className="docs-pager__label">{next.label}</span>
              </Link>
            ) : (
              <div />
            )}
          </nav>
        ) : null}
      </div>

      {toc.length > 0 ? (
        <aside className="docs-toc" aria-label="On this page">
          <p className="docs-toc__title">On this page</p>
          <ul className="docs-toc__list">
            {toc.map((item) => (
              <li key={item.id}>
                <a href={"#" + item.id} className="docs-toc__link">
                  {item.label}
                </a>
              </li>
            ))}
          </ul>
        </aside>
      ) : null}
    </div>
  );
}
