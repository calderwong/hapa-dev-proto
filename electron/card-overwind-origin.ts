import crypto from 'crypto';
import path from 'path';
import Database from 'better-sqlite3';

type Json = Record<string, any>;

const ORIGIN = 'hapa-dev-proto';
const b64 = (value: string) => Buffer.from(value, 'utf8').toString('base64url');
const canonical = (value: any): string => {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${canonical(value[key])}`).join(',')}}`;
};
const digest = (value: any) => `sha256:${crypto.createHash('sha256').update(canonical(value)).digest('hex')}`;
const globalId = (origin: string, localId: string) => `hapa-card:v1:${b64(origin)}:${b64(localId)}`;
const nativeAlias = (origin: string, localId: string) => `hapa-native:v1:${b64(origin)}:${b64(localId)}`;
const nowIso = () => new Date().toISOString();
const text = (...values: any[]) => values.find((value) => typeof value === 'string' && value.trim())?.trim();

export type DevProtoCaptureContext = {
  coreName?: string;
  coreKey?: string;
  coreLength?: number;
  sourceKind?: 'hypercore' | 'atlas' | 'master-ledger';
  occurredAt?: string;
  eventType?: string;
  actorId?: string;
  actorType?: 'human' | 'agent' | 'service' | 'system';
  payload?: Json;
};

const makeEnvelope = (record: Json, context: DevProtoCaptureContext, revision: number, eventId?: string) => {
  const localId = text(record.masterCardId, record.cardId, record.id, record.stableKey, record.coreName, context.coreName);
  if (!localId) throw new Error('Dev Proto Card requires a native identity');
  const cardId = globalId(ORIGIN, localId);
  const aliases = [nativeAlias(ORIGIN, localId), record.masterCardId, record.stableKey, record.stableKeyDigest,
    record.cardId, record.id, record.coreKey, context.coreKey].filter((value, index, all) => typeof value === 'string' && value && all.indexOf(value) === index).sort();
  const occurredAt = context.occurredAt || text(record.updatedAt, record.createdAt) || nowIso();
  return {
    schema: 'hapa.card.envelope.v1', card_id: cardId,
    identity: { global_id: cardId, origin_node: ORIGIN, origin_local_id: localId, aliases },
    card_type: text(record.typeId, record.typeName, record.cardType, record.type) || 'standard',
    title: text(record.title, record.name, record.cardRecord?.title, record.cardRecord?.name) || localId,
    summary: text(record.summary, record.excerpt, record.lore, record.contentText) || '',
    owner: text(record.owner, record.ownerId, record.actor) || ORIGIN,
    actor: text(record.actor, context.actorId) || ORIGIN,
    truth: { state: 'origin-acknowledged', record_owner: ORIGIN },
    visibility: text(record.visibility) || 'fleet', revision: { number: revision, event_id: eventId || null },
    provenance: {
      created_by_node: ORIGIN,
      source_schema: context.sourceKind === 'atlas' ? 'hapa.atlas.entity.v2' : 'hapa.dev-proto.card-record.v1',
      source_ref: context.sourceKind === 'atlas'
        ? `atlas://${localId}`
        : `hypercore://${context.coreKey || context.coreName || 'unknown'}/${context.coreLength ?? 'unknown'}`,
      native: {
        masterCardId: record.masterCardId || null, stableKey: record.stableKey || null,
        stableKeyDigest: record.stableKeyDigest || null, coreName: context.coreName || record.coreName || null,
        coreKey: context.coreKey || record.coreKey || null, coreLength: context.coreLength ?? null,
        productionLineage: record.productionLineage || record.lineage || record.provenance || null,
      },
    },
    timestamps: { origin_created_at: text(record.createdAt) || occurredAt, origin_updated_at: occurredAt, acknowledged_at: occurredAt },
    content: { authoritative: record, digest: digest(record) }, projections: {}, derived: {},
  };
};

const makeEvent = (record: Json, context: DevProtoCaptureContext, sequence: number, revision: number,
  previousDigest: string | null, previousEventId: string | null) => {
  const envelope = makeEnvelope(record, context, revision);
  const eventType = context.eventType || (record.deleted || record.isDeleted || record.status === 'deleted'
    ? 'card.tombstoned' : revision === 1 ? 'card.created' : 'card.revised');
  const body = context.payload || (eventType === 'card.created' || eventType === 'card.revised'
    ? { card: envelope }
    : eventType === 'card.tombstoned' ? { reason: text(record.deleteReason) || 'source tombstone' }
    : {});
  const contentDigest = digest(body);
  const suffix = crypto.createHash('sha256').update(canonical([ORIGIN, sequence, envelope.card_id, eventType, contentDigest])).digest('hex').slice(0, 24);
  const eventId = `hapa-card-event:v1:${b64(ORIGIN)}:${String(sequence).padStart(20, '0')}:${suffix}`;
  const occurredAt = context.occurredAt || text(record.updatedAt, record.createdAt) || nowIso();
  const packet: Json = {
    schema: 'hapa.card.event.v1', event_id: eventId, event_type: eventType, card_id: envelope.card_id,
    origin: { node: ORIGIN, sequence },
    causality: { correlation_id: `dev-proto:${context.coreName || context.sourceKind || 'card'}:${envelope.identity.origin_local_id}`,
      causation_id: revision === 1 ? null : previousEventId, lamport: sequence },
    actor: { id: context.actorId || ORIGIN, type: context.actorType || 'service' },
    revision: { expected: revision - 1, resulting: revision },
    digests: { previous_event: previousDigest, content: contentDigest, event: null },
    occurred_at: occurredAt, received_at: occurredAt, visibility: envelope.visibility, payload: body,
  };
  const unsigned = structuredClone(packet); delete unsigned.digests.event;
  packet.digests.event = digest(unsigned);
  return packet;
};

export class DevProtoOverwindOrigin {
  private db: Database.Database;
  public readonly dbPath: string;
  public readonly originNode: string;
  constructor(dbPath: string, originNode = ORIGIN) {
    this.dbPath = dbPath;
    this.originNode = originNode;
    this.db = new Database(dbPath); this.db.pragma('journal_mode = WAL');
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS origin_events(event_id TEXT PRIMARY KEY, origin_sequence INTEGER UNIQUE NOT NULL,
        card_id TEXT NOT NULL, revision INTEGER NOT NULL, event_digest TEXT NOT NULL, source_fingerprint TEXT UNIQUE NOT NULL,
        event_json TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'pending', attempts INTEGER NOT NULL DEFAULT 0,
        last_error TEXT, receipt_json TEXT, created_at TEXT NOT NULL, acknowledged_at TEXT);
      CREATE TABLE IF NOT EXISTS origin_heads(card_id TEXT PRIMARY KEY, revision INTEGER NOT NULL, event_id TEXT NOT NULL, event_digest TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS origin_repairs(id INTEGER PRIMARY KEY AUTOINCREMENT, source_fingerprint TEXT, reason TEXT NOT NULL, detail TEXT, created_at TEXT NOT NULL, resolved_at TEXT);
    `);
  }
  close() { this.db.close(); }
  capture(record: Json, context: DevProtoCaptureContext = {}) {
    const sourceFingerprint = digest({ sourceKind: context.sourceKind || 'hypercore', coreName: context.coreName || null,
      coreKey: context.coreKey || null, coreLength: context.coreLength ?? null, record });
    const existing = this.db.prepare('SELECT event_id,state FROM origin_events WHERE source_fingerprint=?').get(sourceFingerprint) as any;
    if (existing) return { ok: true, outcome: 'idempotent_duplicate', eventId: existing.event_id, state: existing.state };
    const probe = makeEnvelope(record, context, 1);
    const head = this.db.prepare('SELECT * FROM origin_heads WHERE card_id=?').get(probe.card_id) as any;
    const sequence = Number((this.db.prepare('SELECT coalesce(max(origin_sequence),0) n FROM origin_events').get() as any).n) + 1;
    const revision = Number(head?.revision || 0) + 1;
    const event = makeEvent(record, context, sequence, revision, head?.event_digest || null, head?.event_id || null);
    this.db.transaction(() => {
      this.db.prepare(`INSERT INTO origin_events(event_id,origin_sequence,card_id,revision,event_digest,source_fingerprint,event_json,created_at)
        VALUES(?,?,?,?,?,?,?,?)`).run(event.event_id, sequence, event.card_id, revision, event.digests.event, sourceFingerprint, canonical(event), nowIso());
      this.db.prepare(`INSERT INTO origin_heads(card_id,revision,event_id,event_digest) VALUES(?,?,?,?) ON CONFLICT(card_id)
        DO UPDATE SET revision=excluded.revision,event_id=excluded.event_id,event_digest=excluded.event_digest`)
        .run(event.card_id, revision, event.event_id, event.digests.event);
    })();
    return { ok: true, outcome: 'committed_pending_ack', event };
  }
  recordRepair(sourceFingerprint: string, reason: string, detail?: string) {
    this.db.prepare('INSERT INTO origin_repairs(source_fingerprint,reason,detail,created_at) VALUES(?,?,?,?)').run(sourceFingerprint, reason, detail || null, nowIso());
  }
  pending(limit = 100) { return (this.db.prepare("SELECT event_json FROM origin_events WHERE state='pending' ORDER BY origin_sequence LIMIT ?").all(limit) as any[]).map((row) => JSON.parse(row.event_json)); }
  async upload(baseUrl: string, token: string, limit = 100) {
    const events = this.pending(limit); if (!events.length) return { ok: true, sent: 0, acknowledged: 0 };
    try {
      const response = await fetch(`${baseUrl.replace(/\/$/, '')}/v1/cards/events/batch`, { method: 'POST', headers: {
        'content-type': 'application/json', authorization: `Bearer ${token}`, 'x-hapa-origin-node': this.originNode }, body: JSON.stringify({ events }) });
      const payload: any = await response.json(); const results = new Map((payload.results || []).map((item: any) => [item.event_id, item]));
      this.db.transaction(() => { for (const event of events) { const result: any = results.get(event.event_id);
        if (result?.durable && ['accepted','idempotent_duplicate'].includes(result.outcome)) this.db.prepare("UPDATE origin_events SET state='acknowledged',receipt_json=?,acknowledged_at=?,last_error=NULL WHERE event_id=?").run(canonical(result),nowIso(),event.event_id);
        else this.db.prepare('UPDATE origin_events SET attempts=attempts+1,last_error=? WHERE event_id=?').run(result?.outcome || `http_${response.status}`,event.event_id); } })();
      return { ok: payload.ok === true, sent: events.length, acknowledged: [...results.values()].filter((r: any) => r.durable && ['accepted','idempotent_duplicate'].includes(r.outcome)).length, response: payload };
    } catch (error: any) { this.db.transaction(() => { for (const event of events) this.db.prepare('UPDATE origin_events SET attempts=attempts+1,last_error=? WHERE event_id=?').run(error?.message || String(error),event.event_id); })(); return { ok:false,sent:events.length,acknowledged:0,error:error?.message || String(error) }; }
  }
  health() {
    const sourceHead = Number((this.db.prepare('SELECT coalesce(max(origin_sequence),0) n FROM origin_events').get() as any).n);
    const acknowledgedHead = Number((this.db.prepare("SELECT coalesce(max(origin_sequence),0) n FROM origin_events WHERE state='acknowledged'").get() as any).n);
    const pending = (this.db.prepare("SELECT origin_sequence FROM origin_events WHERE state='pending' ORDER BY origin_sequence").all() as any[]).map((r) => r.origin_sequence);
    return { ok: Number((this.db.prepare('SELECT count(*) n FROM origin_repairs WHERE resolved_at IS NULL').get() as any).n) === 0,
      schema:'hapa.card.dev-proto-origin-health.v1', originNode:this.originNode, sourceHead, acknowledgedHead, pending,
      failures:Number((this.db.prepare("SELECT count(*) n FROM origin_events WHERE last_error IS NOT NULL").get() as any).n),
      repairs:Number((this.db.prepare('SELECT count(*) n FROM origin_repairs WHERE resolved_at IS NULL').get() as any).n) };
  }
}

const adapters = new Map<string, DevProtoOverwindOrigin>();
export function captureDevProtoCardAppend(input: { storageDir: string; coreName: string; coreKey?: string; coreLength: number; data: string }) {
  const record = JSON.parse(input.data); const dbPath = path.join(input.storageDir, 'overwind-origin-outbox.sqlite3');
  let adapter = adapters.get(dbPath); if (!adapter) { adapter = new DevProtoOverwindOrigin(dbPath); adapters.set(dbPath, adapter); }
  return adapter.capture(record, { coreName: input.coreName, coreKey: input.coreKey, coreLength: input.coreLength, sourceKind:'hypercore' });
}

export function recordDevProtoOverwindRepair(input: { storageDir: string; sourceFingerprint: string; reason: string; detail?: string }) {
  const dbPath = path.join(input.storageDir, 'overwind-origin-outbox.sqlite3');
  let adapter = adapters.get(dbPath); if (!adapter) { adapter = new DevProtoOverwindOrigin(dbPath); adapters.set(dbPath, adapter); }
  adapter.recordRepair(input.sourceFingerprint, input.reason, input.detail);
}
