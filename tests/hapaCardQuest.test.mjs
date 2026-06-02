import test from 'node:test';
import assert from 'node:assert/strict';

import { createInitialGameState, makeGameCard, reduceHapaGame } from '../src/hapa-game/simulation/state.ts';

test('Hapa Card Quest card stats stay positive and duel can transfer a prize card', () => {
  const cards = Array.from({ length: 12 }, (_item, index) => makeGameCard({
    id: `test-card-${index}`,
    name: `Test Card ${index}`,
  }, index));

  for (const card of cards) {
    assert.ok(card.attack > 0);
    assert.ok(card.guard > 0);
    assert.ok(card.spark > 0);
  }
  cards[0] = { ...cards[0], attack: 20, spark: 8 };

  let state = createInitialGameState(cards);
  assert.equal(state.playerDeck.length, 5);
  state = reduceHapaGame(state, { type: 'REMOVE_FROM_DECK', cardId: cards[4].id });
  assert.equal(state.playerDeck.length, 4);
  state = reduceHapaGame(state, { type: 'ADD_TO_DECK', cardId: cards[4].id });
  assert.equal(state.playerDeck.length, 5);
  state = reduceHapaGame(state, { type: 'PROMOTE_CARD', cardId: cards[1].id });
  assert.equal(state.collection[0], cards[1].id);
  assert.equal(state.playerDeck[0], cards[1].id);
  state = reduceHapaGame(state, { type: 'PROMOTE_CARD', cardId: cards[0].id });
  assert.equal(state.collection[0], cards[0].id);
  assert.equal(state.playerDeck[0], cards[0].id);

  const firstNpc = state.npcs[0];
  state = reduceHapaGame(state, { type: 'START_DUEL', npcId: firstNpc.id });
  assert.equal(state.mode, 'duel');
  assert.ok(state.duel?.prizeCardId);
  state = reduceHapaGame(state, { type: 'SET_TACTIC', tactic: 'strike' });

  for (let i = 0; i < 3 && state.duel?.phase !== 'complete'; i += 1) {
    state = reduceHapaGame(state, { type: 'PLAY_ROUND' });
  }

  const prizeId = state.duel?.prizeCardId;
  assert.ok(state.duel?.rounds[0]?.playerTactic);
  assert.ok(state.duel?.rounds[0]?.terrain);
  state = reduceHapaGame(state, { type: 'CLAIM_PRIZE' });

  assert.equal(state.mode, 'overworld');
  if (prizeId) assert.ok(state.collection.includes(prizeId));
  assert.ok(state.badges.includes(firstNpc.badge));
});
