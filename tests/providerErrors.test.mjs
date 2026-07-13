import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  createProviderIpcError,
  PROVIDER_ERROR_PREFIX,
} from '../electron/provider-errors.ts';
import {
  formatProviderErrorForOperator,
  formatProviderErrorForChat,
  normalizeProviderErrorForRenderer,
  sanitizeProviderErrorText,
} from '../src/utils/providerErrors.ts';

test('provider IPC errors survive renderer parsing with actionable missing-key copy', () => {
  const ipcError = createProviderIpcError({
    provider: 'openai',
    model: 'gpt-4o',
    error: 'OpenAI API Key not found. Please configure it in Settings.',
    code: 'missing_api_key',
  });

  assert.ok(ipcError.message.startsWith(PROVIDER_ERROR_PREFIX));

  const parsed = normalizeProviderErrorForRenderer(
    new Error(`Error invoking remote method: ${ipcError.message}`),
    { provider: 'openai', model: 'gpt-4o' },
  );

  assert.equal(parsed.schema, 'hapa.provider-error.v1');
  assert.equal(parsed.provider, 'openai');
  assert.equal(parsed.code, 'missing_api_key');
  assert.equal(parsed.retryable, false);
  assert.equal(parsed.model, 'gpt-4o');
  assert.match(parsed.action, /Settings/i);
});

test('provider error normalization maps rate limits and redacts secrets', () => {
  const ipcError = createProviderIpcError({
    provider: 'gemini',
    model: 'gemini-2.5-flash',
    status: 429,
    responseText:
      'quota exceeded for Bearer sk-supersecret12345678901234567890 and https://example.test?key=AIzaSySecretSecretSecretSecretSecret',
  });

  const parsed = normalizeProviderErrorForRenderer(ipcError, {
    provider: 'gemini',
    model: 'gemini-2.5-flash',
  });
  const chatText = formatProviderErrorForChat(parsed);

  assert.equal(parsed.code, 'rate_limited');
  assert.equal(parsed.retryable, true);
  assert.equal(parsed.status, 429);
  assert.doesNotMatch(JSON.stringify(parsed), /sk-supersecret/);
  assert.doesNotMatch(JSON.stringify(parsed), /AIzaSySecret/);
  assert.match(chatText, /Next:/);
  assert.match(chatText, /Code: rate_limited/);
});

test('renderer fallback maps local llama connection failures to network guidance', () => {
  const parsed = normalizeProviderErrorForRenderer(
    new Error('fetch failed: connect ECONNREFUSED 127.0.0.1:8080'),
    { provider: 'llama', model: 'local-model' },
  );

  assert.equal(parsed.provider, 'llama');
  assert.equal(parsed.code, 'network');
  assert.equal(parsed.retryable, true);
  assert.match(parsed.action, /local llama\.cpp server/i);
});

test('provider error sanitization removes large payloads before UI display', () => {
  const hugeBase64 = 'A'.repeat(1200);
  const sanitized = sanitizeProviderErrorText(
    `bad data:image/png;base64,${hugeBase64} token Bearer abcdefghijklmnopqrstuvwxyz1234567890`,
  );

  assert.match(sanitized, /data:\[redacted-base64\]/);
  assert.match(sanitized, /Bearer \[redacted\]/);
  assert.ok(sanitized.length < 380);
});

test('operator error view preserves provider metadata without exposing queue secrets', () => {
  const ipcError = createProviderIpcError({
    provider: 'openai',
    model: 'gpt-image-1',
    status: 401,
    responseText: 'invalid key sk-queueSecret12345678901234567890 in image queue payload',
  });

  const parsed = normalizeProviderErrorForRenderer(ipcError, {
    provider: 'openai',
    model: 'gpt-image-1',
  });
  const view = formatProviderErrorForOperator(parsed);

  assert.equal(parsed.code, 'auth');
  assert.equal(parsed.status, 401);
  assert.match(view.meta, /OpenAI/);
  assert.match(view.meta, /Model: gpt-image-1/);
  assert.match(view.meta, /HTTP 401/);
  assert.match(view.meta, /Code: auth/);
  assert.match(view.action, /API key|billing|permissions/i);
  assert.doesNotMatch(JSON.stringify(view), /sk-queueSecret/);
});
