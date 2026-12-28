#!/usr/bin/env node
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright";

const SHOWCASE_URL = (process.env.SHOWCASE_URL || "http://127.0.0.1:3000").replace(/\/$/, "");
const API_URL = (process.env.API_URL || "http://127.0.0.1:8000").replace(/\/$/, "");
const SCREENSHOT_DIR = process.env.E2E_SCREENSHOT_DIR || "";
const SKIP_API_CHECK = process.env.SKIP_API_CHECK === "1";

if (SCREENSHOT_DIR) {
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
}

let passed = 0;
async function check(name, fn) {
  await fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}

async function launchBrowser() {
  const executablePath = fs.existsSync("/usr/bin/google-chrome")
    ? "/usr/bin/google-chrome"
    : undefined;
  return chromium.launch({
    headless: true,
    ...(executablePath ? { executablePath } : {}),
  });
}

async function assertNoOverflow(page, label) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  assert.ok(overflow <= 1, `${label}: horizontal overflow ${overflow}px`);
}

async function setTheme(page, mode) {
  const targetLabel = mode === "dark" ? "Switch to dark mode" : "Switch to light mode";
  const btn = page.getByRole("button", { name: targetLabel });
  if (await btn.isVisible().catch(() => false)) {
    await btn.click();
    await page.waitForTimeout(150);
  }
}

async function clickCenter(page, locator) {
  await locator.scrollIntoViewIfNeeded();
  const box = await locator.boundingBox();
  assert.ok(box, "Expected element boundingBox");
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
}

async function snap(page, filename) {
  if (!SCREENSHOT_DIR) return;
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, filename), fullPage: false });
}

async function assertConnectorsNotClipped(page, label) {
  const rect = await page.evaluate(() => {
    const stage = document.querySelector(".demo-stage")?.getBoundingClientRect();
    const pill = document
      .querySelector(".avrel-connector-status-bar__pill")
      ?.getBoundingClientRect();
    if (!stage || !pill) return null;
    return {
      stageLeft: stage.left,
      stageRight: stage.right,
      pillLeft: pill.left,
      pillRight: pill.right,
      insetLeft: pill.left - stage.left,
    };
  });
  assert.ok(rect, `${label}: ConnectorStatusBar pill not found`);
  assert.ok(
    rect.insetLeft >= 10,
    `${label}: Connectors pill clipped/flush at left edge (inset=${rect.insetLeft}px)`,
  );
  assert.ok(
    rect.pillRight <= rect.stageRight - 8,
    `${label}: Connectors pill overflows right edge`,
  );
}

async function main() {
  console.log(`Running Avrel E2E suite against ${SHOWCASE_URL} (API: ${API_URL})`);

  // 1. HTTP security headers, redirects & SEO assets
  await check("Showcase security headers on /", async () => {
    const res = await fetch(`${SHOWCASE_URL}/`);
    assert.equal(res.status, 200);
    assert.ok(res.headers.get("strict-transport-security")?.includes("max-age=31536000"));
    assert.equal(res.headers.get("x-content-type-options"), "nosniff");
    assert.equal(res.headers.get("referrer-policy"), "strict-origin-when-cross-origin");
    assert.equal(res.headers.get("x-frame-options"), "SAMEORIGIN");
    assert.ok(res.headers.get("permissions-policy")?.includes("camera=()"));
    assert.ok(res.headers.get("content-security-policy")?.includes("default-src 'self'"));
  });

  if (!SKIP_API_CHECK) {
    await check("API security headers & no uvicorn Server header", async () => {
      const res = await fetch(`${API_URL}/health`);
      assert.equal(res.status, 200);
      assert.ok(res.headers.get("strict-transport-security")?.includes("max-age=31536000"));
      assert.equal(res.headers.get("x-content-type-options"), "nosniff");
      assert.equal(res.headers.get("referrer-policy"), "strict-origin-when-cross-origin");
      assert.equal(res.headers.get("x-frame-options"), "SAMEORIGIN");
      assert.ok(res.headers.get("content-security-policy")?.includes("default-src 'none'"));
      const server = res.headers.get("server") || "";
      assert.ok(!/uvicorn/i.test(server), `Unexpected Server header: ${server}`);
    });
  }

  await check(
    "Permanent redirects: /workspace -> /demo, /workspace/foo -> /demo, /protocol -> /docs/protocol",
    async () => {
      const cases = [
        ["/workspace", "/demo"],
        ["/workspace/extra", "/demo"],
        ["/protocol", "/docs/protocol"],
      ];
      for (const [from, to] of cases) {
        const res = await fetch(`${SHOWCASE_URL}${from}`, { redirect: "manual" });
        assert.ok(
          res.status === 308 || res.status === 301 || res.status === 307,
          `Expected redirect status for ${from}, got ${res.status}`,
        );
        const loc = res.headers.get("location") || "";
        assert.ok(loc.endsWith(to), `Expected ${from} -> ${to}, got ${loc}`);
      }
    },
  );

  await check(
    "SEO assets: robots.txt, sitemap.xml (/demo & /docs/protocol), favicon, og.png, /api/health",
    async () => {
      const [robots, sitemap, favicon, og, health] = await Promise.all([
        fetch(`${SHOWCASE_URL}/robots.txt`),
        fetch(`${SHOWCASE_URL}/sitemap.xml`),
        fetch(`${SHOWCASE_URL}/favicon.ico`),
        fetch(`${SHOWCASE_URL}/og.png`),
        fetch(`${SHOWCASE_URL}/api/health`),
      ]);
      assert.equal(robots.status, 200);
      assert.ok((await robots.text()).includes("sitemap.xml"));
      assert.equal(sitemap.status, 200);
      const sitemapXml = await sitemap.text();
      assert.ok(sitemapXml.includes("/demo"), "sitemap missing /demo");
      assert.ok(sitemapXml.includes("/docs/protocol"), "sitemap missing /docs/protocol");
      assert.ok(
        !sitemapXml.includes("avrelkit.com/workspace</loc>"),
        "sitemap still lists /workspace",
      );
      assert.ok(
        !sitemapXml.includes("avrelkit.com/protocol</loc>"),
        "sitemap still lists /protocol",
      );
      assert.ok(sitemapXml.includes("/components/streaming-message"));
      assert.equal(favicon.status, 200);
      assert.ok((await favicon.arrayBuffer()).byteLength > 100);
      assert.equal(og.status, 200);
      assert.ok(og.headers.get("content-type")?.includes("image/png"));
      assert.equal(health.status, 200);
      const healthJson = await health.json();
      assert.equal(healthJson.status, "ok");
      assert.ok(healthJson.release && healthJson.release !== "dev");
    },
  );

  const browser = await launchBrowser();
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    permissions: ["clipboard-read", "clipboard-write"],
  });
  const page = await context.newPage();

  const consoleErrors = [];
  const pageErrors = [];
  const failedRequests = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });
  page.on("pageerror", (err) => pageErrors.push(err.message));
  page.on("response", (res) => {
    if (res.status() >= 400 && !res.url().includes("favicon")) {
      failedRequests.push(`${res.status()} ${res.url()}`);
    }
  });

  try {
    // 2. Home page, new top nav & footer, command search
    await check(
      "Home: top nav (Docs, Components, Demo), footer Storybook, command search, 0 overflow",
      async () => {
        await page.goto(`${SHOWCASE_URL}/`, { waitUntil: "networkidle" });
        const navLinks = await page.locator(".site-nav .site-nav__link").allTextContents();
        assert.deepEqual(
          navLinks.map((t) => t.trim()),
          ["Docs", "Components", "Demo"],
          `Unexpected top nav: ${JSON.stringify(navLinks)}`,
        );
        const footerText = await page.locator("footer.site-footer").textContent();
        assert.ok(footerText?.includes("Storybook"), "Footer missing Storybook");
        assert.ok(footerText?.includes("Protocol"), "Footer missing Protocol");
        assert.ok(footerText?.includes("Demo"), "Footer missing Demo");

        await assertNoOverflow(page, "home desktop light");
        await snap(page, "01-nav-home-desktop-light.png");
        await setTheme(page, "dark");
        await assertNoOverflow(page, "home desktop dark");
        await snap(page, "01-nav-home-desktop-dark.png");
        await setTheme(page, "light");

        // Command search groups
        await page.locator(".cmd-trigger").click();
        const dialog = page.locator(".cmd-dialog");
        await dialog.waitFor({ state: "visible" });
        const groups = await dialog.locator(".cmd-dialog__group-label").allTextContents();
        assert.ok(
          groups.includes("Pages") && groups.includes("Docs") && groups.includes("Demo scenarios"),
        );
        await page.keyboard.press("Escape");
        await dialog.waitFor({ state: "hidden" });
      },
    );

    // 3. /components gallery click flows: body/preview/title click, Tab+Enter focus ring, Copy CLI stays
    await check(
      "/components gallery: whole-card click (body, preview, title), Tab+Enter focus ring, Copy CLI non-navigating",
      async () => {
        await page.goto(`${SHOWCASE_URL}/components`, { waitUntil: "networkidle" });
        await setTheme(page, "light");

        // Confirm no "Open" text button on cards, only arrow cue
        const openTextCount = await page
          .locator(".gallery-card")
          .getByText(/^Open$/)
          .count();
        assert.equal(openTextCount, 0, "Gallery cards should not render Open text label");

        // Hover Composer card and focus StreamingMessage card for screenshot + focus ring check
        const composerCard = page.locator('.gallery-card[data-component="composer"]');
        const streamLink = page.locator(
          '.gallery-card[data-component="streaming-message"] .gallery-card__hit',
        );
        await composerCard.hover();
        await streamLink.focus();
        const focusOutline = await page
          .locator('.gallery-card[data-component="streaming-message"]')
          .evaluate((el) => getComputedStyle(el).outlineStyle);
        assert.notEqual(focusOutline, "none", "Focused gallery card must have visible focus ring");
        await snap(page, "02-gallery-hover-focus-desktop-light.png");
        await setTheme(page, "dark");
        await composerCard.hover();
        await streamLink.focus();
        await snap(page, "02-gallery-hover-focus-desktop-dark.png");
        await setTheme(page, "light");

        // Keyboard Enter on focused card opens detail page
        await streamLink.focus();
        await page.keyboard.press("Enter");
        await page.waitForURL("**/components/streaming-message");

        // Back to gallery: Copy CLI does NOT navigate
        await page.goto(`${SHOWCASE_URL}/components`, { waitUntil: "networkidle" });
        const copyBtn = page.locator(
          '.gallery-card[data-component="approval-card"] .gallery-card__cli',
        );
        await copyBtn.click();
        await page.waitForTimeout(150);
        assert.ok(
          page.url().endsWith("/components"),
          "Copy CLI must not navigate away from /components",
        );

        // Click card preview stage (inert) -> opens detail page
        await clickCenter(
          page,
          page.locator('.gallery-card[data-component="approval-card"] .gallery-card__stage'),
        );
        await page.waitForURL("**/components/approval-card");

        // Click card body description -> opens detail page
        await page.goto(`${SHOWCASE_URL}/components`, { waitUntil: "networkidle" });
        await clickCenter(
          page,
          page.locator('.gallery-card[data-component="plan-tracker"] .gallery-card__desc'),
        );
        await page.waitForURL("**/components/plan-tracker");

        // Click card title -> opens detail page
        await page.goto(`${SHOWCASE_URL}/components`, { waitUntil: "networkidle" });
        await page
          .locator('.gallery-card[data-component="tool-call-card"] .gallery-card__hit')
          .click();
        await page.waitForURL("**/components/tool-call-card");

        // Empty search state + Clear filters
        await page.goto(`${SHOWCASE_URL}/components`, { waitUntil: "networkidle" });
        await page.locator("#component-search").fill("zzzz-no-match");
        await page.getByText(/No components match/i).waitFor({ state: "visible" });
        await page.getByRole("button", { name: /Clear filters/i }).click();
        await page.waitForFunction(() => document.querySelectorAll(".gallery-card").length === 16);
        assert.equal(await page.locator(".gallery-card").count(), 16);
        await assertNoOverflow(page, "components desktop light");
      },
    );

    // 4. Component detail page order, shared sidebar, Open in Storybook, Related, Prev/Next
    await check(
      "/components/approval-card detail: Preview/Code above Install, shared sidebar, Storybook link, Related",
      async () => {
        await page.goto(`${SHOWCASE_URL}/components/approval-card`, { waitUntil: "networkidle" });
        await setTheme(page, "light");

        const order = await page.evaluate(() => {
          const preview = document.querySelector(".playground")?.getBoundingClientRect().top ?? 0;
          const install = document.querySelector("#install")?.getBoundingClientRect().top ?? 0;
          const api = document.querySelector("#api")?.getBoundingClientRect().top ?? 0;
          const related = document.querySelector("#related")?.getBoundingClientRect().top ?? 0;
          return { preview, install, api, related };
        });
        assert.ok(order.preview < order.install, "Preview must appear above Installation");
        assert.ok(order.install < order.api, "Installation must appear above Props API");
        assert.ok(order.api < order.related, "Props API must appear above Related components");
        assert.ok(await page.getByRole("link", { name: /Open in Storybook/i }).isVisible());
        assert.ok(
          await page
            .locator(".components-sidebar .components-sidebar__item[aria-current='page']")
            .isVisible(),
        );

        await assertNoOverflow(page, "detail desktop light");
        await snap(page, "03-detail-desktop-light.png");
        await setTheme(page, "dark");
        await assertNoOverflow(page, "detail desktop dark");
        await snap(page, "03-detail-desktop-dark.png");
        await setTheme(page, "light");
      },
    );

    // 5. /docs & /docs/protocol explorer
    await check(
      "/docs & /docs/protocol: live backend link, no double numbering, 2-col sticky layout",
      async () => {
        await page.goto(`${SHOWCASE_URL}/docs`, { waitUntil: "networkidle" });
        const ghLink = page.locator(
          'a[href="https://github.com/sooreyaml/avrel/tree/main/examples/backends"]',
        );
        assert.equal(await ghLink.count(), 1, "Docs missing GitHub examples/backends link");

        await page.goto(`${SHOWCASE_URL}/docs/protocol`, { waitUntil: "networkidle" });
        await setTheme(page, "light");
        const layout = await page.evaluate(() => {
          const ol = document.querySelector(".protocol-list");
          const detail = document.querySelector(".protocol-detail");
          const olStyle = ol ? getComputedStyle(ol) : null;
          const detailStyle = detail ? getComputedStyle(detail) : null;
          return {
            listStyleType: olStyle?.listStyleType,
            detailPosition: detailStyle?.position,
            olLeft: ol?.getBoundingClientRect().left ?? 0,
            detailLeft: detail?.getBoundingClientRect().left ?? 0,
          };
        });
        assert.equal(layout.listStyleType, "none");
        assert.equal(layout.detailPosition, "sticky");
        assert.ok(layout.detailLeft > layout.olLeft + 150);
        const items = page.locator(".protocol-list__item");
        const secondType = (await items.nth(1).locator("code").textContent())?.trim();
        await items.nth(1).click();
        const heading = (await page.locator(".protocol-detail h2 code").textContent())?.trim();
        assert.equal(heading, secondType);
        await assertNoOverflow(page, "docs/protocol desktop light");
      },
    );

    // 6. /demo: first-visit tour, second-visit off, Guide toggle persists, speed/pause/replay,
    //    Connectors pill unclipped, See the code, Approve / Edit / Deny endings
    await check(
      "/demo: first-visit tour, Connectors pill unclipped, Approve ending & See the code",
      async () => {
        await page.goto(`${SHOWCASE_URL}/demo`, { waitUntil: "networkidle" });
        await page.evaluate(() => window.localStorage.removeItem("avrel-demo-guide-v1"));
        await page.reload({ waitUntil: "networkidle" });
        await setTheme(page, "light");
        await assertNoOverflow(page, "demo picker desktop light");
        await snap(page, "06-demo-picker-desktop-light.png");
        await setTheme(page, "dark");
        await assertNoOverflow(page, "demo picker desktop dark");
        await snap(page, "06-demo-picker-desktop-dark.png");
        await setTheme(page, "light");

        // Start first-visit run
        await page.getByRole("button", { name: /Run code review agent/i }).click();
        // Speed up to 2x for brisk verification
        await page.getByRole("radio", { name: "2×" }).click();

        // Verify Connectors pill is NOT clipped in light & dark desktop
        await assertConnectorsNotClipped(page, "demo desktop light");
        await setTheme(page, "dark");
        await assertConnectorsNotClipped(page, "demo desktop dark");
        await setTheme(page, "light");

        // Wait for guided callout (mid-run)
        await page.locator(".demo-callout").first().waitFor({ state: "visible", timeout: 10000 });
        await page
          .locator('.demo-hl--active[data-guide="tools"], .demo-hl--active[data-guide="plan"]')
          .first()
          .waitFor({ state: "visible", timeout: 10000 });
        await snap(page, "07-demo-midrun-tour-desktop-light.png");
        await setTheme(page, "dark");
        await snap(page, "07-demo-midrun-tour-desktop-dark.png");
        await setTheme(page, "light");

        // Wait for HITL approval gate
        await page
          .getByText(/Your turn: approve, edit, or deny/i)
          .waitFor({ state: "visible", timeout: 15000 });
        await snap(page, "08-demo-hitl-desktop-light.png");
        await setTheme(page, "dark");
        await assertConnectorsNotClipped(page, "demo hitl desktop dark");
        await snap(page, "08-demo-hitl-desktop-dark.png");
        await setTheme(page, "light");

        // Approve -> Approved ending
        await page.getByRole("button", { name: /^Approve$/i }).click();
        await page
          .getByText(/Run finished · approved$/i)
          .waitFor({ state: "visible", timeout: 12000 });
        await snap(page, "09-demo-approved-desktop-light.png");
        await setTheme(page, "dark");
        await snap(page, "09-demo-approved-desktop-dark.png");
        await setTheme(page, "light");

        // "See the code" link navigates to component detail page
        const seeCode = page.locator(".demo-callout__link").first();
        await seeCode.waitFor({ state: "visible" });
        const href = await seeCode.getAttribute("href");
        assert.ok(href?.startsWith("/components/"), `Unexpected See the code href: ${href}`);
        await seeCode.click();
        await page.waitForURL(`**${href}`);
      },
    );

    await check(
      "/demo: second visit hides tour, Guide toggle re-enables and persists, Edit & Deny endings, Replay",
      async () => {
        // Second visit: localStorage now has visited: true, preference: auto -> Guide should be OFF
        await page.goto(`${SHOWCASE_URL}/demo`, { waitUntil: "networkidle" });
        await page.getByRole("button", { name: /Run code review agent/i }).click();
        await page.getByRole("radio", { name: "2×" }).click();
        const guideBtn = page.getByRole("button", { name: /^Guide$/i });
        assert.equal(
          await guideBtn.getAttribute("aria-pressed"),
          "false",
          "Second visit must start with Guide OFF",
        );
        await page.waitForTimeout(800);
        assert.equal(
          await page.locator(".demo-callout").count(),
          0,
          "No callouts should show on second visit",
        );

        // Toggle Guide ON and confirm persistence across reload
        await guideBtn.click();
        assert.equal(await guideBtn.getAttribute("aria-pressed"), "true");
        await page.reload({ waitUntil: "networkidle" });
        await page.getByRole("button", { name: /Run code review agent/i }).click();
        assert.equal(
          await page.getByRole("button", { name: /^Guide$/i }).getAttribute("aria-pressed"),
          "true",
          "Guide ON preference must persist across reload",
        );

        // Pause & Play check
        const pauseBtn = page.getByRole("button", { name: /^Pause$/i });
        await pauseBtn.click();
        await page.getByText(/^Paused$/).waitFor({ state: "visible" });
        await page.getByRole("button", { name: /^Play$/i }).click();

        // Speed 2x -> wait for gate -> Edit arguments -> approved with edits
        await page.getByRole("radio", { name: "2×" }).click();
        await page
          .getByRole("button", { name: /Edit arguments/i })
          .waitFor({ state: "visible", timeout: 15000 });
        await page.getByRole("button", { name: /Edit arguments/i }).click();
        const msgInput = page
          .locator(".avrel-approval-card input, .avrel-approval-card textarea")
          .first();
        await msgInput.fill("fix(adapters): bounded backoff with jitter");
        await page
          .getByRole("button", { name: /Approve with edits|Approve/i })
          .first()
          .click();
        await page
          .getByText(/Run finished · approved with edits/i)
          .waitFor({ state: "visible", timeout: 12000 });
        await snap(page, "10-demo-edited-desktop-light.png");
        await setTheme(page, "dark");
        await snap(page, "10-demo-edited-desktop-dark.png");
        await setTheme(page, "light");

        // Replay -> Deny ending
        await page.getByRole("button", { name: /Replay run/i }).click();
        await page.getByRole("radio", { name: "2×" }).click();
        await page
          .getByRole("button", { name: /^Deny$/i })
          .waitFor({ state: "visible", timeout: 15000 });
        await page.getByRole("button", { name: /^Deny$/i }).click();
        await page
          .getByText(/Run finished · denied by you/i)
          .waitFor({ state: "visible", timeout: 12000 });
        await page.getByText(/Completed · nothing sent/i).waitFor({ state: "visible" });
        await snap(page, "11-demo-denied-desktop-light.png");
        await setTheme(page, "dark");
        await snap(page, "11-demo-denied-desktop-dark.png");
        await setTheme(page, "light");
      },
    );

    // 7. Mobile 390x844 flows: menu, category sheet, collapsed Docs menu with Protocol, Demo + Connectors pill
    await check(
      "Mobile 390x844 light & dark: menu, category sheet, docs menu w/ Protocol, Demo, 0 overflow",
      async () => {
        await page.setViewportSize({ width: 390, height: 844 });

        // Home + mobile nav menu
        await page.goto(`${SHOWCASE_URL}/`, { waitUntil: "networkidle" });
        await setTheme(page, "light");
        await assertNoOverflow(page, "mobile light /");
        await page.getByRole("button", { name: /Toggle navigation menu/i }).click();
        await page.locator(".mobile-nav").waitFor({ state: "visible" });
        await snap(page, "01-nav-mobile-menu-light.png");
        await setTheme(page, "dark");
        await snap(page, "01-nav-mobile-menu-dark.png");
        await setTheme(page, "light");

        // Components mobile category sheet
        await page.goto(`${SHOWCASE_URL}/components`, { waitUntil: "networkidle" });
        await assertNoOverflow(page, "mobile light /components");
        await page.locator(".components-mobile-bar__btn").click();
        await page.locator(".components-sheet").waitFor({ state: "visible" });
        await page.waitForTimeout(220);
        await snap(page, "04-mobile-category-sheet-light.png");
        await page.getByRole("button", { name: /Close category sheet/i }).click();
        await page.locator(".components-sheet").waitFor({ state: "hidden" });
        await setTheme(page, "dark");
        await page.locator(".components-mobile-bar__btn").click();
        await page.locator(".components-sheet").waitFor({ state: "visible" });
        await page.waitForTimeout(220);
        await snap(page, "04-mobile-category-sheet-dark.png");
        await page
          .locator(".components-sheet")
          .getByRole("button", { name: /Execution/i })
          .click();
        await setTheme(page, "light");
        await page.locator(".components-sheet").waitFor({ state: "hidden" });
        await page.waitForFunction(() => document.querySelectorAll(".gallery-card").length === 4);
        assert.equal(
          await page.locator(".gallery-card").count(),
          4,
          "Execution filter should show 4 cards",
        );

        // Component detail mobile
        await page.goto(`${SHOWCASE_URL}/components/approval-card`, { waitUntil: "networkidle" });
        await assertNoOverflow(page, "mobile light /components/approval-card");
        await snap(page, "03-detail-mobile-light.png");
        await setTheme(page, "dark");
        await assertNoOverflow(page, "mobile dark /components/approval-card");
        await snap(page, "03-detail-mobile-dark.png");
        await setTheme(page, "light");

        // Docs mobile: collapsed Docs menu button opens drawer with Protocol link
        await page.goto(`${SHOWCASE_URL}/docs`, { waitUntil: "networkidle" });
        await assertNoOverflow(page, "mobile light /docs");
        const docsMenuBtn = page.getByRole("button", { name: /Docs menu/i });
        assert.ok(
          await docsMenuBtn.isVisible(),
          "Mobile docs must keep collapsed Docs menu button",
        );
        await docsMenuBtn.click();
        const protoLink = page.locator('.docs-sidebar--open a[href="/docs/protocol"]');
        await protoLink.waitFor({ state: "visible" });
        await snap(page, "05-mobile-docs-menu-light.png");
        await setTheme(page, "dark");
        await snap(page, "05-mobile-docs-menu-dark.png");
        await setTheme(page, "light");
        await protoLink.click();
        await page.waitForURL("**/docs/protocol");
        await assertNoOverflow(page, "mobile light /docs/protocol");

        // Demo mobile: picker, mid-run, HITL, Connectors pill unclipped, approved ending
        await page.goto(`${SHOWCASE_URL}/demo`, { waitUntil: "networkidle" });
        await page.evaluate(() => window.localStorage.removeItem("avrel-demo-guide-v1"));
        await page.reload({ waitUntil: "networkidle" });
        await setTheme(page, "light");
        await assertNoOverflow(page, "mobile light /demo picker");
        await snap(page, "06-demo-picker-mobile-light.png");
        await setTheme(page, "dark");
        await assertNoOverflow(page, "mobile dark /demo picker");
        await snap(page, "06-demo-picker-mobile-dark.png");
        await setTheme(page, "light");

        await page.getByRole("button", { name: /Run code review agent/i }).click();
        await page.getByRole("radio", { name: "2×" }).click();
        await assertConnectorsNotClipped(page, "demo mobile light");
        await setTheme(page, "dark");
        await assertConnectorsNotClipped(page, "demo mobile dark");
        await snap(page, "12-demo-connectors-mobile-dark.png");
        await setTheme(page, "light");
        await snap(page, "12-demo-connectors-mobile-light.png");

        await page
          .getByText(/Your turn: approve, edit, or deny/i)
          .waitFor({ state: "visible", timeout: 15000 });
        await assertNoOverflow(page, "mobile light /demo hitl");
        await snap(page, "08-demo-hitl-mobile-light.png");
        await setTheme(page, "dark");
        await snap(page, "08-demo-hitl-mobile-dark.png");
        await setTheme(page, "light");

        await page.getByRole("button", { name: /^Approve$/i }).click();
        await page
          .getByText(/Run finished · approved$/i)
          .waitFor({ state: "visible", timeout: 12000 });
        await assertNoOverflow(page, "mobile light /demo completed");
        await snap(page, "09-demo-approved-mobile-light.png");
        await setTheme(page, "dark");
        await snap(page, "09-demo-approved-mobile-dark.png");
      },
    );

    await check(
      "Zero console errors, page errors, CSP violations, or failed requests",
      async () => {
        assert.deepEqual(consoleErrors, [], `Console errors: ${consoleErrors.join("; ")}`);
        assert.deepEqual(pageErrors, [], `Page errors: ${pageErrors.join("; ")}`);
        assert.deepEqual(failedRequests, [], `Failed requests: ${failedRequests.join("; ")}`);
      },
    );
  } finally {
    await browser.close();
  }

  console.log(`\nAll ${passed} Playwright E2E checks passed.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
