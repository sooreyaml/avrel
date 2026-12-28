import { ArrowUpRightIcon } from "@phosphor-icons/react/dist/ssr/ArrowUpRight";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CopyButtonInline, InstallSnippets } from "../../../components/code-snippet";
import { ComponentPlayground } from "../../../components/component-playground";
import { ComponentsShell, StorybookDetailLink } from "../../../components/components-shell";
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
  const related = COMPONENTS.filter(
    (c) => c.layer === component.layer && c.slug !== component.slug,
  );

  return (
    <ComponentsShell
      activeLayer={component.layer}
      activeSlug={component.slug}
      activeName={component.name}
    >
      <article className="doc-article detail-article">
        <nav className="breadcrumb" aria-label="Breadcrumb">
          <Link href="/components">Components</Link>
          <span aria-hidden="true">/</span>
          <Link href={"/components?layer=" + encodeURIComponent(component.layer)}>
            {component.layer}
          </Link>
          <span aria-hidden="true">/</span>
          <span aria-current="page">{component.name}</span>
        </nav>

        <header className="doc-header detail-header">
          <div className="detail-header__row">
            <div className="detail-header__copy">
              <h1>{component.name}</h1>
              <p className="doc-header__lead">{component.description}</p>
            </div>
            <div className="detail-header__actions">
              <CopyButtonInline
                text={"npx avrel add " + component.slug}
                label="Copy CLI"
                className="detail-header__cli"
              />
              <StorybookDetailLink slug={component.slug} />
            </div>
          </div>
        </header>

        <ComponentPlayground
          component={component}
          installSlot={
            <section className="docs-section" id="install" aria-labelledby="install-heading">
              <h2 id="install-heading">Installation</h2>
              <InstallSnippets slug={component.slug} />
            </section>
          }
        />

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

        {related.length > 0 ? (
          <section className="docs-section" id="related" aria-labelledby="related-heading">
            <h2 id="related-heading">Related in {component.layer}</h2>
            <div className="related-grid">
              {related.map((item) => (
                <Link key={item.slug} href={"/components/" + item.slug} className="related-card">
                  <span className="related-card__head">
                    <span className="related-card__name">{item.name}</span>
                    <ArrowUpRightIcon size={15} weight="regular" aria-hidden="true" />
                  </span>
                  <span className="related-card__desc">{item.description}</span>
                </Link>
              ))}
            </div>
          </section>
        ) : null}

        {prev || next ? (
          <nav className="docs-pager" aria-label="Adjacent components">
            {prev ? (
              <Link href={"/components/" + prev.slug} className="docs-pager__card">
                <span className="docs-pager__eyebrow">← Previous</span>
                <span className="docs-pager__label">{prev.name}</span>
              </Link>
            ) : (
              <div />
            )}
            {next ? (
              <Link
                href={"/components/" + next.slug}
                className="docs-pager__card docs-pager__card--next"
              >
                <span className="docs-pager__eyebrow">Next →</span>
                <span className="docs-pager__label">{next.name}</span>
              </Link>
            ) : (
              <div />
            )}
          </nav>
        ) : null}
      </article>
    </ComponentsShell>
  );
}
