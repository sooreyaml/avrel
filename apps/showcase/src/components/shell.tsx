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
import { CommandSearch } from "./command-search";
import { ThemeCustomiser } from "./theme-customiser";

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
  { href: "/docs", label: "Docs" },
  { href: "/components", label: "Components" },
  { href: "/workspace", label: "Workspace" },
  { href: "/protocol", label: "Protocol" },
] as const;

export function Shell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [settings, setSettings] = useState<ThemeSettings>(DEFAULT_THEME_SETTINGS);
  const [loaded, setLoaded] = useState(false);
  const [config, setConfig] = useState<RuntimeConfig>(EMPTY_RUNTIME_CONFIG);
  const [configError, setConfigError] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setSettings(parseThemeSettings(window.localStorage.getItem(THEME_STORAGE_KEY)));
    } catch {
      // Storage may be unavailable in private browsing.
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

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMobileMenuOpen(false);
  }, [pathname]);

  const storybookHref = config.storybookUrl || "https://storybook.avrelkit.com";
  const isDark = settings.mode === "dark";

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
              <div className="site-header__left">
                <Link href="/" className="site-header__brand">
                  <span className="site-header__mark" aria-hidden="true">
                    <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
                      <path d="M8 2L14 13.5H11.2L8 7.2L4.8 13.5H2L8 2Z" fill="currentColor" />
                      <circle cx="8" cy="12.25" r="1.4" fill="currentColor" />
                    </svg>
                  </span>
                  <span>Avrel</span>
                </Link>
                <nav className="site-nav" aria-label="Main navigation">
                  {NAV.map((item) => {
                    const active = pathname.startsWith(item.href);
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        className="site-nav__link"
                        aria-current={active ? "page" : undefined}
                      >
                        {item.label}
                      </Link>
                    );
                  })}
                  <a
                    href={storybookHref}
                    target="_blank"
                    rel="noreferrer"
                    className="site-nav__link site-nav__link--ext"
                  >
                    Storybook
                    <svg width="11" height="11" viewBox="0 0 12 12" fill="none" aria-hidden="true">
                      <path
                        d="M3.5 8.5L8.5 3.5M8.5 3.5H4.5M8.5 3.5V7.5"
                        stroke="currentColor"
                        strokeWidth="1.3"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  </a>
                </nav>
              </div>

              <div className="site-header__right">
                <CommandSearch />
                <a
                  href="https://github.com/sooreyaml/avrel"
                  target="_blank"
                  rel="noreferrer"
                  className="icon-btn"
                  aria-label="Avrel on GitHub"
                  title="GitHub"
                >
                  <svg
                    width="16"
                    height="16"
                    viewBox="0 0 16 16"
                    fill="currentColor"
                    aria-hidden="true"
                  >
                    <path
                      fillRule="evenodd"
                      d="M8 1.33A6.67 6.67 0 005.89 14.32c.33.06.45-.14.45-.32v-1.15c-1.86.4-2.25-.9-2.25-.9-.3-.77-.74-.98-.74-.98-.61-.42.05-.41.05-.41.67.05 1.02.69 1.02.69.6 1.02 1.56.73 1.94.56.06-.43.23-.73.42-.9-1.48-.17-3.04-.74-3.04-3.3 0-.73.26-1.32.69-1.79-.07-.17-.3-.85.07-1.77 0 0 .56-.18 1.83.68a6.38 6.38 0 013.34 0c1.27-.86 1.83-.68 1.83-.68.37.92.14 1.6.07 1.77.43.47.69 1.06.69 1.79 0 2.57-1.56 3.13-3.05 3.3.24.21.45.62.45 1.24v1.84c0 .18.12.39.46.32A6.67 6.67 0 008 1.33z"
                      clipRule="evenodd"
                    />
                  </svg>
                </a>
                <ThemeCustomiser settings={settings} onChange={setSettings} />
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => setSettings({ ...settings, mode: isDark ? "light" : "dark" })}
                  aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
                  title={isDark ? "Light mode" : "Dark mode"}
                >
                  {isDark ? (
                    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                      <circle cx="8" cy="8" r="3" stroke="currentColor" strokeWidth="1.4" />
                      <path
                        d="M8 1.75V3.1M8 12.9V14.25M1.75 8H3.1M12.9 8H14.25M3.58 3.58L4.53 4.53M11.47 11.47L12.42 12.42M12.42 3.58L11.47 4.53M4.53 11.47L3.58 12.42"
                        stroke="currentColor"
                        strokeWidth="1.4"
                        strokeLinecap="round"
                      />
                    </svg>
                  ) : (
                    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                      <path
                        d="M13.2 9.95A5.45 5.45 0 016.05 2.8a5.5 5.5 0 107.15 7.15z"
                        stroke="currentColor"
                        strokeWidth="1.4"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  )}
                </button>
                <button
                  type="button"
                  className="icon-btn site-header__menu-btn"
                  aria-expanded={mobileMenuOpen}
                  aria-label="Toggle navigation menu"
                  onClick={() => setMobileMenuOpen((v) => !v)}
                >
                  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                    {mobileMenuOpen ? (
                      <path
                        d="M4 4L12 12M12 4L4 12"
                        stroke="currentColor"
                        strokeWidth="1.5"
                        strokeLinecap="round"
                      />
                    ) : (
                      <path
                        d="M2.5 4.5H13.5M2.5 8H13.5M2.5 11.5H13.5"
                        stroke="currentColor"
                        strokeWidth="1.5"
                        strokeLinecap="round"
                      />
                    )}
                  </svg>
                </button>
              </div>
            </div>

            {mobileMenuOpen ? (
              <nav className="mobile-nav" aria-label="Mobile navigation">
                {NAV.map((item) => {
                  const active = pathname.startsWith(item.href);
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      className="mobile-nav__link"
                      aria-current={active ? "page" : undefined}
                    >
                      {item.label}
                    </Link>
                  );
                })}
                <a
                  href={storybookHref}
                  target="_blank"
                  rel="noreferrer"
                  className="mobile-nav__link"
                >
                  Storybook ↗
                </a>
              </nav>
            ) : null}
          </header>

          <main id="main-content" className="site-main">
            {configError ? (
              <div className="site-main__banner">
                <ErrorBanner>
                  Unable to load deployment settings. Replay mode is still available.
                </ErrorBanner>
              </div>
            ) : null}
            {children}
          </main>

          <footer className="site-footer">
            <div className="site-footer__inner">
              <div className="site-footer__brand">
                <span className="site-header__mark site-header__mark--sm" aria-hidden="true">
                  A
                </span>
                <span>Avrel · Open-source agentic UI kit</span>
              </div>
              <div className="site-footer__links">
                <Link href="/docs">Docs</Link>
                <Link href="/components">Components</Link>
                <Link href="/workspace">Workspace</Link>
                <a href="/r/index.json">Registry JSON</a>
                <a href="https://github.com/sooreyaml/avrel" target="_blank" rel="noreferrer">
                  GitHub
                </a>
              </div>
            </div>
          </footer>
        </ThemeProvider>
      </ThemeContext.Provider>
    </ConfigContext.Provider>
  );
}
