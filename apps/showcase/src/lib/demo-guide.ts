export const DEMO_GUIDE_STORAGE_KEY = "avrel-demo-guide-v1";

export type GuidePreference = "auto" | "on" | "off";

export interface DemoGuideState {
  visited: boolean;
  preference: GuidePreference;
}

export const DEFAULT_DEMO_GUIDE_STATE: DemoGuideState = {
  visited: false,
  preference: "auto",
};

export function parseDemoGuideState(raw: string | null): DemoGuideState {
  if (!raw) return DEFAULT_DEMO_GUIDE_STATE;
  try {
    const parsed = JSON.parse(raw) as Partial<DemoGuideState>;
    const visited = Boolean(parsed.visited);
    const preference: GuidePreference =
      parsed.preference === "on" || parsed.preference === "off" ? parsed.preference : "auto";
    return { visited, preference };
  } catch {
    return DEFAULT_DEMO_GUIDE_STATE;
  }
}

export function shouldShowDemoGuide(state: DemoGuideState): boolean {
  if (state.preference === "on") return true;
  if (state.preference === "off") return false;
  return !state.visited;
}

export function readDemoGuideState(): DemoGuideState {
  if (typeof window === "undefined") return DEFAULT_DEMO_GUIDE_STATE;
  try {
    return parseDemoGuideState(window.localStorage.getItem(DEMO_GUIDE_STORAGE_KEY));
  } catch {
    return DEFAULT_DEMO_GUIDE_STATE;
  }
}

export function writeDemoGuideState(state: DemoGuideState): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(DEMO_GUIDE_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Storage unavailable (private browsing / quota).
  }
}
