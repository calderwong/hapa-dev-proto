import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = fs.readFileSync(path.join(repoRoot, 'electron', 'SqliteAdapter.ts'), 'utf8');

function getSchemaSqlSource() {
  const match = source.match(/const SCHEMA_SQL = `([\s\S]*?)`;/);
  assert.ok(match, 'SCHEMA_SQL template literal should be present');
  return match[1];
}

test('SQLite bootstrap schema does not index migrated Card Library columns before ALTER migration', () => {
  const schemaSql = getSchemaSqlSource();
  const migratedIndexes = [
    'idx_cards_type_id',
    'idx_cards_type_name',
    'idx_cards_quality_grade',
    'idx_cards_quality_rank',
    'idx_cards_validation_state',
    'idx_cards_schema_primary',
    'idx_cards_master_card_id',
  ];

  for (const indexName of migratedIndexes) {
    assert.equal(
      schemaSql.includes(indexName),
      false,
      `${indexName} must be created after ensureCardsSchema adds the column on older local DBs`,
    );
  }

  assert.ok(source.includes("ensureCol('type_id', 'TEXT')"));
  assert.ok(source.includes('CREATE INDEX IF NOT EXISTS idx_cards_type_id ON cards(type_id)'));
  assert.ok(source.indexOf('this.db.exec(SCHEMA_SQL);') < source.indexOf('this.ensureCardsSchema();'));
});
