"use client";

import { useEffect, useSyncExternalStore, type RefObject } from "react";

/** The single body-level container shared by every Avrel overlay. */
export function getAvrelPortalRoot(): HTMLElement | null {
  if (typeof document === "undefined") return null;
  const existing = document.querySelector<HTMLElement>("body > [data-avrel-portal-root]");
  if (existing) return existing;
  const element = document.createElement("div");
  element.setAttribute("data-avrel-portal-root", "");
  document.body.appendChild(element);
  return element;
}

/** Keep an open sheet within the visible viewport when the on-screen keyboard appears. */
export function useVisualViewport(ref: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const element = ref.current;
    const viewport = window.visualViewport;
    if (!element || !viewport) return;
    const update = () => {
      element.style.setProperty("--avrel-viewport-height", `${viewport.height}px`);
      element.style.setProperty("--avrel-viewport-top", `${viewport.offsetTop}px`);
    };
    update();
    viewport.addEventListener("resize", update);
    viewport.addEventListener("scroll", update);
    return () => {
      viewport.removeEventListener("resize", update);
      viewport.removeEventListener("scroll", update);
    };
  }, [ref]);
}

const subscribe = () => () => {};
const serverSnapshot = () => null;

export function useAvrelPortalRoot(): HTMLElement | null {
  return useSyncExternalStore(subscribe, getAvrelPortalRoot, serverSnapshot);
}
