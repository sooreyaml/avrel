"use client";

import { ArrowUpRightIcon } from "@phosphor-icons/react/ArrowUpRight";
import { ListIcon } from "@phosphor-icons/react/List";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";
import { useRuntimeConfig } from "./shell";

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
  const config = useRuntimeConfig();
  const storybookHref = config.storybookUrl || "https://storybook.avrelkit.com";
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
              href="/docs#install"
              className="docs-sidebar__link"
              onClick={() => setDrawerOpen(false)}
            >
              Installation
            </Link>
          </li>
          <li>
            <Link
              href="/docs#theming"
              className="docs-sidebar__link"
              onClick={() => setDrawerOpen(false)}
            >
              Theming
            </Link>
          </li>
          <li>
            <Link
              href="/docs/protocol"
              className="docs-sidebar__link"
              aria-current={pathname === "/docs/protocol" ? "page" : undefined}
              onClick={() => setDrawerOpen(false)}
            >
              Protocol
            </Link>
          </li>
          <li>
            <Link
              href="/demo"
              className="docs-sidebar__link"
              aria-current={pathname === "/demo" ? "page" : undefined}
              onClick={() => setDrawerOpen(false)}
            >
              Demo
            </Link>
          </li>
        </ul>
      </div>

      <div className="docs-sidebar__group">
        <p className="docs-sidebar__heading">Reference</p>
        <ul className="docs-sidebar__list">
          <li>
            <Link
              href="/components"
              className="docs-sidebar__link"
              aria-current={pathname === "/components" ? "page" : undefined}
              onClick={() => setDrawerOpen(false)}
            >
              Components
            </Link>
          </li>
          <li>
            <a
              href={storybookHref}
              target="_blank"
              rel="noreferrer"
              className="docs-sidebar__link docs-sidebar__link--ext"
              onClick={() => setDrawerOpen(false)}
            >
              Storybook
              <ArrowUpRightIcon size={13} weight="regular" aria-hidden="true" />
            </a>
          </li>
        </ul>
      </div>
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
          <ListIcon size={16} weight="regular" aria-hidden="true" />
          {drawerOpen ? "Hide menu" : "Docs menu"}
        </button>
      </div>

      <aside
        className={`docs-sidebar ${drawerOpen ? "docs-sidebar--open" : ""}`}
        aria-label="Documentation navigation"
      >
        {sidebarContent}
      </aside>

      <div className="docs-content" data-avrel-popover-boundary="">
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
