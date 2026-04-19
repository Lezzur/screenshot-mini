#!/usr/bin/env node
/**
 * snap.mjs — Portfolio screenshot capture tool
 *
 * Captures screenshots at the exact dimensions needed for the
 * Rocketturtles portfolio case study cards.
 *
 * Usage:
 *   node snap.mjs <url> <output> [--mobile] [--delay=ms] [--full]
 *
 * Examples:
 *   node snap.mjs http://localhost:3000 gonogo-hero.png
 *   node snap.mjs http://localhost:3000 gonogo-mobile.png --mobile
 *   node snap.mjs http://localhost:3000/dashboard numera-dash.png --delay=3000
 *   node snap.mjs http://localhost:3000 gonogo-full.png --full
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

// ── Parse args ──────────────────────────────────────────────────────
const args = process.argv.slice(2);
const flags = args.filter(a => a.startsWith('--'));
const positional = args.filter(a => !a.startsWith('--'));

if (positional.length < 2) {
  console.log(`
  snap — portfolio screenshot tool

  Usage:  node snap.mjs <url> <filename> [options]

  Options:
    --mobile     Capture at 390×844 (iPhone) instead of 1440×900
    --delay=N    Wait N ms after load before capturing (default: 1500)
    --full       Full-page screenshot (not just viewport)
    --dark       Prefer dark color scheme
    --no-scroll  Don't scroll to trigger lazy-loaded content

  Output goes to ./screenshots/<filename>
  `);
  process.exit(0);
}

const url = positional[0];
const rawOutput = positional[1];
const isMobile = flags.includes('--mobile');
const isFullPage = flags.includes('--full');
const isDark = flags.includes('--dark');
const noScroll = flags.includes('--no-scroll');
const delayFlag = flags.find(f => f.startsWith('--delay='));
const delay = delayFlag ? parseInt(delayFlag.split('=')[1], 10) : 1500;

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

// ── Capture ─────────────────────────────────────────────────────────
const preset = isMobile ? PRESETS.mobile : PRESETS.desktop;

console.log(`\n  snap — capturing screenshot`);
console.log(`  url:        ${url}`);
console.log(`  preset:     ${isMobile ? 'mobile (390×844)' : 'desktop (1440×900)'}`);
console.log(`  scale:      ${preset.scale}x`);
console.log(`  delay:      ${delay}ms`);
console.log(`  full page:  ${isFullPage}`);
console.log(`  output:     ${outputPath}\n`);

const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({
  viewport: { width: preset.width, height: preset.height },
  deviceScaleFactor: preset.scale,
  colorScheme: isDark ? 'dark' : 'light',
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
