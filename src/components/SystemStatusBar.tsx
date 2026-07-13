import { useCallback, useEffect, useState } from 'react';
import type { HapaMasterNodeEntry } from '../types';

type NodePair = {
  telemetry: HapaMasterNodeEntry | null;
  overcard: HapaMasterNodeEntry | null;
};

const emptyState: NodePair = { telemetry: null, overcard: null };

const tone = (node: HapaMasterNodeEntry | null) => {
  if (!node) return 'border-slate-700 text-slate-500';
  if (node.status === 'running') return 'border-emerald-400/35 bg-emerald-400/5 text-emerald-200';
  if (node.status === 'unknown') return 'border-amber-400/35 bg-amber-400/5 text-amber-200';
  return 'border-red-400/35 bg-red-400/5 text-red-200';
};

const telemetryLabel = (node: HapaMasterNodeEntry | null) => {
  if (!node) return 'Telemetry checking';
  if (node.status !== 'running') return 'Telemetry Node offline';
  const count = Number(node.health?.body?.monitored_nodes);
  return Number.isFinite(count) ? `Telemetry online · ${count} nodes` : 'Telemetry online';
};

const overcardLabel = (node: HapaMasterNodeEntry | null) => {
  if (!node) return 'Overcard checking';
  return node.status === 'running' ? 'Overcard host online' : 'Overcard host offline';
};

const StatusChip = ({ node, label }: { node: HapaMasterNodeEntry | null; label: string }) => (
  <output
    className={`inline-flex h-5 items-center rounded-full border px-2 font-mono text-[9px] uppercase tracking-[0.12em] ${tone(node)}`}
    title={node?.health?.error || `${node?.label || 'Local service'} · ${node?.health?.durationMs ?? '—'} ms`}
    data-runtime-status={node?.status || 'checking'}
  >
    <span className={`mr-1.5 h-1.5 w-1.5 rounded-full ${node?.status === 'running' ? 'bg-emerald-300' : node ? 'bg-red-300' : 'bg-slate-600'}`} />
    {label}
  </output>
);

export default function SystemStatusBar() {
  const api = window.electronAPI;
  const [nodes, setNodes] = useState<NodePair>(emptyState);

  const refresh = useCallback(async () => {
    if (!api?.hapaMasterNodeStatus) return;
    const [telemetry, overcard] = await Promise.all([
      api.hapaMasterNodeStatus({ id: 'hapa-telemetry-node' }).catch(() => null),
      api.hapaMasterNodeStatus({ id: 'hapa-overcard' }).catch(() => null),
    ]);
    setNodes({ telemetry, overcard });
  }, [api]);

  useEffect(() => {
    let stopped = false;
    let timer = 0;
    const poll = async () => {
      if (!stopped && document.visibilityState !== 'hidden') await refresh();
      if (!stopped) timer = window.setTimeout(poll, 15_000);
    };
    void poll();
    return () => {
      stopped = true;
      window.clearTimeout(timer);
    };
  }, [refresh]);

  return (
    <div className="flex h-7 items-center gap-2 overflow-hidden border-b border-cyan-400/10 bg-[#07111d] px-3" data-system-status-bar="true">
      <StatusChip node={nodes.telemetry} label={telemetryLabel(nodes.telemetry)} />
      <StatusChip node={nodes.overcard} label={overcardLabel(nodes.overcard)} />
    </div>
  );
}
