import crypto from 'crypto';

const isRecord = (value: unknown): value is Record<string, any> => !!value && typeof value === 'object' && !Array.isArray(value);
export type CardLibraryAppendKind = 'card' | 'tombstone' | 'overlay' | 'ignore';

export function classifyCardLibraryAppend(record: unknown): CardLibraryAppendKind {
  if (!isRecord(record)) return 'ignore';
  if (record.type === 'card-library-local-overlay' || record.schemaVersion === 'hapa.card-library.overlay.v1') return 'overlay';
  if (record.type === 'card-deleted' || ((record.type === 'card-index' || record.type === 'card-library-promotion') &&
      (record.deleted === true || record.isDeleted === true || record.status === 'deleted'))) return 'tombstone';
  if (record.type === 'card-index' || record.type === 'card-library-promotion') return 'card';
  return 'ignore';
}

const canonical = (value: any): string => {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  return `{${Object.keys(value).sort().map((key)=>`${JSON.stringify(key)}:${canonical(value[key])}`).join(',')}}`;
};

export function projectCardLibraryAppends(records: Array<Record<string, any>>) {
  const cards = new Map<string, any>(); const overlays = new Map<string, any>();
  const ordered = [...records].sort((a,b)=>(Number(a.__seq ?? 0)-Number(b.__seq ?? 0)) || String(a.overlayId || '').localeCompare(String(b.overlayId || '')));
  for (const record of ordered) {
    const kind=classifyCardLibraryAppend(record); const cardId=String(record.cardId || record.id || record.coreName || '').trim();
    if (!cardId) continue;
    if (kind==='overlay') { const overlayId=String(record.overlayId || crypto.createHash('sha256').update(canonical(record)).digest('hex'));
      if (!overlays.has(overlayId)) overlays.set(overlayId, structuredClone(record)); continue; }
    if (kind==='tombstone') { const previous=cards.get(cardId); if (previous) cards.set(cardId,{...previous,deleted:true,deletedAt:record.deletedAt}); continue; }
    if (kind==='card') cards.set(cardId,structuredClone(record));
  }
  const overlayState: Record<string,any>={};
  for (const overlay of [...overlays.values()].sort((a,b)=>String(a.createdAt||'').localeCompare(String(b.createdAt||'')) || String(a.overlayId).localeCompare(String(b.overlayId)))) {
    const cardId=String(overlay.cardId); const state=overlayState[cardId] || {tagsAdd:[],tagsRemove:[]};
    state.tagsAdd=[...new Set([...state.tagsAdd,...(overlay.edit?.tags?.add||[])])].filter((tag)=>!state.tagsRemove.includes(tag));
    state.tagsRemove=[...new Set([...state.tagsRemove,...(overlay.edit?.tags?.remove||[])])];
    for (const tag of state.tagsRemove) state.tagsAdd=state.tagsAdd.filter((item:string)=>item!==tag);
    for (const key of ['note','hidden','archived','gradeOverride']) if (overlay.edit?.[key] !== undefined) state[key]=overlay.edit[key];
    state.lastOverlayId=overlay.overlayId; overlayState[cardId]=state;
  }
  const baseRows=[...cards.entries()].sort(([a],[b])=>a.localeCompare(b)).map(([cardId,record])=>({cardId,record}));
  const snapshot={baseRows,overlayRows:[...overlays.values()].sort((a,b)=>String(a.overlayId).localeCompare(String(b.overlayId))),overlayState};
  return {...snapshot,digest:crypto.createHash('sha256').update(canonical(snapshot)).digest('hex')};
}

export function materializeCardWithOverlay(card: Record<string,any>, state: Record<string,any> | undefined) {
  if (!state) return structuredClone(card);
  const tags=[...new Set([...(Array.isArray(card.tags)?card.tags:[]),...(state.tagsAdd||[])])].filter((tag)=>!(state.tagsRemove||[]).includes(tag));
  return {...structuredClone(card),tags,localOverlay:{note:state.note,hidden:state.hidden,archived:state.archived,gradeOverride:state.gradeOverride,lastOverlayId:state.lastOverlayId}};
}
