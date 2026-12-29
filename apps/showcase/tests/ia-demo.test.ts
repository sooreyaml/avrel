import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import nextConfig from "../next.config";
import sitemap from "../src/app/sitemap";
import {
  DEFAULT_DEMO_GUIDE_STATE,
  parseDemoGuideState,
  readDemoGuideState,
  shouldShowDemoGuide,
  writeDemoGuideState,
} from "../src/lib/demo-guide";

const src = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../src");
const read = (file: string) => readFileSync(path.join(src, file), "utf8");

describe("Avrel IA, components flow & Demo regressions", () => {
  it("configures permanent redirects from /workspace and /protocol", async () => {
    const redirects = (await nextConfig.redirects?.()) ?? [];
    expect(redirects).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ source: "/workspace", destination: "/demo", permanent: true }),
        expect.objectContaining({
          source: "/workspace/:path*",
          destination: "/demo",
          permanent: true,
        }),
        expect.objectContaining({
          source: "/protocol",
          destination: "/docs/protocol",
          permanent: true,
        }),
      ]),
    );
  });

  it("publishes /demo and /docs/protocol in sitemap and removes legacy routes", () => {
    const urls = sitemap().map((entry) => entry.url);
    expect(urls).toContain("https://avrelkit.com/demo");
    expect(urls).toContain("https://avrelkit.com/docs/protocol");
    expect(urls).not.toContain("https://avrelkit.com/workspace");
    expect(urls).not.toContain("https://avrelkit.com/protocol");
  });

  it("handles first-visit demo guide state and SSR safety", () => {
    expect(shouldShowDemoGuide(DEFAULT_DEMO_GUIDE_STATE)).toBe(true);
    expect(shouldShowDemoGuide({ visited: true, preference: "auto" })).toBe(false);
    expect(shouldShowDemoGuide({ visited: true, preference: "on" })).toBe(true);
    expect(shouldShowDemoGuide({ visited: false, preference: "off" })).toBe(false);
    expect(parseDemoGuideState(null)).toEqual(DEFAULT_DEMO_GUIDE_STATE);
    expect(parseDemoGuideState("{not-json")).toEqual(DEFAULT_DEMO_GUIDE_STATE);
    expect(parseDemoGuideState(JSON.stringify({ visited: true, preference: "on" }))).toEqual({
      visited: true,
      preference: "on",
    });
    // Node environment has no window: must not throw.
    expect(readDemoGuideState()).toEqual(DEFAULT_DEMO_GUIDE_STATE);
    expect(() => writeDemoGuideState({ visited: true, preference: "on" })).not.toThrow();
  });

  it("uses Docs, Components, Demo in top nav and moves Storybook to footer", () => {
    const shell = read("components/shell.tsx");
    expect(shell).toContain('{ href: "/docs", label: "Docs"');
    expect(shell).toContain('{ href: "/components", label: "Components"');
    expect(shell).toContain('{ href: "/demo", label: "Demo"');
    expect(shell).not.toContain('href: "/workspace"');
    expect(shell).not.toContain('href: "/protocol"');
    // Storybook is in footer Developers column, not in site-nav
    const navStart = shell.indexOf('<nav className="site-nav"');
    const navEnd = shell.indexOf("</nav>", navStart);
    expect(shell.slice(navStart, navEnd)).not.toContain("Storybook");
    const footerStart = shell.indexOf('<footer className="site-footer"');
    expect(shell.slice(footerStart)).toContain("Storybook");
    expect(shell.slice(footerStart)).toContain('href="/docs/protocol"');
  });

  it("keeps collapsed mobile Docs menu button with Protocol and links live backend in docs", () => {
    const docsLayout = read("components/docs-layout.tsx");
    expect(docsLayout).toContain("docs-mobile-bar");
    expect(docsLayout).toContain("Docs menu");
    expect(docsLayout).toContain('href="/docs/protocol"');
    const docsPage = read("app/docs/page.tsx");
    expect(docsPage).toContain("https://github.com/sooreyaml/avrel/tree/main/examples/backends");
  });

  it("stacks all components on /components with a grouped sidebar of in-page anchors", () => {
    const stacked = read("components/stacked-components.tsx");
    expect(read("app/components/page.tsx")).toContain("StackedComponents");
    expect(stacked).toContain("ComponentsShell stacked");
    expect(stacked).toContain("id={c.slug}");
    expect(stacked).toContain('"npx avrel add " + c.slug');
    expect(stacked).toContain("View docs");
    expect(stacked).toContain("scrollIntoView");
    const shell = read("components/components-shell.tsx");
    expect(shell).toContain("Getting started");
    expect(shell).toContain("LAYERS.map");
    expect(shell).toContain('"#" + c.slug');
    expect(shell).toContain('"/components#" + c.slug');
    expect(shell).toContain("components-mobile-bar");
    expect(stacked).not.toContain("bento");
    expect(read("app/globals.css")).not.toContain(".bento-");
  });

  it("orders component detail page with Preview/Code before Installation, Storybook, and Related", () => {
    const detail = read("app/components/[slug]/page.tsx");
    expect(detail).toContain("ComponentsShell");
    expect(detail).toContain("StorybookDetailLink");
    expect(detail).toContain("Related in {component.layer}");
    const playground = read("components/component-playground.tsx");
    expect(playground.indexOf("preview-heading")).toBeLessThan(playground.indexOf("{installSlot}"));
    expect(playground.indexOf("{installSlot}")).toBeLessThan(playground.indexOf("usage-heading"));
  });

  it("orders Demo guided tour in run order and pads the Connectors status bar", () => {
    const demo = read("components/demo-experience.tsx");
    const keys = [
      ...demo.matchAll(/key: "(reasoning|plan|tools|streaming|approval|artifact)"/g),
    ].map((m) => m[1]);
    expect(keys).toEqual(["reasoning", "plan", "tools", "streaming", "approval", "artifact"]);
    expect(demo).toContain('className="demo-stage__connectors"');
    const css = read("app/globals.css");
    expect(css).toContain(".demo-stage__connectors");
    expect(css).toContain("@media (prefers-reduced-motion: reduce)");
  });
});
