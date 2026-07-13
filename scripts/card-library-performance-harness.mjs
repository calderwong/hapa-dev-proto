#!/usr/bin/env node
import * as path from 'node:path';
import { runCardLibraryPerformanceHarness } from '../electron/card-library-performance.ts';

const args = process.argv.slice(2);
const readArg = (name) => {
  const index = args.indexOf(name);
  if (index < 0) return undefined;
  return args[index + 1];
};
const has = (name) => args.includes(name);

const sizesArg = readArg('--sizes');
const sizes = sizesArg
  ? sizesArg
      .split(',')
      .map((value) => Number.parseInt(value.trim(), 10))
      .filter((value) => Number.isFinite(value) && value > 0)
  : undefined;
const outputPath = path.resolve(readArg('--output') || 'artifacts/card-library-performance-report.json');
const json = has('--json');

const report = await runCardLibraryPerformanceHarness({ sizes, outputPath });

if (json) {
  console.log(JSON.stringify(report, null, 2));
} else {
  console.log(`Card Library performance harness`);
  console.log(`ok: ${report.ok}`);
  console.log(`report: ${report.outputPath}`);
  for (const scenario of report.scenarios) {
    console.log(
      [
        `rows=${scenario.rowCount}`,
        `initial=${scenario.timings.initialUsableLoadMs.toFixed(2)}ms/${scenario.budgets.initialUsableLoadMs.budgetMs}ms`,
        `warmP95=${scenario.timings.warmQueryP95Ms.toFixed(2)}ms/${scenario.budgets.warmQueryP95Ms.budgetMs}ms`,
        `facets=${scenario.timings.facetCountsMs.toFixed(2)}ms/${scenario.budgets.facetCountsMs.budgetMs}ms`,
        `groups=${scenario.timings.groupedBrowseMs.toFixed(2)}ms/${scenario.budgets.groupedBrowseMs.budgetMs}ms`,
        `scroll=${scenario.timings.scrollStabilityMs.toFixed(2)}ms/${scenario.budgets.scrollStabilityMs.budgetMs}ms`,
        `selection=${scenario.timings.selectionHydrationMs.toFixed(2)}ms/${scenario.budgets.selectionHydrationMs.budgetMs}ms`,
        `pass=${scenario.pass}`,
      ].join(' '),
    );
  }
}

process.exit(report.ok ? 0 : 1);
