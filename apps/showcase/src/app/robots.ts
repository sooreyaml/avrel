import type { MetadataRoute } from "next";

const BASE_URL = (process.env["AVREL_PUBLIC_URL"] || "https://avrelkit.com").replace(/\/$/, "");

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
      },
    ],
    sitemap: `${BASE_URL}/sitemap.xml`,
  };
}
