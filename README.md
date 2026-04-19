# screenshot-mini

Lightweight Playwright screenshot tool for capturing portfolio case study images at exact dimensions.

## Setup

```bash
npm install
npx playwright install chromium
```

## Single Screenshot

```bash
# Desktop (1440×900 @2x → 2880×1800px)
node snap.mjs http://localhost:3000 my-app.png

# Mobile (390×844 @2x → 780×1688px)
node snap.mjs http://localhost:3000 my-app-mobile.png --mobile

# Wait longer for heavy apps
node snap.mjs http://localhost:3000 dashboard.png --delay=4000

# Full scrollable page
node snap.mjs http://localhost:3000 full.png --full

# Dark mode
node snap.mjs http://localhost:3000 dark.png --dark
```

## Batch Mode

Edit `snap-config.json` with your project URLs, then:

```bash
node snap-batch.mjs
```

Config supports per-shot options: `mode` (desktop/mobile), `delay`, `click` (CSS selector to click before capture), `scrollTo` (scroll element into view), `full`, `dark`.

## Output

- Single: `./screenshots/<filename>.png`
- Batch: `./screenshots/<project-name>/<filename>.png`

## Dimensions

Matched to portfolio card spec:
- **Desktop**: 1440×900 viewport at 2x = 2880×1800px output (fits 760×530 card panel)
- **Mobile**: 390×844 viewport at 2x = 780×1688px output (iPhone 14 Pro)

Crop anchor is top-center via `object-fit: cover` in the portfolio CSS — header/main UI always visible.
