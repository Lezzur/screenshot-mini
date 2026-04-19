#!/usr/bin/env node
/**
 * snap.mjs — Portfolio screenshot capture tool
 *
 * Captures screenshots at the exact dimensions needed for the
 * Rocketturtles portfolio case study cards.
 *
 * Usage:
 *   node snap.mjs <url> <filename> [options]
 *   node snap.mjs --login <url>              Save auth state for SPA apps
 *
 * Examples:
 *   # Basic capture
 *   node snap.mjs http://localhost:3000 gonogo-hero.png
 *   node snap.mjs http://localhost:3000 gonogo-mobile.png --mobile
 *
 *   # Step 1: Login once (opens visible browser, you log in, close when done)
 *   node snap.mjs --login http://localhost:3000
 *
 *   # Step 2: Capture with saved auth + click to navigate SPA
 *   node snap.mjs http://localhost:3000 room-screenshot.png --auth --click=".sidebar-item:nth-child(2)"
 *
 *   # Multi-step navigation for SPAs
 *   node snap.mjs http://localhost:3000 deep-screen.png --auth --actions='[{"click":".nav-item"},{"wait":1000},{"click":".sub-menu-item"}]'
 *
 * Presets:
 *   Desktop: 1440×900 (landscape, matches ~760×530 card panel at 2x)
 *   Mobile:  390×844  (iPhone 14 Pro, portrait)
 *
 * Output lands in ./screenshots/ by default unless an absolute path is given.
 */

import { chromium } from 'playwright';
import { resolve, dirname, basename, extname } from 'path';
import { mkdirSync, existsSync } from 'fs';

// ── Config ──────────────────────────────────────────────────────────
const PRESETS = {
  desktop: { width: 1440, height: 900,  scale: 2 },
  mobile:  { width: 390,  height: 844,  scale: 2 },
};

const AUTH_STATE_FILE = resolve(process.cwd(), '.snap-auth.json');

// ── Parse args ──────────────────────────────────────────────────────
const args = process.argv.slice(2);
const flags = args.filter(a => a.startsWith('--'));
const positional = args.filter(a => !a.startsWith('--'));

// ── Login mode ──────────────────────────────────────────────────────
if (flags.includes('--login')) {
  const loginUrl = positional[0] || 'http://localhost:3000';
  console.log(`\n  snap — login mode`);
  console.log(`  Opening visible browser at: ${loginUrl}`);
  console.log(`  Log in, navigate to the state you want, then close the browser window.\n`);

  const browser = await chromium.launch({ headless: false });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
  });
  const page = await context.newPage();
  await page.goto(loginUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });

  // Wait for user to close the browser
  await new Promise(resolve => {
    browser.on('disconnected', resolve);
    // Also handle page close as a signal
    page.on('close', async () => {
      await context.storageState({ path: AUTH_STATE_FILE });
      console.log(`  Auth state saved to ${AUTH_STATE_FILE}`);
      console.log(`  Use --auth flag on future captures to reuse this session.\n`);
      await browser.close().catch(() => {});
      resolve();
    });
  });

  // Save state if browser was closed directly
  if (existsSync(AUTH_STATE_FILE)) {
    process.exit(0);
  }
  try {
    await context.storageState({ path: AUTH_STATE_FILE });
    console.log(`  Auth state saved to ${AUTH_STATE_FILE}`);
    console.log(`  Use --auth flag on future captures to reuse this session.\n`);
  } catch {
    console.log(`  Browser closed. Auth state saved.\n`);
  }
  process.exit(0);
}

// ── Normal capture mode ─────────────────────────────────────────────
if (positional.length < 2) {
  console.log(`
  snap — portfolio screenshot tool

  Usage:  node snap.mjs <url> <filename> [options]

  Options:
    --mobile      Capture at 390×844 (iPhone) instead of 1440×900
    --delay=N     Wait N ms after load before capturing (default: 1500)
    --full        Full-page screenshot (not just viewport)
    --dark        Prefer dark color scheme
    --no-scroll   Don't scroll to trigger lazy-loaded content

  SPA / Auth options:
    --login       Open visible browser to log in (saves session for reuse)
    --auth        Use saved auth state from --login
    --click=SEL   Click a CSS selector after page load (navigate SPA)
    --actions=JSON  Multi-step navigation: array of actions to run in sequence
                    Actions: {"click":"sel"}, {"wait":ms}, {"scroll":"sel"}, {"type":["sel","text"]}

  Examples:
    node snap.mjs --login http://localhost:3000           # Save auth (one time)
    node snap.mjs http://localhost:3000 shot.png --auth    # Capture with auth
    node snap.mjs http://localhost:3000 shot.png --auth --click=".room-link"
    node snap.mjs http://localhost:3000 shot.png --auth --actions='[{"click":".room"},{"wait":2000}]'
  `);
  process.exit(0);
}

const url = positional[0];
const rawOutput = positional[1];
const isMobile = flags.includes('--mobile');
const isFullPage = flags.includes('--full');
const isDark = flags.includes('--dark');
const noScroll = flags.includes('--no-scroll');
const useAuth = flags.includes('--auth');
const delayFlag = flags.find(f => f.startsWith('--delay='));
const delay = delayFlag ? parseInt(delayFlag.split('=')[1], 10) : 1500;
const clickFlag = flags.find(f => f.startsWith('--click='));
const clickSelector = clickFlag ? clickFlag.split('=').slice(1).join('=') : null;
const actionsFlag = flags.find(f => f.startsWith('--actions='));
const actions = actionsFlag ? JSON.parse(actionsFlag.split('=').slice(1).join('=')) : null;

// Resolve output path
const OUTPUT_DIR = resolve(process.cwd(), 'screenshots');
const ext = extname(rawOutput) || '.png';
const name = basename(rawOutput, ext);
const outputPath = rawOutput.startsWith('/')
  ? rawOutput
  : resolve(OUTPUT_DIR, `${name}${ext}`);

// Ensure output directory exists
const outDir = dirname(outputPath);
if (!existsSync(outDir)) mkdirSync(outDir, { recursive: true });

// Check auth state
if (useAuth && !existsSync(AUTH_STATE_FILE)) {
  console.error(`  No auth state found. Run --login first:`);
  console.error(`  node snap.mjs --login ${url}\n`);
  process.exit(1);
}

// ── Capture ─────────────────────────────────────────────────────────
const preset = isMobile ? PRESETS.mobile : PRESETS.desktop;

console.log(`\n  snap — capturing screenshot`);
console.log(`  url:        ${url}`);
console.log(`  preset:     ${isMobile ? 'mobile (390×844)' : 'desktop (1440×900)'}`);
console.log(`  scale:      ${preset.scale}x`);
console.log(`  delay:      ${delay}ms`);
console.log(`  full page:  ${isFullPage}`);
console.log(`  auth:       ${useAuth ? 'yes' : 'no'}`);
if (clickSelector) console.log(`  click:      ${clickSelector}`);
if (actions) console.log(`  actions:    ${actions.length} steps`);
console.log(`  output:     ${outputPath}\n`);

const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({
  viewport: { width: preset.width, height: preset.height },
  deviceScaleFactor: preset.scale,
  colorScheme: isDark ? 'dark' : 'light',
  ...(useAuth ? { storageState: AUTH_STATE_FILE } : {}),
  ...(isMobile ? {
    isMobile: true,
    hasTouch: true,
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
  } : {}),
});

const page = await context.newPage();

try {
  await page.goto(url, { waitUntil: 'networkidle', timeout: 30000 });
} catch (e) {
  // networkidle can be flaky — fall back to domcontentloaded
  console.log('  (networkidle timeout — using domcontentloaded)');
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 15000 });
}

// Run click action (simple single-click navigation)
if (clickSelector) {
  try {
    await page.click(clickSelector, { timeout: 5000 });
    console.log(`  clicked: ${clickSelector}`);
    await page.waitForTimeout(1000);
  } catch (e) {
    console.log(`  ⚠ click failed: ${clickSelector} — ${e.message}`);
  }
}

// Run multi-step actions
if (actions) {
  for (let i = 0; i < actions.length; i++) {
    const action = actions[i];
    try {
      if (action.click) {
        await page.click(action.click, { timeout: action.timeout || 5000 });
        console.log(`  action ${i + 1}: clicked ${action.click}`);
      } else if (action.wait) {
        await page.waitForTimeout(action.wait);
        console.log(`  action ${i + 1}: waited ${action.wait}ms`);
      } else if (action.scroll) {
        await page.locator(action.scroll).scrollIntoViewIfNeeded();
        console.log(`  action ${i + 1}: scrolled to ${action.scroll}`);
      } else if (action.type) {
        await page.fill(action.type[0], action.type[1]);
        console.log(`  action ${i + 1}: typed into ${action.type[0]}`);
      }
    } catch (e) {
      console.log(`  ⚠ action ${i + 1} failed: ${e.message}`);
    }
  }
}

// Scroll down to trigger lazy-loaded content, then scroll back up
if (!noScroll) {
  await page.evaluate(async () => {
    const distance = 300;
    const delay = 100;
    const scrollHeight = document.body.scrollHeight;
    for (let i = 0; i < scrollHeight; i += distance) {
      window.scrollTo(0, i);
      await new Promise(r => setTimeout(r, delay));
    }
    window.scrollTo(0, 0);
  });
}

// Wait for any animations / rendering to settle
await page.waitForTimeout(delay);

// Capture
await page.screenshot({
  path: outputPath,
  fullPage: isFullPage,
  type: 'png',
});

await browser.close();

console.log(`  done → ${outputPath}`);
console.log(`  dimensions: ${preset.width * preset.scale}×${preset.height * preset.scale}px (${preset.scale}x)\n`);
