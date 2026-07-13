import { PROTOCOL, SCHEMAS, type CapabilityEnvelope } from '@hapa/overcard/core';

/** The exact discovery envelope returned by Electron, HTTP, and embedded in signed P2P presence. */
export const LOCAL_FORMATION_NODE_CAPABILITIES: CapabilityEnvelope = Object.freeze({
  schema: SCHEMAS.capabilityEnvelope,
  protocol: PROTOCOL,
  packageVersion: '0.1.0',
  nodeId: 'hapa-dev-proto',
  installed: true,
  running: true,
  trusted: false,
  compatible: true,
  authorized: false,
  schemas: Object.values(SCHEMAS),
  renderers: ['hapa-ag-overcard', 'hapa-3d-nexus', 'semantic-list'],
  hostTargets: [
    { nodeId: 'hapa-dev-proto', hostId: 'hell-week', processId: 'hell-week' },
    { nodeId: 'hapa-dev-proto', hostId: 'chat', processId: 'chat' },
  ],
  processes: ['hell-week', 'chat'],
  reasons: ['Discovery confirms compatibility only; trust and authorization require explicit node-matched grants.'],
});

export const LOCAL_FORMATION_SLOT_IDS = ['hell-week:manager', 'hell-week:context', 'hell-week:card-author', 'hell-week:media', 'hell-week:reviewer', 'hell-week:policy', 'hell-week:output', 'chat:responder'] as const;
export const LOCAL_FORMATION_BEHAVIOR_ADAPTERS = ['inspect-lineage', 'open-library'] as const;
export const LOCAL_FORMATION_LIMITS = { maxFormationMembers: 10_000, maxManifestBytes: 2 * 1024 * 1024 } as const;

export interface FormationNodeRecordLike { nodeId: string; trust: string; availability: string; compatible: boolean; capabilities: string[]; sharedCapabilities?: string[] }
export function deriveFormationNodeHosting(record: FormationNodeRecordLike, requirements: { processAdapter?: string; renderer?: string } = {}) {
  const installed = record.capabilities.includes(PROTOCOL) || (record.capabilities.includes('placement-sdk-v1') && record.capabilities.includes('formation-manifest-v1'));
  const running = record.availability === 'online';
  const trusted = record.trust === 'trusted' || record.trust === 'self';
  const compatible = record.compatible && installed;
  const missing: string[] = [];
  if (!installed) missing.push('Overcard protocol');
  if (!running) missing.push(`node ${record.availability}`);
  if (!trusted) missing.push('trust approval');
  if (!record.compatible) missing.push('P2P protocol compatibility');
  if (requirements.processAdapter && !record.capabilities.includes(`process:${requirements.processAdapter}`)) missing.push(`process adapter ${requirements.processAdapter}`);
  if (requirements.renderer && !record.capabilities.includes(`renderer:${requirements.renderer}`)) missing.push(`renderer ${requirements.renderer}`);
  return { nodeId: record.nodeId, installed, running, trusted, compatible, authorized: false, available: installed && running && compatible, canActivate: installed && running && compatible && trusted && missing.length === 0, missing, explanation: missing.length ? `Cannot host: ${missing.join(', ')}.` : 'Compatible and trusted; explicit authorization is still required.' };
}
