#!/usr/bin/env node
import { runCardLibraryMasterImport } from '../electron/card-library-master-import.ts';

const args = process.argv.slice(2);
const readArg = (name) => {
  const index = args.indexOf(name);
  if (index < 0) return undefined;
  return args[index + 1];
};
const has = (name) => args.includes(name);

const artifactPath = readArg('--artifact') || readArg('--artifactPath');
const limitRaw = readArg('--limit');
const limit = limitRaw ? Number.parseInt(limitRaw, 10) : undefined;
const json = has('--json');

const report = await runCardLibraryMasterImport({
  artifactPath,
  limit: Number.isFinite(limit) && limit > 0 ? limit : undefined,
  action: 'dry-run',
  dryRun: true,
});

if (json) {
  console.log(JSON.stringify(report, null, 2));
} else {
  console.log(`Card Library master-ledger dry-run`);
  console.log(`ok: ${report.ok}`);
  console.log(`artifact: ${report.artifactPath}`);
  if (report.artifactDigest) console.log(`sha256: ${report.artifactDigest}`);
  if (report.generatedAt) console.log(`generatedAt: ${report.generatedAt}`);
  console.log(`cards: ${report.scannedCards}/${report.totalCards}`);
  console.log(`media-bearing cards: ${report.mediaBearingCards}`);
  console.log(`estimated index bytes: ${report.estimatedIndexBytes}`);
  console.log(`projected rows: cards=${report.projectedRows.cards} facets=${report.projectedRows.facetValues} sourceRefs=${report.projectedRows.sourceRefs}`);
  console.log(`types: ${Object.keys(report.counts.types).length}`);
  console.log(`sources: ${Object.keys(report.counts.sources).length}`);
  console.log(`grades: ${Object.keys(report.counts.grades).length}`);
  console.log(
    `conflicts: masterIds=${report.conflicts.duplicateMasterCardIds} sourceLocalIds=${report.conflicts.duplicateSourceLocalIds} mediaPaths=${report.conflicts.duplicateMediaPaths} titleTypes=${report.conflicts.similarTitleTypeCollisions}`,
  );
  if (report.error) console.log(`error: ${report.error}`);
}

process.exit(report.ok ? 0 : 1);
