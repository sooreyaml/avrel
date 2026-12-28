import { ArrowUpRightIcon } from "@phosphor-icons/react/dist/ssr/ArrowUpRight";
import { PlayIcon } from "@phosphor-icons/react/dist/ssr/Play";
import type { Metadata } from "next";
import Link from "next/link";
import { ComponentPreview } from "../components/component-preview";
import { HeroAgentStage } from "../components/hero-agent-stage";
import { HomeInstallPill } from "../components/home-install";
import { COMPONENTS, type ComponentSlug } from "../lib/catalog";
import { getAvrelRelease } from "../lib/release";
import { pageMetadata } from "../lib/seo";

export const metadata: Metadata = pageMetadata({
  title: "Avrel — Agentic UI components",
  description:
    "Sixteen accessible React primitives and a resumable streaming protocol for AI engineering teams building agents that reason, act, and ask.",
  path: "/",
  absoluteTitle: true,
});

const FEATURED_SLUGS: readonly ComponentSlug[] = [
  "streaming-message",
  "tool-call-card",
  "reasoning-block",
  "plan-tracker",
  "approval-card",
  "composer",
];

export default function HomePage() {
  const featured = FEATURED_SLUGS.map((slug) => COMPONENTS.find((c) => c.slug === slug)!);
  const release = getAvrelRelease();

  return (
    <div className="home">
      <section className="hero">
        <div className="hero__inner">
          <Link href="/components" className="announce-pill">
            <span className="announce-pill__badge">{release}</span>
            <span>16 accessible agentic UI components · Open source</span>
            <span aria-hidden="true">→</span>
          </Link>

          <h1 className="hero__title">
            Build interfaces for agents{" "}
            <span className="hero__title-dim">that reason, act, and ask.</span>
          </h1>

          <p className="hero__sub">
            Production React primitives and a resumable streaming protocol for AI engineering teams.
            Install from npm or copy source directly via the shadcn-compatible registry.
          </p>

          <div className="hero__actions">
            <Link className="btn-chassis btn-chassis--primary btn-chassis--lg" href="/components">
              Browse components
            </Link>
            <Link className="btn-chassis btn-chassis--grey btn-chassis--lg" href="/demo">
              <PlayIcon size={14} weight="fill" aria-hidden="true" />
              Try the demo
            </Link>
          </div>

          <div className="hero__cli">
            <HomeInstallPill command="npx avrel init" />
          </div>
        </div>

        <div className="hero__stage">
          <HeroAgentStage />
        </div>
      </section>

      <section className="home-section" aria-labelledby="showcase-heading">
        <div className="home-section__head">
          <div>
            <p className="eyebrow">Component library</p>
            <h2 id="showcase-heading">Sixteen primitives across four agentic layers</h2>
          </div>
          <Link className="btn-chassis btn-chassis--outline" href="/components">
            Explore all 16 →
          </Link>
        </div>

        <div className="showcase-grid">
          {featured.map((c) => (
            <article className="gallery-card" key={c.slug} data-component={c.slug}>
              <div className="gallery-card__stage" aria-hidden="true" inert={true}>
                <div className="gallery-card__stage-inner">
                  <ComponentPreview slug={c.slug} variant="mini" />
                </div>
              </div>
              <div className="gallery-card__body">
                <div className="gallery-card__meta">
                  <h3 className="gallery-card__title">
                    <Link href={"/components/" + c.slug} className="gallery-card__hit">
                      {c.name}
                    </Link>
                  </h3>
                  <span className="gallery-card__layer">{c.layer}</span>
                </div>
                <p className="gallery-card__desc">{c.description}</p>
              </div>
              <div className="gallery-card__footer gallery-card__footer--home">
                <span className="gallery-card__arrow" aria-hidden="true">
                  <ArrowUpRightIcon size={16} weight="regular" />
                </span>
              </div>
            </article>
          ))}
        </div>
      </section>

      <section className="home-section" aria-labelledby="architecture-heading">
        <div className="home-section__head">
          <div>
            <p className="eyebrow">Architecture &amp; distribution</p>
            <h2 id="architecture-heading">Adopt incrementally, own your stack</h2>
          </div>
        </div>

        <div className="arch-grid">
          <article className="arch-card">
            <span className="arch-card__tag">npm packages</span>
            <h3>@avrel/ui &amp; @avrel/adapters</h3>
            <p>
              Zero-runtime-lockin React 19 components with controlled and store-connected entry
              points, WCAG AA presets, and full TypeScript types.
            </p>
            <Link className="arch-card__link" href="/docs#install">
              Install guide →
            </Link>
          </article>

          <article className="arch-card">
            <span className="arch-card__tag">shadcn registry</span>
            <h3>Copy-paste source ownership</h3>
            <p>
              Pull any individual component and its CSS tokens into your repository with{" "}
              <code>npx avrel add</code> or <code>npx shadcn@latest add</code>.
            </p>
            <a className="arch-card__link" href="/r/index.json">
              Inspect /r/index.json →
            </a>
          </article>

          <article className="arch-card">
            <span className="arch-card__tag">FastAPI / SSE / WS</span>
            <h3>One canonical streaming protocol</h3>
            <p>
              Stream tokens, tool calls, reasoning traces, and human-in-the-loop approvals over
              resumable SSE + POST or full-duplex WebSockets.
            </p>
            <Link className="arch-card__link" href="/docs/protocol">
              Protocol explorer →
            </Link>
          </article>
        </div>
      </section>
    </div>
  );
}
