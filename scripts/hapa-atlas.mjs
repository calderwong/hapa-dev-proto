#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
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

const out = (value) => process.stdout.write(`${JSON.stringify(value, null, 2)}\n`);
const quote = (value) => `'${String(value ?? '').replace(/'/g, "''")}'`;

let betterSqlite = null;
try {
  const mod = await import('better-sqlite3');
  betterSqlite = new mod.default(dbPath, { readonly: true, fileMustExist: true });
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
