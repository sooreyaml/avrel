import type { Metadata } from "next";

export const OG_IMAGE = {
  url: "/og.png",
  width: 1200,
  height: 630,
  alt: "Avrel — Agentic UI components and streaming protocol",
} as const;

export function pageMetadata(input: {
  title: string;
  description: string;
  path: string;
  absoluteTitle?: boolean;
}): Metadata {
  const socialTitle = input.absoluteTitle ? input.title : `${input.title} · Avrel`;
  return {
    title: input.absoluteTitle ? { absolute: input.title } : input.title,
    description: input.description,
    alternates: { canonical: input.path },
    openGraph: {
      type: "website",
      siteName: "Avrel",
      title: socialTitle,
      description: input.description,
      url: input.path,
      images: [OG_IMAGE],
    },
    twitter: {
      card: "summary_large_image",
      title: socialTitle,
      description: input.description,
      images: [OG_IMAGE.url],
    },
  };
}
