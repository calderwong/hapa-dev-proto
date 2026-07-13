import assert from 'node:assert/strict';
import test from 'node:test';
import { formationVisualToken, responsibilityVisualState } from '../src/placement/visualLanguage.ts';

test('Formation visual states are distinguishable without color and reduced motion removes activity animation', () => {
  const states = ['empty', 'compatible', 'staged', 'active', 'paused', 'degraded', 'conflict', 'rejected'];
  const tokens = states.map((state) => formationVisualToken(state));
  assert.equal(new Set(tokens.map((token) => `${token.glyph}:${token.label}:${token.pattern}`)).size, states.length);
  assert.equal(formationVisualToken('active', true).motion, 'none');
  assert.equal(formationVisualToken('degraded', false).motion, 'pulse');
});

test('binding, health, conflict, and rejection truth drive visual state', () => {
  assert.equal(responsibilityVisualState({ bindingStatus: 'active' }), 'active');
  assert.equal(responsibilityVisualState({ bindingStatus: 'active', runtimeStatus: 'degraded' }), 'degraded');
  assert.equal(responsibilityVisualState({ bindingStatus: 'active', conflicts: 1 }), 'conflict');
  assert.equal(responsibilityVisualState({ rejected: true }), 'rejected');
});
