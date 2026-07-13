#!/usr/bin/env node
import fs from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright';
import { PNG } from 'pngjs';

const args = new Map();
for (let i = 2; i < process.argv.length; i += 1) {
  const arg = process.argv[i];
  if (!arg.startsWith('--')) continue;
  const key = arg.slice(2);
  const next = process.argv[i + 1];
  if (next && !next.startsWith('--')) {
    args.set(key, next);
    i += 1;
  } else {
    args.set(key, 'true');
  }
}

const baseUrl = args.get('url') || process.env.NEXUS_VISUAL_QA_URL || 'http://127.0.0.1:5173';
const outDir = path.resolve(args.get('out') || process.env.NEXUS_VISUAL_QA_OUT || 'artifacts/nexus-visual-qa');
const headed = args.get('headed') === 'true' || process.env.NEXUS_VISUAL_QA_HEADED === '1';

const assert = (condition, message) => {
  if (!condition) throw new Error(message);
};

async function launchBrowser() {
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;
  const options = {
    headless: !headed,
    viewport: { width: 1440, height: 900 },
  };

  if (executablePath) {
    return chromium.launch({ ...options, executablePath });
  }

  try {
    return await chromium.launch({ ...options, channel: process.env.PLAYWRIGHT_BROWSER_CHANNEL || 'chrome' });
  } catch (error) {
    return chromium.launch(options);
  }
}

async function canvasPixelStats(page) {
  const canvas = page.locator('canvas').first();
  const box = await canvas.boundingBox();
  if (!box) return { hasCanvas: false, colorfulSamples: 0, totalSamples: 0 };

  const clip = {
    x: Math.max(0, box.x),
    y: Math.max(0, box.y),
    width: Math.max(1, Math.min(box.width, 512)),
    height: Math.max(1, Math.min(box.height, 320)),
  };
  const buffer = await page.screenshot({ clip });
  const png = PNG.sync.read(buffer);
  const data = png.data;

  let colorfulSamples = 0;
  let totalSamples = 0;
  const stride = 16;
  for (let i = 0; i < data.length; i += 4 * stride) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const a = data[i + 3];
    if (a < 16) continue;
    totalSamples += 1;
    const bright = r + g + b;
    const chroma = Math.max(r, g, b) - Math.min(r, g, b);
    if (bright > 80 && chroma > 12) colorfulSamples += 1;
  }

  return { hasCanvas: true, colorfulSamples, totalSamples, width: png.width, height: png.height };
}

async function waitForNexus(page) {
  await page.waitForSelector('[data-nexus-os-shell="true"]', { timeout: 30_000 });
  await page.waitForSelector('canvas', { timeout: 30_000 });
  await page.waitForTimeout(1_200);
}

async function clickMode(page, label) {
  await page.locator(`button[title="Switch to ${label}"]`).click();
  await page.waitForTimeout(1_200);
}

async function assertNoModeControlOverlap(page, label) {
  const result = await page.evaluate(() => {
    const buttons = Array.from(document.querySelectorAll('button[title^="Switch to "]'));
    const rects = buttons
      .map((button) => {
        const rect = button.getBoundingClientRect();
        return {
          title: button.getAttribute('title'),
          left: rect.left,
          top: rect.top,
          right: rect.right,
          bottom: rect.bottom,
          width: rect.width,
          height: rect.height,
        };
      })
      .filter((rect) => rect.width > 0 && rect.height > 0);
    const overlaps = [];

    for (let i = 0; i < rects.length; i += 1) {
      for (let j = i + 1; j < rects.length; j += 1) {
        const overlapX = Math.max(0, Math.min(rects[i].right, rects[j].right) - Math.max(rects[i].left, rects[j].left));
        const overlapY = Math.max(0, Math.min(rects[i].bottom, rects[j].bottom) - Math.max(rects[i].top, rects[j].top));
        if (overlapX > 1 && overlapY > 1) {
          overlaps.push({
            a: rects[i].title,
            b: rects[j].title,
            overlapX,
            overlapY,
          });
        }
      }
    }

    return { count: rects.length, overlaps };
  });

  assert(result.count >= 5, `${label}: expected visible Nexus mode controls (${JSON.stringify(result)})`);
  assert(result.overlaps.length === 0, `${label}: Nexus mode controls overlap (${JSON.stringify(result)})`);
  return result;
}

async function screenshotMode(page, mode, filename) {
  const filePath = path.join(outDir, filename);
  await page.screenshot({ path: filePath, fullPage: true });
  const stats = await canvasPixelStats(page);
  assert(stats.hasCanvas, `${mode}: canvas missing`);
  assert(stats.colorfulSamples > 8, `${mode}: canvas appears blank or all-background (${JSON.stringify(stats)})`);
  return { mode, filePath, stats };
}

async function main() {
  await fs.mkdir(outDir, { recursive: true });
  const browser = await launchBrowser();
  const page = await browser.newPage();

  const results = [];
  try {
    await page.goto(`${baseUrl}/#/nexus?fixture=50&cardId=nexus-fixture-0001`, { waitUntil: 'domcontentloaded' });
    await waitForNexus(page);
    const overlapChecks = [
      { mode: 'initial', result: await assertNoModeControlOverlap(page, 'initial') },
    ];

    const initial = await page.evaluate(() => ({
      role: document.querySelector('[data-nexus-os-shell="true"]')?.getAttribute('role'),
      focused: document.querySelector('[data-nexus-os-shell="true"]')?.getAttribute('data-nexus-focused-card-id'),
      visibleCards: document.querySelector('[data-nexus-os-shell="true"]')?.getAttribute('data-nexus-visible-cards'),
      hasLabel: document.body.innerText.includes('Fixture Nexus Card 1'),
    }));
    assert(initial.role === 'application', `Nexus shell role mismatch: ${JSON.stringify(initial)}`);
    assert(initial.focused === 'nexus-fixture-0001', `Focused card mismatch: ${JSON.stringify(initial)}`);
    assert(initial.hasLabel, 'Focused card label is not visible in shell text');

    await clickMode(page, 'Constellation');
    overlapChecks.push({ mode: 'constellation', result: await assertNoModeControlOverlap(page, 'constellation') });
    results.push(await screenshotMode(page, 'constellation', 'nexus-constellation.png'));

    await clickMode(page, 'Focus');
    overlapChecks.push({ mode: 'focus', result: await assertNoModeControlOverlap(page, 'focus') });
    results.push(await screenshotMode(page, 'focus', 'nexus-focus.png'));

    await clickMode(page, 'Theatre');
    overlapChecks.push({ mode: 'theatre', result: await assertNoModeControlOverlap(page, 'theatre') });
    results.push(await screenshotMode(page, 'theatre', 'nexus-theatre.png'));

    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(`${baseUrl}/#/nexus?fixture=1000&cardId=nexus-fixture-0001`, { waitUntil: 'domcontentloaded' });
    await waitForNexus(page);
    await clickMode(page, 'Focus');
    const largeReducedMotion = await page.evaluate(() => ({
      focused: document.querySelector('[data-nexus-os-shell="true"]')?.getAttribute('data-nexus-focused-card-id'),
      totalCards: document.querySelector('[data-nexus-os-shell="true"]')?.getAttribute('data-nexus-total-cards'),
      visibleCards: document.querySelector('[data-nexus-os-shell="true"]')?.getAttribute('data-nexus-visible-cards'),
      mode: document.querySelector('[data-nexus-os-shell="true"]')?.getAttribute('data-nexus-view-mode'),
      reducedMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
      hasLabel: document.body.innerText.includes('Fixture Nexus Card 1'),
    }));
    assert(largeReducedMotion.focused === 'nexus-fixture-0001', `Large reduced-motion route focused wrong card: ${JSON.stringify(largeReducedMotion)}`);
    assert(Number(largeReducedMotion.totalCards) >= 1000, `Large reduced-motion fixture did not load the larger dataset: ${JSON.stringify(largeReducedMotion)}`);
    assert(Number(largeReducedMotion.visibleCards) >= 1, `Large reduced-motion fixture did not render a focused scene: ${JSON.stringify(largeReducedMotion)}`);
    assert(largeReducedMotion.mode === 'focus', `Large reduced-motion route did not switch to Focus mode: ${JSON.stringify(largeReducedMotion)}`);
    assert(largeReducedMotion.reducedMotion === true, `Reduced-motion media emulation was not active: ${JSON.stringify(largeReducedMotion)}`);
    assert(largeReducedMotion.hasLabel, 'Large reduced-motion focused card label is not visible in shell text');
    overlapChecks.push({ mode: 'large-reduced-motion', result: await assertNoModeControlOverlap(page, 'large-reduced-motion') });
    results.push(await screenshotMode(page, 'large-reduced-motion', 'nexus-large-reduced-motion.png'));
    await page.emulateMedia({ reducedMotion: 'no-preference' });

    await page.goto(`${baseUrl}/#/nexus?fixture=50&assetfail=1&cardId=nexus-fixture-0001`, { waitUntil: 'domcontentloaded' });
    await waitForNexus(page);
    await page.waitForTimeout(2_000);
    const assetFailure = await page.evaluate(() => ({
      focused: document.querySelector('[data-nexus-os-shell="true"]')?.getAttribute('data-nexus-focused-card-id'),
      hasAssetIssues: /Asset Issues/i.test(document.body.innerText),
      hasCanvasFailure: /Nexus failed|WebGL unavailable|The 3D canvas failed|context was lost/i.test(document.body.innerText),
    }));
    assert(assetFailure.focused === 'nexus-fixture-0001', `Asset failure route focused wrong card: ${JSON.stringify(assetFailure)}`);
    assert(assetFailure.hasAssetIssues, `Expected recoverable Asset Issues UI: ${JSON.stringify(assetFailure)}`);
    assert(!assetFailure.hasCanvasFailure, `Asset failure broke canvas: ${JSON.stringify(assetFailure)}`);
    results.push(await screenshotMode(page, 'asset-failure', 'nexus-asset-failure.png'));

    const summary = {
      ok: true,
      baseUrl,
      outDir,
      screenshots: results,
      overlapChecks,
      largeReducedMotion,
      assetFailure,
    };
    console.log(JSON.stringify(summary, null, 2));
  } finally {
    await browser.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
