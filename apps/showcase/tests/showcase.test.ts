import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";
import { ReplayController } from "../src/lib/replay-controller";
import {
  parseTrace,
  resolveScenario,
  SCENARIOS,
  SCENARIO_IDS,
  type ScenarioId,
} from "../src/lib/scenarios";
import { checkBackend, normalizeBackendUrl, resolveBackendUrl } from "../src/lib/backend";
import { DEFAULT_THEME_SETTINGS, exportThemeCss, parseThemeSettings } from "../src/lib/theme";
import nextConfig from "../next.config";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");

function trace(id: ScenarioId) {
  return parseTrace({
    id,
    jsonl: readFileSync(path.join(root, "fixtures", SCENARIOS[id].file), "utf8"),
  });
}

function controllerFor(id: ScenarioId, interactive = true) {
  const events = trace(id);
  const controller = new ReplayController(events, { interactive });
  controller.connect({ onEvent: () => undefined });
  return { events, controller };
}

describe("Showcase replay", () => {
  it.each(SCENARIO_IDS)("plays %s end to end through interactive gates", async (id) => {
    const { events, controller } = controllerFor(id);
    let gates = 0;
    for (let i = 0; i < events.length + 5 && controller.getSnapshot().status !== "completed"; i++) {
      const state = controller.getSnapshot();
      if (state.status === "awaiting_input" && state.pendingRequestId) {
        gates++;
        const position = state.position;
        controller.step();
        expect(controller.getSnapshot().position).toBe(position);
        const recorded = events.find(
          (event) =>
            event.type === "hitl.response" && event.payload.request_id === state.pendingRequestId,
        );
        if (!recorded || recorded.type !== "hitl.response")
          throw new Error("Missing recorded response");
        const result = await controller.submitHitl(state.pendingRequestId, {
          decision: recorded.payload.decision,
          ...(recorded.payload.answers ? { answers: recorded.payload.answers } : {}),
          ...(recorded.payload.edited_args ? { edited_args: recorded.payload.edited_args } : {}),
        } as Parameters<ReplayController["submitHitl"]>[1]);
        expect(result.status).toBeLessThan(300);
        await Promise.resolve();
      } else {
        controller.step();
      }
    }
    expect(controller.getSnapshot().status).toBe("completed");
    expect(controller.getSnapshot().events.map((event) => event.type)).toEqual(
      events.map((event) => event.type),
    );
    const expectedGates = events.filter(
      (event) => event.type === "hitl.approval_request" || event.type === "hitl.question_request",
    ).length;
    expect(gates).toBe(expectedGates);
    controller.close();
  });

  it("pauses, changes speed, and resumes timed playback", () => {
    vi.useFakeTimers();
    try {
      const { controller } = controllerFor("deep-research-citations", false);
      controller.play();
      vi.advanceTimersByTime(0);
      expect(controller.getSnapshot().position).toBe(1);
      controller.pause();
      vi.advanceTimersByTime(5000);
      expect(controller.getSnapshot().position).toBe(1);
      controller.setSpeed(2);
      controller.play();
      vi.advanceTimersByTime(225);
      expect(controller.getSnapshot().position).toBe(2);
      controller.close();
    } finally {
      vi.useRealTimers();
    }
  });

  it("gives interactive approval requests a current deadline", () => {
    const { controller } = controllerFor("pr-code-review");
    while (
      controller.getSnapshot().status !== "awaiting_input" &&
      controller.getSnapshot().status !== "completed"
    ) {
      controller.step();
    }
    const request = controller
      .getSnapshot()
      .events.find((event) => event.type === "hitl.approval_request");
    expect(request?.type).toBe("hitl.approval_request");
    if (request?.type === "hitl.approval_request" && request.payload.expires_at) {
      expect(Date.parse(request.payload.expires_at)).toBeGreaterThan(Date.now());
    }
    controller.close();
  });

  it("resolves unknown scenarios to the default", () => {
    expect(resolveScenario("incident-triage-form")).toBe("incident-triage-form");
    expect(resolveScenario("unknown")).toBe("pr-code-review");
  });
});

describe("Showcase backend and theme settings", () => {
  it("normalizes backend URLs and rejects unsafe ones", () => {
    expect(normalizeBackendUrl("wss://api.example.com/")).toBe("https://api.example.com");
    expect(normalizeBackendUrl("http://localhost:8000/base/")).toBe("http://localhost:8000/base");
    expect(() => normalizeBackendUrl("javascript:alert(1)")).toThrow();
    expect(() => normalizeBackendUrl("https://user:pass@example.com")).toThrow();
    expect(resolveBackendUrl(null, "invalid", "https://api.example.com")).toBe(
      "https://api.example.com",
    );
  });

  it("rejects incompatible backend health responses", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        Response.json({ status: "ok", protocol_version: 1, runtime: "raw-sdk", mode: "mock" }),
      )
      .mockResolvedValueOnce(Response.json({ status: "ok", protocol_version: 2 }));
    try {
      const signal = new AbortController().signal;
      await expect(checkBackend("http://localhost:8000", signal)).resolves.toEqual({
        runtime: "raw-sdk",
        mode: "mock",
      });
      await expect(checkBackend("http://localhost:8000", signal)).rejects.toThrow("compatible");
    } finally {
      fetchMock.mockRestore();
    }
  });

  it("exports theme overrides and discards unsafe stored values", () => {
    const settings = parseThemeSettings(
      JSON.stringify({
        theme: "terminal",
        mode: "dark",
        tokens: {
          "--avrel-accent": "#123456",
          "--avrel-bg": "red; } body { display: none",
          "--unknown": "blue",
        },
      }),
    );
    expect(settings.tokens).toEqual({ "--avrel-accent": "#123456" });
    const css = exportThemeCss(settings);
    expect(css).toContain('[data-avrel-theme="terminal"][data-avrel-mode="dark"]');
    expect(css).toContain("--avrel-accent: #123456;");
    expect(parseThemeSettings("not json")).toEqual(DEFAULT_THEME_SETTINGS);
  });

  it("serves registry files with public CORS", async () => {
    const headers = await nextConfig.headers?.();
    const registry = headers?.find((entry) => entry.source === "/r/:path*");
    expect(registry?.headers).toContainEqual({ key: "Access-Control-Allow-Origin", value: "*" });
    expect(nextConfig.output).toBe("standalone");
  });
});

describe("Showcase runtime endpoints", () => {
  it("reads runtime configuration on each request", async () => {
    const { GET } = await import("../src/app/api/config/route");
    vi.stubEnv("AVREL_BACKEND_URL", "https://api.example.com");
    try {
      const response = GET();
      expect(await response.json()).toMatchObject({ backendUrl: "https://api.example.com" });
      expect(response.headers.get("cache-control")).toBe("no-store");
    } finally {
      vi.unstubAllEnvs();
    }
  });
});

describe("Showcase deployment configuration", () => {
  it("uses NEXT_PUBLIC_API_URL as a fallback and lets runtime configuration override it", async () => {
    const { GET } = await import("../src/app/api/config/route");
    try {
      vi.stubEnv("AVREL_BACKEND_URL", "");
      vi.stubEnv("NEXT_PUBLIC_AVREL_BACKEND_URL", "");
      vi.stubEnv("NEXT_PUBLIC_API_URL", "https://api.avrelkit.com");
      expect(await GET().json()).toMatchObject({ backendUrl: "https://api.avrelkit.com" });
      vi.stubEnv("AVREL_BACKEND_URL", "https://runtime.example.com");
      expect(await GET().json()).toMatchObject({ backendUrl: "https://runtime.example.com" });
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("routes every Coolify service through its configurable hostname", () => {
    const compose = readFileSync(path.join(root, "docker-compose.coolify.yml"), "utf8");
    // Coolify provides one dedicated network; additional networks exhaust Docker address pools.
    expect(compose).not.toMatch(/^\s*networks:/m);
    const rules = compose.split("\n").filter((line) => line.includes(".rule=Host("));
    expect(rules).toHaveLength(6);
    const tick = String.fromCharCode(96);
    for (const [router, variable] of [
      ["avrel-showcase", "SHOWCASE_HOST"],
      ["avrel-storybook", "STORYBOOK_HOST"],
      ["avrel-api", "API_HOST"],
    ]) {
      const matching = rules.filter(
        (line) =>
          line.includes("routers." + router + ".rule=") ||
          line.includes("routers." + router + "-http.rule="),
      );
      expect(matching).toHaveLength(2);
      for (const line of matching) {
        expect(line).toContain("Host(" + tick + "$" + "{" + variable + ":-");
      }
    }
    const dockerfile = readFileSync(path.join(root, "apps/showcase/Dockerfile"), "utf8");
    expect(compose).toContain("        NEXT_PUBLIC_API_URL: $" + "{NEXT_PUBLIC_API_URL:-}");
    expect(dockerfile).toContain('ARG NEXT_PUBLIC_API_URL=""');
    expect(dockerfile).toContain("ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL");
  });
});

describe("Showcase styles", () => {
  it("keeps default link styles lower in specificity than button links", () => {
    const css = readFileSync(path.join(root, "apps/showcase/src/app/globals.css"), "utf8");
    expect(css).toMatch(/:where\(\.showcase\) a\s*\{/);
    expect(css).not.toMatch(/^\.showcase a\s*\{/m);
    expect(css).toMatch(/\.link-button--primary\s*\{[^}]*color:\s*var\(--avrel-accent-fg\)/);
  });
});
