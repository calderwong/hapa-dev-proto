import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useHand } from './HandContext';
import type { DragItem } from './DragCanvasContext';
import { activateResponsibilityBinding, pauseResponsibilityBinding, stageResponsibilityBinding, type PortableEntityRef, type ResponsibilityBinding } from '../placement/contracts.ts';
import {
  activateCollection,
  cloneCollection,
  cloneFormation,
  createHandDeckState,
  exportHandDeckState,
  importHandDeckState,
  reorderCollection,
  upsertCollection,
  validateFormation,
  type EntityCollection,
  type FormationManifest,
  type HandDeckState,
} from '../placement/services.ts';

const STORAGE_KEY = 'hapa.formation-control-plane.v1';

type PersistedControlPlane = {
  schema: 'hapa.formation-control-plane.v1';
  handDeck: HandDeckState;
  formations: Record<string, FormationManifest>;
  activeFormationId?: string;
};

type FormationControlPlaneValue = PersistedControlPlane & {
  createDeck: (name: string, visibility?: 'private' | 'shared') => string;
  cloneDeck: (id: string) => string;
  activateDeck: (id: string) => void;
  addMemberToCollection: (collectionId: string, member: PortableEntityRef) => void;
  removeMemberFromCollection: (collectionId: string, member: PortableEntityRef) => void;
  reorderDeck: (id: string, from: number, to: number) => void;
  exportDecks: () => string;
  importDecks: (raw: string) => void;
  saveOverlayFormation: (name: string, items: DragItem[], roles?: Record<string, string>, bindings?: ResponsibilityBinding[]) => string;
  cloneFormation: (id: string) => string;
  setFormationStatus: (id: string, status: FormationManifest['status']) => void;
  activateFormation: (id: string) => void;
  importFormation: (raw: string) => string;
  exportFormation: (id: string) => string;
  stageResponsibility: (formationId: string, principal: PortableEntityRef, process: PortableEntityRef, role: string, permissions: string[]) => string;
  activateResponsibility: (formationId: string, bindingId: string) => void;
  revokeResponsibility: (formationId: string, bindingId: string) => void;
  pauseResponsibility: (formationId: string, bindingId: string) => void;
  replaceResponsibility: (formationId: string, bindingId: string, principal: PortableEntityRef, process: PortableEntityRef, role: string, permissions: string[]) => string;
  addEntityToFormation: (formationId: string, entity: PortableEntityRef, role?: string) => void;
  promoteNexusConstellation: (input: { id: string; name: string; cardIds: string[]; focusedCardId?: string; cameraPose?: unknown; viewMode?: string; scopeMode?: string; activeLayers?: string[]; notes?: string }) => string;
  updateFormationMembers: (formationId: string, update: (members: FormationManifest['members']) => FormationManifest['members']) => void;
  addFormationGroup: (formationId: string, label: string, memberIds: string[]) => string;
  removeEntityFromFormation: (formationId: string, entityId: string) => void;
};

const FormationControlPlaneContext = createContext<FormationControlPlaneValue | null>(null);

const userRef: PortableEntityRef = {
  schema: 'hapa.entity-ref.v1',
  kind: 'avatar',
  id: 'local-operator',
  label: 'Local Operator',
  availability: 'available',
  source: 'hapa-dev-proto',
};

function loadState(): PersistedControlPlane {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    if (parsed?.schema === 'hapa.formation-control-plane.v1') return parsed;
  } catch { /* migrate to defaults */ }
  return { schema: 'hapa.formation-control-plane.v1', handDeck: createHandDeckState(), formations: {} };
}

function entityFromDragItem(item: DragItem): PortableEntityRef {
  const data = item.data ?? {};
  const rawKind = String(data.kind ?? '').toLowerCase();
  const kind = rawKind === 'avatar' || item.type.includes('PET') ? 'avatar' : rawKind === 'deck' ? 'deck' : rawKind === 'set' ? 'set' : rawKind === 'live-source' || item.type.includes('LIVE') ? 'live-source' : 'card';
  return {
    schema: 'hapa.entity-ref.v1',
    kind,
    id: String(data.cardId ?? data.petId ?? data.id ?? item.id),
    label: data.name ?? data.title ?? data.cardId ?? item.id,
    availability: 'available',
    source: item.type,
  };
}

export const FormationControlPlaneProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { cards } = useHand();
  const [state, setState] = useState<PersistedControlPlane>(loadState);
  const didLoadElectronRef = React.useRef(false);

  useEffect(() => {
    let cancelled = false;
    void window.electronAPI?.formationGetState?.().then((remote) => {
      if (cancelled || !remote?.formations || remote.schema !== 'hapa.formation-control-plane.v1') return;
      setState((local) => {
        const localRevision = Math.max(0, ...Object.values(local.formations).map((formation) => formation.revision));
        const remoteRevision = Math.max(0, ...Object.values(remote.formations as Record<string, FormationManifest>).map((formation) => formation.revision));
        return remoteRevision >= localRevision ? remote : local;
      });
    }).finally(() => { didLoadElectronRef.current = true; });
    if (!window.electronAPI?.formationGetState) didLoadElectronRef.current = true;
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    if (didLoadElectronRef.current) void window.electronAPI?.formationPutState?.(state).catch(() => undefined);
  }, [state]);

  useEffect(() => {
    const now = new Date().toISOString();
    const collection: EntityCollection = {
      schema: 'hapa.entity-collection.v1',
      id: 'personal-hand',
      kind: 'hand',
      name: 'My Hand',
      members: cards.map((card) => ({ schema: 'hapa.entity-ref.v1', kind: card.kind === 'avatar' ? 'avatar' : card.kind === 'live-source' ? 'live-source' : 'card', id: card.cardId, label: card.name, availability: 'available', source: card.source ?? 'legacy-hand' })),
      capacity: 7,
      visibility: 'private',
      revision: (state.handDeck.collections['personal-hand']?.revision ?? 0) + 1,
      updatedAt: now,
    };
    setState((prev) => {
      const previousMembers = prev.handDeck.collections['personal-hand']?.members ?? [];
      if (JSON.stringify(previousMembers) === JSON.stringify(collection.members)) return prev;
      return { ...prev, handDeck: upsertCollection(prev.handDeck, collection) };
    });
  }, [cards]);

  const createDeck = useCallback((name: string, visibility: 'private' | 'shared' = 'private') => {
    const id = `deck-${crypto.randomUUID()}`;
    const now = new Date().toISOString();
    setState((prev) => ({ ...prev, handDeck: upsertCollection(prev.handDeck, { schema: 'hapa.entity-collection.v1', id, kind: 'deck', name: name.trim() || 'Untitled Deck', members: [], visibility, revision: 1, updatedAt: now }) }));
    return id;
  }, []);

  const cloneDeck = useCallback((id: string) => {
    const cloneId = `deck-${crypto.randomUUID()}`;
    const now = new Date().toISOString();
    setState((prev) => ({ ...prev, handDeck: cloneCollection(prev.handDeck, id, cloneId, `${prev.handDeck.collections[id]?.name ?? 'Deck'} Copy`, now) }));
    return cloneId;
  }, []);

  const activateDeck = useCallback((id: string) => setState((prev) => ({ ...prev, handDeck: activateCollection(prev.handDeck, 'overlay', id) })), []);
  const addMemberToCollection = useCallback((collectionId: string, member: PortableEntityRef) => setState((prev) => {
    const collection = prev.handDeck.collections[collectionId];
    if (!collection) throw new Error('Collection not found.');
    return { ...prev, handDeck: upsertCollection(prev.handDeck, { ...collection, members: [...collection.members, member], revision: collection.revision + 1, updatedAt: new Date().toISOString() }) };
  }), []);
  const removeMemberFromCollection = useCallback((collectionId: string, member: PortableEntityRef) => setState((prev) => {
    const collection = prev.handDeck.collections[collectionId];
    if (!collection) return prev;
    return { ...prev, handDeck: upsertCollection(prev.handDeck, { ...collection, members: collection.members.filter((candidate) => !(candidate.kind === member.kind && candidate.id === member.id && candidate.ownerNodeId === member.ownerNodeId)), revision: collection.revision + 1, updatedAt: new Date().toISOString() }) };
  }), []);
  const reorderDeck = useCallback((id: string, from: number, to: number) => setState((prev) => ({ ...prev, handDeck: reorderCollection(prev.handDeck, id, from, to, new Date().toISOString()) })), []);
  const exportDecks = useCallback(() => exportHandDeckState(state.handDeck), [state.handDeck]);
  const importDecks = useCallback((raw: string) => setState((prev) => ({ ...prev, handDeck: importHandDeckState(raw) })), []);

  const saveOverlayFormation = useCallback((name: string, items: DragItem[], roles: Record<string, string> = {}, bindings: ResponsibilityBinding[] = []) => {
    const id = `formation-${crypto.randomUUID()}`;
    const now = new Date().toISOString();
    const manifest: FormationManifest = {
      schema: 'hapa.formation.v1', id, name: name.trim() || 'Untitled Formation', revision: 1, author: userRef,
      createdAt: now, updatedAt: now, status: 'draft', groups: [], bindings,
      members: items.map((item) => ({ entity: entityFromDragItem(item), role: roles[item.id], pose: { x: item.tx ?? 0, y: item.ty ?? 0, z: 0 } })),
      projections: { overlay: { renderer: 'hapa-ag-overcard' }, nexus: { renderer: 'hapa-3d-nexus' }, library: { renderer: 'semantic-list' } },
    };
    const issues = validateFormation(manifest);
    if (issues.length) throw new Error(issues.join(' '));
    setState((prev) => ({ ...prev, formations: { ...prev.formations, [id]: manifest } }));
    return id;
  }, []);

  const cloneFormationById = useCallback((id: string) => {
    const cloneId = `formation-${crypto.randomUUID()}`;
    setState((prev) => ({ ...prev, formations: { ...prev.formations, [cloneId]: cloneFormation(prev.formations[id], cloneId, `${prev.formations[id].name} Copy`, userRef, new Date().toISOString()) } }));
    return cloneId;
  }, []);

  const setFormationStatus = useCallback((id: string, status: FormationManifest['status']) => setState((prev) => {
    const formation = prev.formations[id];
    if (!formation) return prev;
    return { ...prev, formations: { ...prev.formations, [id]: { ...formation, status, revision: formation.revision + 1, updatedAt: new Date().toISOString() } }, activeFormationId: status === 'active' ? id : prev.activeFormationId === id ? undefined : prev.activeFormationId };
  }), []);
  const activateFormation = useCallback((id: string) => setFormationStatus(id, 'active'), [setFormationStatus]);

  const importFormation = useCallback((raw: string) => {
    const manifest = JSON.parse(raw) as FormationManifest;
    const issues = validateFormation(manifest);
    if (issues.length) throw new Error(issues.join(' '));
    setState((prev) => ({ ...prev, formations: { ...prev.formations, [manifest.id]: manifest } }));
    return manifest.id;
  }, []);
  const exportFormation = useCallback((id: string) => JSON.stringify(state.formations[id], null, 2), [state.formations]);

  const stageResponsibility = useCallback((formationId: string, principal: PortableEntityRef, process: PortableEntityRef, role: string, permissions: string[]) => {
    const bindingId = `binding-${crypto.randomUUID()}`;
    setState((prev) => {
      const formation = prev.formations[formationId];
      if (!formation) throw new Error('Formation not found.');
      const binding = stageResponsibilityBinding({ id: bindingId, principal, scope: { process, role, permissions }, createdAt: new Date().toISOString(), createdBy: 'local-operator', provenance: { source: `formation:${formation.id}`, revision: String(formation.revision) } });
      return { ...prev, formations: { ...prev.formations, [formationId]: { ...formation, bindings: [...formation.bindings.filter((entry) => !(entry.scope.process.id === process.id && entry.scope.role === role)), binding], revision: formation.revision + 1, updatedAt: new Date().toISOString() } } };
    });
    return bindingId;
  }, []);

  const activateResponsibility = useCallback((formationId: string, bindingId: string) => setState((prev) => {
    const formation = prev.formations[formationId];
    const binding = formation?.bindings.find((entry) => entry.id === bindingId);
    if (!formation || !binding) throw new Error('Responsibility binding not found.');
    const result = activateResponsibilityBinding(binding, 'local-operator', new Date().toISOString());
    if (!result.ok) throw new Error(result.reason);
    return { ...prev, formations: { ...prev.formations, [formationId]: { ...formation, bindings: formation.bindings.map((entry) => entry.id === bindingId ? result.value : entry), revision: formation.revision + 1, updatedAt: new Date().toISOString() } } };
  }), []);

  const revokeResponsibility = useCallback((formationId: string, bindingId: string) => setState((prev) => {
    const formation = prev.formations[formationId];
    if (!formation) return prev;
    return { ...prev, formations: { ...prev.formations, [formationId]: { ...formation, bindings: formation.bindings.map((entry) => entry.id === bindingId ? { ...entry, status: 'revoked' as const, revokedAt: new Date().toISOString(), revokedBy: 'local-operator' } : entry), revision: formation.revision + 1, updatedAt: new Date().toISOString() } } };
  }), []);

  const pauseResponsibility = useCallback((formationId: string, bindingId: string) => setState((prev) => {
    const formation = prev.formations[formationId];
    const binding = formation?.bindings.find((entry) => entry.id === bindingId);
    if (!formation || !binding) return prev;
    const result = pauseResponsibilityBinding(binding);
    if (!result.ok) throw new Error(result.reason);
    return { ...prev, formations: { ...prev.formations, [formationId]: { ...formation, bindings: formation.bindings.map((entry) => entry.id === bindingId ? result.value : entry), revision: formation.revision + 1, updatedAt: new Date().toISOString() } } };
  }), []);

  const replaceResponsibility = useCallback((formationId: string, bindingId: string, principal: PortableEntityRef, process: PortableEntityRef, role: string, permissions: string[]) => {
    const nextId = `binding-${crypto.randomUUID()}`;
    setState((prev) => {
      const formation = prev.formations[formationId];
      if (!formation) throw new Error('Formation not found.');
      const next = stageResponsibilityBinding({ id: nextId, principal, scope: { process, role, permissions }, createdAt: new Date().toISOString(), createdBy: 'local-operator', provenance: { source: `formation:${formation.id}`, revision: String(formation.revision + 1) } });
      return { ...prev, formations: { ...prev.formations, [formationId]: { ...formation, bindings: [...formation.bindings.map((entry) => entry.id === bindingId ? { ...entry, status: 'revoked' as const, revokedAt: new Date().toISOString(), revokedBy: 'local-operator' } : entry), next], revision: formation.revision + 1, updatedAt: new Date().toISOString() } } };
    });
    return nextId;
  }, []);

  const addEntityToFormation = useCallback((formationId: string, entity: PortableEntityRef, role?: string) => setState((prev) => {
    const formation = prev.formations[formationId];
    if (!formation) throw new Error('Formation not found.');
    if (formation.members.some((member) => member.entity.kind === entity.kind && member.entity.id === entity.id && member.entity.ownerNodeId === entity.ownerNodeId)) return prev;
    return { ...prev, formations: { ...prev.formations, [formationId]: { ...formation, members: [...formation.members, { entity, role, pose: { x: 0, y: 0, z: 0 } }], revision: formation.revision + 1, updatedAt: new Date().toISOString() } } };
  }), []);

  const promoteNexusConstellation = useCallback((input: { id: string; name: string; cardIds: string[]; focusedCardId?: string; cameraPose?: unknown; viewMode?: string; scopeMode?: string; activeLayers?: string[]; notes?: string }) => {
    const id = `formation-from-${input.id}`;
    const now = new Date().toISOString();
    const manifest: FormationManifest = {
      schema: 'hapa.formation.v1', id, name: input.name, revision: 1, author: userRef, createdAt: now, updatedAt: now, status: 'draft', groups: [], bindings: [],
      members: input.cardIds.map((cardId, index) => ({ entity: { schema: 'hapa.entity-ref.v1', kind: 'card', id: cardId, availability: 'available', source: `nexus-map:${input.id}` }, role: cardId === input.focusedCardId ? 'focus' : undefined, pose: { x: (index % 8) * 1.5, y: Math.floor(index / 8) * 1.8, z: 0 } })),
      projections: { nexus: { renderer: 'hapa-3d-nexus', preferences: { sourceMapId: input.id, focusedCardId: input.focusedCardId, cameraPose: input.cameraPose, viewMode: input.viewMode, scopeMode: input.scopeMode, activeLayers: input.activeLayers, notes: input.notes } }, overlay: { renderer: 'hapa-ag-overcard' }, library: { renderer: 'semantic-list' } },
    };
    const issues = validateFormation(manifest); if (issues.length) throw new Error(issues.join(' '));
    setState((prev) => ({ ...prev, formations: { ...prev.formations, [id]: manifest } }));
    return id;
  }, []);

  const updateFormationMembers = useCallback((formationId: string, update: (members: FormationManifest['members']) => FormationManifest['members']) => setState((prev) => {
    const formation = prev.formations[formationId]; if (!formation) throw new Error('Formation not found.');
    const members = update(formation.members.map((member) => ({ ...member, pose: { ...member.pose } })));
    const next = { ...formation, members, revision: formation.revision + 1, updatedAt: new Date().toISOString() };
    const issues = validateFormation(next); if (issues.length) throw new Error(issues.join(' '));
    return { ...prev, formations: { ...prev.formations, [formationId]: next } };
  }), []);

  const addFormationGroup = useCallback((formationId: string, label: string, memberIds: string[]) => {
    const groupId = `group-${crypto.randomUUID()}`;
    setState((prev) => {
      const formation = prev.formations[formationId]; if (!formation) throw new Error('Formation not found.');
      const selected = new Set(memberIds);
      return { ...prev, formations: { ...prev.formations, [formationId]: { ...formation, groups: [...formation.groups, { id: groupId, label: label.trim() || 'Group' }], members: formation.members.map((member) => selected.has(member.entity.id) ? { ...member, groupId } : member), revision: formation.revision + 1, updatedAt: new Date().toISOString() } } };
    });
    return groupId;
  }, []);

  const removeEntityFromFormation = useCallback((formationId: string, entityId: string) => setState((prev) => {
    const formation = prev.formations[formationId]; if (!formation) return prev;
    const removed = formation.members.find((member) => member.entity.id === entityId);
    return { ...prev, formations: { ...prev.formations, [formationId]: { ...formation, members: formation.members.filter((member) => member.entity.id !== entityId), bindings: removed ? formation.bindings.map((binding) => binding.principal.id === removed.entity.id && binding.status !== 'revoked' ? { ...binding, status: 'revoked' as const, revokedAt: new Date().toISOString(), revokedBy: 'formation-detach' } : binding) : formation.bindings, revision: formation.revision + 1, updatedAt: new Date().toISOString() } } };
  }), []);

  const value = useMemo<FormationControlPlaneValue>(() => ({ ...state, createDeck, cloneDeck, activateDeck, addMemberToCollection, removeMemberFromCollection, reorderDeck, exportDecks, importDecks, saveOverlayFormation, cloneFormation: cloneFormationById, setFormationStatus, activateFormation, importFormation, exportFormation, stageResponsibility, activateResponsibility, revokeResponsibility, pauseResponsibility, replaceResponsibility, addEntityToFormation, promoteNexusConstellation, updateFormationMembers, addFormationGroup, removeEntityFromFormation }), [state, createDeck, cloneDeck, activateDeck, addMemberToCollection, removeMemberFromCollection, reorderDeck, exportDecks, importDecks, saveOverlayFormation, cloneFormationById, setFormationStatus, activateFormation, importFormation, exportFormation, stageResponsibility, activateResponsibility, revokeResponsibility, pauseResponsibility, replaceResponsibility, addEntityToFormation, promoteNexusConstellation, updateFormationMembers, addFormationGroup, removeEntityFromFormation]);
  return <FormationControlPlaneContext.Provider value={value}>{children}</FormationControlPlaneContext.Provider>;
};

export function useFormationControlPlane() {
  const value = useContext(FormationControlPlaneContext);
  if (!value) throw new Error('useFormationControlPlane must be used within FormationControlPlaneProvider.');
  return value;
}
