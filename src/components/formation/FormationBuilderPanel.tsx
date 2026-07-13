import React, { useRef, useState } from 'react';
import { useFormationControlPlane } from '../../contexts/FormationControlPlaneContext';
import type { FormationManifest } from '../../placement/services.ts';
import { formationVisualToken, responsibilityVisualState } from '../../placement/visualLanguage.ts';

export const FormationBuilderPanel: React.FC<{ formation: FormationManifest }> = ({ formation }) => {
  const control = useFormationControlPlane();
  const canvasRef = useRef<HTMLDivElement>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [groupName, setGroupName] = useState('');
  const [bulkRole, setBulkRole] = useState('');
  const [lasso, setLasso] = useState<{ sx: number; sy: number; x: number; y: number } | null>(null);
  const selectedSet = new Set(selected);

  const updateSelected = (update: (member: FormationManifest['members'][number]) => FormationManifest['members'][number]) => control.updateFormationMembers(formation.id, (members) => members.map((member) => selectedSet.has(member.entity.id) ? update(member) : member));
  const autoLayout = () => control.updateFormationMembers(formation.id, (members) => members.map((member, index) => ({ ...member, pose: { ...member.pose, x: 48 + (index % 6) * 84, y: 42 + Math.floor(index / 6) * 96, z: member.pose.z } })));
  const binding = formation.bindings.find((entry) => entry.status !== 'revoked');
  const visual = formationVisualToken(responsibilityVisualState({ bindingStatus: binding?.status }));

  const finishLasso = () => {
    if (!lasso || !canvasRef.current) return setLasso(null);
    const left = Math.min(lasso.sx, lasso.x); const right = Math.max(lasso.sx, lasso.x); const top = Math.min(lasso.sy, lasso.y); const bottom = Math.max(lasso.sy, lasso.y);
    const root = canvasRef.current.getBoundingClientRect();
    const ids = Array.from(canvasRef.current.querySelectorAll<HTMLElement>('[data-formation-member-id]')).filter((element) => {
      const rect = element.getBoundingClientRect(); const cx = rect.left - root.left + rect.width / 2; const cy = rect.top - root.top + rect.height / 2;
      return cx >= left && cx <= right && cy >= top && cy <= bottom;
    }).map((element) => element.dataset.formationMemberId!).filter(Boolean);
    setSelected(ids); setLasso(null);
  };

  return <section className="rounded-xl border border-purple-500/20 bg-gray-900/50 p-4" data-formation-builder="true">
    <div className="flex flex-wrap items-center justify-between gap-2"><div><h2 className="font-semibold">Formation Builder · {formation.name}</h2><p className="text-xs text-gray-500">Drag a lasso across members or use the list fallback. Roles and positions remain independent.</p></div><div className="flex items-center gap-2 text-xs"><span className="rounded border border-gray-700 px-2 py-1" title={`${visual.label}; ${visual.pattern}`}>{visual.glyph} {visual.label}</span><button onClick={autoLayout} className="rounded border border-cyan-500/30 px-2 py-1">Auto-layout</button><button onClick={() => control.activateFormation(formation.id)} className="rounded border border-emerald-500/30 px-2 py-1">Activate unit</button><button onClick={() => control.setFormationStatus(formation.id, 'paused')} className="rounded border border-amber-500/30 px-2 py-1">Pause unit</button></div></div>
    <div ref={canvasRef} className="relative mt-3 h-64 overflow-hidden rounded border border-gray-800 bg-gray-950/70 touch-none" onPointerDown={(event) => { if (event.target !== event.currentTarget) return; const rect = event.currentTarget.getBoundingClientRect(); setLasso({ sx: event.clientX - rect.left, sy: event.clientY - rect.top, x: event.clientX - rect.left, y: event.clientY - rect.top }); event.currentTarget.setPointerCapture(event.pointerId); }} onPointerMove={(event) => { if (!lasso || !canvasRef.current) return; const rect = canvasRef.current.getBoundingClientRect(); setLasso((current) => current ? { ...current, x: event.clientX - rect.left, y: event.clientY - rect.top } : null); }} onPointerUp={finishLasso} onPointerCancel={() => setLasso(null)}>
      {formation.members.map((member, index) => { const x = Number.isFinite(member.pose.x) ? member.pose.x : 48 + (index % 6) * 84; const y = Number.isFinite(member.pose.y) ? member.pose.y : 42 + Math.floor(index / 6) * 96; return <button key={member.entity.id} type="button" data-formation-member-id={member.entity.id} onClick={() => setSelected((prev) => prev.includes(member.entity.id) ? prev.filter((id) => id !== member.entity.id) : [...prev, member.entity.id])} style={{ left: Math.max(8, Math.min(720, x)), top: Math.max(8, Math.min(210, y)) }} className={`absolute w-20 -translate-x-1/2 -translate-y-1/2 rounded-lg border px-2 py-2 text-left text-[10px] ${selectedSet.has(member.entity.id) ? 'border-cyan-300 bg-cyan-950/50' : 'border-gray-700 bg-gray-900'}`}><span className="block truncate text-gray-100">{member.entity.label ?? member.entity.id}</span><span className="block truncate text-cyan-300">{member.role || 'unassigned'}</span><span className="block truncate text-gray-500">{member.groupId || 'ungrouped'}</span></button>; })}
      {lasso ? <div className="pointer-events-none absolute border border-cyan-300 bg-cyan-400/10" style={{ left: Math.min(lasso.sx, lasso.x), top: Math.min(lasso.sy, lasso.y), width: Math.abs(lasso.x - lasso.sx), height: Math.abs(lasso.y - lasso.sy) }} /> : null}
    </div>
    <div className="mt-3 flex flex-wrap gap-2 text-xs"><button onClick={() => setSelected(formation.members.map((member) => member.entity.id))} className="rounded border border-gray-700 px-2 py-1">Select all</button><button onClick={() => setSelected([])} className="rounded border border-gray-700 px-2 py-1">Clear selection</button><input value={bulkRole} onChange={(e) => setBulkRole(e.target.value)} placeholder="Role for selected" className="rounded border border-gray-700 bg-gray-950 px-2" /><button disabled={!selected.length} onClick={() => updateSelected((member) => ({ ...member, role: bulkRole || undefined }))} className="rounded border border-cyan-500/30 px-2 py-1 disabled:opacity-30">Assign role</button><input value={groupName} onChange={(e) => setGroupName(e.target.value)} placeholder="Group name" className="rounded border border-gray-700 bg-gray-950 px-2" /><button disabled={!selected.length} onClick={() => { control.addFormationGroup(formation.id, groupName, selected); setGroupName(''); }} className="rounded border border-purple-500/30 px-2 py-1 disabled:opacity-30">Group lasso</button><button disabled={!selected.length} onClick={() => updateSelected((member) => ({ ...member, pose: { ...member.pose, x: member.pose.x - 16 } }))} className="rounded border border-gray-700 px-2 py-1">←</button><button disabled={!selected.length} onClick={() => updateSelected((member) => ({ ...member, pose: { ...member.pose, x: member.pose.x + 16 } }))} className="rounded border border-gray-700 px-2 py-1">→</button><button disabled={!selected.length} onClick={() => updateSelected((member) => ({ ...member, pose: { ...member.pose, y: member.pose.y - 16 } }))} className="rounded border border-gray-700 px-2 py-1">↑</button><button disabled={!selected.length} onClick={() => updateSelected((member) => ({ ...member, pose: { ...member.pose, y: member.pose.y + 16 } }))} className="rounded border border-gray-700 px-2 py-1">↓</button></div>
    <div className="mt-3 grid gap-1 sm:grid-cols-2 lg:grid-cols-3">{formation.members.map((member) => <label key={`list:${member.entity.id}`} className="flex items-center gap-2 rounded border border-gray-800 px-2 py-1 text-xs"><input type="checkbox" checked={selectedSet.has(member.entity.id)} onChange={() => setSelected((prev) => prev.includes(member.entity.id) ? prev.filter((id) => id !== member.entity.id) : [...prev, member.entity.id])} /><span className="min-w-0 flex-1 truncate">{member.entity.label ?? member.entity.id}</span><span className="text-cyan-300">{member.role || '—'}</span></label>)}</div>
  </section>;
};
