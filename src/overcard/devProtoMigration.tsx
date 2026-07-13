import { useEffect, useRef } from 'react';
import {
  createCollectionLedger,
  createPlacementLedger,
  migrateLegacyEntityRef,
  migrateLegacyFormation,
  planLegacyMigration,
  setActiveHand,
  type EntityCollection,
  type EntityRef,
  type Formation,
  type LegacyMigrationAdapter,
  type Placement,
  type Attachment,
} from '@hapa/overcard/core';
import { useOvercardSnapshot, useOvercardStore } from '@hapa/overcard/react';

export const DEVPROTO_MIGRATION_ID = 'hapa-dev-proto-overcard';
export const DEVPROTO_MIGRATION_VERSION = 1;
export const DEVPROTO_LEGACY_KEYS = ['hapa-card-hand', 'hapa.overlayCards.v1', 'hapa.menuStacks.v1', 'hapa.formation-control-plane.v1'] as const;
const RECEIPT_KEY = `hapa.overcard.migration.${DEVPROTO_MIGRATION_ID}.v${DEVPROTO_MIGRATION_VERSION}.receipt`;
const BACKUP_KEY = `hapa.overcard.migration.${DEVPROTO_MIGRATION_ID}.v${DEVPROTO_MIGRATION_VERSION}.backup`;

type LegacyBundle = Record<string, unknown> & { schema: 'hapa.devproto.legacy-bundle.v1'; electronControlPlane?: unknown };

export function readDevProtoLegacyBundle(storage: Pick<Storage, 'getItem'>, electronControlPlane?: unknown): LegacyBundle {
  const bundle: LegacyBundle = { schema: 'hapa.devproto.legacy-bundle.v1', electronControlPlane };
  for (const key of DEVPROTO_LEGACY_KEYS) {
    const raw = storage.getItem(key);
    if (raw == null) continue;
    try { bundle[key] = JSON.parse(raw); } catch { bundle[key] = { invalidJson: raw }; }
  }
  return bundle;
}

export function createDevProtoLegacyAdapter(actor: EntityRef, at: string): LegacyMigrationAdapter {
  return {
    id: 'hapa-dev-proto-legacy-state', version: DEVPROTO_MIGRATION_VERSION, sourceSchemas: ['hapa.devproto.legacy-bundle.v1'],
    inspect(source) { return { supported: !!source.value && typeof source.value === 'object' && !Array.isArray(source.value) }; },
    convert(source) {
      const bundle = source.value as LegacyBundle;
      const hand = Array.isArray(bundle['hapa-card-hand']) ? bundle['hapa-card-hand'] as Record<string, unknown>[] : [];
      const browserControl = asRecord(bundle['hapa.formation-control-plane.v1']);
      const electronControl = asRecord(bundle.electronControlPlane);
      const control = preferredControlPlane(browserControl, electronControl);
      const legacyCollections = asRecord(asRecord(control.handDeck).collections);
      const collections: EntityCollection[] = Object.values(legacyCollections).map((value) => migrateCollection(value, at)).filter(Boolean) as EntityCollection[];
      const personal: EntityCollection = {
        schema: 'hapa.entity-collection.v2', id: 'operator:local-operator:personal-hand', sourceSystem: 'hapa-dev-proto',
        owner: { kind: 'operator', id: 'local-operator' }, kind: 'hand', name: 'My Hand',
        members: hand.map((card) => migrateLegacyEntityRef({ ...card, id: card.cardId ?? card.id, kind: card.kind ?? 'card', source: card.source ?? 'hapa-card-hand', availability: 'available' })),
        capacity: 7, visibility: 'private', revision: 1, updatedAt: at, activeForSurfaces: ['hapa-dev-proto'],
      };
      const withoutOldPersonal = collections.filter((item) => item.id !== 'personal-hand' && item.kind !== 'hand');
      let collectionLedger = createCollectionLedger([personal, ...withoutOldPersonal]);
      collectionLedger = setActiveHand(collectionLedger, { surfaceId: 'hapa-dev-proto', collectionId: personal.id, expectedRevision: 0, actor: actor.entityId, at, provenance: { source: 'legacy-migration', actor: actor.entityId, createdAt: at, traceId: 'devproto-personal-hand' } }).state;

      const placements: Placement[] = [];
      const attachments: Attachment[] = [];
      migrateOverlay(bundle['hapa.overlayCards.v1'], placements, actor, at);
      migrateMenuStacks(bundle['hapa.menuStacks.v1'], placements, attachments, actor, at);
      const placementLedger = createPlacementLedger({ placements, attachments });
      const formations = mergeFormations(browserControl, electronControl, actor, at);
      return [
        { kind: 'collection-ledger', id: 'canonical', value: collectionLedger as never },
        { kind: 'placement-ledger', id: 'canonical', value: placementLedger as never },
        ...Object.values(formations).map((formation) => ({ kind: 'formation', id: formation.id, value: formation as never })),
      ];
    },
  };
}

export function DevProtoOvercardMigration() {
  const snapshot = useOvercardSnapshot();
  const store = useOvercardStore();
  const started = useRef(false);
  useEffect(() => {
    if (snapshot.status !== 'ready' || started.current || localStorage.getItem(RECEIPT_KEY)) return;
    started.current = true;
    void (async () => {
      const electronControlPlane = await window.electronAPI?.formationGetState?.().catch(() => undefined);
      const bundle = readDevProtoLegacyBundle(localStorage, electronControlPlane);
      const rawBackup = Object.fromEntries(DEVPROTO_LEGACY_KEYS.map((key) => [key, localStorage.getItem(key)]));
      localStorage.setItem(BACKUP_KEY, JSON.stringify({ schema: 'hapa.overcard-browser-backup.v1', createdAt: new Date().toISOString(), values: rawBackup, electronControlPlane }));
      const author: EntityRef = { schema: 'hapa.entity-ref.v2', sourceSystem: 'hapa-dev-proto', entityType: 'avatar', entityId: 'local-operator', availability: 'available', label: 'Local Operator' };
      const existing = {
        ...(Object.keys(snapshot.collections.collections).length ? { 'collection-ledger:canonical': { kind: 'collection-ledger', id: 'canonical', value: snapshot.collections as never } } : {}),
        ...(Object.keys(snapshot.placement.placements).length || Object.keys(snapshot.placement.attachments).length ? { 'placement-ledger:canonical': { kind: 'placement-ledger', id: 'canonical', value: snapshot.placement as never } } : {}),
        ...Object.fromEntries(Object.values(snapshot.formations).map((formation) => [`formation:${formation.id}`, { kind: 'formation', id: formation.id, value: formation as never }])),
      };
      const plan = await planLegacyMigration({ migrationId: DEVPROTO_MIGRATION_ID, version: DEVPROTO_MIGRATION_VERSION, sources: [{ id: 'devproto-browser-electron', location: 'localStorage+electron/formations/control-plane.json', schema: bundle.schema, value: bundle as never }], adapters: [createDevProtoLegacyAdapter(author, new Date().toISOString())], existing, checksum });
      if (!plan.review.length) for (const write of plan.writes) await store.dispatch('state.upsert', { record: { kind: write.kind, id: write.id, value: write.value, summary: `Migrated ${write.sourceId}` } });
      localStorage.setItem(RECEIPT_KEY, JSON.stringify({ schema: 'hapa.overcard-browser-migration-receipt.v1', status: plan.review.length ? 'review_required' : plan.writes.length ? 'applied' : 'no_change', plan, backupKey: BACKUP_KEY, rollback: 'Restore each legacy key from backup.values; retain legacy readers for one release.' }));
    })().catch((error) => { started.current = false; console.error('[overcard-migration]', error); });
  }, [snapshot, store]);
  return null;
}

function migrateCollection(value: unknown, at: string): EntityCollection | null {
  const input = asRecord(value); if (!input.id) return null;
  return { schema: 'hapa.entity-collection.v2', id: String(input.id), sourceSystem: 'hapa-dev-proto', owner: { kind: 'operator', id: 'local-operator' }, kind: input.kind === 'set' ? 'set' : input.kind === 'hand' ? 'hand' : 'deck', name: String(input.name ?? input.id), members: Array.isArray(input.members) ? input.members.map((member) => migrateLegacyEntityRef(member)) : [], visibility: input.visibility === 'public' || input.visibility === 'shared' ? input.visibility : 'private', revision: Math.max(1, Number(input.revision) || 1), updatedAt: String(input.updatedAt ?? at) };
}
function migrateOverlay(value: unknown, placements: Placement[], actor: EntityRef, at: string) {
  const input = asRecord(value); const items = Array.isArray(input.items) ? input.items as Record<string, unknown>[] : []; const z = asRecord(input.zOffsets); const poses = asRecord(input.poses);
  for (const item of items) { const data = asRecord(item.data); const id = String(item.id ?? data.cardId ?? 'unknown'); const pose = asRecord(poses[id]); placements.push(makePlacement(`legacy-overlay:${id}`, migrateLegacyEntityRef({ ...data, id: data.cardId ?? data.id ?? id, kind: data.kind ?? 'card', source: item.type ?? 'overlay' }), { surfaceId: 'hapa-dev-proto:overlay', zoneId: 'field', pose: { x: Number(item.tx) || 0, y: Number(item.ty) || 0, z: Number(z[id]) || 0, scale: Number(pose.scale) || 1 } }, 'move', actor, at)); }
}
function migrateMenuStacks(value: unknown, placements: Placement[], attachments: Attachment[], actor: EntityRef, at: string) {
  const stacks = asRecord(value); for (const [path, raw] of Object.entries(stacks)) for (const [index, entry] of (Array.isArray(raw) ? raw : []).entries()) { const item = asRecord(entry); const entity = migrateLegacyEntityRef({ ...item, id: item.cardId ?? item.id, kind: item.kind ?? 'card', source: item.source ?? 'menu-stack' }); const id = `legacy-menu:${encodeURIComponent(path)}:${index}:${entity.entityId}`; placements.push(makePlacement(id, entity, { surfaceId: 'hapa-dev-proto:menu', zoneId: path, slotId: `${path}:${index}` }, 'copy', actor, at)); attachments.push({ schema: 'hapa.attachment.v1', id: `${id}:attachment`, entity, host: { nodeId: 'hapa-dev-proto', hostId: path, socketId: `${path}:${index}` }, mode: 'view-context', status: 'active', placementId: id, revision: 1, createdAt: at, createdBy: actor.entityId, updatedAt: at, provenance: { source: 'hapa.menuStacks.v1', actor: actor.entityId, createdAt: at, traceId: id } }); }
}
function mergeFormations(browser: Record<string, unknown>, electron: Record<string, unknown>, actor: EntityRef, at: string) { const values = [...Object.values(asRecord(browser.formations)), ...Object.values(asRecord(electron.formations))]; const result: Record<string, Formation> = {}; for (const value of values) { try { const formation = migrateLegacyFormation(value, actor, at); if (!result[formation.id] || formation.revision >= result[formation.id].revision) result[formation.id] = formation; } catch { /* review is represented by source conversion failure only for wholly invalid bundles */ } } return result; }
function preferredControlPlane(a: Record<string, unknown>, b: Record<string, unknown>) { const max = (x: Record<string, unknown>) => Math.max(0, ...Object.values(asRecord(x.formations)).map((f) => Number(asRecord(f).revision) || 0)); return max(b) > max(a) ? b : a; }
function makePlacement(id: string, entity: EntityRef, destination: NonNullable<Placement['destination']>, operation: Placement['operation'], actor: EntityRef, at: string): Placement { return { schema: 'hapa.placement.v2', id, entity, operation, origin: null, destination, status: 'active', revision: 1, updatedAt: at, updatedBy: actor.entityId, provenance: { source: 'legacy-migration', actor: actor.entityId, createdAt: at, traceId: id } }; }
function asRecord(value: unknown): Record<string, any> { return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, any> : {}; }
async function checksum(value: unknown) { const bytes = new TextEncoder().encode(stable(value)); const digest = await crypto.subtle.digest('SHA-256', bytes); return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join(''); }
function stable(value: any): string { if (value === null || typeof value !== 'object') return JSON.stringify(value); if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`; return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stable(value[key])}`).join(',')}}`; }
