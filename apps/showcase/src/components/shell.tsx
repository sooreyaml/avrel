"use client";

import { ErrorBanner } from "@avrel/ui/primitives";
import { ThemeProvider } from "@avrel/ui/theme-provider";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import {
  DEFAULT_THEME_SETTINGS,
  parseThemeSettings,
  THEME_STORAGE_KEY,
  type ThemeSettings,
} from "../lib/theme";
import { EMPTY_RUNTIME_CONFIG, type RuntimeConfig } from "../lib/runtime-config";
import { ThemeCustomiser, ThemeSelectors } from "./theme-customiser";

const ConfigContext = createContext<RuntimeConfig>(EMPTY_RUNTIME_CONFIG);
export function useRuntimeConfig(): RuntimeConfig {
  return useContext(ConfigContext);
}

const ThemeContext = createContext<{
  settings: ThemeSettings;
  setSettings: (settings: ThemeSettings) => void;
}>({ settings: DEFAULT_THEME_SETTINGS, setSettings: () => undefined });
export function useShowcaseTheme() {
  return useContext(ThemeContext);
}

const NAV = [
  { href: "/", label: "Overview" },
  { href: "/workspace", label: "Workspace" },
  { href: "/components", label: "Components" },
  { href: "/protocol", label: "Protocol" },
  { href: "/docs", label: "Docs" },
] as const;

export function Shell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [settings, setSettings] = useState<ThemeSettings>(DEFAULT_THEME_SETTINGS);
  const [loaded, setLoaded] = useState(false);
  const [config, setConfig] = useState<RuntimeConfig>(EMPTY_RUNTIME_CONFIG);
  const [configError, setConfigError] = useState(false);

  useEffect(() => {
    try {
      // Restore browser-only preferences after hydration.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setSettings(parseThemeSettings(window.localStorage.getItem(THEME_STORAGE_KEY)));
    } catch {
      // Storage may be unavailable in private browsing; keep defaults.
    }
    setLoaded(true);
  }, []);

  useEffect(() => {
    if (!loaded) return;
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // Preferences remain active for this session.
    }
  }, [settings, loaded]);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/config", { signal: controller.signal, cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error("Configuration request failed");
        const data = (await response.json()) as RuntimeConfig;
        setConfig(data);
      })
      .catch(() => {
        if (!controller.signal.aborted) setConfigError(true);
      });
    return () => controller.abort();
  }, []);

  return (
    <ConfigContext.Provider value={config}>
      <ThemeContext.Provider value={{ settings, setSettings }}>
        <ThemeProvider
          theme={settings.theme}
          mode={settings.mode}
          tokens={settings.tokens}
          scope="document"
          data-showcase-root=""
          className="showcase"
        >
          <a className="skip-link" href="#main-content">
            Skip to content
          </a>
          <header className="site-header">
            <div className="site-header__inner">
              <Link href="/" className="site-header__brand">
                <span className="site-header__mark" aria-hidden="true">
                  A
                </span>
                Avrel
              </Link>
              <nav className="site-nav" aria-label="Main navigation">
                {NAV.map((item) => {
                  const active =
                    item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      aria-current={active ? "page" : undefined}
                    >
                      {item.label}
                    </Link>
                  );
                })}
                {config.storybookUrl ? (
                  <a href={config.storybookUrl} target="_blank" rel="noreferrer">
                    Storybook
                  </a>
                ) : null}
              </nav>
              <div className="site-header__theme">
                <ThemeSelectors settings={settings} onChange={setSettings} prefix="header" />
                <ThemeCustomiser settings={settings} onChange={setSettings} />
              </div>
            </div>
          </header>
          <main id="main-content" className="site-main">
            {configError ? (
              <ErrorBanner>
                Unable to load deployment settings. Replay mode is still available.
              </ErrorBanner>
            ) : null}
            {children}
          </main>
          <footer className="site-footer">
            <span>Avrel · Open-source agentic UI components</span>
            <span>
              <a href="/r/index.json">Component registry</a>
              {" · "}
              MIT License
            </span>
          </footer>
        </ThemeProvider>
      </ThemeContext.Provider>
    </ConfigContext.Provider>
  );
}
