"use client";

import { ArrowUpRightIcon } from "@phosphor-icons/react/ArrowUpRight";
import { BookOpenIcon } from "@phosphor-icons/react/BookOpen";
import { GithubLogoIcon } from "@phosphor-icons/react/GithubLogo";
import { ListIcon } from "@phosphor-icons/react/List";
import { MoonIcon } from "@phosphor-icons/react/Moon";
import { PlayCircleIcon } from "@phosphor-icons/react/PlayCircle";
import { SquaresFourIcon } from "@phosphor-icons/react/SquaresFour";
import { SunIcon } from "@phosphor-icons/react/Sun";
import { XIcon } from "@phosphor-icons/react/X";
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
  { href: "/docs", label: "Docs", desc: "Guides, install, and the protocol", Icon: BookOpenIcon },
  { href: "/components", label: "Components", desc: "All 16 primitives", Icon: SquaresFourIcon },
  { href: "/demo", label: "Demo", desc: "Run a live agent scenario", Icon: PlayCircleIcon },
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
          <header className="site-header" data-avrel-sticky-header="">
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
                  <GithubLogoIcon size={16} weight="regular" aria-hidden="true" />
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
                    <SunIcon size={16} weight="regular" aria-hidden="true" />
                  ) : (
                    <MoonIcon size={16} weight="regular" aria-hidden="true" />
                  )}
                </button>
                <button
                  type="button"
                  className="icon-btn site-header__menu-btn"
                  aria-expanded={mobileMenuOpen}
                  aria-label="Toggle navigation menu"
                  onClick={() => setMobileMenuOpen((v) => !v)}
                >
                  {mobileMenuOpen ? (
                    <XIcon size={16} weight="regular" aria-hidden="true" />
                  ) : (
                    <ListIcon size={16} weight="regular" aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>

            {mobileMenuOpen ? (
              <nav className="mobile-nav" aria-label="Mobile navigation">
                {NAV.map((item) => {
                  const active = pathname.startsWith(item.href);
                  const ItemIcon = item.Icon;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      className="mobile-nav__link mobile-nav__link--rich"
                      aria-current={active ? "page" : undefined}
                      onClick={() => setMobileMenuOpen(false)}
                    >
                      <ItemIcon size={18} weight="regular" aria-hidden="true" />
                      <span className="mobile-nav__copy">
                        <span className="mobile-nav__title">{item.label}</span>
                        <span className="mobile-nav__desc">{item.desc}</span>
                      </span>
                    </Link>
                  );
                })}
                <div className="mobile-nav__secondary">
                  <a
                    href={storybookHref}
                    target="_blank"
                    rel="noreferrer"
                    className="mobile-nav__ext"
                  >
                    Storybook
                    <ArrowUpRightIcon size={13} weight="regular" aria-hidden="true" />
                  </a>
                  <a
                    href="https://github.com/sooreyaml/avrel"
                    target="_blank"
                    rel="noreferrer"
                    className="mobile-nav__ext"
                  >
                    GitHub
                    <ArrowUpRightIcon size={13} weight="regular" aria-hidden="true" />
                  </a>
                </div>
              </nav>
            ) : null}
          </header>

          <main id="main-content" className="site-main">
            {configError ? (
              <div className="site-main__banner">
                <ErrorBanner>
                  Unable to load deployment settings. Offline demo mode is still available.
                </ErrorBanner>
              </div>
            ) : null}
            {children}
          </main>

          <footer className="site-footer">
            <div className="site-footer__inner site-footer__inner--cols">
              <div className="site-footer__brand-col">
                <div className="site-footer__brand">
                  <span className="site-header__mark site-header__mark--sm" aria-hidden="true">
                    A
                  </span>
                  <span>Avrel · Open-source agentic UI kit</span>
                </div>
                <p className="site-footer__tagline">
                  React primitives and a resumable streaming protocol for agent interfaces.
                </p>
              </div>
              <div className="site-footer__cols">
                <div className="site-footer__col">
                  <p className="site-footer__heading">Product</p>
                  <Link href="/docs">Docs</Link>
                  <Link href="/components">Components</Link>
                  <Link href="/demo">Demo</Link>
                </div>
                <div className="site-footer__col">
                  <p className="site-footer__heading">Developers</p>
                  <Link href="/docs/protocol">Protocol</Link>
                  <a href="/r/index.json">Registry JSON</a>
                  <a href={storybookHref} target="_blank" rel="noreferrer">
                    Storybook
                    <ArrowUpRightIcon size={12} weight="regular" aria-hidden="true" />
                  </a>
                </div>
                <div className="site-footer__col">
                  <p className="site-footer__heading">Community</p>
                  <a href="https://github.com/sooreyaml/avrel" target="_blank" rel="noreferrer">
                    GitHub
                    <ArrowUpRightIcon size={12} weight="regular" aria-hidden="true" />
                  </a>
                  <a
                    href="https://github.com/sooreyaml/avrel/releases"
                    target="_blank"
                    rel="noreferrer"
                  >
                    Releases
                    <ArrowUpRightIcon size={12} weight="regular" aria-hidden="true" />
                  </a>
                </div>
              </div>
            </div>
          </footer>
        </ThemeProvider>
      </ThemeContext.Provider>
    </ConfigContext.Provider>
  );
}
