#!/usr/bin/env node
/**
 * snap-batch.mjs — Capture all portfolio screenshots from a config file
 *
 * Usage:
 *   node snap-batch.mjs [config.json]
 *
 * Default config: ./snap-config.json
 *
 * Config format:
 * {
 *   "outputDir": "./screenshots",
 *   "projects": [
 *     {
 *       "name": "gonogo",
 *       "shots": [
 *         { "url": "http://localhost:5173", "file": "gonogo-hero", "mode": "desktop" },
 *         { "url": "http://localhost:5173", "file": "gonogo-mobile", "mode": "mobile" },
 *         { "url": "http://localhost:5173/scan", "file": "gonogo-scan", "delay": 3000 }
 *       ]
 *     }
 *   ]
 * }
 */

import { chromium } from 'playwright';
import { resolve, dirname } from 'path';
import { readFileSync, mkdirSync, existsSync } from 'fs';

const PRESETS = {
  desktop: { width: 1440, height: 900,  scale: 2 },
  mobile:  { width: 390,  height: 844,  scale: 2 },
};

const AUTH_STATE_FILE = resolve(process.cwd(), '.snap-auth.json');
const configPath = process.argv[2] || resolve(process.cwd(), 'snap-config.json');

if (!existsSync(configPath)) {
  console.error(`Config not found: ${configPath}`);
  console.log('Create snap-config.json — see snap-batch.mjs header for format.');
  process.exit(1);
}

const config = JSON.parse(readFileSync(configPath, 'utf-8'));
const outputDir = resolve(process.cwd(), config.outputDir || './screenshots');
if (!existsSync(outputDir)) mkdirSync(outputDir, { recursive: true });

const useAuth = config.auth === true && existsSync(AUTH_STATE_FILE);
if (config.auth && !existsSync(AUTH_STATE_FILE)) {
  console.log('  ⚠ Config has "auth": true but no .snap-auth.json found.');
  console.log('  Run: node snap.mjs --login <url>  to save auth state.\n');
}

const browser = await chromium.launch({ headless: true });
let total = 0;
let success = 0;
let failed = 0;

for (const project of config.projects) {
  const projectDir = resolve(outputDir, project.name);
  if (!existsSync(projectDir)) mkdirSync(projectDir, { recursive: true });

  console.log(`\n── ${project.name} ──`);

  for (const shot of project.shots) {
    total++;
    const mode = shot.mode || 'desktop';
    const preset = PRESETS[mode] || PRESETS.desktop;
    const delay = shot.delay || 1500;
    const outFile = resolve(projectDir, `${shot.file}.png`);

    const context = await browser.newContext({
      viewport: { width: preset.width, height: preset.height },
      deviceScaleFactor: preset.scale,
      colorScheme: shot.dark ? 'dark' : 'light',
      ...(useAuth ? { storageState: AUTH_STATE_FILE } : {}),
      ...(mode === 'mobile' ? {
        isMobile: true,
        hasTouch: true,
        userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15',
      } : {}),
    });

    const page = await context.newPage();

    try {
      await page.goto(shot.url, { waitUntil: 'networkidle', timeout: 20000 });
    } catch {
      try {
        await page.goto(shot.url, { waitUntil: 'domcontentloaded', timeout: 10000 });
      } catch (e) {
        console.log(`  ✗ ${shot.file} — failed to load ${shot.url}`);
        failed++;
        await context.close();
        continue;
      }
    }

    // Scroll to trigger lazy content
    if (!shot.noScroll) {
      await page.evaluate(async () => {
        for (let i = 0; i < document.body.scrollHeight; i += 300) {
          window.scrollTo(0, i);
          await new Promise(r => setTimeout(r, 80));
        }
        window.scrollTo(0, 0);
      });
    }

    // Run any setup actions (click a button, navigate to a state, etc.)
    if (shot.click) {
      try { await page.click(shot.click, { timeout: 5000 }); } catch {}
    }
    if (shot.scrollTo) {
      try { await page.locator(shot.scrollTo).scrollIntoViewIfNeeded(); } catch {}
    }
    // Multi-step actions: [{"click":"sel"}, {"wait":1000}, {"scroll":"sel"}, {"type":["sel","text"]}]
    if (shot.actions) {
      for (const action of shot.actions) {
        try {
          if (action.click) await page.click(action.click, { timeout: action.timeout || 5000 });
          else if (action.wait) await page.waitForTimeout(action.wait);
          else if (action.scroll) await page.locator(action.scroll).scrollIntoViewIfNeeded();
          else if (action.type) await page.fill(action.type[0], action.type[1]);
        } catch {}
      }
    }

    await page.waitForTimeout(delay);

    await page.screenshot({
      path: outFile,
      fullPage: shot.full || false,
      type: 'png',
    });

    console.log(`  ✓ ${shot.file} (${mode}, ${preset.width}×${preset.height}@${preset.scale}x)`);
    success++;

    await context.close();
  }
}

await browser.close();

console.log(`\n── Summary ──`);
console.log(`  ${success}/${total} captured, ${failed} failed`);
console.log(`  Output: ${outputDir}\n`);
