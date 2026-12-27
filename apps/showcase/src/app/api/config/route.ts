export const dynamic = "force-dynamic";

export function GET(): Response {
  return Response.json(
    {
      backendUrl:
        process.env["AVREL_BACKEND_URL"] ||
        process.env["NEXT_PUBLIC_AVREL_BACKEND_URL"] ||
        process.env["NEXT_PUBLIC_API_URL"] ||
        "",
      storybookUrl:
        process.env["AVREL_STORYBOOK_URL"] || process.env["NEXT_PUBLIC_AVREL_STORYBOOK_URL"] || "",
      publicUrl: process.env["AVREL_PUBLIC_URL"] || "",
      release: process.env["AVREL_RELEASE_TAG"] || "dev",
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
