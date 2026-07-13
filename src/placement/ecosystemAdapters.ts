import type { FormationManifest } from './services.ts';
import type { Formation } from '@hapa/overcard/core';

type PortableFormation = FormationManifest | Formation;
const memberId = (member: PortableFormation['members'][number]) => 'entityId' in member.entity ? member.entity.entityId : member.entity.id;

export type HapaSurfaceAdapterId = 'hapa-ag' | 'avatar-builder' | 'avatar-node' | 'agent-registry' | 'node-space';
export interface HapaSurfaceAdapter {
  id: HapaSurfaceAdapterId;
  label: string;
  scheme: string;
  renderer: string;
  semanticEdits: Array<'role' | 'group' | 'binding' | 'status'>;
  localEdits: Array<'position' | 'camera' | 'hud'>;
  requiredNode?: string;
}

export const HAPA_SURFACE_ADAPTERS: HapaSurfaceAdapter[] = [
  { id: 'hapa-ag', label: 'Hapa AG', scheme: 'hapa://formation/open', renderer: 'hapa-ag-overcard', semanticEdits: ['role', 'group', 'binding', 'status'], localEdits: ['position', 'hud'] },
  { id: 'avatar-builder', label: 'Avatar Builder', scheme: 'hapa-avatar-builder://formation/open', renderer: 'avatar-builder-list', semanticEdits: ['role', 'group'], localEdits: ['position'], requiredNode: 'hapa-avatar-builder' },
  { id: 'avatar-node', label: 'Avatar Node', scheme: 'hapa-avatar-node://formation/open', renderer: 'avatar-runtime-list', semanticEdits: ['binding', 'status'], localEdits: [], requiredNode: 'hapa-avatar-node' },
  { id: 'agent-registry', label: 'Agent Registry', scheme: 'hapa-agent-registry://formation/open', renderer: 'agent-registry-list', semanticEdits: ['binding', 'status'], localEdits: [], requiredNode: 'hapa-agent-registry-node' },
  { id: 'node-space', label: 'Node Space', scheme: 'hapa-node-space://formation/open', renderer: 'node-space-3d', semanticEdits: ['role', 'group'], localEdits: ['position', 'camera', 'hud'], requiredNode: 'hapa-spaceship-desktop-hijack' },
];

export function formationSurfaceDeepLink(adapter: HapaSurfaceAdapter, manifest: PortableFormation) {
  const query = new URLSearchParams({ formationId: manifest.id, revision: String(manifest.revision), schema: manifest.schema });
  return `${adapter.scheme}?${query}`;
}

export function projectFormationToSurface(manifest: PortableFormation, adapter: HapaSurfaceAdapter, localLayout: Record<string, unknown> = {}, available = true) {
  return {
    adapterId: adapter.id,
    formationId: manifest.id,
    formationRevision: manifest.revision,
    semantic: {
      name: manifest.name, status: manifest.status,
      members: manifest.members.map((member) => ({ entity: member.entity, role: member.role, groupId: member.groupId })),
      bindings: manifest.bindings,
    },
    local: { renderer: adapter.renderer, layout: localLayout },
    available,
    placeholder: available ? undefined : { label: `${adapter.label} unavailable`, requiredNode: adapter.requiredNode, inspectable: true },
  };
}

export type SurfaceSemanticPatch = { formationId: string; expectedRevision: number; memberId: string; role?: string; groupId?: string; actor: HapaSurfaceAdapterId };
export function applySurfaceSemanticPatch<T extends PortableFormation>(manifest: T, patch: SurfaceSemanticPatch, at: string): T {
  if (patch.formationId !== manifest.id || patch.expectedRevision !== manifest.revision) throw new Error('Formation changed elsewhere. Refresh before applying the surface edit.');
  if (!HAPA_SURFACE_ADAPTERS.find((adapter) => adapter.id === patch.actor)) throw new Error('Unknown surface adapter.');
  return { ...manifest, revision: manifest.revision + 1, updatedAt: at, members: manifest.members.map((member) => memberId(member) === patch.memberId ? { ...member, role: patch.role, groupId: patch.groupId } : member) } as T;
}

export function semanticProjectionJson(projection: ReturnType<typeof projectFormationToSurface>) { return JSON.stringify(projection.semantic); }
