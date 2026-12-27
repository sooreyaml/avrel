export type LiveTransport = "sse" | "ws";

export function normalizeBackendUrl(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) throw new Error("Enter the URL of a running Avrel backend.");
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    throw new Error("Enter a complete URL, such as http://localhost:8000.");
  }
  if (url.protocol === "ws:") url.protocol = "http:";
  if (url.protocol === "wss:") url.protocol = "https:";
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("Backend URL must use HTTP or HTTPS.");
  }
  if (url.username || url.password) {
    throw new Error("Backend URL must not contain credentials.");
  }
  if (url.search || url.hash) {
    throw new Error("Enter the backend base URL without a query string or fragment.");
  }
  return (url.origin + url.pathname).replace(/\/+$/, "");
}

export function resolveBackendUrl(
  explicit?: string | null,
  saved?: string | null,
  configured?: string | null,
): string {
  for (const value of [explicit, saved, configured]) {
    if (value && value.trim()) {
      try {
        return normalizeBackendUrl(value);
      } catch {
        // Ignore invalid stored or configured values and try the next source.
      }
    }
  }
  return "http://localhost:8000";
}

export interface BackendHealth {
  runtime: string;
  mode: string;
}

export async function checkBackend(baseUrl: string, signal: AbortSignal): Promise<BackendHealth> {
  const response = await fetch(baseUrl + "/health", {
    signal,
    cache: "no-store",
    credentials: "omit",
  });
  if (!response.ok) throw new Error("Backend health check returned HTTP " + response.status + ".");
  const data: unknown = await response.json();
  if (!data || typeof data !== "object")
    throw new Error("Backend returned an invalid health response.");
  const d = data as Record<string, unknown>;
  if (d["status"] !== "ok" || d["protocol_version"] !== 1) {
    throw new Error("This server is not a compatible Avrel backend.");
  }
  return {
    runtime: typeof d["runtime"] === "string" ? d["runtime"] : "unknown",
    mode: typeof d["mode"] === "string" ? d["mode"] : "unknown",
  };
}

export function probeWebSocket(
  baseUrl: string,
  threadId: string,
  signal: AbortSignal,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const url = new URL(baseUrl + "/avrel/ws");
    url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
    url.searchParams.set("thread_id", threadId);
    const socket = new WebSocket(url);
    let settled = false;
    const finish = (error?: Error) => {
      if (settled) return;
      settled = true;
      signal.removeEventListener("abort", abort);
      socket.close();
      if (error) reject(error);
      else resolve();
    };
    const abort = () => finish(new Error("WebSocket connection check was cancelled or timed out."));
    if (signal.aborted) {
      abort();
      return;
    }
    signal.addEventListener("abort", abort, { once: true });
    socket.onopen = () => finish();
    socket.onerror = () =>
      finish(new Error("The backend is reachable, but its WebSocket connection failed."));
  });
}
