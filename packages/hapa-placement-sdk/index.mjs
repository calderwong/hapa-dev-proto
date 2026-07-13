import {
  PROTOCOL,
  SCHEMAS,
  migrateLegacyEntityRef as canonicalMigrateEntityRef,
  migrateLegacyFormation as canonicalMigrateFormation,
  validateEntityRef as canonicalValidateEntityRef,
  validateFormation as canonicalValidateFormation,
} from '@hapa/overcard/core';

export const SDK_VERSION = '0.1.0';
export const ENTITY_REF_SCHEMA = 'hapa.entity-ref.v1';
export const FORMATION_SCHEMA = 'hapa.formation.v1';
export const SDK_PROTOCOL = 'hapa.placement-sdk.v1';
export const CANONICAL_PROTOCOL = PROTOCOL;
export const CANONICAL_ENTITY_REF_SCHEMA = SCHEMAS.entityRef;
export const CANONICAL_FORMATION_SCHEMA = SCHEMAS.formation;

const COMPAT_AUTHOR = {
  schema: SCHEMAS.entityRef,
  sourceSystem: '@hapa/placement-sdk-compat',
  entityType: 'node',
  entityId: 'legacy-import',
  availability: 'available',
};

export function validateEntityRef(value) {
  if (value?.schema !== ENTITY_REF_SCHEMA && value?.schema !== SCHEMAS.entityRef) return ['entity_ref_schema_unsupported'];
  try {
    const result = canonicalValidateEntityRef(value?.schema === SCHEMAS.entityRef ? value : canonicalMigrateEntityRef(value));
    return result.ok ? [] : result.issues.map((issue) => issue.code);
  } catch {
    return ['entity_ref_invalid'];
  }
}

export function validateFormation(value) {
  if (value?.schema !== FORMATION_SCHEMA && value?.schema !== SCHEMAS.formation) return ['formation_schema_unsupported'];
  try {
    const canonical = value?.schema === SCHEMAS.formation
      ? value
      : canonicalMigrateFormation(value, COMPAT_AUTHOR, value?.updatedAt || value?.createdAt || new Date(0).toISOString());
    const result = canonicalValidateFormation(canonical);
    return result.ok ? [] : result.issues.map((issue) => `${issue.code}:${issue.path}`);
  } catch {
    return ['formation_invalid'];
  }
}

export function negotiatePlacementProtocol(remote = {}) {
  const schemas = Array.isArray(remote.schemas) ? remote.schemas : [];
  const protocols = Array.isArray(remote.protocols) ? remote.protocols : [];
  const canonical = protocols.includes(CANONICAL_PROTOCOL) && schemas.includes(CANONICAL_FORMATION_SCHEMA);
  const legacy = protocols.includes(SDK_PROTOCOL) && schemas.includes(FORMATION_SCHEMA);
  const compatible = canonical || legacy;
  return {
    compatible,
    protocol: canonical ? CANONICAL_PROTOCOL : legacy ? SDK_PROTOCOL : null,
    sharedSchemas: [CANONICAL_ENTITY_REF_SCHEMA, CANONICAL_FORMATION_SCHEMA, ENTITY_REF_SCHEMA, FORMATION_SCHEMA].filter((schema) => schemas.includes(schema)),
    reason: compatible ? canonical ? 'canonical_overcard' : 'legacy_compatibility_shim' : 'remote_does_not_support_overcard_formation',
  };
}

export function exportFormation(manifest) {
  const issues = validateFormation(manifest);
  if (issues.length) throw new Error(issues.join(','));
  return JSON.stringify({ schema: 'hapa.formation.export.v1', sdkVersion: SDK_VERSION, canonicalProtocol: CANONICAL_PROTOCOL, exportedAt: new Date().toISOString(), manifest }, null, 2);
}

export function importFormation(raw) {
  const value = typeof raw === 'string' ? JSON.parse(raw) : raw;
  const manifest = value?.schema === 'hapa.formation.export.v1' ? value.manifest : value;
  const issues = validateFormation(manifest);
  if (issues.length) throw new Error(issues.join(','));
  return manifest;
}

export function createFormationDeepLink({ nodeId = 'local', formationId, revision, surface = 'formations' }) {
  if (!formationId) throw new Error('formationId_required');
  const query = new URLSearchParams({ nodeId, formationId, surface });
  if (revision != null) query.set('revision', String(revision));
  return `hapa://formation/open?${query}`;
}

export function parseFormationDeepLink(input) {
  const url = new URL(input);
  if (url.protocol !== 'hapa:' || url.hostname !== 'formation' || url.pathname !== '/open') throw new Error('formation_deep_link_invalid');
  const formationId = url.searchParams.get('formationId');
  if (!formationId) throw new Error('formationId_required');
  return {
    nodeId: url.searchParams.get('nodeId') || 'local',
    formationId,
    revision: url.searchParams.has('revision') ? Number(url.searchParams.get('revision')) : undefined,
    surface: url.searchParams.get('surface') || 'formations',
  };
}

export class PlacementRegistry {
  #slots = new Map();
  #processes = new Map();
  #renderers = new Map();
  #behaviors = new Map();
  registerSlot(value) { if (!value?.id) throw new Error('slot_id_required'); this.#slots.set(value.id, value); }
  registerProcess(value) { if (!value?.id) throw new Error('process_id_required'); this.#processes.set(value.id, value); }
  registerRenderer(value) { if (!value?.id) throw new Error('renderer_id_required'); this.#renderers.set(value.id, value); }
  registerBehavior(value) { if (!value?.id) throw new Error('behavior_id_required'); this.#behaviors.set(value.id, value); }
  capabilities() {
    return {
      protocols: [CANONICAL_PROTOCOL, SDK_PROTOCOL],
      schemas: [CANONICAL_ENTITY_REF_SCHEMA, CANONICAL_FORMATION_SCHEMA, ENTITY_REF_SCHEMA, FORMATION_SCHEMA],
      slots: [...this.#slots.values()],
      processes: [...this.#processes.values()],
      renderers: [...this.#renderers.values()],
      behaviors: [...this.#behaviors.values()],
      compatibilityShim: true,
    };
  }
}
