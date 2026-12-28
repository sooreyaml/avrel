import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { InstallSnippets } from "../../../components/code-snippet";
import { ComponentPlayground } from "../../../components/component-playground";
import { DocsLayout } from "../../../components/docs-layout";
import { COMPONENTS, findComponent, getAdjacentComponents } from "../../../lib/catalog";
import { pageMetadata } from "../../../lib/seo";

export function generateStaticParams() {
  return COMPONENTS.map((c) => ({ slug: c.slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const component = findComponent(slug);
  if (!component) return { title: "Component not found" };
  return pageMetadata({
    title: component.name,
    description: `${component.description} Interactive preview, CLI install, props API, and accessibility notes for ${component.name}.`,
    path: `/components/${component.slug}`,
  });
}

export default async function ComponentPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const component = findComponent(slug);
  if (!component) notFound();

  const connected = component.slug !== "theme-provider";
  const { prev, next } = getAdjacentComponents(component.slug);

  const toc = [
    { id: "install", label: "Installation" },
    { id: "preview-heading", label: "Interactive preview" },
    { id: "usage", label: "Usage" },
    { id: "api", label: "Props API" },
    { id: "accessibility", label: "Accessibility" },
  ];

  return (
    <DocsLayout
      toc={toc}
      prev={
        prev ? { href: "/components/" + prev.slug, label: prev.name, eyebrow: "Previous" } : null
      }
      next={next ? { href: "/components/" + next.slug, label: next.name, eyebrow: "Next" } : null}
    >
      <article className="doc-article">
        <nav className="breadcrumb" aria-label="Breadcrumb">
          <Link href="/components">Components</Link>
          <span aria-hidden="true">/</span>
          <span>{component.layer}</span>
          <span aria-hidden="true">/</span>
          <span aria-current="page">{component.name}</span>
        </nav>

        <header className="doc-header">
          <h1>{component.name}</h1>
          <p className="doc-header__lead">{component.description}</p>
        </header>

        <section className="docs-section" id="install" aria-labelledby="install-heading">
          <h2 id="install-heading" className="sr-only">
            Installation
          </h2>
          <InstallSnippets slug={component.slug} />
        </section>

        <ComponentPlayground component={component} />

        <section className="docs-section" id="api" aria-labelledby="api-heading">
          <h2 id="api-heading">Props API</h2>
          <div className="api-table-wrap">
            <table className="api-table">
              <thead>
                <tr>
                  <th scope="col">Prop</th>
                  <th scope="col">Type</th>
                  <th scope="col">Default</th>
                  <th scope="col">Description</th>
                </tr>
              </thead>
              <tbody>
                {component.props.map((prop) => (
                  <tr key={prop.name}>
                    <td>
                      <code className="api-prop">{prop.name}</code>
                    </td>
                    <td>
                      <code className="api-type">{prop.type}</code>
                    </td>
                    <td>
                      <code className="api-default">{prop.defaultValue}</code>
                    </td>
                    <td>{prop.description}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="docs-section" id="accessibility" aria-labelledby="a11y-heading">
          <h2 id="a11y-heading">Keyboard &amp; Accessibility</h2>
          <p className="doc-prose">{component.a11y}</p>
          <div className="doc-meta-links">
            <a
              className="btn-chassis btn-chassis--outline btn-chassis--sm"
              href={"/r/" + component.slug + ".json"}
            >
              Registry JSON
            </a>
            {connected ? (
              <a
                className="btn-chassis btn-chassis--outline btn-chassis--sm"
                href={"/r/" + component.slug + "-connected.json"}
              >
                Connected Registry JSON
              </a>
            ) : null}
          </div>
        </section>
      </article>
    </DocsLayout>
  );
}
