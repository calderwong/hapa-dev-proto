#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const args = process.argv.slice(2);
const command = args[0] || 'stats';

const readFlag = (name, fallback = undefined) => {
  const idx = args.indexOf(name);
  if (idx < 0) return fallback;
  return args[idx + 1] || fallback;
};

const readFlags = (name) => {
  const values = [];
  for (let i = 0; i < args.length; i += 1) {
    if (args[i] === name && args[i + 1]) values.push(args[i + 1]);
  }
  return values;
};

const defaultDb = path.join(os.homedir(), 'Library', 'Application Support', 'hapa-ag', 'atlas.db');
const dbPath = readFlag('--db', process.env.HAPA_ATLAS_DB || defaultDb);
const debugApiBase = String(readFlag('--debug-api', process.env.HAPA_DEBUG_API_URL || 'http://127.0.0.1:17654')).replace(/\/+$/, '');
const debugApiToken = readFlag('--token', process.env.HAPA_DEBUG_API_TOKEN || 'codex');
const writeCommands = new Set(['sync-avatar-agents']);
const readOnly = !writeCommands.has(command);

const out = (value) => process.stdout.write(`${JSON.stringify(value, null, 2)}\n`);
const quote = (value) => `'${String(value ?? '').replace(/'/g, "''")}'`;

let betterSqlite = null;
try {
  const mod = await import('better-sqlite3');
  if (!readOnly) fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  betterSqlite = new mod.default(dbPath, { readonly: readOnly, fileMustExist: readOnly });
} catch {
  betterSqlite = null;
}

const sqliteJson = (sql) => {
  const raw = execFileSync('sqlite3', ['-json', dbPath, sql], { encoding: 'utf8' });
  const trimmed = raw.trim();
  return trimmed ? JSON.parse(trimmed) : [];
};

const all = (sql) => (betterSqlite ? betterSqlite.prepare(sql).all() : sqliteJson(sql));
const get = (sql) => all(sql)[0] || null;
const count = (sql) => get(sql)?.count || 0;
const safeAll = (sql) => {
  try {
    return all(sql);
  } catch {
    return [];
  }
};
const safeCount = (sql) => safeAll(sql)[0]?.count || 0;
const runSql = (sql) => {
  if (betterSqlite) {
    betterSqlite.exec(sql);
    return;
  }
  execFileSync('sqlite3', [dbPath], { input: sql, encoding: 'utf8' });
};
const stableHash = (value) => crypto.createHash('sha1').update(String(value)).digest('base64url').slice(0, 24);
const atlasId = (kind, external) => `atlas-${kind}-${stableHash(`${kind}:${external}`)}`;
const relId = (fromId, relationType, toId, source = 'atlas') => atlasId('rel', `${fromId}:${relationType}:${toId}:${source}`);
const ctxId = (entityId, contextId, namespace, key, value) => atlasId('ctx-sync', `${entityId}:${contextId}:${namespace}:${key}:${stableHash(JSON.stringify(value ?? null))}`);
const sqlValue = (value) => value === null || value === undefined ? 'NULL' : quote(value);
const jsonValue = (value) => quote(JSON.stringify(value ?? {}));
const compact = (value, max = 4000) => {
  const text = String(value || '').replace(/\s+/g, ' ').trim();
  return text.length > max ? `${text.slice(0, max - 16).trim()} [truncated]` : text;
};

function ensureAvatarAgentAtlasSchema() {
  runSql(`
CREATE TABLE IF NOT EXISTS atlas_entities (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  subtype TEXT,
  name TEXT,
  uri TEXT,
  source TEXT,
  path TEXT,
  mime_type TEXT,
  size_bytes INTEGER,
  sha256 TEXT,
  content_text TEXT,
  status TEXT NOT NULL DEFAULT 'active',
  canonical_entity_id TEXT,
  metadata_json TEXT NOT NULL DEFAULT '{}',
  document_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL
);
CREATE VIRTUAL TABLE IF NOT EXISTS atlas_entity_fts USING fts5(id UNINDEXED, name, kind, subtype, path, content, metadata, tokenize='porter');
CREATE TABLE IF NOT EXISTS atlas_relationships (
  id TEXT PRIMARY KEY,
  from_id TEXT NOT NULL,
  to_id TEXT NOT NULL,
  relation_type TEXT NOT NULL,
  confidence REAL,
  source TEXT,
  metadata_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_atlas_rel_unique ON atlas_relationships(from_id, to_id, relation_type, source);
CREATE TABLE IF NOT EXISTS atlas_context_attributes (
  id TEXT PRIMARY KEY,
  entity_id TEXT NOT NULL,
  context_id TEXT NOT NULL,
  namespace TEXT NOT NULL DEFAULT 'default',
  attr_key TEXT NOT NULL,
  value_type TEXT NOT NULL,
  value_json TEXT NOT NULL,
  source TEXT,
  confidence REAL,
  note TEXT,
  supersedes_id TEXT,
  superseded_by TEXT,
  superseded_at TEXT,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS atlas_events (
  id TEXT PRIMARY KEY,
  event_type TEXT NOT NULL,
  entity_id TEXT,
  source TEXT,
  payload_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL
);
`);
}

function valueType(value) {
  if (Array.isArray(value)) return 'array';
  if (value === null) return 'null';
  return typeof value;
}

function entityUpsertSql({ id, kind, subtype, name, uri, source, pathValue, contentText, metadata, document, createdAt, updatedAt }) {
  const now = updatedAt || createdAt || new Date().toISOString();
  return `INSERT INTO atlas_entities (id, kind, subtype, name, uri, source, path, mime_type, size_bytes, sha256, content_text, status, metadata_json, document_json, created_at, updated_at, last_seen_at)
VALUES (${quote(id)}, ${quote(kind)}, ${sqlValue(subtype)}, ${sqlValue(name)}, ${sqlValue(uri)}, ${sqlValue(source)}, ${sqlValue(pathValue)}, NULL, NULL, NULL, ${sqlValue(contentText)}, 'active', ${jsonValue(metadata)}, ${jsonValue(document)}, ${quote(createdAt || now)}, ${quote(now)}, ${quote(now)})
ON CONFLICT(id) DO UPDATE SET kind=excluded.kind, subtype=excluded.subtype, name=excluded.name, uri=excluded.uri, source=excluded.source, path=excluded.path, content_text=excluded.content_text, status=excluded.status, metadata_json=excluded.metadata_json, document_json=excluded.document_json, updated_at=excluded.updated_at, last_seen_at=excluded.last_seen_at;`;
}

function ftsSql(id, name, kind, subtype, pathValue, contentText, metadata) {
  return `DELETE FROM atlas_entity_fts WHERE id=${quote(id)};
INSERT INTO atlas_entity_fts (id, name, kind, subtype, path, content, metadata) VALUES (${quote(id)}, ${quote(name || '')}, ${quote(kind || '')}, ${quote(subtype || '')}, ${quote(pathValue || '')}, ${quote(contentText || '')}, ${quote(JSON.stringify(metadata || {}))});`;
}

function relationshipSql(fromId, toId, relationType, source = 'avatar-agent-contract', metadata = {}) {
  const now = new Date().toISOString();
  return `INSERT INTO atlas_relationships (id, from_id, to_id, relation_type, confidence, source, metadata_json, created_at, updated_at)
VALUES (${quote(relId(fromId, relationType, toId, source))}, ${quote(fromId)}, ${quote(toId)}, ${quote(relationType)}, 1.0, ${quote(source)}, ${jsonValue(metadata)}, ${quote(now)}, ${quote(now)})
ON CONFLICT(from_id, to_id, relation_type, source) DO UPDATE SET metadata_json=excluded.metadata_json, updated_at=excluded.updated_at;`;
}

function contextSql(entityId, key, value, note = '') {
  const contextId = 'hapa.avatar-agent.contract.v1';
  const namespace = 'hapa.avatar_agent';
  const now = new Date().toISOString();
  return `INSERT OR REPLACE INTO atlas_context_attributes (id, entity_id, context_id, namespace, attr_key, value_type, value_json, source, confidence, note, supersedes_id, created_at)
VALUES (${quote(ctxId(entityId, contextId, namespace, key, value))}, ${quote(entityId)}, ${quote(contextId)}, ${quote(namespace)}, ${quote(key)}, ${quote(valueType(value))}, ${quote(JSON.stringify(value ?? null))}, 'avatar-agent-contract-sync', 1.0, ${sqlValue(note)}, NULL, ${quote(now)});`;
}

function eventSql(entityId, payload) {
  const now = new Date().toISOString();
  const id = atlasId('event', `avatar-agent-contract:${entityId}:${now}`);
  return `INSERT OR REPLACE INTO atlas_events (id, event_type, entity_id, source, payload_json, created_at)
VALUES (${quote(id)}, 'AVATAR_AGENT_CONTRACT_SYNC', ${quote(entityId)}, 'avatar-agent-contract-sync', ${jsonValue(payload)}, ${quote(now)});`;
}

function syncAvatarAgents() {
  const defaultContract = path.join(os.homedir(), 'Documents', 'Codex', '2026-05-25', 'can-you-grab-my-1-amazon', 'hapa_second_brain', 'hapa_avatar_agents', 'avatar-agent-contract.json');
  const contractPath = readFlag('--contract', process.env.HAPA_AVATAR_AGENT_CONTRACT || defaultContract);
  if (!fs.existsSync(contractPath)) {
    throw new Error(`Avatar-agent contract not found: ${contractPath}`);
  }
  const contract = JSON.parse(fs.readFileSync(contractPath, 'utf8'));
  const generatedAt = contract.generatedAt || new Date().toISOString();
  const sql = ['BEGIN;'];
  let entityCount = 0;
  let relationshipCount = 0;
  let contextAttributeCount = 0;

  const upsertEntity = ({ kind, subtype, external, name, uri, pathValue, contentText, metadata, document }) => {
    const id = atlasId(kind, external);
    sql.push(entityUpsertSql({
      id,
      kind,
      subtype,
      name,
      uri,
      source: 'avatar-agent-contract-sync',
      pathValue,
      contentText,
      metadata: { ...metadata, contractPath, contractGeneratedAt: generatedAt },
      document,
      updatedAt: generatedAt,
    }));
    sql.push(ftsSql(id, name, kind, subtype, pathValue, contentText, metadata));
    entityCount += 1;
    return id;
  };

  for (const archetype of Array.isArray(contract.archetypes) ? contract.archetypes : []) {
    const slug = archetype.slug || archetype.label || stableHash(JSON.stringify(archetype));
    const label = archetype.label || slug;
    const contentText = compact([
      label,
      archetype.description,
      ...(archetype.capabilities || []),
      ...(archetype.required_outputs || []),
      ...(archetype.classification_labels || []),
    ].flat().filter(Boolean).join('\n'));
    const archetypeId = upsertEntity({
      kind: 'agent_archetype',
      subtype: archetype.lifecycle_phase || 'avatar_agent',
      external: slug,
      name: label,
      uri: `hapa://avatar-agent/${slug}`,
      pathValue: archetype.prompt_path,
      contentText,
      metadata: { slug, lifecyclePhase: archetype.lifecycle_phase, agentProfileId: archetype.agent_profile_id },
      document: archetype,
    });

    for (const [key, value] of [
      ['required_outputs', archetype.required_outputs || []],
      ['classification_labels', archetype.classification_labels || []],
      ['harness_bindings', archetype.harness_bindings || []],
      ['persistence_targets', archetype.persistence_targets || []],
      ['contract_path', contractPath],
    ]) {
      sql.push(contextSql(archetypeId, key, value, `Avatar-agent contract field ${key}`));
      contextAttributeCount += 1;
    }

    if (archetype.prompt_path) {
      const promptId = upsertEntity({
        kind: 'prompt_contract',
        subtype: 'avatar_agent',
        external: `${slug}:prompt:${archetype.prompt_path}`,
        name: path.basename(archetype.prompt_path),
        uri: `hapa://avatar-agent/${slug}/prompt`,
        pathValue: archetype.prompt_path,
        contentText: compact(archetype.source_prompt?.excerpt || ''),
        metadata: { slug },
        document: archetype.source_prompt || { path: archetype.prompt_path },
      });
      sql.push(relationshipSql(archetypeId, promptId, 'USES_PROMPT'));
      relationshipCount += 1;
    }

    if (archetype.output_schema_path) {
      const schemaId = upsertEntity({
        kind: 'schema',
        subtype: 'avatar_agent_output',
        external: `${slug}:schema:${archetype.output_schema_path}`,
        name: path.basename(archetype.output_schema_path),
        uri: `hapa://avatar-agent/${slug}/schema`,
        pathValue: archetype.output_schema_path,
        contentText: compact((archetype.required_outputs || []).join('\n')),
        metadata: { slug },
        document: { path: archetype.output_schema_path, requiredOutputs: archetype.required_outputs || [] },
      });
      sql.push(relationshipSql(archetypeId, schemaId, 'EMITS_SCHEMA'));
      relationshipCount += 1;
    }

    for (const binding of Array.isArray(archetype.harness_bindings) ? archetype.harness_bindings : []) {
      const key = binding.harness_key || binding.harness_id || stableHash(JSON.stringify(binding));
      const harnessId = upsertEntity({
        kind: 'harness',
        subtype: 'agent_runtime',
        external: `harness:${key}`,
        name: binding.harness_label || key,
        uri: `hapa://harness/${key}`,
        contentText: binding.role || '',
        metadata: { harnessKey: key },
        document: binding,
      });
      sql.push(relationshipSql(archetypeId, harnessId, 'USES_HARNESS'));
      relationshipCount += 1;
    }

    for (const target of Array.isArray(archetype.persistence_targets) ? archetype.persistence_targets : []) {
      const targetKey = target.target || target.path_or_table || stableHash(JSON.stringify(target));
      const targetId = upsertEntity({
        kind: 'persistence_target',
        subtype: target.mode || 'avatar_agent',
        external: `${slug}:persistence:${targetKey}`,
        name: target.target || targetKey,
        uri: `hapa://avatar-agent/${slug}/persistence/${targetKey}`,
        pathValue: target.contract_path,
        contentText: `${target.mode || ''}\n${target.path_or_table || ''}`,
        metadata: { slug, target: target.target },
        document: target,
      });
      sql.push(relationshipSql(archetypeId, targetId, 'WRITES_PERSISTENCE_TARGET'));
      relationshipCount += 1;
    }

    sql.push(eventSql(archetypeId, { slug, label, contractPath, generatedAt }));
  }

  sql.push('COMMIT;');
  ensureAvatarAgentAtlasSchema();
  runSql(sql.join('\n'));
  return {
    ok: true,
    dbPath,
    contractPath,
    archetypes: Array.isArray(contract.archetypes) ? contract.archetypes.length : 0,
    entityCount,
    relationshipCount,
    contextAttributeCount,
  };
}

const stats = () => ({
  dbPath,
  driver: betterSqlite ? 'better-sqlite3' : 'sqlite3-cli',
  entityCount: count("SELECT COUNT(*) as count FROM atlas_entities WHERE status != 'deleted'"),
  relationshipCount: count('SELECT COUNT(*) as count FROM atlas_relationships'),
  contextAttributeCount: count('SELECT COUNT(*) as count FROM atlas_context_attributes'),
  assetAnalysisCount: safeCount('SELECT COUNT(*) as count FROM atlas_asset_analysis'),
  analysisJobCount: safeCount('SELECT COUNT(*) as count FROM atlas_analysis_jobs'),
  pendingAnalysisAssetCount: safeCount(`
    SELECT COUNT(*) as count
    FROM atlas_entities e
    WHERE e.status = 'active'
      AND e.kind = 'asset'
      AND e.path IS NOT NULL
      AND e.path != ''
      AND NOT EXISTS (
        SELECT 1
        FROM atlas_asset_analysis a
        WHERE a.entity_id = e.id
          AND a.model = 'hapa-local-media-inspector-v1'
          AND a.status = 'complete'
      )
  `),
  orphanAssetCount: count(`
    SELECT COUNT(*) as count
    FROM atlas_entities e
    WHERE e.status != 'deleted'
      AND e.kind = 'asset'
      AND NOT EXISTS (
        SELECT 1 FROM atlas_relationships r
        WHERE r.to_id = e.id
          AND r.relation_type IN ('HAS_ASSET', 'HAS_THUMBNAIL', 'DERIVED_FROM', 'SOURCE_FILE')
      )
  `),
  byKind: all(`
    SELECT kind, COUNT(*) as count
    FROM atlas_entities
    WHERE status != 'deleted'
    GROUP BY kind
    ORDER BY count DESC
  `),
});

if (command === 'stats') {
  out(stats());
} else if (command === 'sync-avatar-agents') {
  out(syncAvatarAgents());
} else if (command === 'search') {
  const text = readFlag('--text', args.slice(1).filter((arg) => !arg.startsWith('--')).join(' ')).trim();
  const kind = readFlag('--kind');
  const limit = Math.max(1, Math.min(Number(readFlag('--limit', '25')) || 25, 200));
  const where = ["e.status != 'deleted'"];
  let from = 'atlas_entities e';
  if (text) {
    from = 'atlas_entity_fts JOIN atlas_entities e ON e.id = atlas_entity_fts.id';
    const fts = text.split(/\s+/).map((part) => `"${part.replace(/"/g, '')}"*`).join(' OR ');
    where.push(`atlas_entity_fts MATCH ${quote(fts)}`);
  }
  if (kind) {
    where.push(`e.kind = ${quote(kind)}`);
  }
  out(all(`
    SELECT e.id, e.kind, e.subtype, e.name, e.path, e.updated_at
    FROM ${from}
    WHERE ${where.join(' AND ')}
    ORDER BY e.updated_at DESC
    LIMIT ${limit}
  `));
} else if (command === 'orphans') {
  const limit = Math.max(1, Math.min(Number(readFlag('--limit', '50')) || 50, 500));
  out(all(`
    SELECT e.id, e.kind, e.subtype, e.name, e.path, e.size_bytes, e.updated_at
    FROM atlas_entities e
    WHERE e.status != 'deleted'
      AND e.kind = 'asset'
      AND NOT EXISTS (
        SELECT 1 FROM atlas_relationships r
        WHERE r.to_id = e.id
          AND r.relation_type IN ('HAS_ASSET', 'HAS_THUMBNAIL', 'DERIVED_FROM', 'SOURCE_FILE')
      )
    ORDER BY e.updated_at DESC
    LIMIT ${limit}
  `));
} else if (command === 'analysis') {
  const entityId = readFlag('--entity');
  const status = readFlag('--status');
  const limit = Math.max(1, Math.min(Number(readFlag('--limit', '50')) || 50, 500));
  const where = [];
  if (entityId) where.push(`entity_id = ${quote(entityId)}`);
  if (status) where.push(`status = ${quote(status)}`);
  out(all(`
    SELECT id, entity_id, modality, model, status, description, updated_at
    FROM atlas_asset_analysis
    ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
    ORDER BY updated_at DESC
    LIMIT ${limit}
  `));
} else if (command === 'jobs') {
  const status = readFlag('--status');
  const limit = Math.max(1, Math.min(Number(readFlag('--limit', '50')) || 50, 500));
  out(all(`
    SELECT id, entity_id, modality, model, status, attempts, error, updated_at
    FROM atlas_analysis_jobs
    ${status ? `WHERE status = ${quote(status)}` : ''}
    ORDER BY priority DESC, updated_at DESC
    LIMIT ${limit}
  `));
} else if (command === 'analyze-assets') {
  const provider = readFlag('--provider', 'local');
  const model = readFlag('--model');
  const limit = Math.max(1, Math.min(Number(readFlag('--limit', '10')) || 10, 100));
  const entityIds = readFlags('--entity');
  const force = args.includes('--force');
  const response = await fetch(`${debugApiBase}/v1/ipc/invoke`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${debugApiToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      method: 'atlasAnalyzeAssets',
      args: [{
        provider,
        model,
        limit,
        force,
        entityIds: entityIds.length ? entityIds : undefined,
      }],
      timeoutMs: 120000,
    }),
  });
  const payload = await response.json();
  out(payload);
} else if (command === 'query') {
  const sql = readFlag('--sql', args.slice(1).join(' ')).trim();
  if (!/^(select|with)\b/i.test(sql) || sql.includes(';')) {
    throw new Error('Only a single read-only SELECT/WITH query is allowed.');
  }
  const limit = Math.max(1, Math.min(Number(readFlag('--limit', '200')) || 200, 1000));
  out(all(`SELECT * FROM (${sql}) LIMIT ${limit}`));
} else {
  throw new Error(`Unknown command: ${command}`);
}

betterSqlite?.close?.();
