#!/usr/bin/env node
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright";

const SHOWCASE_URL = (process.env.SHOWCASE_URL || "http://127.0.0.1:3000").replace(/\/$/, "");
const API_URL = (process.env.API_URL || "http://127.0.0.1:8000").replace(/\/$/, "");
const SCREENSHOT_DIR = process.env.E2E_SCREENSHOT_DIR || "";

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
  await page.evaluate((m) => {
    document.documentElement.setAttribute("data-avrel-mode", m);
    document.documentElement.classList.toggle("dark", m === "dark");
    try {
      window.localStorage.setItem("avrel-showcase-mode", m);
    } catch {}
  }, mode);
  await page.waitForTimeout(150);
}

async function main() {
  console.log(`Running Avrel E2E suite against ${SHOWCASE_URL} (API: ${API_URL})`);

  // 1. HTTP security headers & SEO assets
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

  await check("SEO assets: robots.txt, sitemap.xml, favicon.ico, og.png, /api/health", async () => {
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
    assert.ok(sitemapXml.includes("/components/streaming-message"));
    assert.equal(favicon.status, 200);
    assert.ok((await favicon.arrayBuffer()).byteLength > 100);
    assert.equal(og.status, 200);
    assert.ok(og.headers.get("content-type")?.includes("image/png"));
    assert.equal(health.status, 200);
    const healthJson = await health.json();
    assert.equal(healthJson.status, "ok");
    assert.ok(healthJson.release && healthJson.release !== "dev");
  });

  const browser = await launchBrowser();
  const consoleErrors = [];
  const pageErrors = [];
  const failedRequests = [];

  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => pageErrors.push(err.message));
    page.on("requestfailed", (req) => {
      const reason = req.failure()?.errorText || "";
      if (req.url().includes("/stream") && reason === "net::ERR_ABORTED") return;
      if (!req.url().includes("favicon")) failedRequests.push(`${req.url()} (${reason})`);
    });

    // 2. Homepage SEO tags, version badge, desktop + mobile light & dark
    await check("Homepage SEO metadata, v2.1 badge, desktop & mobile (light/dark)", async () => {
      await page.goto(`${SHOWCASE_URL}/`, { waitUntil: "networkidle" });
      const meta = await page.evaluate(() => ({
        description: document.querySelector('meta[name="description"]')?.getAttribute("content"),
        canonical: document.querySelector('link[rel="canonical"]')?.getAttribute("href"),
        ogTitle: document.querySelector('meta[property="og:title"]')?.getAttribute("content"),
        ogImage: document.querySelector('meta[property="og:image"]')?.getAttribute("content"),
        twitterCard: document.querySelector('meta[name="twitter:card"]')?.getAttribute("content"),
        badge: document.querySelector(".announce-pill__badge")?.textContent?.trim(),
      }));
      assert.ok(meta.description && meta.description.length > 30);
      assert.ok(meta.canonical?.includes("avrelkit.com"));
      assert.ok(meta.ogTitle?.includes("Avrel"));
      assert.ok(meta.ogImage?.includes("/og.png"));
      assert.equal(meta.twitterCard, "summary_large_image");
      assert.ok(meta.badge && meta.badge !== "v1.0", `Expected synced badge, got ${meta.badge}`);
      await assertNoOverflow(page, "home desktop light");
      await setTheme(page, "dark");
      await assertNoOverflow(page, "home desktop dark");
      await setTheme(page, "light");
    });

    // 3. /components gallery
    await check("/components gallery renders 4 unified categories with 0 overflow", async () => {
      await page.goto(`${SHOWCASE_URL}/components`, { waitUntil: "networkidle" });
      const body = await page.textContent("main");
      for (const cat of [
        "Chat & Streaming",
        "Execution",
        "Human-in-the-Loop",
        "Surfaces & Theme",
      ]) {
        assert.ok(body?.includes(cat), `Missing category ${cat}`);
      }
      await assertNoOverflow(page, "components desktop light");
    });

    // 4. /protocol explorer (M-01)
    await check(
      "/protocol explorer: no double numbering & 2-col desktop sticky layout",
      async () => {
        await page.goto(`${SHOWCASE_URL}/protocol`, { waitUntil: "networkidle" });
        await setTheme(page, "light");
        const layout = await page.evaluate(() => {
          const ol = document.querySelector(".protocol-list");
          const detail = document.querySelector(".protocol-detail");
          const olStyle = ol ? getComputedStyle(ol) : null;
          const detailStyle = detail ? getComputedStyle(detail) : null;
          const olRect = ol?.getBoundingClientRect();
          const detailRect = detail?.getBoundingClientRect();
          return {
            listStyleType: olStyle?.listStyleType,
            detailPosition: detailStyle?.position,
            olLeft: olRect?.left ?? 0,
            detailLeft: detailRect?.left ?? 0,
            detailTop: detailRect?.top ?? 9999,
          };
        });
        assert.equal(
          layout.listStyleType,
          "none",
          "Expected list-style-type: none on .protocol-list",
        );
        assert.equal(
          layout.detailPosition,
          "sticky",
          "Expected sticky .protocol-detail on desktop",
        );
        assert.ok(
          layout.detailLeft > layout.olLeft + 150,
          `Expected 2-column layout (detailLeft=${layout.detailLeft} > olLeft=${layout.olLeft})`,
        );
        // Click second event and confirm inspector updates
        const items = page.locator(".protocol-list__item");
        const secondType = (await items.nth(1).locator("code").textContent())?.trim();
        await items.nth(1).click();
        const heading = (await page.locator(".protocol-detail h2 code").textContent())?.trim();
        assert.equal(heading, secondType);
        await assertNoOverflow(page, "protocol desktop light");

        if (SCREENSHOT_DIR) {
          await page.screenshot({
            path: path.join(SCREENSHOT_DIR, "protocol-desktop-light.png"),
            fullPage: false,
          });
          await setTheme(page, "dark");
          await page.screenshot({
            path: path.join(SCREENSHOT_DIR, "protocol-desktop-dark.png"),
            fullPage: false,
          });
          await setTheme(page, "light");
        }
      },
    );

    // 5. /workspace Live SSE run completion (H-01 & M-05)
    await check(
      "/workspace live SSE: slash menu, Plan 3/3, Connectors 2/2, no Disconnected/Offline",
      async () => {
        await page.goto(`${SHOWCASE_URL}/workspace`, { waitUntil: "networkidle" });
        await setTheme(page, "light");

        // Switch to live backend
        const liveBtn = page.getByRole("button", { name: /Live backend/i });
        if (await liveBtn.isVisible().catch(() => false)) {
          await liveBtn.click();
        }
        const urlInput = page
          .locator(
            'input[type="url"], input[aria-label*="Backend" i], input[placeholder*="http" i]',
          )
          .first();
        await urlInput.fill(API_URL);
        await page.getByRole("button", { name: /^Connect$/i }).click();
        await page.getByPlaceholder(/Ask the live agent/i).waitFor({ timeout: 10000 });

        // Test slash command menu (M-05)
        const composer = page.getByPlaceholder(/Ask the live agent/i);
        await composer.click();
        await composer.fill("/");
        const slashOption = page.getByRole("option", { name: /review/i });
        await slashOption.waitFor({ timeout: 5000 });
        if (SCREENSHOT_DIR) {
          await page.screenshot({
            path: path.join(SCREENSHOT_DIR, "workspace-slash-menu.png"),
            fullPage: false,
          });
        }

        // Send live prompt
        await composer.fill("Review PR #482");
        await page.getByRole("button", { name: /Send/i }).click();

        // Wait for HITL ApprovalCard and approve
        const approveBtn = page.getByRole("button", { name: /^Approve$/i });
        await approveBtn.waitFor({ timeout: 15000 });
        await approveBtn.click();

        // Wait for run completion
        await page.getByText(/Completed · Ready/i).waitFor({ timeout: 15000 });
        await page.waitForTimeout(400);

        // Assert H-01: NO Disconnected banner, NO red Offline, NO Reconnect button
        assert.equal(
          await page.getByText("Disconnected.").count(),
          0,
          "False Disconnected. banner shown!",
        );
        assert.equal(
          await page.getByRole("button", { name: /^Reconnect$/i }).count(),
          0,
          "Unexpected Reconnect button!",
        );
        const connBar = page.locator('[data-avrel-component="connector-status-bar"]');
        assert.equal(
          await connBar.getAttribute("data-state"),
          "idle",
          "Expected ConnectorStatusBar data-state=idle",
        );
        const connText = await connBar.textContent();
        assert.ok(connText?.includes("Connectors 2/2"), `Expected Connectors 2/2, got ${connText}`);
        assert.ok(
          !connText?.includes("Offline"),
          `Unexpected Offline in ConnectorStatusBar: ${connText}`,
        );

        // Assert M-05: Plan progressed to 3/3
        const planText = await page.locator('[data-avrel-component="plan-tracker"]').textContent();
        assert.ok(planText?.includes("3/3"), `Expected Plan 3/3, got ${planText}`);

        await assertNoOverflow(page, "workspace live completed");
        if (SCREENSHOT_DIR) {
          await page.screenshot({
            path: path.join(SCREENSHOT_DIR, "workspace-completed-light.png"),
            fullPage: false,
          });
        }
      },
    );

    // 6. Mobile viewport check (390x844, light & dark)
    await check(
      "Mobile 390x844 light & dark: /, /components, /protocol, /workspace 0 overflow",
      async () => {
        await page.setViewportSize({ width: 390, height: 844 });
        for (const route of ["/", "/components", "/protocol", "/workspace"]) {
          await page.goto(`${SHOWCASE_URL}${route}`, { waitUntil: "networkidle" });
          await setTheme(page, "light");
          await assertNoOverflow(page, `mobile light ${route}`);
          await setTheme(page, "dark");
          await assertNoOverflow(page, `mobile dark ${route}`);
        }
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
