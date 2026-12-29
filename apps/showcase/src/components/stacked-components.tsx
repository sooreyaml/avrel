"use client";

import { ArrowRightIcon } from "@phosphor-icons/react/ArrowRight";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { COMPONENTS, LAYERS, type ComponentSlug } from "../lib/catalog";
import { CopyButtonInline } from "./code-snippet";
import { ComponentPreview } from "./component-preview";
import { categoryId, ComponentsShell } from "./components-shell";

const MOBILE_QUERY = "(max-width: 767px)";
function subscribeMobile(callback: () => void) {
  const media = window.matchMedia(MOBILE_QUERY);
  media.addEventListener("change", callback);
  return () => media.removeEventListener("change", callback);
}
/** ArtifactPane turns into a fixed mobile sheet below 768px, so its preview uses the mini variant there. */
function useMobileViewport(): boolean {
  return useSyncExternalStore(
    subscribeMobile,
    () => window.matchMedia(MOBILE_QUERY).matches,
    () => false,
  );
}

function isSlug(value: string): value is ComponentSlug {
  return COMPONENTS.some((c) => c.slug === value);
}

function StackedPreview({ slug }: { slug: ComponentSlug }) {
  const mobile = useMobileViewport();
  const variant = mobile && slug === "artifact-pane" ? "mini" : "full";
  return <ComponentPreview slug={slug} variant={variant} />;
}

function ComponentSection({ slug }: { slug: ComponentSlug }) {
  const c = COMPONENTS.find((entry) => entry.slug === slug);
  if (!c) return null;
  const command = "npx avrel add " + c.slug;
  return (
    <section
      className="stacked-component"
      id={c.slug}
      data-component={c.slug}
      aria-labelledby={c.slug + "-title"}
    >
      <div className="stacked-component__head">
        <h2 id={c.slug + "-title"} className="stacked-component__title">
          <a href={"#" + c.slug} className="stacked-component__anchor">
            {c.name}
          </a>
        </h2>
        <p className="stacked-component__desc">{c.description}</p>
      </div>

      <div className="stacked-component__preview" data-preview={c.slug}>
        <StackedPreview slug={c.slug} />
      </div>

      <div className="stacked-component__foot">
        <div className="stacked-component__install">
          <code>{command}</code>
          <CopyButtonInline text={command} label="Copy" className="stacked-component__copy" />
        </div>
        <Link href={"/components/" + c.slug} className="stacked-component__docs">
          View docs
          <ArrowRightIcon size={14} weight="regular" aria-hidden="true" />
        </Link>
      </div>
    </section>
  );
}

export function StackedComponents() {
  const [activeSlug, setActiveSlug] = useState<ComponentSlug | null>(null);
  const lockRef = useRef({ locked: false, lastY: 0 });

  const onNavigate = useCallback(
    (slug: ComponentSlug) => {
      lockRef.current.locked = true;
      lockRef.current.lastY = window.scrollY;
      setActiveSlug(slug);
    },
    [lockRef],
  );

  // Scroll to the hash target on first load (after previews have laid out).
  useEffect(() => {
    const hash = decodeURIComponent(window.location.hash.slice(1));
    if (!hash) return;
    const jump = () => document.getElementById(hash)?.scrollIntoView({ block: "start" });
    const frame = window.requestAnimationFrame(() => {
      jump();
      if (isSlug(hash)) setActiveSlug(hash);
    });
    const timer = window.setTimeout(jump, 350);
    const onHashChange = () => {
      const next = decodeURIComponent(window.location.hash.slice(1));
      if (document.getElementById(next)) {
        document.getElementById(next)?.scrollIntoView({ block: "start" });
        if (isSlug(next)) setActiveSlug(next);
      }
    };
    window.addEventListener("hashchange", onHashChange);
    return () => {
      window.cancelAnimationFrame(frame);
      window.clearTimeout(timer);
      window.removeEventListener("hashchange", onHashChange);
    };
  }, []);

  // Scroll-spy: the section crossing a line near the top of the viewport is current.
  useEffect(() => {
    const sections = Array.from(document.querySelectorAll<HTMLElement>(".stacked-component"));
    if (sections.length === 0) return;
    let frame = 0;
    const compute = () => {
      frame = 0;
      if (lockRef.current.locked) {
        // Still animating if the page moved since the last check; otherwise the scroll settled.
        if (Math.abs(window.scrollY - lockRef.current.lastY) > 1) {
          lockRef.current.lastY = window.scrollY;
          window.setTimeout(schedule, 120);
          return;
        }
        lockRef.current.locked = false;
      }
      const line = Math.min(window.innerHeight * 0.35, 260);
      let current: HTMLElement | undefined = sections[0];
      for (const section of sections) {
        if (section.getBoundingClientRect().top <= line) current = section;
        else break;
      }
      const atBottom =
        window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4;
      if (atBottom) current = sections[sections.length - 1];
      const slug = current?.dataset.component;
      if (slug && isSlug(slug)) setActiveSlug((prev) => (prev === slug ? prev : slug));
    };
    const schedule = () => {
      if (!frame) frame = window.requestAnimationFrame(compute);
    };
    const unlock = () => {
      lockRef.current.locked = false;
      schedule();
    };
    compute();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    window.addEventListener("wheel", unlock, { passive: true });
    window.addEventListener("touchstart", unlock, { passive: true });
    window.addEventListener("keydown", unlock);
    return () => {
      if (frame) window.cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      window.removeEventListener("wheel", unlock);
      window.removeEventListener("touchstart", unlock);
      window.removeEventListener("keydown", unlock);
    };
  }, [lockRef]);

  // Keep the highlighted sidebar item visible inside the sticky sidebar.
  useEffect(() => {
    if (!activeSlug) return;
    const sidebar = document.querySelector<HTMLElement>(".components-sidebar");
    const item = sidebar?.querySelector<HTMLElement>(`[data-slug="${activeSlug}"]`);
    if (!sidebar || !item || sidebar.offsetParent === null) return;
    const top = item.offsetTop;
    const bottom = top + item.offsetHeight;
    if (top < sidebar.scrollTop + 8) sidebar.scrollTop = Math.max(0, top - 8);
    else if (bottom > sidebar.scrollTop + sidebar.clientHeight - 8) {
      sidebar.scrollTop = bottom - sidebar.clientHeight + 8;
    }
  }, [activeSlug]);

  return (
    <ComponentsShell stacked activeSlug={activeSlug} onNavigate={onNavigate}>
      <div className="stacked-page">
        <header className="stacked-page__header">
          <h1>Components</h1>
          <p className="stacked-page__lead">
            All {COMPONENTS.length} accessible React primitives for streaming chat, execution
            traces, human-in-the-loop approvals, and rich surfaces. Each one shows a live preview
            and its install command.
          </p>
        </header>

        {LAYERS.map((layer) => (
          <div className="stacked-category" key={layer} id={categoryId(layer)}>
            <p className="stacked-category__label">{layer}</p>
            {COMPONENTS.filter((c) => c.layer === layer).map((c) => (
              <ComponentSection key={c.slug} slug={c.slug} />
            ))}
          </div>
        ))}
      </div>
    </ComponentsShell>
  );
}
