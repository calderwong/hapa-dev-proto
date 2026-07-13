/**
 * SQLite Persistence Adapter
 *
 * Implementation of PersistenceAdapter using better-sqlite3.
 * This runs in the Electron main process.
 *
 * Design principles:
 * - Hypercore is source of truth; this is a rebuildable cache
 * - Sync operations (better-sqlite3) for simplicity
 * - FTS5 for full-text search
 * - Future: sqlite-vec for vector search
 */

import Database from 'better-sqlite3';
import type { Database as DatabaseType } from 'better-sqlite3';
import * as path from 'path';
import * as fs from 'fs';
import type {
  PersistenceAdapter,
  SearchQuery,
  CardSearchResult,
  RagQuery,
  RagChunk,
  GraphNeighborQuery,
  GraphNeighbor,
  HypercoreEvent,
  ProjectionStats,
  CardCreatedPayload,
  CardUpdatedPayload,
  CardDeletedPayload,
  WikiNodePayload,
  WikiEdgePayload,
} from './persistence-types';
import {
  buildCardLibrarySqlFacetRows,
  buildCardLibrarySqlSourceRefRows,
  extractCardLibrarySqlProjectionFields,
  normalizeCardLibrarySqlFacetValue,
} from './card-library-sql-projection.ts';

// Re-export the constant
const PROJECTION_VERSION = 2;

/**
 * SQL Schema for the projection database
 */
const SCHEMA_SQL = `
-- ============================================================
-- Core Cards Table
-- ============================================================
CREATE TABLE IF NOT EXISTS cards (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL DEFAULT 'standard',
  media_kind TEXT,
  core_name TEXT,
  name TEXT,
  tier INTEGER,
  hellweek_run_id TEXT,
  parent_id TEXT,
  thumbnail TEXT,
  media_local_path TEXT,
  lore TEXT,
  content_text TEXT,
  is_deleted INTEGER NOT NULL DEFAULT 0,
  deleted_at TEXT,
  last_seen_at TEXT,
  master_card_id TEXT,
  stable_key TEXT,
  type_id TEXT,
  type_name TEXT,
  quality_grade TEXT,
  quality_rank INTEGER,
  validation_state TEXT,
  schema_primary TEXT,
  image_count INTEGER NOT NULL DEFAULT 0,
  video_count INTEGER NOT NULL DEFAULT 0,
  audio_count INTEGER NOT NULL DEFAULT 0,
  asset_count INTEGER NOT NULL DEFAULT 0,
  inbound_count INTEGER NOT NULL DEFAULT 0,
  outbound_count INTEGER NOT NULL DEFAULT 0,
  source_ref_count INTEGER NOT NULL DEFAULT 0,
  search_text TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  metadata_json TEXT
);

CREATE INDEX IF NOT EXISTS idx_cards_type ON cards(type);
CREATE INDEX IF NOT EXISTS idx_cards_parent ON cards(parent_id);
CREATE INDEX IF NOT EXISTS idx_cards_run ON cards(hellweek_run_id);
CREATE INDEX IF NOT EXISTS idx_cards_tier ON cards(tier);
CREATE INDEX IF NOT EXISTS idx_cards_created ON cards(created_at);
CREATE INDEX IF NOT EXISTS idx_cards_updated ON cards(updated_at);

-- ============================================================
-- Card Library Facet Projection
-- Rebuildable side tables for master-ledger scale browse/filter UI.
-- ============================================================
CREATE TABLE IF NOT EXISTS card_facet_values (
  card_id TEXT NOT NULL,
  facet TEXT NOT NULL,
  value TEXT NOT NULL,
  value_norm TEXT NOT NULL,
  PRIMARY KEY (card_id, facet, value_norm)
);

CREATE INDEX IF NOT EXISTS idx_card_facets_facet_value ON card_facet_values(facet, value_norm, card_id);
CREATE INDEX IF NOT EXISTS idx_card_facets_card ON card_facet_values(card_id);

CREATE TABLE IF NOT EXISTS card_source_refs (
  card_id TEXT NOT NULL,
  source_id TEXT NOT NULL,
  local_id TEXT NOT NULL DEFAULT '',
  raw_type TEXT NOT NULL DEFAULT '',
  path TEXT NOT NULL DEFAULT '',
  uri TEXT NOT NULL DEFAULT '',
  observed_at TEXT,
  PRIMARY KEY (card_id, source_id, local_id, raw_type, path, uri)
);

CREATE INDEX IF NOT EXISTS idx_card_source_refs_source ON card_source_refs(source_id, card_id);
CREATE INDEX IF NOT EXISTS idx_card_source_refs_card ON card_source_refs(card_id);

-- ============================================================
-- Full-Text Search for Cards
-- ============================================================
CREATE VIRTUAL TABLE IF NOT EXISTS card_fts USING fts5(
  id UNINDEXED,
  name,
  content,
  lore,
  tokenize='porter'
);

-- ============================================================
-- Wiki Nodes
-- ============================================================
CREATE TABLE IF NOT EXISTS wiki_nodes (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  summary TEXT,
  source_card_id TEXT,
  created_at TEXT,
  updated_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_wiki_source ON wiki_nodes(source_card_id);

-- Full-text for wiki
CREATE VIRTUAL TABLE IF NOT EXISTS wiki_fts USING fts5(
  id UNINDEXED,
  title,
  summary,
  tokenize='porter'
);

-- ============================================================
-- Wiki Edges (Graph Relationships)
-- ============================================================
CREATE TABLE IF NOT EXISTS wiki_edges (
  from_id TEXT NOT NULL,
  to_id TEXT NOT NULL,
  relation TEXT NOT NULL,
  created_at TEXT,
  PRIMARY KEY (from_id, to_id, relation)
);

CREATE INDEX IF NOT EXISTS idx_edges_from ON wiki_edges(from_id);
CREATE INDEX IF NOT EXISTS idx_edges_to ON wiki_edges(to_id);

-- ============================================================
-- Embeddings (for future vector search)
-- ============================================================
CREATE TABLE IF NOT EXISTS embeddings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  source_id TEXT NOT NULL,
  source_type TEXT NOT NULL,
  model TEXT NOT NULL,
  dim INTEGER NOT NULL,
  vec BLOB NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_emb_source ON embeddings(source_id, source_type);

-- ============================================================
-- Projection Metadata
-- ============================================================
CREATE TABLE IF NOT EXISTS projection_meta (
  key TEXT PRIMARY KEY,
  value TEXT
);
`;

export class SqliteAdapter implements PersistenceAdapter {
  private db: DatabaseType | null = null;
  private dbPath: string;
  private ready = false;

  constructor(dbPath: string) {
    this.dbPath = dbPath;
  }

  // ============================================================
  // Lifecycle
  // ============================================================

  async initialize(): Promise<void> {
    // Ensure directory exists
    const dir = path.dirname(this.dbPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }

    // Open database
    this.db = new Database(this.dbPath);

    // Enable WAL mode for better concurrency
    this.db.pragma('journal_mode = WAL');

    // Run schema
    this.db.exec(SCHEMA_SQL);

    this.ensureCardsSchema();

    // Check if we need to rebuild
    const storedVersion = await this.getProjectionVersion();
    if (storedVersion !== PROJECTION_VERSION) {
      console.log(`[SqliteAdapter] Projection version mismatch: ${storedVersion} vs ${PROJECTION_VERSION}`);
      // For now, just set the version. Full rebuild would require Hypercore reader.
      await this.setProjectionVersion(PROJECTION_VERSION);
    }

    this.ready = true;
    console.log(`[SqliteAdapter] Initialized at ${this.dbPath}`);
  }

  private ensureCardsSchema(): void {
    if (!this.db) return;

    const cols = new Set(
      (this.db.prepare(`PRAGMA table_info(cards)`).all() as Array<{ name: string }>).map((c) => c.name),
    );

    const ensureCol = (name: string, sqlType: string) => {
      if (cols.has(name)) return;
      this.db!.exec(`ALTER TABLE cards ADD COLUMN ${name} ${sqlType}`);
      cols.add(name);
    };

    ensureCol('core_name', 'TEXT');
    ensureCol('thumbnail', 'TEXT');
    ensureCol('media_local_path', 'TEXT');
    ensureCol('is_deleted', 'INTEGER NOT NULL DEFAULT 0');
    ensureCol('deleted_at', 'TEXT');
    ensureCol('last_seen_at', 'TEXT');
    ensureCol('master_card_id', 'TEXT');
    ensureCol('stable_key', 'TEXT');
    ensureCol('type_id', 'TEXT');
    ensureCol('type_name', 'TEXT');
    ensureCol('quality_grade', 'TEXT');
    ensureCol('quality_rank', 'INTEGER');
    ensureCol('validation_state', 'TEXT');
    ensureCol('schema_primary', 'TEXT');
    ensureCol('image_count', 'INTEGER NOT NULL DEFAULT 0');
    ensureCol('video_count', 'INTEGER NOT NULL DEFAULT 0');
    ensureCol('audio_count', 'INTEGER NOT NULL DEFAULT 0');
    ensureCol('asset_count', 'INTEGER NOT NULL DEFAULT 0');
    ensureCol('inbound_count', 'INTEGER NOT NULL DEFAULT 0');
    ensureCol('outbound_count', 'INTEGER NOT NULL DEFAULT 0');
    ensureCol('source_ref_count', 'INTEGER NOT NULL DEFAULT 0');
    ensureCol('search_text', 'TEXT');

    this.db.exec(`CREATE INDEX IF NOT EXISTS idx_cards_deleted ON cards(is_deleted)`);
    this.db.exec(`CREATE INDEX IF NOT EXISTS idx_cards_last_seen ON cards(last_seen_at)`);
    this.db.exec(`CREATE INDEX IF NOT EXISTS idx_cards_updated ON cards(updated_at)`);
    this.db.exec(`CREATE INDEX IF NOT EXISTS idx_cards_type_id ON cards(type_id)`);
    this.db.exec(`CREATE INDEX IF NOT EXISTS idx_cards_type_name ON cards(type_name)`);
    this.db.exec(`CREATE INDEX IF NOT EXISTS idx_cards_quality_grade ON cards(quality_grade)`);
    this.db.exec(`CREATE INDEX IF NOT EXISTS idx_cards_quality_rank ON cards(quality_rank)`);
    this.db.exec(`CREATE INDEX IF NOT EXISTS idx_cards_validation_state ON cards(validation_state)`);
    this.db.exec(`CREATE INDEX IF NOT EXISTS idx_cards_schema_primary ON cards(schema_primary)`);
    this.db.exec(`CREATE INDEX IF NOT EXISTS idx_cards_master_card_id ON cards(master_card_id)`);
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS card_facet_values (
        card_id TEXT NOT NULL,
        facet TEXT NOT NULL,
        value TEXT NOT NULL,
        value_norm TEXT NOT NULL,
        PRIMARY KEY (card_id, facet, value_norm)
      );
      CREATE INDEX IF NOT EXISTS idx_card_facets_facet_value ON card_facet_values(facet, value_norm, card_id);
      CREATE INDEX IF NOT EXISTS idx_card_facets_card ON card_facet_values(card_id);
      CREATE TABLE IF NOT EXISTS card_source_refs (
        card_id TEXT NOT NULL,
        source_id TEXT NOT NULL,
        local_id TEXT NOT NULL DEFAULT '',
        raw_type TEXT NOT NULL DEFAULT '',
        path TEXT NOT NULL DEFAULT '',
        uri TEXT NOT NULL DEFAULT '',
        observed_at TEXT,
        PRIMARY KEY (card_id, source_id, local_id, raw_type, path, uri)
      );
      CREATE INDEX IF NOT EXISTS idx_card_source_refs_source ON card_source_refs(source_id, card_id);
      CREATE INDEX IF NOT EXISTS idx_card_source_refs_card ON card_source_refs(card_id);
    `);
  }

  async close(): Promise<void> {
    if (this.db) {
      this.db.close();
      this.db = null;
    }
    this.ready = false;
  }

  isReady(): boolean {
    return this.ready && this.db !== null;
  }

  // ============================================================
  // Projection Pipeline
  // ============================================================

  private applyEventSync(event: HypercoreEvent): void {
    if (!this.db) throw new Error('Database not initialized');

    switch (event.type) {
      case 'CARD_CREATED':
        this.handleCardCreated(event.payload as CardCreatedPayload);
        break;
      case 'CARD_UPDATED':
        this.handleCardUpdated(event.payload as CardUpdatedPayload);
        break;
      case 'CARD_DELETED':
        this.handleCardDeleted(event.payload as CardDeletedPayload);
        break;
      case 'WIKI_NODE_CREATED':
        this.handleWikiNode(event.payload as WikiNodePayload);
        break;
      case 'WIKI_EDGE_CREATED':
        this.handleWikiEdge(event.payload as WikiEdgePayload);
        break;
      default:
        console.log(`[SqliteAdapter] Unhandled event type: ${event.type}`);
    }
  }

  async applyEvent(event: HypercoreEvent): Promise<void> {
    this.applyEventSync(event);
  }

  async applyEvents(events: HypercoreEvent[]): Promise<void> {
    if (!this.db) throw new Error('Database not initialized');

    const transaction = this.db.transaction(() => {
      for (const event of events) {
        this.applyEventSync(event);
      }
    });

    transaction();
  }

  private handleCardCreated(payload: CardCreatedPayload): void {
    if (!this.db) return;

    const metadata = payload.metadata ?? {};
    const metadataJson = Object.keys(metadata).length > 0 ? JSON.stringify(metadata) : null;
    const createdAt = payload.createdAt || new Date().toISOString();
    const updatedAt = (payload as any).updatedAt || createdAt;

    const coreName = (metadata as any)?.coreName ? String((metadata as any).coreName) : null;
    const thumbnail =
      (metadata as any)?.thumbnail
        ? String((metadata as any).thumbnail)
        : (metadata as any)?.representativeThumbnail
          ? String((metadata as any).representativeThumbnail)
          : null;
    const mediaLocalPath =
      (metadata as any)?.mediaLocalPath
        ? String((metadata as any).mediaLocalPath)
        : (metadata as any)?.representativeMediaKind === 'image' && (metadata as any)?.representativeMediaLocalPath
          ? String((metadata as any).representativeMediaLocalPath)
          : null;
    const lastSeenAt = new Date().toISOString();
    const projected = extractCardLibrarySqlProjectionFields({
      id: payload.id,
      type: payload.type,
      mediaKind: payload.mediaKind,
      name: payload.name,
      lore: payload.lore,
      contentText: payload.contentText,
      tier: payload.tier,
      metadata,
    });

    // Upsert into cards
    this.db.prepare(`
      INSERT INTO cards (id, type, media_kind, core_name, name, tier, hellweek_run_id,
                         parent_id, thumbnail, media_local_path, lore, content_text,
                         is_deleted, deleted_at, last_seen_at,
                         master_card_id, stable_key, type_id, type_name,
                         quality_grade, quality_rank, validation_state, schema_primary,
                         image_count, video_count, audio_count, asset_count,
                         inbound_count, outbound_count, source_ref_count, search_text,
                         created_at, updated_at, metadata_json)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        type = excluded.type,
        media_kind = COALESCE(excluded.media_kind, cards.media_kind),
        core_name = COALESCE(excluded.core_name, cards.core_name),
        name = COALESCE(excluded.name, cards.name),
        tier = COALESCE(excluded.tier, cards.tier),
        hellweek_run_id = COALESCE(excluded.hellweek_run_id, cards.hellweek_run_id),
        parent_id = COALESCE(excluded.parent_id, cards.parent_id),
        thumbnail = COALESCE(excluded.thumbnail, cards.thumbnail),
        media_local_path = COALESCE(excluded.media_local_path, cards.media_local_path),
        lore = COALESCE(excluded.lore, cards.lore),
        content_text = COALESCE(excluded.content_text, cards.content_text),
        is_deleted = 0,
        deleted_at = NULL,
        last_seen_at = excluded.last_seen_at,
        master_card_id = COALESCE(excluded.master_card_id, cards.master_card_id),
        stable_key = COALESCE(excluded.stable_key, cards.stable_key),
        type_id = COALESCE(excluded.type_id, cards.type_id),
        type_name = COALESCE(excluded.type_name, cards.type_name),
        quality_grade = COALESCE(excluded.quality_grade, cards.quality_grade),
        quality_rank = COALESCE(excluded.quality_rank, cards.quality_rank),
        validation_state = COALESCE(excluded.validation_state, cards.validation_state),
        schema_primary = COALESCE(excluded.schema_primary, cards.schema_primary),
        image_count = excluded.image_count,
        video_count = excluded.video_count,
        audio_count = excluded.audio_count,
        asset_count = excluded.asset_count,
        inbound_count = excluded.inbound_count,
        outbound_count = excluded.outbound_count,
        source_ref_count = excluded.source_ref_count,
        search_text = COALESCE(excluded.search_text, cards.search_text),
        updated_at = COALESCE(excluded.updated_at, cards.updated_at),
        metadata_json = COALESCE(excluded.metadata_json, cards.metadata_json)
    `).run(
      payload.id,
      payload.type || 'standard',
      payload.mediaKind || null,
      coreName,
      payload.name || null,
      payload.tier || null,
      payload.hellweekRunId || null,
      payload.parentId || null,
      thumbnail,
      mediaLocalPath,
      payload.lore || null,
      payload.contentText || null,
      0,
      null,
      lastSeenAt,
      projected.masterCardId || null,
      projected.stableKey || null,
      projected.typeId || null,
      projected.typeName || null,
      projected.qualityGrade || null,
      typeof projected.qualityRank === 'number' ? projected.qualityRank : null,
      projected.validationState || null,
      projected.schemaVersions[0] || null,
      projected.imageCount,
      projected.videoCount,
      projected.audioCount,
      projected.assetCount,
      projected.inboundCount,
      projected.outboundCount,
      projected.sourceRefs.length,
      projected.searchText || null,
      createdAt,
      updatedAt,
      metadataJson
    );

    this.rebuildCardLibraryFacetRows(payload.id, projected);

    // FTS tables don't support UPSERT - delete then insert
    this.db.prepare(`DELETE FROM card_fts WHERE id = ?`).run(payload.id);
    this.db.prepare(`
      INSERT INTO card_fts (id, name, content, lore)
      VALUES (?, ?, ?, ?)
    `).run(
      payload.id,
      payload.name || '',
      payload.contentText || '',
      payload.lore || ''
    );
  }

  private rebuildCardLibraryFacetRows(
    cardId: string,
    projected: ReturnType<typeof extractCardLibrarySqlProjectionFields>,
  ): void {
    if (!this.db || !cardId) return;

    this.db.prepare(`DELETE FROM card_facet_values WHERE card_id = ?`).run(cardId);
    this.db.prepare(`DELETE FROM card_source_refs WHERE card_id = ?`).run(cardId);

    const insertFacet = this.db.prepare(`
      INSERT OR IGNORE INTO card_facet_values (card_id, facet, value, value_norm)
      VALUES (?, ?, ?, ?)
    `);
    for (const row of buildCardLibrarySqlFacetRows(cardId, projected)) {
      insertFacet.run(row.cardId, row.facet, row.value, row.valueNorm);
    }

    const insertSourceRef = this.db.prepare(`
      INSERT OR IGNORE INTO card_source_refs (card_id, source_id, local_id, raw_type, path, uri, observed_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    for (const row of buildCardLibrarySqlSourceRefRows(cardId, projected)) {
      insertSourceRef.run(
        row.cardId,
        row.sourceId,
        row.localId || '',
        row.rawType || '',
        row.path || '',
        row.uri || '',
        row.observedAt || null,
      );
    }
  }

  private handleCardUpdated(payload: CardUpdatedPayload): void {
    // Reuse create logic (upsert)
    this.handleCardCreated({
      ...payload,
      createdAt: payload.createdAt || payload.updatedAt,
    } as CardCreatedPayload);
  }

  private handleCardDeleted(payload: CardDeletedPayload): void {
    if (!this.db) return;

    const id = payload?.id;
    if (!id) return;

    const deletedAt = payload?.deletedAt || new Date().toISOString();
    const updatedAt = new Date().toISOString();

    // Tombstone semantics: do not hard-delete cards.
    // If the card does not exist yet in the DB, create a stub tombstone row.
    this.db.prepare(`
      INSERT INTO cards (
        id,
        type,
        is_deleted,
        deleted_at,
        last_seen_at,
        created_at,
        updated_at,
        metadata_json
      ) VALUES (?, 'standard', 1, ?, ?, ?, ?, '{}')
      ON CONFLICT(id) DO UPDATE SET
        is_deleted = 1,
        deleted_at = excluded.deleted_at,
        last_seen_at = excluded.last_seen_at,
        updated_at = excluded.updated_at
    `).run(id, deletedAt, updatedAt, updatedAt, updatedAt);

    this.db.prepare(`DELETE FROM card_fts WHERE id = ?`).run(id);
    this.db.prepare(`DELETE FROM card_facet_values WHERE card_id = ?`).run(id);
    this.db.prepare(`DELETE FROM card_source_refs WHERE card_id = ?`).run(id);
  }

  private handleWikiNode(payload: WikiNodePayload): void {
    if (!this.db) return;

    const now = payload.createdAt || new Date().toISOString();

    this.db.prepare(`
      INSERT INTO wiki_nodes (id, title, summary, source_card_id, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        title = excluded.title,
        summary = excluded.summary,
        source_card_id = excluded.source_card_id,
        updated_at = excluded.updated_at
    `).run(
      payload.id,
      payload.title,
      payload.summary || null,
      payload.sourceCardId || null,
      now,
      now
    );

    // FTS
    this.db.prepare(`
      INSERT INTO wiki_fts (id, title, summary)
      VALUES (?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        title = excluded.title,
        summary = excluded.summary
    `).run(
      payload.id,
      payload.title,
      payload.summary || ''
    );
  }

  private handleWikiEdge(payload: WikiEdgePayload): void {
    if (!this.db) return;

    this.db.prepare(`
      INSERT OR IGNORE INTO wiki_edges (from_id, to_id, relation, created_at)
      VALUES (?, ?, ?, ?)
    `).run(
      payload.fromId,
      payload.toId,
      payload.relation,
      new Date().toISOString()
    );
  }

  // ============================================================
  // Query API
  // ============================================================

  async searchCards(query: SearchQuery): Promise<CardSearchResult[]> {
    if (!this.db) throw new Error('Database not initialized');

    const limit = query.limit || 50;
    const offset = query.offset || 0;
    const filters = query.filters || {};

    // Build query based on what's provided
    if (query.text) {
      // Full-text search
      return this.searchCardsWithFTS(query.text, filters, limit, offset);
    } else {
      // Filter-only search
      return this.searchCardsWithFilters(filters, limit, offset);
    }
  }

  private searchCardsWithFTS(
    text: string,
    filters: SearchQuery['filters'],
    limit: number,
    offset: number
  ): CardSearchResult[] {
    if (!this.db) return [];

    // Build FTS query
    const ftsQuery = text.split(/\s+/).map(term => `"${term}"*`).join(' OR ');

    let sql = `
      SELECT c.id, c.type, c.name, c.tier, c.metadata_json,
             snippet(card_fts, 1, '<b>', '</b>', '...', 32) AS snippet,
             rank
      FROM card_fts
      JOIN cards c ON c.id = card_fts.id
      WHERE card_fts MATCH ?
        AND c.is_deleted = 0
    `;

    const params: unknown[] = [ftsQuery];

    // Add filters
    if (filters?.cardType) {
      sql += ` AND c.type = ?`;
      params.push(filters.cardType);
    }
    if (filters?.mediaKind) {
      sql += ` AND c.media_kind = ?`;
      params.push(filters.mediaKind);
    }
    if (filters?.minTier != null) {
      sql += ` AND c.tier >= ?`;
      params.push(filters.minTier);
    }
    if (filters?.maxTier != null) {
      sql += ` AND c.tier <= ?`;
      params.push(filters.maxTier);
    }
    if (filters?.hellweekRunId) {
      sql += ` AND c.hellweek_run_id = ?`;
      params.push(filters.hellweekRunId);
    }

    sql += ` ORDER BY rank LIMIT ? OFFSET ?`;
    params.push(limit, offset);

    const rows = this.db.prepare(sql).all(...params) as any[];

    return rows.map(row => ({
      id: row.id,
      type: row.type,
      name: row.name || '',
      tier: row.tier,
      snippet: row.snippet,
      score: Math.abs(row.rank), // FTS5 rank is negative
      metadata: row.metadata_json ? JSON.parse(row.metadata_json) : undefined,
    }));
  }

  private searchCardsWithFilters(
    filters: SearchQuery['filters'],
    limit: number,
    offset: number
  ): CardSearchResult[] {
    if (!this.db) return [];

    let sql = `SELECT id, type, name, tier, metadata_json FROM cards WHERE is_deleted = 0`;
    const params: unknown[] = [];

    if (filters?.cardType) {
      sql += ` AND type = ?`;
      params.push(filters.cardType);
    }
    if (filters?.mediaKind) {
      sql += ` AND media_kind = ?`;
      params.push(filters.mediaKind);
    }
    if (filters?.minTier != null) {
      sql += ` AND tier >= ?`;
      params.push(filters.minTier);
    }
    if (filters?.maxTier != null) {
      sql += ` AND tier <= ?`;
      params.push(filters.maxTier);
    }
    if (filters?.hellweekRunId) {
      sql += ` AND hellweek_run_id = ?`;
      params.push(filters.hellweekRunId);
    }
    if (filters?.parentId) {
      sql += ` AND parent_id = ?`;
      params.push(filters.parentId);
    }
    if (filters?.createdAfter) {
      sql += ` AND created_at >= ?`;
      params.push(filters.createdAfter);
    }
    if (filters?.createdBefore) {
      sql += ` AND created_at <= ?`;
      params.push(filters.createdBefore);
    }

    sql += ` ORDER BY created_at DESC LIMIT ? OFFSET ?`;
    params.push(limit, offset);

    const rows = this.db.prepare(sql).all(...params) as any[];

    return rows.map(row => ({
      id: row.id,
      type: row.type,
      name: row.name || '',
      tier: row.tier,
      score: 1.0, // No ranking for filter-only
      metadata: row.metadata_json ? JSON.parse(row.metadata_json) : undefined,
    }));
  }

  async getRagContext(query: RagQuery): Promise<RagChunk[]> {
    if (!this.db) throw new Error('Database not initialized');

    // For now, use FTS as a proxy for semantic search
    // TODO: Add vector search when embeddings are implemented
    const text = query.semantic.text;
    const limit = query.limit || 10;

    const ftsQuery = text.split(/\s+/).map(term => `"${term}"*`).join(' OR ');

    const rows = this.db.prepare(`
      SELECT c.id, c.type, c.content_text, c.lore, c.name, rank
      FROM card_fts
      JOIN cards c ON c.id = card_fts.id
      WHERE card_fts MATCH ?
      ORDER BY rank
      LIMIT ?
    `).all(ftsQuery, limit) as any[];

    return rows.map((row, i) => ({
      id: `chunk-${row.id}-${i}`,
      sourceId: row.id,
      sourceType: 'card',
      text: row.content_text || row.lore || row.name || '',
      score: Math.abs(row.rank),
    }));
  }

  async getGraphNeighbors(query: GraphNeighborQuery): Promise<GraphNeighbor[]> {
    if (!this.db) throw new Error('Database not initialized');

    const limit = query.limit || 20;
    const depth = query.depth || 1;

    // Simple BFS for depth 1
    let sql = `
      SELECT wn.id, wn.title, wn.summary, we.relation
      FROM wiki_edges we
      JOIN wiki_nodes wn ON wn.id = we.to_id
      WHERE we.from_id = ?
    `;
    const params: unknown[] = [query.nodeId];

    if (query.relationTypes && query.relationTypes.length > 0) {
      sql += ` AND we.relation IN (${query.relationTypes.map(() => '?').join(',')})`;
      params.push(...query.relationTypes);
    }

    sql += ` LIMIT ?`;
    params.push(limit);

    const rows = this.db.prepare(sql).all(...params) as any[];

    return rows.map(row => ({
      id: row.id,
      title: row.title,
      summary: row.summary,
      relationType: row.relation,
      distance: 1,
    }));
  }

  // ============================================================
  // Direct Access
  // ============================================================

  async getCard(cardId: string): Promise<CardSearchResult | null> {
    if (!this.db) throw new Error('Database not initialized');

    const row = this.db.prepare(`
      SELECT id, type, name, tier, metadata_json
      FROM cards WHERE id = ?
    `).get(cardId) as any;

    if (!row) return null;

    return {
      id: row.id,
      type: row.type,
      name: row.name || '',
      tier: row.tier,
      score: 1.0,
      metadata: row.metadata_json ? JSON.parse(row.metadata_json) : undefined,
    };
  }

  async getCardsByParent(parentId: string): Promise<CardSearchResult[]> {
    return this.searchCards({
      filters: { parentId } as any,
      limit: 100,
    });
  }

  async getCardsByRun(runId: string): Promise<CardSearchResult[]> {
    return this.searchCards({
      filters: { hellweekRunId: runId },
      limit: 100,
    });
  }

  // ============================================================
  // Maintenance
  // ============================================================

  async getProjectionVersion(): Promise<number | null> {
    if (!this.db) return null;

    const row = this.db.prepare(
      `SELECT value FROM projection_meta WHERE key = 'projection_version'`
    ).get() as { value: string } | undefined;

    return row ? parseInt(row.value, 10) : null;
  }

  async setProjectionVersion(version: number): Promise<void> {
    if (!this.db) throw new Error('Database not initialized');

    this.db.prepare(`
      INSERT INTO projection_meta (key, value)
      VALUES ('projection_version', ?)
      ON CONFLICT(key) DO UPDATE SET value = excluded.value
    `).run(version.toString());
  }

  async clearAndRebuild(
    hypercoreReader: () => AsyncIterable<HypercoreEvent>
  ): Promise<void> {
    if (!this.db) throw new Error('Database not initialized');

    console.log('[SqliteAdapter] Starting full rebuild...');

    // Clear all data
    this.db.exec(`
      DELETE FROM cards;
      DELETE FROM card_fts;
      DELETE FROM wiki_nodes;
      DELETE FROM wiki_fts;
      DELETE FROM wiki_edges;
      DELETE FROM embeddings;
      DELETE FROM card_facet_values;
      DELETE FROM card_source_refs;
    `);

    // Replay all events
    let count = 0;
    for await (const event of hypercoreReader()) {
      await this.applyEvent(event);
      count++;
      if (count % 100 === 0) {
        console.log(`[SqliteAdapter] Processed ${count} events...`);
      }
    }

    // Update version
    await this.setProjectionVersion(PROJECTION_VERSION);

    console.log(`[SqliteAdapter] Rebuild complete. ${count} events processed.`);
  }

  async getStats(): Promise<ProjectionStats> {
    if (!this.db) throw new Error('Database not initialized');

    const cardCount = (this.db.prepare(`SELECT COUNT(*) as c FROM cards WHERE is_deleted = 0`).get() as any).c;
    const wikiNodeCount = (this.db.prepare(`SELECT COUNT(*) as c FROM wiki_nodes`).get() as any).c;
    const wikiEdgeCount = (this.db.prepare(`SELECT COUNT(*) as c FROM wiki_edges`).get() as any).c;
    const embeddingCount = (this.db.prepare(`SELECT COUNT(*) as c FROM embeddings`).get() as any).c;

    // Get file size
    let dbSizeBytes = 0;
    try {
      const stats = fs.statSync(this.dbPath);
      dbSizeBytes = stats.size;
    } catch {
      // ignore
    }

    const version = await this.getProjectionVersion();

    return {
      cardCount,
      wikiNodeCount,
      wikiEdgeCount,
      embeddingCount,
      dbSizeBytes,
      projectionVersion: version || 0,
      lastUpdated: new Date().toISOString(),
    };
  }

  getMetaValue(key: string): string | null {
    if (!this.db) return null;
    const k = String(key || '').trim();
    if (!k) return null;
    const row = this.db
      .prepare(`SELECT value FROM projection_meta WHERE key = ?`)
      .get(k) as { value: string } | undefined;
    return row ? row.value : null;
  }

  setMetaValue(key: string, value: string): void {
    if (!this.db) return;
    const k = String(key || '').trim();
    if (!k) return;
    const v = value == null ? '' : String(value);
    this.db
      .prepare(
        `INSERT INTO projection_meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
      )
      .run(k, v);
  }

	  listIndexPage(params: {
	    offset: number;
	    limit: number;
	    search?: string;
	    sortBy?: string;
	    filterTypes?: string[];
	    typeIds?: string[];
	    mediaKinds?: string[];
	    sourceGroups?: string[];
	    tags?: string[];
	    qualityGrades?: string[];
	    schemaVersions?: string[];
	    validationStates?: string[];
	    contentProfile?: 'all' | 'complete' | string;
	  }): { items: any[]; total: number } {
    if (!this.db) throw new Error('Database not initialized');

    const limit = Math.max(1, Math.min(500, Number.isFinite(params?.limit) ? params.limit : 120));
    const offset = Math.max(0, Number.isFinite(params?.offset) ? params.offset : 0);
    const where: string[] = [`is_deleted = 0`];
    const queryParams: unknown[] = [];
    const rawSearch = typeof params?.search === 'string' ? params.search.trim().toLowerCase() : '';
    const normalizedList = (values: unknown): string[] =>
      Array.isArray(values)
        ? Array.from(
            new Set(
              values
                .map((value) => normalizeCardLibrarySqlFacetValue(value))
                .filter((value): value is string => !!value),
            ),
          )
        : [];
    const addFacetAnyFilter = (facet: string, values: string[]) => {
      const requested = Array.from(new Set(values.map((value) => normalizeCardLibrarySqlFacetValue(value)).filter((value): value is string => !!value)));
      if (requested.length === 0) return;
      where.push(`EXISTS (
        SELECT 1
        FROM card_facet_values filter_cf
        WHERE filter_cf.card_id = cards.id
          AND filter_cf.facet = ?
          AND filter_cf.value_norm IN (${requested.map(() => '?').join(', ')})
      )`);
      queryParams.push(facet, ...requested);
    };

    if (rawSearch) {
      const like = `%${rawSearch.replace(/[\\%_]/g, (m) => `\\${m}`)}%`;
      where.push(`(
        lower(COALESCE(id, '')) LIKE ? ESCAPE '\\'
        OR lower(COALESCE(name, '')) LIKE ? ESCAPE '\\'
        OR lower(COALESCE(type_id, '')) LIKE ? ESCAPE '\\'
        OR lower(COALESCE(type_name, '')) LIKE ? ESCAPE '\\'
        OR lower(COALESCE(search_text, '')) LIKE ? ESCAPE '\\'
        OR lower(COALESCE(json_extract(metadata_json, '$.provider'), '')) LIKE ? ESCAPE '\\'
      )`);
      queryParams.push(like, like, like, like, like, like);
    }

    const filterTypes = Array.isArray(params?.filterTypes)
      ? params.filterTypes.filter((value) => typeof value === 'string' && value.trim().length > 0)
      : [];
    const requestedMediaKinds = normalizedList(params?.mediaKinds);
	    if (filterTypes.length > 0 || requestedMediaKinds.length > 0) {
      const typeClauses: string[] = [];
      const mediaKinds = Array.from(new Set([...filterTypes, ...requestedMediaKinds])).filter((value) =>
        ['image', 'video', 'audio', 'pet', 'message'].includes(value),
      );
      if (mediaKinds.length > 0) {
        typeClauses.push(`(
          media_kind IN (${mediaKinds.map(() => '?').join(', ')})
          OR EXISTS (
            SELECT 1
            FROM card_facet_values media_cf
            WHERE media_cf.card_id = cards.id
              AND media_cf.facet = 'media-kind'
              AND media_cf.value_norm IN (${mediaKinds.map(() => '?').join(', ')})
          )
        )`);
        queryParams.push(...mediaKinds, ...mediaKinds);
	    }

	      if (filterTypes.includes('set')) {
        typeClauses.push(`type IN ('set', 'merged-set')`);
      }
      if (filterTypes.includes('text')) {
        typeClauses.push(`((media_kind IS NULL OR media_kind NOT IN ('image', 'video', 'audio', 'pet')) AND type NOT IN ('set', 'merged-set'))`);
      }
      if (filterTypes.includes('sprite')) {
        typeClauses.push(`lower(COALESCE(metadata_json, '')) LIKE '%sprite-sheet%'`);
      }
      if (filterTypes.includes('extracted')) {
        typeClauses.push(`(
          lower(COALESCE(metadata_json, '')) LIKE '%first-frame%'
          OR lower(COALESCE(metadata_json, '')) LIKE '%last-frame%'
          OR lower(COALESCE(metadata_json, '')) LIKE '%audio-extract%'
        )`);
      }
      if (typeClauses.length > 0) {
        where.push(`(${typeClauses.join(' OR ')})`);
	      }
	    }

    const typeIds = normalizedList(params?.typeIds);
    if (typeIds.length > 0) {
      const placeholders = typeIds.map(() => '?').join(', ');
      where.push(`(
        lower(COALESCE(type, '')) IN (${placeholders})
        OR lower(COALESCE(type_id, '')) IN (${placeholders})
        OR lower(COALESCE(type_name, '')) IN (${placeholders})
        OR lower(COALESCE(json_extract(metadata_json, '$.cardType'), '')) IN (${placeholders})
        OR EXISTS (
          SELECT 1
          FROM card_facet_values type_cf
          WHERE type_cf.card_id = cards.id
            AND type_cf.facet = 'type'
            AND type_cf.value_norm IN (${placeholders})
        )
      )`);
      queryParams.push(...typeIds, ...typeIds, ...typeIds, ...typeIds, ...typeIds);
    }

    addFacetAnyFilter('source', normalizedList(params?.sourceGroups));
    addFacetAnyFilter('tag', normalizedList(params?.tags));

    const qualityGrades = normalizedList(params?.qualityGrades);
    if (qualityGrades.length > 0) {
      const placeholders = qualityGrades.map(() => '?').join(', ');
      where.push(`(
        lower(COALESCE(quality_grade, '')) IN (${placeholders})
        OR lower(COALESCE(json_extract(metadata_json, '$.qualityEvaluation.grade'), '')) IN (${placeholders})
        OR EXISTS (
          SELECT 1
          FROM card_facet_values grade_cf
          WHERE grade_cf.card_id = cards.id
            AND grade_cf.facet = 'grade'
            AND grade_cf.value_norm IN (${placeholders})
        )
      )`);
      queryParams.push(...qualityGrades, ...qualityGrades, ...qualityGrades);
    }

    addFacetAnyFilter('schema', normalizedList(params?.schemaVersions));

    const validationStates = normalizedList(params?.validationStates);
    if (validationStates.length > 0) {
      const placeholders = validationStates.map(() => '?').join(', ');
      where.push(`(
        lower(COALESCE(validation_state, '')) IN (${placeholders})
        OR lower(COALESCE(json_extract(metadata_json, '$.validationState'), '')) IN (${placeholders})
        OR lower(COALESCE(json_extract(metadata_json, '$.validation.state'), '')) IN (${placeholders})
      )`);
      queryParams.push(...validationStates, ...validationStates, ...validationStates);
    }

	    if (params?.contentProfile === 'complete') {
	      where.push(`(
	        length(trim(COALESCE(
	          lore,
	          json_extract(metadata_json, '$.lore'),
	          json_extract(metadata_json, '$.cardData.lore'),
	          json_extract(metadata_json, '$.card_data.lore'),
	          ''
	        ))) > 0
	        AND (
	          COALESCE(json_array_length(json_extract(metadata_json, '$.skills')), 0) > 0
	          OR COALESCE(json_array_length(json_extract(metadata_json, '$.cardData.skills')), 0) > 0
	          OR COALESCE(json_array_length(json_extract(metadata_json, '$.card_data.skills')), 0) > 0
	        )
	        AND (
	          media_kind = 'image'
	          OR image_count > 0
	          OR json_extract(metadata_json, '$.hasImages') = 1
	          OR COALESCE(json_extract(metadata_json, '$.imageCount'), 0) > 0
	          OR json_extract(metadata_json, '$.representativeMediaKind') = 'image'
	          OR lower(COALESCE(media_local_path, '')) LIKE '%.png'
	          OR lower(COALESCE(media_local_path, '')) LIKE '%.jpg'
	          OR lower(COALESCE(media_local_path, '')) LIKE '%.jpeg'
	          OR lower(COALESCE(media_local_path, '')) LIKE '%.gif'
	          OR lower(COALESCE(media_local_path, '')) LIKE '%.webp'
	          OR lower(COALESCE(thumbnail, '')) LIKE 'data:image/%'
	          OR lower(COALESCE(thumbnail, '')) LIKE '%.png'
	          OR lower(COALESCE(thumbnail, '')) LIKE '%.jpg'
	          OR lower(COALESCE(thumbnail, '')) LIKE '%.jpeg'
	          OR lower(COALESCE(thumbnail, '')) LIKE '%.gif'
	          OR lower(COALESCE(thumbnail, '')) LIKE '%.webp'
	          OR length(trim(COALESCE(json_extract(metadata_json, '$.mediaPrompts.generated_image_local'), ''))) > 0
	        )
	      )`);
	    }

	    const whereSql = where.join(' AND ');
    const total = (this.db.prepare(`SELECT COUNT(*) as c FROM cards WHERE ${whereSql}`).get(...queryParams) as any).c as number;

    const orderBy = (() => {
      switch (params?.sortBy) {
        case 'oldest':
          return `created_at ASC, id ASC`;
        case 'name-az':
          return `lower(COALESCE(name, id)) ASC, created_at DESC`;
        case 'name-za':
          return `lower(COALESCE(name, id)) DESC, created_at DESC`;
        case 'quality-high':
          return `COALESCE(quality_rank, tier, 0) DESC, created_at DESC`;
        case 'quality-low':
          return `COALESCE(quality_rank, tier, 0) ASC, created_at DESC`;
        case 'newest':
        default:
          return `created_at DESC, id DESC`;
      }
    })();

    const rows = this.db
      .prepare(
	        `SELECT id, type, media_kind, core_name, name, tier, thumbnail, media_local_path, lore, parent_id,
                  master_card_id, stable_key, type_id, type_name, quality_grade, quality_rank,
                  validation_state, schema_primary, image_count, video_count, audio_count, asset_count,
                  inbound_count, outbound_count, source_ref_count, search_text,
                  created_at, updated_at, metadata_json
         FROM cards
         WHERE ${whereSql}
         ORDER BY ${orderBy}
         LIMIT ? OFFSET ?`,
      )
      .all(...queryParams, limit, offset) as any[];

    const items = rows.map((row) => {
      let meta: any = {};
      try {
        meta = row.metadata_json ? JSON.parse(row.metadata_json) : {};
      } catch {
        meta = {};
      }

      const cardId = String(row.id);
      const coreName = row.core_name ? String(row.core_name) : meta?.coreName ? String(meta.coreName) : cardId;
      const mediaSummary = meta?.media && typeof meta.media === 'object' ? meta.media : {};
      const relationships = meta?.relationships && typeof meta.relationships === 'object' ? meta.relationships : {};
      const validation = meta?.validation && typeof meta.validation === 'object' ? meta.validation : {};
      const qualityEvaluation = meta?.qualityEvaluation && typeof meta.qualityEvaluation === 'object' ? meta.qualityEvaluation : {};
	      const representativeThumbnail = typeof meta?.representativeThumbnail === 'string' ? meta.representativeThumbnail : undefined;
	      const representativeMediaLocalPath = typeof meta?.representativeMediaLocalPath === 'string' ? meta.representativeMediaLocalPath : undefined;
	      const representativeMediaKind = typeof meta?.representativeMediaKind === 'string' ? meta.representativeMediaKind : undefined;
	      const skills = Array.isArray(meta?.skills)
	        ? meta.skills
	        : Array.isArray(meta?.cardData?.skills)
	          ? meta.cardData.skills
	          : Array.isArray(meta?.card_data?.skills)
	            ? meta.card_data.skills
	            : undefined;
	      const lore = row.lore || meta?.lore || meta?.cardData?.lore || meta?.card_data?.lore;

      return {
        cardId,
        coreName,
        name: row.name || meta?.name,
        mediaKind: row.media_kind || meta?.mediaKind,
        provider: meta?.provider,
        model: meta?.model,
        tier: typeof row.tier === 'number' ? row.tier : typeof meta?.tier === 'number' ? meta.tier : undefined,
        thumbnail: row.thumbnail || meta?.thumbnail || representativeThumbnail,
        mediaLocalPath: row.media_local_path || meta?.mediaLocalPath || (representativeMediaKind === 'image' ? representativeMediaLocalPath : undefined),
        representativeThumbnail,
        representativeMediaLocalPath,
	        representativeMediaKind,
	        lore,
	        skills,
	        imageCount: typeof meta?.imageCount === 'number' ? meta.imageCount : undefined,
	        hasImages: meta?.hasImages === true,
	        parentCardId: row.parent_id || meta?.parentCardId,
        createdAt: row.created_at || meta?.createdAt,
        updatedAt: row.updated_at || meta?.updatedAt,
        cardType: row.type || meta?.cardType,
        coreKey: typeof meta?.coreKey === 'string' ? meta.coreKey : undefined,
        coreDiscoveryKey: typeof meta?.coreDiscoveryKey === 'string' ? meta.coreDiscoveryKey : undefined,
        memberOfSets: Array.isArray(meta?.memberOfSets) ? meta.memberOfSets : undefined,
        containedCards: Array.isArray(meta?.containedCards) ? meta.containedCards : undefined,
        containedCardCount:
          typeof meta?.containedCardCount === 'number'
            ? meta.containedCardCount
            : Array.isArray(meta?.containedCards)
              ? meta.containedCards.length
              : undefined,
        masterCardId: row.master_card_id || (typeof meta?.masterCardId === 'string' ? meta.masterCardId : undefined),
        stableKey: row.stable_key || (typeof meta?.stableKey === 'string' ? meta.stableKey : undefined),
        typeId: row.type_id || (typeof meta?.typeId === 'string' ? meta.typeId : undefined),
        typeName: row.type_name || (typeof meta?.typeName === 'string' ? meta.typeName : undefined),
        masterTypeId: row.type_id || (typeof meta?.typeId === 'string' ? meta.typeId : undefined),
        masterTypeName: row.type_name || (typeof meta?.typeName === 'string' ? meta.typeName : undefined),
        rawTypeLabels: Array.isArray(meta?.rawTypeLabels) ? meta.rawTypeLabels : undefined,
        sourceGroups: Array.isArray(meta?.sourceGroups) ? meta.sourceGroups : undefined,
        sourceRefs: Array.isArray(meta?.sourceRefs) ? meta.sourceRefs : undefined,
        tags: Array.isArray(meta?.tags) ? meta.tags : undefined,
        schemaVersions: [
          ...(typeof row.schema_primary === 'string' ? [row.schema_primary] : []),
          ...(typeof meta?.schemaVersion === 'string' ? [meta.schemaVersion] : []),
          ...(typeof meta?.masterSchemaVersion === 'string' ? [meta.masterSchemaVersion] : []),
          ...(typeof meta?.librarySchemaVersion === 'string' ? [meta.librarySchemaVersion] : []),
        ],
        qualityGrade:
          typeof row.quality_grade === 'string'
            ? row.quality_grade
            : typeof meta?.qualityGrade === 'string'
            ? meta.qualityGrade
            : typeof qualityEvaluation?.grade === 'string'
              ? qualityEvaluation.grade
              : undefined,
        qualityRank:
          typeof row.quality_rank === 'number'
            ? row.quality_rank
            : typeof meta?.qualityRank === 'number'
            ? meta.qualityRank
            : typeof qualityEvaluation?.rank === 'number'
              ? qualityEvaluation.rank
              : undefined,
        validationState:
          typeof row.validation_state === 'string'
            ? row.validation_state
            : typeof meta?.validationState === 'string'
            ? meta.validationState
            : typeof validation?.state === 'string'
              ? validation.state
              : undefined,
        mediaCounts: {
          imageCount: typeof row.image_count === 'number' ? row.image_count : typeof mediaSummary?.imageCount === 'number' ? mediaSummary.imageCount : typeof meta?.imageCount === 'number' ? meta.imageCount : 0,
          videoCount: typeof row.video_count === 'number' ? row.video_count : typeof mediaSummary?.videoCount === 'number' ? mediaSummary.videoCount : 0,
          audioCount: typeof row.audio_count === 'number' ? row.audio_count : typeof mediaSummary?.audioCount === 'number' ? mediaSummary.audioCount : 0,
          assetCount: typeof row.asset_count === 'number' ? row.asset_count : typeof mediaSummary?.assetCount === 'number' ? mediaSummary.assetCount : 0,
        },
        relationshipCounts: {
          inboundCount: typeof row.inbound_count === 'number' ? row.inbound_count : typeof relationships?.inboundCount === 'number' ? relationships.inboundCount : 0,
          outboundCount: typeof row.outbound_count === 'number' ? row.outbound_count : typeof relationships?.outboundCount === 'number' ? relationships.outboundCount : 0,
        },
        relationshipClasses: relationships?.byClass && typeof relationships.byClass === 'object' ? Object.keys(relationships.byClass) : undefined,
        searchText: row.search_text || (typeof meta?.searchText === 'string' ? meta.searchText : undefined),
      };
    });

    return { items, total };
  }

  private countCardLibraryFacetValues(facet: string, limit = 100): Array<{ id: string; label: string; count: number }> {
    if (!this.db) return [];
    const safeLimit = Math.max(1, Math.min(500, Number.isFinite(limit) ? limit : 100));
    const rows = this.db
      .prepare(
        `
          SELECT fv.value_norm as id, MIN(fv.value) as label, COUNT(DISTINCT fv.card_id) as count
          FROM card_facet_values fv
          JOIN cards ON cards.id = fv.card_id
          WHERE cards.is_deleted = 0
            AND fv.facet = ?
          GROUP BY fv.value_norm
          ORDER BY count DESC, lower(label) ASC
          LIMIT ?
        `,
      )
      .all(facet, safeLimit) as Array<{ id: string; label: string; count: number }>;
    return rows.map((row) => ({
      id: row.id,
      label: row.label,
      count: Number(row.count) || 0,
    }));
  }

  getCardLibraryFacetCounts(params: { limit?: number } = {}): {
    types: Array<{ id: string; label: string; count: number }>;
    sources: Array<{ id: string; label: string; count: number }>;
    tags: Array<{ id: string; label: string; count: number }>;
    grades: Array<{ id: string; label: string; count: number }>;
    schemas: Array<{ id: string; label: string; count: number }>;
    validationStates: Array<{ id: string; label: string; count: number }>;
    mediaKinds: Array<{ id: string; label: string; count: number }>;
  } {
    return {
      types: this.countCardLibraryFacetValues('type', params.limit),
      sources: this.countCardLibraryFacetValues('source', params.limit),
      tags: this.countCardLibraryFacetValues('tag', params.limit),
      grades: this.countCardLibraryFacetValues('grade', params.limit),
      schemas: this.countCardLibraryFacetValues('schema', params.limit),
      validationStates: this.countCardLibraryFacetValues('validation', params.limit),
      mediaKinds: this.countCardLibraryFacetValues('media-kind', params.limit),
    };
  }

  clearMasterLedgerProjectionImport(params: { artifactDigest?: string } = {}): { deleted: number } {
    if (!this.db) throw new Error('Database not initialized');
    const where: string[] = [`json_extract(metadata_json, '$.masterLedgerImport.projectionOnly') = 1`];
    const queryParams: unknown[] = [];
    if (params.artifactDigest) {
      where.push(`json_extract(metadata_json, '$.masterLedgerImport.artifactDigest') = ?`);
      queryParams.push(params.artifactDigest);
    }
    const rows = this.db
      .prepare(`SELECT id FROM cards WHERE ${where.join(' AND ')}`)
      .all(...queryParams) as Array<{ id: string }>;
    if (rows.length === 0) return { deleted: 0 };

    const transaction = this.db.transaction(() => {
      const deleteFts = this.db!.prepare(`DELETE FROM card_fts WHERE id = ?`);
      const deleteFacets = this.db!.prepare(`DELETE FROM card_facet_values WHERE card_id = ?`);
      const deleteRefs = this.db!.prepare(`DELETE FROM card_source_refs WHERE card_id = ?`);
      const deleteCard = this.db!.prepare(`DELETE FROM cards WHERE id = ?`);
      for (const row of rows) {
        deleteFts.run(row.id);
        deleteFacets.run(row.id);
        deleteRefs.run(row.id);
        deleteCard.run(row.id);
      }
    });
    transaction();
    return { deleted: rows.length };
  }
}

/**
 * Factory function to create a SqliteAdapter
 */
export function createSqliteAdapter(dbPath: string): SqliteAdapter {
  return new SqliteAdapter(dbPath);
}
