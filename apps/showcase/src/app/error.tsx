"use client";
import { Button } from "@avrel/ui/primitives";
import { ErrorBanner } from "@avrel/ui/primitives";

export default function ErrorPage({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="page-heading">
      <h1>Something went wrong</h1>
      <ErrorBanner>This page could not be displayed.</ErrorBanner>
      <div className="actions">
        <Button onClick={reset}>Try again</Button>
      </div>
    </div>
  );
}
