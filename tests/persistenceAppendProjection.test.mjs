import test from 'node:test';
import assert from 'node:assert/strict';

import {
  WIKI_CORE_NAME,
  normalizeWikiAppendProjectionEvent,
  parseAppendRecord,
} from '../electron/persistence-append-projection.ts';

test('parseAppendRecord accepts only JSON object blocks', () => {
  assert.equal(parseAppendRecord(''), null);
  assert.equal(parseAppendRecord('not json'), null);
  assert.equal(parseAppendRecord('[]'), null);
  assert.equal(parseAppendRecord(JSON.stringify({ type: 'wiki-entry', term: 'Signal' }))?.type, 'wiki-entry');
});

test('normalizeWikiAppendProjectionEvent ignores non-wiki cores', () => {
  const event = normalizeWikiAppendProjectionEvent(
    'card-library',
    JSON.stringify({ type: 'wiki-entry', term: 'Wrong Core' }),
  );

  assert.equal(event, null);
});

test('normalizeWikiAppendProjectionEvent maps wiki-entry writes to SQLite node events', () => {
  const event = normalizeWikiAppendProjectionEvent(
    WIKI_CORE_NAME,
    JSON.stringify({
      type: 'wiki-entry',
      term: 'Projection Parity',
      createdAt: '2026-06-28T00:00:00.000Z',
      sourceCardId: 'card-abc',
    }),
  );

  assert.ok(event);
  assert.equal(event.type, 'WIKI_NODE_CREATED');
  assert.equal(event.payload.id, 'projection-parity');
  assert.equal(event.payload.title, 'Projection Parity');
  assert.equal(event.payload.sourceCardId, 'card-abc');
  assert.equal(event.payload.createdAt, '2026-06-28T00:00:00.000Z');
});

test('normalizeWikiAppendProjectionEvent maps wiki-term-meta writes with related nodes', () => {
  const event = normalizeWikiAppendProjectionEvent(
    WIKI_CORE_NAME,
    JSON.stringify({
      type: 'wiki-term-meta',
      term: 'Hypercore Projection',
      slug: 'hypercore-projection',
      definition: 'Derived SQLite state from append-only records.',
      relatedTerms: ['SQLite Projection', 'Backfill Plan'],
      updatedAt: '2026-06-28T00:01:00.000Z',
    }),
  );

  assert.ok(event);
  assert.equal(event.type, 'WIKI_NODE_CREATED');
  assert.equal(event.payload.id, 'hypercore-projection');
  assert.equal(event.payload.summary, 'Derived SQLite state from append-only records.');
  assert.equal(event.payload.replaceRelatedEdges, true);
  assert.deepEqual(event.payload.relatedNodes, [
    { id: 'sqlite-projection', title: 'SQLite Projection' },
    { id: 'backfill-plan', title: 'Backfill Plan' },
  ]);
});
