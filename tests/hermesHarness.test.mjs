import assert from 'node:assert/strict';
import test from 'node:test';

import {
  getHermesHarnessBootContext,
  listHermesHarnessProfiles,
} from '../electron/hermes-harness.ts';

test('Hermes harness discovers local profiles without exposing secrets', () => {
  const profiles = listHermesHarnessProfiles();
  const ids = profiles.map((profile) => profile.id);

  assert.ok(ids.includes('default'));
  assert.ok(ids.includes('conviction'));
  assert.ok(ids.includes('love'));

  for (const profile of profiles) {
    assert.match(profile.home, /^\/Users\/calderwong\/\.hermes/);
    assert.doesNotMatch(JSON.stringify(profile), /sk-[A-Za-z0-9]/);
    assert.doesNotMatch(JSON.stringify(profile), /OPENAI_API_KEY|GEMINI_API_KEY|ANTHROPIC_API_KEY/);
  }
});

test('Hermes harness boot context points at non-Pinokio Hapa source truth', () => {
  const context = getHermesHarnessBootContext();

  assert.equal(context.source, 'hapa-dev-proto-hermes-work-surface');
  assert.equal(context.appRoot, '/Users/calderwong/Desktop/hapa-dev-proto');
  assert.equal(context.avatarBuilderRoot, '/Users/calderwong/Desktop/hapa-avatar-builder');
  assert.match(context.hermesRuntime, /^\/Users\/calderwong\/\.hermes\/hermes-agent/);
  assert.equal(context.overwatchProjectId, 'hapa-app-hapa-dev-proto');
  assert.doesNotMatch(JSON.stringify(context), /\/pinokio\//i);
});
