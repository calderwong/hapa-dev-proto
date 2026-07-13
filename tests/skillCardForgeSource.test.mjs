import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import test from 'node:test';

import {
  fetchSkillForgeClusterDetail,
  fetchSkillForgeClusters,
  inspectSkillForgeSource,
  normalizeSkillForgeSourceUrl,
  projectSkillForgeClusterListForRenderer,
} from '../electron/skill-card-forge-source.ts';

const withServer = async (handler, run) => {
  const server = createServer(handler);
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address();
  const origin = `http://127.0.0.1:${address.port}`;
  try {
    return await run(origin);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
};

const sendJson = (response, body, status = 200) => {
  const payload = JSON.stringify(body);
  response.writeHead(status, { 'content-type': 'application/json', 'content-length': Buffer.byteLength(payload) });
  response.end(payload);
};

test('Skill Forge source URL accepts loopback origins and rejects remote or credential-bearing URLs', () => {
  assert.equal(normalizeSkillForgeSourceUrl('http://localhost:8769/'), 'http://localhost:8769');
  assert.equal(normalizeSkillForgeSourceUrl('https://127.0.0.1:9443'), 'https://127.0.0.1:9443');
  assert.throws(() => normalizeSkillForgeSourceUrl('https://example.com'), /loopback/i);
  assert.throws(() => normalizeSkillForgeSourceUrl('http://user:secret@127.0.0.1:8769'), /credentials/i);
  assert.throws(() => normalizeSkillForgeSourceUrl('file:///tmp/brain'), /HTTP or HTTPS/i);
});

test('Skill Forge verifies the Hapa Second Brain service identity before accepting a source', async () => {
  await withServer((_request, response) => sendJson(response, { ok: true, app_id: 'wrong.node', name: 'Impostor' }), async (origin) => {
    const source = await inspectSkillForgeSource(origin);
    assert.equal(source.configured, true);
    assert.equal(source.ok, false);
    assert.match(source.error, /identity mismatch/i);
    assert.equal(source.appId, 'wrong.node');
  });
});

test('cluster discovery uses GET, bounds the limit, and preserves encoded search/action parameters', async () => {
  const requests = [];
  await withServer((request, response) => {
    requests.push({ method: request.method, url: request.url });
    if (request.url === '/api/health') return sendJson(response, { ok: true, app_id: 'world.hapa.second-brain', name: 'Hapa Second Brain', version: 'fixture' });
    return sendJson(response, {
      summary: 'fixture', counts: { clusters: 1 },
      clusters: [{ turn_skill_id: 'turn_skill:one', label: 'Build: Fixture' }], examples: [], links: [],
    });
  }, async (origin) => {
    const result = await fetchSkillForgeClusters(origin, { q: 'schema & proof', action: 'build', limit: 9000 });
    assert.equal(result.source.ok, true);
    assert.equal(result.payload.clusters[0].turn_skill_id, 'turn_skill:one');
  });
  assert.deepEqual(requests.map((request) => request.method), ['GET', 'GET']);
  const query = new URL(requests[1].url, 'http://fixture');
  assert.equal(query.pathname, '/api/turn-skills');
  assert.equal(query.searchParams.get('q'), 'schema & proof');
  assert.equal(query.searchParams.get('action'), 'build');
  assert.equal(query.searchParams.get('limit'), '500');
});

test('cluster detail is a bounded read-only request for the exact stable cluster id', async () => {
  let seen;
  await withServer((request, response) => {
    seen = { method: request.method, url: request.url };
    sendJson(response, { clusters: [{ turn_skill_id: 'turn_skill:704a', label: 'Fixture' }], examples: [], links: [] });
  }, async (origin) => {
    const result = await fetchSkillForgeClusterDetail(origin, 'turn_skill:704a', 99);
    assert.equal(result.clusters[0].turn_skill_id, 'turn_skill:704a');
  });
  assert.equal(seen.method, 'GET');
  assert.match(seen.url, /^\/api\/turn-skills\/turn_skill%3A704a\?limit=8$/);
});

test('renderer cluster projection keeps exemplar pointers but drops raw evidence and graph payloads', () => {
  const view = projectSkillForgeClusterListForRenderer({
    clusters: [{ turn_skill_id: 'turn_skill:one', label: 'Build: Fixture', image_prompt: 'backend-only prompt' }],
    examples: [{
      turn_skill_id: 'turn_skill:one', turn_id: 'ai_turn:one', card_id: 'hapa_turn_card:one',
      ask_signature: 'Bounded ask.', response_signature: 'Bounded response.', evidence_text: 'raw private transcript content',
    }],
    links: [{ turn_skill_id: 'turn_skill:one', target_id: 'private:graph', evidence_text: 'raw link evidence' }],
  });
  assert.equal(view.examples[0].turnId, undefined);
  assert.equal(view.examples[0].turn_id, 'ai_turn:one');
  assert.equal('evidence_text' in view.examples[0], false);
  assert.equal('image_prompt' in view.clusters[0], false);
  assert.equal('links' in view, false);
});
