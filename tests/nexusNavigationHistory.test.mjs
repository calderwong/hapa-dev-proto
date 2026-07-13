import assert from 'node:assert/strict';
import test from 'node:test';

import {
  canNavigateNexusHistoryBack,
  canNavigateNexusHistoryForward,
  createNexusHistoryEntry,
  createNexusNavigationHistory,
  moveNexusNavigationHistory,
  NEXUS_NAVIGATION_HISTORY_LIMIT,
  pushNexusNavigationHistory,
  resetNexusNavigationHistory,
} from '../src/components/Card3DViewer/nexusNavigationHistory.ts';

const entry = (cardId, viewMode = 'focus', relationship = 'direct') => createNexusHistoryEntry({
  cardId,
  label: `Card ${cardId}`,
  viewMode,
  scopeMode: 'local',
  relationship,
  now: `2026-06-04T00:00:${cardId.padStart(2, '0')}.000Z`,
});

test('Nexus navigation history dedupes exact targets and supports back/forward', () => {
  let history = createNexusNavigationHistory(entry('1', 'focus', 'self'));
  history = pushNexusNavigationHistory(history, entry('1', 'focus', 'self'));
  assert.equal(history.entries.length, 1);

  history = pushNexusNavigationHistory(history, entry('2', 'focus', 'child'));
  history = pushNexusNavigationHistory(history, entry('2', 'lineage', 'child'));
  assert.equal(history.entries.length, 3);
  assert.equal(history.index, 2);
  assert.equal(canNavigateNexusHistoryBack(history), true);
  assert.equal(canNavigateNexusHistoryForward(history), false);

  const back = moveNexusNavigationHistory(history, 'back');
  assert.equal(back.entry?.cardId, '2');
  assert.equal(back.entry?.viewMode, 'focus');
  assert.equal(canNavigateNexusHistoryForward(back.state), true);

  const backAgain = moveNexusNavigationHistory(back.state, 'back');
  assert.equal(backAgain.entry?.cardId, '1');
  assert.equal(canNavigateNexusHistoryBack(backAgain.state), false);
});

test('Nexus navigation history truncates forward branch when a new target is pushed', () => {
  let history = createNexusNavigationHistory(entry('1'));
  history = pushNexusNavigationHistory(history, entry('2'));
  history = pushNexusNavigationHistory(history, entry('3'));

  const back = moveNexusNavigationHistory(history, 'back');
  const branched = pushNexusNavigationHistory(back.state, entry('4', 'theatre', 'search'));

  assert.deepEqual(branched.entries.map((item) => item.cardId), ['1', '2', '4']);
  assert.equal(branched.index, 2);
  assert.equal(canNavigateNexusHistoryForward(branched), false);
});

test('Nexus navigation history is capped and can reset to current selection', () => {
  let history = createNexusNavigationHistory(entry('0'));
  for (let index = 1; index < NEXUS_NAVIGATION_HISTORY_LIMIT + 5; index += 1) {
    history = pushNexusNavigationHistory(history, entry(String(index)));
  }

  assert.equal(history.entries.length, NEXUS_NAVIGATION_HISTORY_LIMIT);
  assert.equal(history.entries[0].cardId, '5');
  assert.equal(history.entries[history.index].cardId, String(NEXUS_NAVIGATION_HISTORY_LIMIT + 4));

  const reset = resetNexusNavigationHistory(entry('42', 'badges', 'saved-map'));
  assert.equal(reset.entries.length, 1);
  assert.equal(reset.index, 0);
  assert.equal(reset.entries[0].relationship, 'saved-map');
});
