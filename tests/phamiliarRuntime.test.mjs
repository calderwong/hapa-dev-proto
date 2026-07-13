import assert from 'node:assert/strict';
import test from 'node:test';
import { applyPhamiliarChatContext, createPhamiliarChatBinding } from '../src/utils/phamiliarRuntime.ts';

test('Phamiliar selection resolves through shared binding/runtime/context while preserving provider, model, and prompt compatibility', () => {
  const snapshot = createPhamiliarChatBinding({ id: 'blue', name: 'Blue', coreName: 'pet-blue', version: 4 }, { id: 'architect', name: 'Architect', provider: 'openai', modelId: 'gpt-5', config: { temperature: .3 }, systemPrompt: 'Think architecturally.', appendPrompt: 'Return a decision.' }, '2026-07-11T12:00:00.000Z');
  assert.equal(snapshot.binding.status, 'active');
  assert.equal(snapshot.context.provider, 'openai');
  assert.equal(snapshot.context.model, 'gpt-5');
  assert.equal(snapshot.context.sourceRevisions.binding, '4');
  assert.equal(applyPhamiliarChatContext(snapshot, 'Design this.'), 'Think architecturally.\n\nDesign this.\n\nReturn a decision.');
});

test('removing or pausing a Phamiliar cleanly restores explicit Chat defaults', () => {
  const snapshot = createPhamiliarChatBinding({ id: 'blue', version: 1 }, { id: 'chat', provider: 'vertex', modelId: 'gemini-pro', config: {}, systemPrompt: 'Blue.' }, '2026-07-11T12:00:00.000Z');
  assert.equal(applyPhamiliarChatContext(undefined, 'Hello'), 'Hello');
  assert.equal(applyPhamiliarChatContext({ ...snapshot, binding: { ...snapshot.binding, status: 'paused' } }, 'Hello'), 'Hello');
});
