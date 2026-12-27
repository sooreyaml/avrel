"use client";

import { useMemo, type ReactElement } from "react";

/** Restrictive policy applied before any agent-provided HTML is parsed. */
export const ARTIFACT_HTML_CSP = [
  "default-src 'none'",
  "script-src 'unsafe-inline'",
  "style-src 'unsafe-inline'",
  "img-src data: blob:",
  "font-src data:",
  "media-src data: blob:",
  "connect-src 'none'",
  "frame-src 'none'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join("; ");

export function buildSandboxDocument(html: string): string {
  return (
    '<!doctype html><html><head><meta charset="utf-8">' +
    '<meta http-equiv="Content-Security-Policy" content="' +
    ARTIFACT_HTML_CSP +
    '">' +
    '<meta name="referrer" content="no-referrer">' +
    '<meta name="viewport" content="width=device-width, initial-scale=1">' +
    "</head><body>" +
    html +
    "</body></html>"
  );
}

export interface HtmlSandboxProps {
  html: string;
  title?: string;
}

export function HtmlSandbox({
  html,
  title = "HTML artifact preview",
}: HtmlSandboxProps): ReactElement {
  const document = useMemo(() => buildSandboxDocument(html), [html]);
  return (
    <iframe
      className="avrel-artifact-pane__iframe"
      title={title}
      sandbox="allow-scripts"
      referrerPolicy="no-referrer"
      srcDoc={document}
    />
  );
}
