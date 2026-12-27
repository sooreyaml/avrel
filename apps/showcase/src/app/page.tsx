import Link from "next/link";
import { ComponentPreview } from "../components/component-preview";
import { HomeInstall } from "../components/home-install";
import { SCENARIOS, SCENARIO_IDS } from "../lib/scenarios";

export default function HomePage() {
  return (
    <div className="home">
      <section className="hero">
        <div className="hero__copy">
          <p className="eyebrow">Open-source agentic UI kit</p>
          <h1>Build interfaces for agents that reason, act, and ask.</h1>
          <p className="lead">
            Sixteen accessible React components and one streaming protocol. Use them as npm packages
            or copy their source into your project.
          </p>
          <div className="actions">
            <Link className="link-button link-button--primary" href="/workspace">
              Open the workspace
            </Link>
            <Link className="link-button" href="/components">
              Browse components
            </Link>
          </div>
          <p className="muted">Try every scenario in your browser. No API key required.</p>
        </div>
        <div className="hero__preview panel">
          <p className="eyebrow">Human-in-the-loop</p>
          <ComponentPreview slug="approval-card" />
        </div>
      </section>

      <section className="section" aria-labelledby="scenarios-heading">
        <div className="section__heading">
          <h2 id="scenarios-heading">See agents at work</h2>
          <p className="muted">
            Three deterministic recordings, with controls to pause, step, and respond.
          </p>
        </div>
        <div className="card-grid">
          {SCENARIO_IDS.map((id, index) => {
            const s = SCENARIOS[id];
            return (
              <article className="scenario-card" key={id}>
                <span className="eyebrow">Scenario {index + 1}</span>
                <h3>
                  <Link href={"/workspace?scenario=" + id}>{s.title}</Link>
                </h3>
                <p className="muted">{s.description}</p>
                <ul className="tag-list">
                  {s.features.map((f) => (
                    <li key={f}>{f}</li>
                  ))}
                </ul>
                <Link className="text-link" href={"/workspace?scenario=" + id}>
                  Play {s.shortTitle}
                </Link>
              </article>
            );
          })}
        </div>
      </section>

      <section className="section home-start" aria-labelledby="start-heading">
        <div>
          <h2 id="start-heading">Add Avrel to your app</h2>
          <p className="muted">
            Initialize a Next.js or Vite project, then install only the components you need.
          </p>
          <Link className="text-link" href="/docs">
            Read the getting started guide
          </Link>
        </div>
        <HomeInstall />
      </section>

      <section className="section" aria-labelledby="explore-heading">
        <h2 id="explore-heading">Explore the toolkit</h2>
        <div className="card-grid">
          <article className="explore-card">
            <h3>
              <Link href="/components">Component gallery</Link>
            </h3>
            <p className="muted">Preview all 16 components and copy installation commands.</p>
          </article>
          <article className="explore-card">
            <h3>
              <Link href="/protocol">Protocol explorer</Link>
            </h3>
            <p className="muted">Inspect the canonical events behind every recorded scenario.</p>
          </article>
          <article className="explore-card">
            <h3>
              <Link href="/workspace">Live backend</Link>
            </h3>
            <p className="muted">
              Connect to a FastAPI backend over server-sent events or WebSockets.
            </p>
          </article>
        </div>
      </section>
    </div>
  );
}
