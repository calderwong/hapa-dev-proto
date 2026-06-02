import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';

import { extractFirstMermaidBlock, getOverwatchFlow, listOverwatchFlows } from '../electron/overwatch-flows.ts';

test('extractFirstMermaidBlock returns mermaid body when present', () => {
  const md = `# Title\n\ntext\n\n\`\`\`mermaid\nflowchart TB\n  A-->B\n\`\`\`\n`;
  assert.equal(extractFirstMermaidBlock(md), 'flowchart TB\n  A-->B');
});

test('extractFirstMermaidBlock returns null when no mermaid fences exist', () => {
  const md = `# Title\n\nNo diagrams here.`;
  assert.equal(extractFirstMermaidBlock(md), null);
});

test('listOverwatchFlows + getOverwatchFlow work on a minimal Overwatch root', async () => {
  const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'overwatch-test-'));

  await fs.mkdir(path.join(tmpRoot, 'ecosystem'), { recursive: true });
  await fs.mkdir(path.join(tmpRoot, 'nodes'), { recursive: true });

  await fs.writeFile(
    path.join(tmpRoot, 'ecosystem', 'INTERACTION_MAP.md'),
    `# Ecosystem Interaction Map\n\n\`\`\`mermaid\nflowchart TB\n  X-->Y\n\`\`\`\n`,
    'utf8',
  );

  await fs.writeFile(
    path.join(tmpRoot, 'nodes', 'MAC_TEST_NODE.md'),
    `# Node — Mac Test\n\n**Default port:** 8123\n\n- \`GET /health\`\n- \`GET /capabilities\`\n- \`POST /v1/do-thing\`\n\nAuth: Bearer token persisted to .node_token\n`,
    'utf8',
  );

  const listRes = listOverwatchFlows(tmpRoot);
  assert.equal(listRes.ok, true);

  const flows = listRes.ok ? listRes.flows : [];
  assert.ok(flows.find((f) => f.id === 'ecosystem/INTERACTION_MAP.md'));
  assert.ok(flows.find((f) => f.id === 'nodes/MAC_TEST_NODE.md'));

  const getEco = getOverwatchFlow(tmpRoot, 'ecosystem/INTERACTION_MAP.md');
  assert.equal(getEco.ok, true);
  if (getEco.ok) {
    assert.equal(getEco.flow.generated, false);
    assert.ok(getEco.flow.mermaid.includes('flowchart'));
  }

  const getNode = getOverwatchFlow(tmpRoot, 'nodes/MAC_TEST_NODE.md');
  assert.equal(getNode.ok, true);
  if (getNode.ok) {
    assert.equal(getNode.flow.generated, true);
    assert.ok(getNode.flow.mermaid.includes('Port 8123'));
    assert.ok(getNode.flow.mermaid.includes('GET /health'));
    assert.ok(getNode.flow.mermaid.includes('.node_token'));
  }
});
