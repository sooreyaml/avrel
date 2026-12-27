import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CodeSnippet, InstallSnippets } from "../../../components/code-snippet";
import { ComponentPreview } from "../../../components/component-preview";
import { COMPONENTS, findComponent } from "../../../lib/catalog";

export function generateStaticParams() {
  return COMPONENTS.map((c) => ({ slug: c.slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  return { title: findComponent(slug)?.name ?? "Component not found" };
}

export default async function ComponentPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const component = findComponent(slug);
  if (!component) notFound();
  const connected = component.slug !== "theme-provider";
  const usage =
    "import { " +
    component.name +
    ' } from "@avrel/ui/' +
    component.slug +
    '";\n' +
    'import "@avrel/ui/styles.css";' +
    (connected
      ? "\n\n// Store-connected version\nimport { Connected" +
        component.name +
        ' } from "@avrel/ui/' +
        component.slug +
        '/connected";'
      : "");
  return (
    <article>
      <div className="page-heading">
        <Link className="text-link" href="/components">
          ← All components
        </Link>
        <p className="eyebrow">{component.layer}</p>
        <h1>{component.name}</h1>
        <p className="lead">{component.description}</p>
      </div>
      <div className="component-detail">
        <section className="panel" aria-labelledby="preview-heading">
          <h2 id="preview-heading">Preview</h2>
          <ComponentPreview slug={component.slug} />
        </section>
        <section className="component-detail__docs" aria-labelledby="install-heading">
          <h2 id="install-heading">Installation</h2>
          <InstallSnippets slug={component.slug} />
          <h2>Usage</h2>
          <CodeSnippet label="TSX" code={usage} />
          <p>
            <a className="text-link" href={"/r/" + component.slug + ".json"}>
              View registry JSON
            </a>
            {connected ? (
              <>
                {" · "}
                <a className="text-link" href={"/r/" + component.slug + "-connected.json"}>
                  Connected registry JSON
                </a>
              </>
            ) : null}
          </p>
        </section>
      </div>
    </article>
  );
}
