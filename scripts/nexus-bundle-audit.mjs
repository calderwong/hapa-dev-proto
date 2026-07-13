#!/usr/bin/env node
import fs from 'node:fs/promises';
import path from 'node:path';
import { gzipSync } from 'node:zlib';

const root = process.cwd();
const outDir = path.resolve(process.argv[2] || process.env.NEXUS_BUNDLE_AUDIT_DIR || 'dist-renderer');
const assetsDir = path.join(outDir, 'assets');
const rawBudgetBytes = Number(process.env.NEXUS_3D_RAW_BUDGET_BYTES || 1_250_000);
const gzipBudgetBytes = Number(process.env.NEXUS_3D_GZIP_BUDGET_BYTES || 340_000);

const formatBytes = (bytes) => {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  let value = bytes;
  let idx = 0;
  while (value >= 1024 && idx < units.length - 1) {
    value /= 1024;
    idx += 1;
  }
  return `${value.toFixed(idx === 0 ? 0 : 1)} ${units[idx]}`;
};

const fileExists = async (filePath) => {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
};

const main = async () => {
  if (!(await fileExists(assetsDir))) {
    throw new Error(`Build assets directory not found: ${path.relative(root, assetsDir)}`);
  }

  const entries = await fs.readdir(assetsDir);
  const nexusAssets = entries
    .filter((name) => /^nexus-3d-[\w.-]+\.(js|css)$/i.test(name))
    .sort((a, b) => a.localeCompare(b));
  const lazyRouteAssets = entries
    .filter((name) => /^(Nexus|Card3DViewer)-[\w.-]+\.js$/i.test(name))
    .sort((a, b) => a.localeCompare(b));

  if (nexusAssets.length === 0) {
    throw new Error('No nexus-3d chunk assets found. Run a production Vite build and verify manualChunks still names the Nexus chunk.');
  }

  const indexHtmlPath = path.join(outDir, 'index.html');
  if (!(await fileExists(indexHtmlPath))) {
    throw new Error(`Build index.html not found: ${path.relative(root, indexHtmlPath)}`);
  }

  const indexHtml = await fs.readFile(indexHtmlPath, 'utf8');
  const entryScripts = [...indexHtml.matchAll(/<script\b[^>]*\bsrc=["']\.\/assets\/([^"']+\.js)["'][^>]*>/gi)]
    .map((match) => match[1]);
  const htmlPreloadsNexus3d = /<link\b[^>]*\brel=["']modulepreload["'][^>]*\bnexus-3d-/i.test(indexHtml)
    || /<link\b[^>]*\bnexus-3d-[^>]*\brel=["']modulepreload["']/i.test(indexHtml);

  const entryReports = [];
  for (const name of entryScripts) {
    const filePath = path.join(assetsDir, name);
    const source = await fs.readFile(filePath, 'utf8');
    const staticImportNexus3d = /import\s*(?:\{[^}]*\}|[\w*\s{},]+)?\s*from\s*["']\.\/nexus-3d-[^"']+["']/i.test(source)
      || /import\s*["']\.\/nexus-3d-[^"']+["']/i.test(source);
    entryReports.push({
      name,
      staticImportNexus3d,
      nexusReferenceCount: (source.match(/nexus-3d-/g) || []).length,
    });
  }

  const entryStaticImportsNexus3d = entryReports.some((entry) => entry.staticImportNexus3d);

  if (htmlPreloadsNexus3d || entryStaticImportsNexus3d) {
    throw new Error([
      'nexus-3d is present in the initial app load graph.',
      `htmlPreloadsNexus3d=${htmlPreloadsNexus3d}`,
      `entryStaticImportsNexus3d=${entryStaticImportsNexus3d}`,
    ].join(' '));
  }

  const assets = [];
  for (const name of nexusAssets) {
    const filePath = path.join(assetsDir, name);
    const buffer = await fs.readFile(filePath);
    const gzipBytes = gzipSync(buffer, { level: 9 }).length;
    assets.push({
      name,
      path: path.relative(root, filePath),
      bytes: buffer.length,
      gzipBytes,
      size: formatBytes(buffer.length),
      gzipSize: formatBytes(gzipBytes),
    });
  }

  const totals = assets.reduce(
    (acc, item) => ({
      bytes: acc.bytes + item.bytes,
      gzipBytes: acc.gzipBytes + item.gzipBytes,
    }),
    { bytes: 0, gzipBytes: 0 },
  );
  const budget = {
    rawBytes: rawBudgetBytes,
    gzipBytes: gzipBudgetBytes,
    rawSize: formatBytes(rawBudgetBytes),
    gzipSize: formatBytes(gzipBudgetBytes),
    rawRemainingBytes: rawBudgetBytes - totals.bytes,
    gzipRemainingBytes: gzipBudgetBytes - totals.gzipBytes,
    withinBudget: totals.bytes <= rawBudgetBytes && totals.gzipBytes <= gzipBudgetBytes,
  };

  if (!budget.withinBudget) {
    throw new Error([
      'nexus-3d bundle budget exceeded.',
      `raw=${formatBytes(totals.bytes)} / ${budget.rawSize}`,
      `gzip=${formatBytes(totals.gzipBytes)} / ${budget.gzipSize}`,
    ].join(' '));
  }

  const report = {
    ok: true,
    outDir: path.relative(root, outDir),
    assetCount: assets.length,
    assets,
    lazyRouteAssets,
    initialRoute: {
      indexHtml: path.relative(root, indexHtmlPath),
      htmlPreloadsNexus3d,
      entryScripts: entryReports,
    },
    totals: {
      ...totals,
      size: formatBytes(totals.bytes),
      gzipSize: formatBytes(totals.gzipBytes),
    },
    budget,
    notes: [
      'nexus-3d is intentionally lazy-loaded from the Nexus route and can be prefetched on nav hover or idle.',
      `nexus-3d budget: raw <= ${budget.rawSize}, gzip <= ${budget.gzipSize}.`,
      'Override budgets with NEXUS_3D_RAW_BUDGET_BYTES and NEXUS_3D_GZIP_BUDGET_BYTES only when the board approves a new performance envelope.',
    ],
  };

  console.log(JSON.stringify(report, null, 2));
};

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
