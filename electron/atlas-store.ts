import Database from 'better-sqlite3';
import type { Database as DatabaseType } from 'better-sqlite3';
import * as crypto from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import { fileURLToPath } from 'url';

export type AtlasEntityKind =
  | 'card'
  | 'asset'
  | 'document'
  | 'wiki'
  | 'app'
  | 'node'
  | 'artifact'
  | 'file'
  | 'unknown';

export interface AtlasEntityInput {
  id?: string;
  kind: AtlasEntityKind;
  subtype?: string;
  name?: string;
  uri?: string;
  source?: string;
  path?: string;
  mimeType?: string;
  sizeBytes?: number;
  sha256?: string;
  contentText?: string;
  status?: string;
  metadata?: Record<string, unknown>;
  document?: Record<string, unknown>;
  createdAt?: string;
  updatedAt?: string;
  lastSeenAt?: string;
}

export interface AtlasSearchQuery {
  text?: string;
  kind?: AtlasEntityKind | string;
  subtype?: string;
  source?: string;
  status?: string;
  pathPrefix?: string;
  limit?: number;
  offset?: number;
  sort?: 'updated_desc' | 'created_desc' | 'name_asc' | 'size_desc';
}

export interface AtlasContextAttributeInput {
  entityId: string;
  contextId: string;
  namespace?: string;
  key: string;
  value: unknown;
  source?: string;
  confidence?: number;
  note?: string;
  supersedesId?: string;
}

export interface AtlasScanOptions {
  roots: string[];
  maxFiles?: number;
  hashBytesLimit?: number;
  textBytesLimit?: number;
}

export interface AtlasAssetAnalysisInput {
  entityId: string;
  modality: string;
  model: string;
  status?: string;
  description?: string;
  labels?: unknown[];
  metadata?: Record<string, unknown>;
  source?: string;
}

export interface AtlasAnalysisQueueOptions {
  entityIds?: string[];
  model?: string;
  modalities?: string[];
  limit?: number;
  force?: boolean;
  source?: string;
  priority?: number;
}

const ATLAS_SCHEMA_VERSION = 2;

const SCHEMA_SQL = `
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

CREATE INDEX IF NOT EXISTS idx_atlas_entities_kind ON atlas_entities(kind);
CREATE INDEX IF NOT EXISTS idx_atlas_entities_subtype ON atlas_entities(subtype);
CREATE INDEX IF NOT EXISTS idx_atlas_entities_source ON atlas_entities(source);
CREATE INDEX IF NOT EXISTS idx_atlas_entities_path ON atlas_entities(path);
CREATE INDEX IF NOT EXISTS idx_atlas_entities_sha256 ON atlas_entities(sha256);
CREATE INDEX IF NOT EXISTS idx_atlas_entities_status ON atlas_entities(status);
CREATE INDEX IF NOT EXISTS idx_atlas_entities_updated ON atlas_entities(updated_at);

CREATE VIRTUAL TABLE IF NOT EXISTS atlas_entity_fts USING fts5(
  id UNINDEXED,
  name,
  kind,
  subtype,
  path,
  content,
  metadata,
  tokenize='porter'
);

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

CREATE UNIQUE INDEX IF NOT EXISTS idx_atlas_rel_unique
  ON atlas_relationships(from_id, to_id, relation_type, source);
CREATE INDEX IF NOT EXISTS idx_atlas_rel_from ON atlas_relationships(from_id);
CREATE INDEX IF NOT EXISTS idx_atlas_rel_to ON atlas_relationships(to_id);
CREATE INDEX IF NOT EXISTS idx_atlas_rel_type ON atlas_relationships(relation_type);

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

CREATE INDEX IF NOT EXISTS idx_atlas_ctx_entity ON atlas_context_attributes(entity_id);
CREATE INDEX IF NOT EXISTS idx_atlas_ctx_context ON atlas_context_attributes(context_id);
CREATE INDEX IF NOT EXISTS idx_atlas_ctx_key ON atlas_context_attributes(namespace, attr_key);
CREATE INDEX IF NOT EXISTS idx_atlas_ctx_active
  ON atlas_context_attributes(entity_id, context_id, namespace, attr_key, superseded_at);

CREATE TABLE IF NOT EXISTS atlas_asset_analysis (
  id TEXT PRIMARY KEY,
  entity_id TEXT NOT NULL,
  modality TEXT NOT NULL,
  model TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  description TEXT,
  labels_json TEXT NOT NULL DEFAULT '[]',
  metadata_json TEXT NOT NULL DEFAULT '{}',
  source TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_atlas_analysis_entity ON atlas_asset_analysis(entity_id);
CREATE INDEX IF NOT EXISTS idx_atlas_analysis_model ON atlas_asset_analysis(model);
CREATE INDEX IF NOT EXISTS idx_atlas_analysis_status ON atlas_asset_analysis(status);

CREATE TABLE IF NOT EXISTS atlas_analysis_jobs (
  id TEXT PRIMARY KEY,
  entity_id TEXT NOT NULL,
  modality TEXT NOT NULL,
  model TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued',
  priority INTEGER NOT NULL DEFAULT 0,
  attempts INTEGER NOT NULL DEFAULT 0,
  error TEXT,
  source TEXT,
  metadata_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  started_at TEXT,
  completed_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_atlas_analysis_jobs_status ON atlas_analysis_jobs(status);
CREATE INDEX IF NOT EXISTS idx_atlas_analysis_jobs_entity ON atlas_analysis_jobs(entity_id);
CREATE INDEX IF NOT EXISTS idx_atlas_analysis_jobs_model ON atlas_analysis_jobs(model);

CREATE TABLE IF NOT EXISTS atlas_events (
  id TEXT PRIMARY KEY,
  event_type TEXT NOT NULL,
  entity_id TEXT,
  source TEXT,
  payload_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_atlas_events_entity ON atlas_events(entity_id);
CREATE INDEX IF NOT EXISTS idx_atlas_events_type ON atlas_events(event_type);
CREATE INDEX IF NOT EXISTS idx_atlas_events_created ON atlas_events(created_at);

CREATE TABLE IF NOT EXISTS atlas_meta (
  key TEXT PRIMARY KEY,
  value TEXT
);
`;

const nowIso = () => new Date().toISOString();

const stableHash = (value: string) =>
  crypto.createHash('sha1').update(value).digest('base64url').slice(0, 24);

export const makeAtlasEntityId = (kind: string, external: string) =>
  `atlas-${kind}-${stableHash(`${kind}:${external}`)}`;

const safeJson = (value: unknown, fallback: string) => {
  try {
    return JSON.stringify(value ?? JSON.parse(fallback));
  } catch {
    return fallback;
  }
};

const parseJson = (value: string | null | undefined, fallback: unknown) => {
  if (!value) return fallback;
  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
};

const normalizePath = (value?: string) => {
  if (!value) return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  if (/^file:/i.test(trimmed)) {
    try {
      return path.resolve(fileURLToPath(new URL(trimmed)));
    } catch {
      const withoutScheme = trimmed.replace(/^file:(\/\/)?/i, '');
      return path.resolve(decodeURIComponent(withoutScheme));
    }
  }
  return path.resolve(trimmed);
};

const inferMimeType = (filePath: string) => {
  const ext = path.extname(filePath).toLowerCase();
  if (['.png'].includes(ext)) return 'image/png';
  if (['.jpg', '.jpeg'].includes(ext)) return 'image/jpeg';
  if (['.gif'].includes(ext)) return 'image/gif';
  if (['.webp'].includes(ext)) return 'image/webp';
  if (['.svg'].includes(ext)) return 'image/svg+xml';
  if (['.mp4', '.m4v'].includes(ext)) return 'video/mp4';
  if (['.mov'].includes(ext)) return 'video/quicktime';
  if (['.webm'].includes(ext)) return 'video/webm';
  if (['.mp3'].includes(ext)) return 'audio/mpeg';
  if (['.wav'].includes(ext)) return 'audio/wav';
  if (['.md', '.markdown'].includes(ext)) return 'text/markdown';
  if (['.txt', '.log'].includes(ext)) return 'text/plain';
  if (['.json'].includes(ext)) return 'application/json';
  if (['.pdf'].includes(ext)) return 'application/pdf';
  if (['.html', '.htm'].includes(ext)) return 'text/html';
  return 'application/octet-stream';
};

const inferKindFromFile = (filePath: string, rootHint = ''): { kind: AtlasEntityKind; subtype: string } => {
  const mimeType = inferMimeType(filePath);
  const lowerPath = filePath.toLowerCase();
  const hint = rootHint.toLowerCase();
  if (mimeType.startsWith('image/')) return { kind: 'asset', subtype: 'image' };
  if (mimeType.startsWith('video/')) return { kind: 'asset', subtype: 'video' };
  if (mimeType.startsWith('audio/')) return { kind: 'asset', subtype: 'audio' };
  if (hint.includes('hapa_worldbuilding_wiki') || lowerPath.includes('/hapa_worldbuilding_wiki/')) {
    return { kind: 'wiki', subtype: path.extname(filePath).slice(1).toLowerCase() || 'file' };
  }
  if (lowerPath.includes('/docs/') || lowerPath.endsWith('.md') || lowerPath.endsWith('.pdf')) {
    return { kind: 'document', subtype: path.extname(filePath).slice(1).toLowerCase() || 'file' };
  }
  if (lowerPath.includes('/dist/') || lowerPath.includes('/artifacts/')) {
    return { kind: 'artifact', subtype: path.extname(filePath).slice(1).toLowerCase() || 'file' };
  }
  return { kind: 'file', subtype: path.extname(filePath).slice(1).toLowerCase() || 'file' };
};

const isTextLike = (mimeType: string) =>
  mimeType.startsWith('text/') || mimeType === 'application/json' || mimeType === 'application/xml';

const sha256File = async (filePath: string): Promise<string> =>
  new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = fs.createReadStream(filePath);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('error', reject);
    stream.on('end', () => resolve(hash.digest('hex')));
  });

const walkFiles = async function* (root: string, maxFiles: number): AsyncGenerator<string> {
  const stack = [root];
  let yielded = 0;
  const ignoredDirs = new Set([
    '.git',
    'node_modules',
    '.venv',
    'dist',
    'dist-electron',
    'dist-renderer',
    '.next',
    'coverage',
  ]);

  while (stack.length > 0 && yielded < maxFiles) {
    const current = stack.pop();
    if (!current) continue;
    let entries: fs.Dirent[];
    try {
      entries = await fs.promises.readdir(current, { withFileTypes: true });
    } catch {
      continue;
    }

    for (const entry of entries) {
      const next = path.join(current, entry.name);
      if (entry.isDirectory()) {
        if (!ignoredDirs.has(entry.name)) stack.push(next);
      } else if (entry.isFile()) {
        yielded += 1;
        yield next;
        if (yielded >= maxFiles) break;
      }
    }
  }
};

export class AtlasStore {
  private db: DatabaseType | null = null;
  private ready = false;
  private readonly dbPath: string;

  constructor(dbPath: string) {
    this.dbPath = dbPath;
  }

  async initialize(): Promise<void> {
    fs.mkdirSync(path.dirname(this.dbPath), { recursive: true });
    this.db = new Database(this.dbPath);
    this.db.pragma('journal_mode = WAL');
    this.db.pragma('synchronous = NORMAL');
    this.db.pragma('temp_store = MEMORY');
    this.db.exec(SCHEMA_SQL);
    this.db.prepare(`INSERT OR REPLACE INTO atlas_meta (key, value) VALUES ('schema_version', ?)`).run(String(ATLAS_SCHEMA_VERSION));
    this.ready = true;
  }

  close(): void {
    this.db?.close();
    this.db = null;
    this.ready = false;
  }

  isReady(): boolean {
    return this.ready && this.db !== null;
  }

  getDbPath(): string {
    return this.dbPath;
  }

  getMetaValue(key: string): string | null {
    if (!this.db) throw new Error('Atlas store is not initialized');
    const row = this.db.prepare(`SELECT value FROM atlas_meta WHERE key = ?`).get(key) as any;
    return typeof row?.value === 'string' ? row.value : null;
  }

  setMetaValue(key: string, value: string): void {
    if (!this.db) throw new Error('Atlas store is not initialized');
    this.db.prepare(`INSERT OR REPLACE INTO atlas_meta (key, value) VALUES (?, ?)`).run(key, value);
  }

  runInTransaction<T>(fn: () => T): T {
    if (!this.db) throw new Error('Atlas store is not initialized');
    return this.db.transaction(fn)();
  }

  upsertEntity(input: AtlasEntityInput): any {
    if (!this.db) throw new Error('Atlas store is not initialized');
    const pathValue = normalizePath(input.path);
    const external = input.uri || pathValue || input.id || input.name || `${input.kind}:${nowIso()}`;
    const id = input.id || makeAtlasEntityId(input.kind, external);
    const createdAt = input.createdAt || nowIso();
    const updatedAt = input.updatedAt || createdAt;
    const lastSeenAt = input.lastSeenAt || updatedAt;
    const metadataJson = safeJson(input.metadata || {}, '{}');
    const documentJson = safeJson(input.document || {}, '{}');

    this.db.prepare(`
      INSERT INTO atlas_entities (
        id, kind, subtype, name, uri, source, path, mime_type, size_bytes, sha256,
        content_text, status, metadata_json, document_json, created_at, updated_at, last_seen_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        kind = excluded.kind,
        subtype = COALESCE(excluded.subtype, atlas_entities.subtype),
        name = COALESCE(excluded.name, atlas_entities.name),
        uri = COALESCE(excluded.uri, atlas_entities.uri),
        source = COALESCE(excluded.source, atlas_entities.source),
        path = COALESCE(excluded.path, atlas_entities.path),
        mime_type = COALESCE(excluded.mime_type, atlas_entities.mime_type),
        size_bytes = COALESCE(excluded.size_bytes, atlas_entities.size_bytes),
        sha256 = COALESCE(excluded.sha256, atlas_entities.sha256),
        content_text = COALESCE(excluded.content_text, atlas_entities.content_text),
        status = excluded.status,
        metadata_json = excluded.metadata_json,
        document_json = excluded.document_json,
        updated_at = excluded.updated_at,
        last_seen_at = excluded.last_seen_at
    `).run(
      id,
      input.kind,
      input.subtype || null,
      input.name || null,
      input.uri || null,
      input.source || null,
      pathValue || null,
      input.mimeType || null,
      typeof input.sizeBytes === 'number' ? input.sizeBytes : null,
      input.sha256 || null,
      input.contentText || null,
      input.status || 'active',
      metadataJson,
      documentJson,
      createdAt,
      updatedAt,
      lastSeenAt,
    );

    this.refreshFts(id);
    this.recordEvent('ENTITY_UPSERTED', id, { kind: input.kind, source: input.source });
    return this.getEntity(id);
  }

  getEntity(id: string): any | null {
    if (!this.db) throw new Error('Atlas store is not initialized');
    const row = this.db.prepare(`SELECT * FROM atlas_entities WHERE id = ?`).get(id) as any;
    if (!row) return null;
    return this.mapEntity(row);
  }

  linkEntities(params: {
    fromId: string;
    toId: string;
    relationType: string;
    source?: string;
    confidence?: number;
    metadata?: Record<string, unknown>;
  }): any {
    if (!this.db) throw new Error('Atlas store is not initialized');
    const id = makeAtlasEntityId(
      'rel',
      `${params.fromId}:${params.relationType}:${params.toId}:${params.source || 'atlas'}`,
    );
    const now = nowIso();
    this.db.prepare(`
      INSERT INTO atlas_relationships (
        id, from_id, to_id, relation_type, confidence, source, metadata_json, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(from_id, to_id, relation_type, source) DO UPDATE SET
        confidence = COALESCE(excluded.confidence, atlas_relationships.confidence),
        metadata_json = excluded.metadata_json,
        updated_at = excluded.updated_at
    `).run(
      id,
      params.fromId,
      params.toId,
      params.relationType,
      typeof params.confidence === 'number' ? params.confidence : null,
      params.source || 'atlas',
      safeJson(params.metadata || {}, '{}'),
      now,
      now,
    );
    this.recordEvent('RELATIONSHIP_UPSERTED', params.fromId, params);
    return this.db.prepare(`SELECT * FROM atlas_relationships WHERE id = ?`).get(id);
  }

  upsertCardFromIndex(record: any, seq?: number): any | null {
    const cardId = String(record?.cardId || record?.id || record?.coreName || '').trim();
    if (!cardId) return null;
    if (record?.deleted === true || record?.isDeleted === true || record?.status === 'deleted') {
      this.markEntityDeleted(makeAtlasEntityId('card', cardId), record.deletedAt);
      return null;
    }

    const cardRecord = record?.cardRecord && typeof record.cardRecord === 'object' ? record.cardRecord : {};
    const metadata = {
      cardId,
      coreName: record?.coreName,
      coreKey: record?.coreKey,
      provider: record?.provider,
      model: record?.model,
      mediaKind: record?.mediaKind || cardRecord?.mediaKind,
      parentCardId: record?.parentCardId || cardRecord?.parentCardId,
      memberOfSets: record?.memberOfSets,
      containedCards: record?.containedCards,
      sourceRoot: record?.sourceRoot || cardRecord?.avatarData?.sourceRoot,
      sourceFolder: record?.sourceFolder || cardRecord?.avatarData?.sourceFolder,
      avatarId: record?.avatarId || cardRecord?.avatarData?.avatarId,
      syncVersion: record?.syncVersion,
      seq,
    };
    const entity = this.upsertEntity({
      id: makeAtlasEntityId('card', cardId),
      kind: 'card',
      subtype: String(record?.cardType || cardRecord?.cardType || cardRecord?.type || 'standard'),
      name: String(record?.name || cardRecord?.name || cardRecord?.title || cardId),
      uri: `hapa://card/${cardId}`,
      source: String(record?.source || record?.provider || 'card-library'),
      contentText: [
        record?.name,
        cardRecord?.name,
        cardRecord?.title,
        cardRecord?.message?.content,
        cardRecord?.text,
        cardRecord?.lore,
        cardRecord?.avatarData?.roles,
        cardRecord?.avatarData?.affiliations,
        cardRecord?.avatarData?.specialties,
        cardRecord?.avatarData?.callsigns,
        cardRecord?.tags,
      ].flat().filter(Boolean).join('\n'),
      metadata,
      document: record,
      createdAt: String(record?.createdAt || cardRecord?.createdAt || nowIso()),
      updatedAt: String(record?.updatedAt || cardRecord?.updatedAt || nowIso()),
    });

    const parentId = String(record?.parentCardId || cardRecord?.parentCardId || '').trim();
    if (parentId) {
      this.upsertEntity({
        id: makeAtlasEntityId('card', parentId),
        kind: 'card',
        subtype: 'unknown',
        name: parentId,
        uri: `hapa://card/${parentId}`,
        source: 'card-reference',
      });
      this.linkEntities({
        fromId: makeAtlasEntityId('card', parentId),
        toId: entity.id,
        relationType: 'PARENT_OF',
        source: 'card-library',
      });
    }

    this.linkMediaPath(entity.id, record?.thumbnail || cardRecord?.thumbnail, 'HAS_THUMBNAIL', 'card-library');
    this.linkMediaPath(entity.id, record?.mediaLocalPath || cardRecord?.mediaLocalPath, 'HAS_ASSET', 'card-library');
    this.linkMediaPath(entity.id, cardRecord?.image?.localPath || cardRecord?.image?.imagePath, 'HAS_ASSET', 'card-record');
    this.linkMediaPath(entity.id, cardRecord?.video?.localPath || cardRecord?.video?.videoPath, 'HAS_ASSET', 'card-record');
    this.linkMediaPath(entity.id, cardRecord?.audio?.localPath, 'HAS_ASSET', 'card-record');
    const avatarAssets = Array.isArray(cardRecord?.assets) ? cardRecord.assets : [];
    for (const assetRecord of avatarAssets) {
      const assetPath = typeof assetRecord === 'string' ? assetRecord : assetRecord?.path;
      this.linkMediaPath(entity.id, assetPath, 'HAS_ASSET', 'avatar-dashboard');
    }

    const avatarData = cardRecord?.avatarData && typeof cardRecord.avatarData === 'object' ? cardRecord.avatarData : null;
    if (avatarData) {
      const avatarContext: Record<string, unknown> = {
        avatarId: avatarData.avatarId || record?.avatarId,
        sourceRoot: avatarData.sourceRoot || record?.sourceRoot,
        sourceFolder: avatarData.sourceFolder || record?.sourceFolder,
        relatedNames: avatarData.relatedNames,
        roles: avatarData.roles,
        affiliations: avatarData.affiliations,
        specialties: avatarData.specialties,
        callsigns: avatarData.callsigns,
        visualExtraction: avatarData.visualExtraction,
        cardProfile: avatarData.cardProfile,
        ocrRecords: cardRecord?.ocrRecords,
        provenance: cardRecord?.provenance,
      };
      for (const [key, value] of Object.entries(avatarContext)) {
        if (value === undefined || value === null) continue;
        if (Array.isArray(value) && value.length === 0) continue;
        this.appendContextAttributeIfChanged({
          entityId: entity.id,
          contextId: 'avatar-dashboard',
          namespace: 'hapa.avatar',
          key,
          value,
          source: 'avatar-dashboard-sync',
        });
      }
    }

    const skills = Array.isArray(cardRecord?.skills) ? cardRecord.skills : Array.isArray(record?.skills) ? record.skills : null;
    if (skills) {
      this.appendContextAttributeIfChanged({
        entityId: entity.id,
        contextId: 'canonical-card',
        namespace: 'hapa.card',
        key: 'skills',
        value: skills,
        source: 'card-library',
      });
    }
    const stats = cardRecord?.stats || record?.stats;
    if (stats && typeof stats === 'object') {
      for (const [key, value] of Object.entries(stats)) {
        this.appendContextAttributeIfChanged({
          entityId: entity.id,
          contextId: 'canonical-card',
          namespace: 'hapa.card',
          key,
          value,
          source: 'card-library',
        });
      }
    }

    return entity;
  }

  markEntityDeleted(id: string, deletedAt = nowIso()): void {
    if (!this.db) throw new Error('Atlas store is not initialized');
    this.db.prepare(`UPDATE atlas_entities SET status = 'deleted', updated_at = ?, last_seen_at = ? WHERE id = ?`)
      .run(deletedAt, deletedAt, id);
    this.recordEvent('ENTITY_DELETED', id, { deletedAt });
  }

  replaceOverwindCardProjection(records: any[], watermark: number): { indexed: number; watermark: number } {
    if (!this.db) throw new Error('Atlas store is not initialized');
    return this.runInTransaction(() => {
      const stale = this.db!.prepare(`SELECT id FROM atlas_entities WHERE source = 'overwind-card-plane' AND status != 'deleted'`).all() as any[];
      for (const row of stale) this.markEntityDeleted(String(row.id));
      let indexed = 0;
      for (const record of records) {
        if (this.upsertOverwindCard(record)) indexed += 1;
      }
      this.setMetaValue('overwind_card_cursor', String(watermark));
      this.setMetaValue('overwind_card_truth_state', 'overwind-acknowledged');
      this.setMetaValue('overwind_card_synced_at', nowIso());
      return { indexed, watermark };
    });
  }

  beginOverwindCardProjectionRebuild(): void {
    if (!this.db) throw new Error('Atlas store is not initialized');
    this.db.prepare(`UPDATE atlas_entities SET status='deleted', updated_at=?, last_seen_at=? WHERE source='overwind-card-plane' AND status!='deleted'`).run(nowIso(), nowIso());
    this.setMetaValue('overwind_card_truth_state', 'rebuilding');
  }

  appendOverwindCardProjectionBatch(records: any[]): number {
    return this.runInTransaction(() => {
      let indexed = 0;
      for (const record of records) if (this.upsertOverwindCard(record)) indexed += 1;
      return indexed;
    });
  }

  finishOverwindCardProjectionRebuild(watermark: number): void {
    this.setMetaValue('overwind_card_cursor', String(watermark));
    this.setMetaValue('overwind_card_truth_state', 'overwind-acknowledged');
    this.setMetaValue('overwind_card_synced_at', nowIso());
  }

  recoverInterruptedOverwindCardProjectionRebuild(): { recovered: boolean; discarded: number } {
    if (!this.db) throw new Error('Atlas store is not initialized');
    if (this.getMetaValue('overwind_card_truth_state') !== 'rebuilding') {
      return { recovered: false, discarded: 0 };
    }
    return this.runInTransaction(() => {
      const result = this.db!.prepare(`UPDATE atlas_entities SET status='deleted', updated_at=?, last_seen_at=? WHERE source='overwind-card-plane' AND status!='deleted'`).run(nowIso(), nowIso());
      this.setMetaValue('overwind_card_cursor', '0');
      this.setMetaValue('overwind_card_truth_state', 'local-stale');
      this.setMetaValue('overwind_card_synced_at', '');
      return { recovered: true, discarded: Number(result.changes || 0) };
    });
  }

  upsertOverwindCard(record: any): any | null {
    const cardId = String(record?.card_id || record?.cardId || record?.card?.card_id || '').trim();
    if (!cardId) return null;
    const card = record?.card && typeof record.card === 'object' ? record.card : record;
    const revision = Number(record?.revision || card?.revision?.number || 0);
    const state = String(record?.state || record?.status || 'active');
    if (state === 'tombstoned') {
      this.markEntityDeleted(makeAtlasEntityId('card', cardId), String(record?.updated_at || nowIso()));
      return null;
    }
    const compactDocument = {
      schema: card?.schema, card_id: cardId, identity: card?.identity, card_type: card?.card_type,
      title: card?.title, summary: card?.summary, owner: card?.owner, actor: card?.actor,
      truth: card?.truth, visibility: card?.visibility, revision: card?.revision,
      provenance: card?.provenance, timestamps: card?.timestamps,
      tags: card?.tags || card?.content?.authoritative?.tags || [],
      hydration: { source: 'overwind', requiredForAuthoritativeContent: true },
    };
    return this.upsertEntity({
      id: makeAtlasEntityId('card', cardId), kind: 'card', subtype: String(card?.card_type || record?.card_type || 'unknown'),
      name: String(card?.title || record?.title || cardId), uri: `hapa://card/${cardId}`, source: 'overwind-card-plane', status: 'active',
      contentText: [card?.title, card?.summary, compactDocument.tags].flat().filter(Boolean).map((value) => typeof value === 'string' ? value : safeJson(value, '')).join('\n'),
      metadata: { cardId, originNode: record?.origin_node || card?.identity?.origin_node, revision, eventId: record?.event_id, eventDigest: record?.event_digest, watermark: record?.watermark, truthState: 'overwind-acknowledged' },
      document: compactDocument, createdAt: String(card?.timestamps?.origin_created_at || record?.updated_at || nowIso()), updatedAt: String(card?.timestamps?.origin_updated_at || record?.updated_at || nowIso()), lastSeenAt: nowIso(),
    });
  }

  applyOverwindCardDelta(item: any): void {
    const event = item?.event || {};
    const cardId = String(item?.card_id || event?.card_id || '');
    const eventType = String(item?.event_type || event?.event_type || '');
    if (eventType === 'card.tombstoned') this.markEntityDeleted(makeAtlasEntityId('card', cardId), event?.occurred_at || nowIso());
    else if (eventType === 'card.created' || eventType === 'card.revised') this.upsertOverwindCard({ ...event?.payload?.card, card_id: cardId, card: event?.payload?.card, revision: event?.revision?.resulting, event_id: event?.event_id, event_digest: event?.digests?.event, watermark: item?.cursor, origin_node: event?.origin?.node });
    else if (eventType === 'card.restored') {
      const current = this.getEntity(makeAtlasEntityId('card', cardId));
      if (current) this.upsertEntity({ ...current, id: current.id, kind: 'card', source: 'overwind-card-plane', status: 'active', metadata: { ...(current.metadata || {}), revision: event?.revision?.resulting, eventId: event?.event_id, watermark: item?.cursor, truthState: 'overwind-acknowledged' }, document: current.document || {} });
    }
    this.setMetaValue('overwind_card_cursor', String(Number(item?.cursor) || 0));
    this.setMetaValue('overwind_card_truth_state', 'overwind-acknowledged');
    this.setMetaValue('overwind_card_synced_at', nowIso());
  }

  getOverwindCardProjectionStatus(): any {
    if (!this.db) throw new Error('Atlas store is not initialized');
    const count = Number((this.db.prepare(`SELECT count(*) count FROM atlas_entities WHERE source='overwind-card-plane' AND status!='deleted'`).get() as any)?.count || 0);
    return { count, cursor: Number(this.getMetaValue('overwind_card_cursor') || 0), truthState: this.getMetaValue('overwind_card_truth_state') || 'local-stale', syncedAt: this.getMetaValue('overwind_card_synced_at'), source: 'overwind-card-plane' };
  }

  appendContextAttribute(input: AtlasContextAttributeInput): any {
    if (!this.db) throw new Error('Atlas store is not initialized');
    const now = nowIso();
    const namespace = input.namespace || 'default';
    const valueType = Array.isArray(input.value) ? 'array' : input.value === null ? 'null' : typeof input.value;
    const id = makeAtlasEntityId(
      'ctx',
      `${input.entityId}:${input.contextId}:${namespace}:${input.key}:${now}:${stableHash(safeJson(input.value, 'null'))}`,
    );

    if (input.supersedesId) {
      this.db.prepare(`UPDATE atlas_context_attributes SET superseded_by = ?, superseded_at = ? WHERE id = ?`)
        .run(id, now, input.supersedesId);
    }

    this.db.prepare(`
      INSERT INTO atlas_context_attributes (
        id, entity_id, context_id, namespace, attr_key, value_type, value_json,
        source, confidence, note, supersedes_id, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      input.entityId,
      input.contextId,
      namespace,
      input.key,
      valueType,
      safeJson(input.value, 'null'),
      input.source || 'atlas',
      typeof input.confidence === 'number' ? input.confidence : null,
      input.note || null,
      input.supersedesId || null,
      now,
    );

    this.recordEvent('CONTEXT_ATTRIBUTE_APPENDED', input.entityId, { ...input, id });
    return this.getContextAttribute(id);
  }

  appendContextAttributeIfChanged(input: AtlasContextAttributeInput): any {
    if (!this.db) throw new Error('Atlas store is not initialized');
    const namespace = input.namespace || 'default';
    const row = this.db.prepare(`
      SELECT *
      FROM atlas_context_attributes
      WHERE entity_id = ?
        AND context_id = ?
        AND namespace = ?
        AND attr_key = ?
        AND superseded_at IS NULL
      ORDER BY created_at DESC
      LIMIT 1
    `).get(input.entityId, input.contextId, namespace, input.key) as any;
    if (row) {
      const existingJson = safeJson(parseJson(row.value_json, null), 'null');
      const nextJson = safeJson(input.value, 'null');
      if (existingJson === nextJson) return this.mapContextAttribute(row);
      return this.appendContextAttribute({ ...input, supersedesId: row.id });
    }
    return this.appendContextAttribute(input);
  }

  getContextAttribute(id: string): any | null {
    if (!this.db) throw new Error('Atlas store is not initialized');
    const row = this.db.prepare(`SELECT * FROM atlas_context_attributes WHERE id = ?`).get(id) as any;
    return row ? this.mapContextAttribute(row) : null;
  }

  getContextAttributes(params: { entityId: string; contextId?: string; activeOnly?: boolean }): any[] {
    if (!this.db) throw new Error('Atlas store is not initialized');
    let sql = `SELECT * FROM atlas_context_attributes WHERE entity_id = ?`;
    const args: unknown[] = [params.entityId];
    if (params.contextId) {
      sql += ` AND context_id = ?`;
      args.push(params.contextId);
    }
    if (params.activeOnly !== false) sql += ` AND superseded_at IS NULL`;
    sql += ` ORDER BY created_at DESC LIMIT 500`;
    return (this.db.prepare(sql).all(...args) as any[]).map((row) => this.mapContextAttribute(row));
  }

  compactCanonicalContextAttributes(limit = 5000): { compacted: number; groups: number } {
    if (!this.db) throw new Error('Atlas store is not initialized');
    const groups = this.db.prepare(`
      SELECT entity_id, context_id, namespace, attr_key, value_json, COUNT(*) as count
      FROM atlas_context_attributes
      WHERE context_id = 'canonical-card'
        AND namespace = 'hapa.card'
        AND superseded_at IS NULL
      GROUP BY entity_id, context_id, namespace, attr_key, value_json
      HAVING count > 1
      LIMIT ?
    `).all(Math.max(1, Math.min(Number(limit) || 5000, 50000))) as any[];
    const now = nowIso();
    let compacted = 0;
    for (const group of groups) {
      const rows = this.db.prepare(`
        SELECT id
        FROM atlas_context_attributes
        WHERE entity_id = ?
          AND context_id = ?
          AND namespace = ?
          AND attr_key = ?
          AND value_json = ?
          AND superseded_at IS NULL
        ORDER BY created_at DESC
      `).all(group.entity_id, group.context_id, group.namespace, group.attr_key, group.value_json) as any[];
      const keep = rows[0]?.id;
      for (const row of rows.slice(1)) {
        this.db.prepare(`
          UPDATE atlas_context_attributes
          SET superseded_by = ?,
              superseded_at = ?
          WHERE id = ?
        `).run(keep, now, row.id);
        compacted += 1;
      }
    }
    if (compacted > 0) this.recordEvent('CONTEXT_ATTRIBUTES_COMPACTED', undefined, { compacted, groups: groups.length });
    return { compacted, groups: groups.length };
  }

  upsertAssetAnalysis(input: AtlasAssetAnalysisInput): any {
    if (!this.db) throw new Error('Atlas store is not initialized');
    const id = makeAtlasEntityId('analysis', `${input.entityId}:${input.model}:${input.modality}`);
    const now = nowIso();
    this.db.prepare(`
      INSERT INTO atlas_asset_analysis (
        id, entity_id, modality, model, status, description, labels_json, metadata_json, source, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        status = excluded.status,
        description = COALESCE(excluded.description, atlas_asset_analysis.description),
        labels_json = excluded.labels_json,
        metadata_json = excluded.metadata_json,
        source = COALESCE(excluded.source, atlas_asset_analysis.source),
        updated_at = excluded.updated_at
    `).run(
      id,
      input.entityId,
      input.modality,
      input.model,
      input.status || 'complete',
      input.description || null,
      safeJson(input.labels || [], '[]'),
      safeJson(input.metadata || {}, '{}'),
      input.source || 'vision-model',
      now,
      now,
    );
    this.recordEvent('ASSET_ANALYSIS_UPSERTED', input.entityId, input);
    this.refreshFts(input.entityId);
    return this.getAssetAnalysisById(id);
  }

  getAssetAnalysisById(id: string): any | null {
    if (!this.db) throw new Error('Atlas store is not initialized');
    const row = this.db.prepare(`SELECT * FROM atlas_asset_analysis WHERE id = ?`).get(id) as any;
    return row ? this.mapAssetAnalysis(row) : null;
  }

  getAssetAnalyses(params: { entityId?: string; limit?: number } = {}): any[] {
    if (!this.db) throw new Error('Atlas store is not initialized');
    const safeLimit = Math.max(1, Math.min(Number(params.limit) || 50, 500));
    const args: unknown[] = [];
    let where = '';
    if (params.entityId) {
      where = 'WHERE entity_id = ?';
      args.push(params.entityId);
    }
    const rows = this.db.prepare(`
      SELECT *
      FROM atlas_asset_analysis
      ${where}
      ORDER BY updated_at DESC
      LIMIT ?
    `).all(...args, safeLimit) as any[];
    return rows.map((row) => this.mapAssetAnalysis(row));
  }

  queueAssetAnalysisJobs(options: AtlasAnalysisQueueOptions = {}): { queued: number; skipped: number; jobs: any[] } {
    if (!this.db) throw new Error('Atlas store is not initialized');
    const model = options.model || 'hapa-local-media-inspector-v1';
    const limit = Math.max(1, Math.min(Number(options.limit) || 25, 1000));
    const force = Boolean(options.force);
    const args: unknown[] = [model];
    const where = [
      `e.status = 'active'`,
      `e.kind = 'asset'`,
      `e.path IS NOT NULL`,
      `e.path != ''`,
    ];

    if (!force) {
      where.push(`
        NOT EXISTS (
          SELECT 1
          FROM atlas_asset_analysis a
          WHERE a.entity_id = e.id
            AND a.model = ?
            AND a.status = 'complete'
        )
      `);
    } else {
      args.pop();
    }

    if (options.modalities?.length) {
      const placeholders = options.modalities.map(() => '?').join(', ');
      where.push(`COALESCE(e.subtype, '') IN (${placeholders})`);
      args.push(...options.modalities);
    }

    if (options.entityIds?.length) {
      const ids = options.entityIds.map(String).filter(Boolean).slice(0, 500);
      if (ids.length) {
        const placeholders = ids.map(() => '?').join(', ');
        where.push(`e.id IN (${placeholders})`);
        args.push(...ids);
      }
    }

    const rows = this.db.prepare(`
      SELECT e.*
      FROM atlas_entities e
      WHERE ${where.join(' AND ')}
      ORDER BY e.updated_at DESC
      LIMIT ?
    `).all(...args, limit) as any[];

    let queued = 0;
    let skipped = 0;
    const jobs: any[] = [];
    const now = nowIso();
    const priority = Number.isFinite(options.priority) ? Number(options.priority) : 0;

    for (const row of rows) {
      const entity = this.mapEntity(row);
      const modality = this.normalizeAnalysisModality(entity.subtype || entity.mimeType || 'asset');
      const id = makeAtlasEntityId('analysis-job', `${entity.id}:${model}:${modality}`);
      const existing = this.db.prepare(`SELECT * FROM atlas_analysis_jobs WHERE id = ?`).get(id) as any;
      if (existing?.status === 'succeeded' && !force) {
        skipped += 1;
        continue;
      }

      this.db.prepare(`
        INSERT INTO atlas_analysis_jobs (
          id, entity_id, modality, model, status, priority, attempts, error, source,
          metadata_json, created_at, updated_at, started_at, completed_at
        ) VALUES (?, ?, ?, ?, 'queued', ?, COALESCE(?, 0), NULL, ?, ?, ?, ?, NULL, NULL)
        ON CONFLICT(id) DO UPDATE SET
          status = 'queued',
          priority = excluded.priority,
          error = NULL,
          source = excluded.source,
          metadata_json = excluded.metadata_json,
          updated_at = excluded.updated_at,
          started_at = NULL,
          completed_at = NULL
      `).run(
        id,
        entity.id,
        modality,
        model,
        priority,
        existing?.attempts || 0,
        options.source || 'atlas-analysis',
        safeJson({ force, queuedFrom: options.source || 'atlas' }, '{}'),
        existing?.created_at || now,
        now,
      );
      queued += 1;
      const job = this.getAnalysisJob(id);
      if (job) jobs.push(job);
    }

    this.recordEvent('ANALYSIS_JOBS_QUEUED', undefined, { queued, skipped, model, force });
    return { queued, skipped, jobs };
  }

  getAnalysisJob(id: string): any | null {
    if (!this.db) throw new Error('Atlas store is not initialized');
    const row = this.db.prepare(`SELECT * FROM atlas_analysis_jobs WHERE id = ?`).get(id) as any;
    return row ? this.mapAnalysisJob(row) : null;
  }

  getAnalysisJobs(params: { status?: string; entityId?: string; limit?: number } = {}): any[] {
    if (!this.db) throw new Error('Atlas store is not initialized');
    const args: unknown[] = [];
    const where: string[] = [];
    if (params.status) {
      where.push(`status = ?`);
      args.push(params.status);
    }
    if (params.entityId) {
      where.push(`entity_id = ?`);
      args.push(params.entityId);
    }
    const safeLimit = Math.max(1, Math.min(Number(params.limit) || 100, 500));
    const rows = this.db.prepare(`
      SELECT *
      FROM atlas_analysis_jobs
      ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
      ORDER BY priority DESC, updated_at DESC
      LIMIT ?
    `).all(...args, safeLimit) as any[];
    return rows.map((row) => this.mapAnalysisJob(row));
  }

  claimAnalysisJobs(options: { limit?: number; model?: string; entityIds?: string[] } = {}): any[] {
    if (!this.db) throw new Error('Atlas store is not initialized');
    const limit = Math.max(1, Math.min(Number(options.limit) || 5, 50));
    const args: unknown[] = [];
    const where = [`status = 'queued'`];
    if (options.model) {
      where.push(`model = ?`);
      args.push(options.model);
    }
    if (options.entityIds?.length) {
      const ids = options.entityIds.map(String).filter(Boolean).slice(0, 500);
      if (ids.length) {
        where.push(`entity_id IN (${ids.map(() => '?').join(', ')})`);
        args.push(...ids);
      }
    }
    const rows = this.db.prepare(`
      SELECT *
      FROM atlas_analysis_jobs
      WHERE ${where.join(' AND ')}
      ORDER BY priority DESC, created_at ASC
      LIMIT ?
    `).all(...args, limit) as any[];
    const now = nowIso();
    const jobs: any[] = [];
    for (const row of rows) {
      this.db.prepare(`
        UPDATE atlas_analysis_jobs
        SET status = 'running',
            attempts = attempts + 1,
            started_at = ?,
            updated_at = ?,
            error = NULL
        WHERE id = ? AND status = 'queued'
      `).run(now, now, row.id);
      const job = this.getAnalysisJob(row.id);
      if (job) jobs.push(job);
    }
    return jobs;
  }

  completeAnalysisJob(jobId: string, result: { ok: boolean; error?: string }): any | null {
    if (!this.db) throw new Error('Atlas store is not initialized');
    const now = nowIso();
    this.db.prepare(`
      UPDATE atlas_analysis_jobs
      SET status = ?,
          error = ?,
          updated_at = ?,
          completed_at = ?
      WHERE id = ?
    `).run(result.ok ? 'succeeded' : 'failed', result.ok ? null : result.error || 'analysis_failed', now, now, jobId);
    const job = this.getAnalysisJob(jobId);
    this.recordEvent('ANALYSIS_JOB_COMPLETED', job?.entityId, { jobId, ...result });
    return job;
  }

  getAnalysisQueueStats(): any {
    if (!this.db) throw new Error('Atlas store is not initialized');
    const byStatus = this.db.prepare(`
      SELECT status, COUNT(*) as count
      FROM atlas_analysis_jobs
      GROUP BY status
      ORDER BY count DESC
    `).all() as any[];
    const pendingAssets = (this.db.prepare(`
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
    `).get() as any)?.count || 0;
    return {
      byStatus,
      pendingAssets,
      updatedAt: nowIso(),
    };
  }

  search(query: AtlasSearchQuery): { items: any[]; total: number; limit: number; offset: number } {
    if (!this.db) throw new Error('Atlas store is not initialized');
    const limit = Math.max(1, Math.min(Number(query.limit) || 50, 500));
    const offset = Math.max(0, Number(query.offset) || 0);
    const args: unknown[] = [];
    const where: string[] = [];
    let from = `atlas_entities e`;

    if (query.text && query.text.trim()) {
      const fts = query.text.trim().split(/\s+/).map((part) => `"${part.replace(/"/g, '')}"*`).join(' OR ');
      from = `atlas_entity_fts JOIN atlas_entities e ON e.id = atlas_entity_fts.id`;
      where.push(`atlas_entity_fts MATCH ?`);
      args.push(fts);
    }
    if (query.kind) {
      where.push(`e.kind = ?`);
      args.push(query.kind);
    }
    if (query.subtype) {
      where.push(`e.subtype = ?`);
      args.push(query.subtype);
    }
    if (query.source) {
      where.push(`e.source = ?`);
      args.push(query.source);
    }
    if (query.status) {
      where.push(`e.status = ?`);
      args.push(query.status);
    } else {
      where.push(`e.status != 'deleted'`);
    }
    if (query.pathPrefix) {
      where.push(`e.path LIKE ?`);
      args.push(`${path.resolve(query.pathPrefix)}%`);
    }

    const orderBy =
      query.sort === 'name_asc'
        ? `e.name COLLATE NOCASE ASC`
        : query.sort === 'size_desc'
          ? `COALESCE(e.size_bytes, 0) DESC`
          : query.sort === 'created_desc'
            ? `e.created_at DESC`
            : `e.updated_at DESC`;

    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const total = (this.db.prepare(`SELECT COUNT(*) as count FROM ${from} ${whereSql}`).get(...args) as any)?.count || 0;
    const rows = this.db.prepare(`
      SELECT e.* FROM ${from}
      ${whereSql}
      ORDER BY ${orderBy}
      LIMIT ? OFFSET ?
    `).all(...args, limit, offset) as any[];
    return { items: rows.map((row) => this.mapEntity(row)), total, limit, offset };
  }

  runReadOnlySql(sql: string, limit = 200): { rows: any[]; limit: number } {
    if (!this.db) throw new Error('Atlas store is not initialized');
    const trimmed = String(sql || '').trim();
    if (!/^(select|with)\b/i.test(trimmed)) {
      throw new Error('Only read-only SELECT/WITH queries are allowed.');
    }
    if (trimmed.includes(';')) {
      throw new Error('Only one SQL statement is allowed.');
    }
    const safeLimit = Math.max(1, Math.min(Number(limit) || 200, 1000));
    const wrapped = `SELECT * FROM (${trimmed}) LIMIT ${safeLimit}`;
    return { rows: this.db.prepare(wrapped).all() as any[], limit: safeLimit };
  }

  async scanFiles(options: AtlasScanOptions): Promise<{ scanned: number; indexed: number; skipped: number; roots: string[] }> {
    const maxFiles = Math.max(1, Math.min(options.maxFiles || 5000, 100000));
    const hashBytesLimit = Math.max(0, options.hashBytesLimit ?? 256 * 1024 * 1024);
    const textBytesLimit = Math.max(0, options.textBytesLimit ?? 1024 * 1024);
    let scanned = 0;
    let indexed = 0;
    let skipped = 0;
    const roots = options.roots.map((root) => path.resolve(root)).filter((root) => fs.existsSync(root));

    for (const root of roots) {
      for await (const filePath of walkFiles(root, maxFiles - scanned)) {
        scanned += 1;
        try {
          const st = await fs.promises.stat(filePath);
          const mimeType = inferMimeType(filePath);
          const inferred = inferKindFromFile(filePath, root);
          const sha256 = st.size <= hashBytesLimit ? await sha256File(filePath) : undefined;
          const contentText =
            isTextLike(mimeType) && st.size <= textBytesLimit
              ? await fs.promises.readFile(filePath, 'utf8').catch(() => '')
              : undefined;
          this.upsertEntity({
            kind: inferred.kind,
            subtype: inferred.subtype,
            name: path.basename(filePath),
            uri: `file://${filePath}`,
            source: 'atlas-heal-scan',
            path: filePath,
            mimeType,
            sizeBytes: st.size,
            sha256,
            contentText,
            metadata: {
              root,
              ext: path.extname(filePath).toLowerCase(),
              mtimeMs: st.mtimeMs,
            },
            document: {
              filePath,
              root,
            },
            createdAt: st.birthtime.toISOString(),
            updatedAt: st.mtime.toISOString(),
            lastSeenAt: nowIso(),
          });
          indexed += 1;
        } catch {
          skipped += 1;
        }
        if (scanned >= maxFiles) break;
      }
      if (scanned >= maxFiles) break;
    }

    this.recordEvent('HEAL_SCAN_COMPLETED', undefined, { scanned, indexed, skipped, roots });
    return { scanned, indexed, skipped, roots };
  }

  getOrphanAssets(limit = 100): any[] {
    if (!this.db) throw new Error('Atlas store is not initialized');
    const safeLimit = Math.max(1, Math.min(Number(limit) || 100, 1000));
    const rows = this.db.prepare(`
      SELECT e.*
      FROM atlas_entities e
      WHERE e.status != 'deleted'
        AND e.kind = 'asset'
        AND NOT EXISTS (
          SELECT 1 FROM atlas_relationships r
          WHERE r.to_id = e.id
            AND r.relation_type IN ('HAS_ASSET', 'HAS_THUMBNAIL', 'DERIVED_FROM', 'SOURCE_FILE')
        )
      ORDER BY e.updated_at DESC
      LIMIT ?
    `).all(safeLimit) as any[];
    return rows.map((row) => this.mapEntity(row));
  }

  getStats(): any {
    if (!this.db) throw new Error('Atlas store is not initialized');
    const one = (sql: string) => (this.db!.prepare(sql).get() as any)?.count || 0;
    const byKind = this.db.prepare(`
      SELECT kind, COUNT(*) as count
      FROM atlas_entities
      WHERE status != 'deleted'
      GROUP BY kind
      ORDER BY count DESC
    `).all() as any[];
    const fileSize = fs.existsSync(this.dbPath) ? fs.statSync(this.dbPath).size : 0;
    return {
      ok: true,
      dbPath: this.dbPath,
      dbSizeBytes: fileSize,
      schemaVersion: ATLAS_SCHEMA_VERSION,
      entityCount: one(`SELECT COUNT(*) as count FROM atlas_entities WHERE status != 'deleted'`),
      deletedEntityCount: one(`SELECT COUNT(*) as count FROM atlas_entities WHERE status = 'deleted'`),
      relationshipCount: one(`SELECT COUNT(*) as count FROM atlas_relationships`),
      contextAttributeCount: one(`SELECT COUNT(*) as count FROM atlas_context_attributes`),
      activeContextAttributeCount: one(`SELECT COUNT(*) as count FROM atlas_context_attributes WHERE superseded_at IS NULL`),
      assetAnalysisCount: one(`SELECT COUNT(*) as count FROM atlas_asset_analysis`),
      analysisJobCount: one(`SELECT COUNT(*) as count FROM atlas_analysis_jobs`),
      pendingAnalysisAssetCount: one(`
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
      orphanAssetCount: one(`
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
      byKind,
      updatedAt: nowIso(),
    };
  }

  private linkMediaPath(cardEntityId: string, rawPath: unknown, relationType: string, source: string): void {
    if (typeof rawPath !== 'string' || rawPath.trim().length === 0) return;
    const normalized = normalizePath(rawPath);
    if (!normalized) return;
    const inferred = inferKindFromFile(normalized);
    const asset = this.upsertEntity({
      kind: 'asset',
      subtype: inferred.subtype,
      name: path.basename(normalized),
      uri: `file://${normalized}`,
      source,
      path: normalized,
      mimeType: inferMimeType(normalized),
      status: fs.existsSync(normalized) ? 'active' : 'missing',
      metadata: { referencedBy: cardEntityId },
      document: { path: normalized },
    });
    this.linkEntities({
      fromId: cardEntityId,
      toId: asset.id,
      relationType,
      source,
    });
  }

  private refreshFts(id: string): void {
    if (!this.db) return;
    const row = this.db.prepare(`SELECT * FROM atlas_entities WHERE id = ?`).get(id) as any;
    if (!row) return;
    const analysisRows = this.db.prepare(`
      SELECT description, labels_json
      FROM atlas_asset_analysis
      WHERE entity_id = ?
        AND status = 'complete'
      ORDER BY updated_at DESC
      LIMIT 20
    `).all(id) as any[];
    const analysisText = analysisRows
      .map((analysis) => {
        const labels = parseJson(analysis.labels_json, []);
        return [
          analysis.description,
          Array.isArray(labels) ? labels.join(' ') : '',
        ].filter(Boolean).join(' ');
      })
      .filter(Boolean)
      .join('\n');
    this.db.prepare(`DELETE FROM atlas_entity_fts WHERE id = ?`).run(id);
    this.db.prepare(`
      INSERT INTO atlas_entity_fts (id, name, kind, subtype, path, content, metadata)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(
      row.id,
      row.name || '',
      row.kind || '',
      row.subtype || '',
      row.path || '',
      [row.content_text || '', analysisText].filter(Boolean).join('\n'),
      row.metadata_json || '',
    );
  }

  private normalizeAnalysisModality(value: string): string {
    const normalized = value.toLowerCase();
    if (normalized.includes('image')) return 'image';
    if (normalized.includes('video')) return 'video';
    if (normalized.includes('audio')) return 'audio';
    if (normalized.includes('markdown') || normalized.includes('text') || normalized === 'md') return 'document';
    return normalized || 'asset';
  }

  private recordEvent(eventType: string, entityId: string | undefined, payload: unknown): void {
    if (!this.db) return;
    const createdAt = nowIso();
    const id = `atlas-event-${crypto.randomUUID()}`;
    this.db.prepare(`
      INSERT OR IGNORE INTO atlas_events (id, event_type, entity_id, source, payload_json, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(id, eventType, entityId || null, 'atlas', safeJson(payload || {}, '{}'), createdAt);
  }

  private mapEntity(row: any): any {
    return {
      id: row.id,
      kind: row.kind,
      subtype: row.subtype || undefined,
      name: row.name || undefined,
      uri: row.uri || undefined,
      source: row.source || undefined,
      path: row.path || undefined,
      mimeType: row.mime_type || undefined,
      sizeBytes: row.size_bytes ?? undefined,
      sha256: row.sha256 || undefined,
      contentText: row.content_text || undefined,
      status: row.status,
      metadata: parseJson(row.metadata_json, {}),
      document: parseJson(row.document_json, {}),
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      lastSeenAt: row.last_seen_at,
    };
  }

  private mapContextAttribute(row: any): any {
    return {
      id: row.id,
      entityId: row.entity_id,
      contextId: row.context_id,
      namespace: row.namespace,
      key: row.attr_key,
      valueType: row.value_type,
      value: parseJson(row.value_json, null),
      source: row.source || undefined,
      confidence: row.confidence ?? undefined,
      note: row.note || undefined,
      supersedesId: row.supersedes_id || undefined,
      supersededBy: row.superseded_by || undefined,
      supersededAt: row.superseded_at || undefined,
      createdAt: row.created_at,
    };
  }

  private mapAssetAnalysis(row: any): any {
    return {
      id: row.id,
      entityId: row.entity_id,
      modality: row.modality,
      model: row.model,
      status: row.status,
      description: row.description || undefined,
      labels: parseJson(row.labels_json, []),
      metadata: parseJson(row.metadata_json, {}),
      source: row.source || undefined,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  private mapAnalysisJob(row: any): any {
    return {
      id: row.id,
      entityId: row.entity_id,
      modality: row.modality,
      model: row.model,
      status: row.status,
      priority: row.priority,
      attempts: row.attempts,
      error: row.error || undefined,
      source: row.source || undefined,
      metadata: parseJson(row.metadata_json, {}),
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      startedAt: row.started_at || undefined,
      completedAt: row.completed_at || undefined,
    };
  }
}
