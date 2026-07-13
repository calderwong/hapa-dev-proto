import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { buildNexusAtlasSnapshot, type NexusAtlasSnapshot, type NexusAtlasSnapshotNode } from './nexusAtlasSnapshot';

type AtlasCardData = {
    cardId: string;
    name?: string;
    parentCardId?: string;
    cardRecord?: any;
    mediaKind?: string;
    createdAt?: string;
};

interface NexusAtlas2DProps {
    cards: AtlasCardData[];
    focusedCardId?: string;
    searchQuery?: string;
    snapshot?: NexusAtlasSnapshot | null;
    onSelectCard?: (cardId: string) => void;
}

type AtlasTransform = {
    x: number;
    y: number;
    scale: number;
};

type DragState = {
    pointerId: number;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
    moved: boolean;
};

const EDGE_COLORS: Record<string, string> = {
    lineage: 'rgba(34, 211, 238, 0.26)',
    sibling: 'rgba(16, 185, 129, 0.18)',
    generated: 'rgba(245, 158, 11, 0.22)',
    derived_from: 'rgba(192, 132, 252, 0.22)',
    references: 'rgba(59, 130, 246, 0.18)',
    contains: 'rgba(107, 114, 128, 0.12)',
};

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export const NexusAtlas2D: React.FC<NexusAtlas2DProps> = ({
    cards,
    focusedCardId,
    searchQuery = '',
    snapshot,
    onSelectCard,
}) => {
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const containerRef = useRef<HTMLDivElement | null>(null);
    const dragRef = useRef<DragState | null>(null);
    const [size, setSize] = useState({ width: 1, height: 1 });
    const [transform, setTransform] = useState<AtlasTransform>({ x: 0, y: 0, scale: 0.36 });

    const localSnapshot = useMemo(
        () => snapshot || buildNexusAtlasSnapshot(cards, { focusedCardId, searchQuery }),
        [cards, focusedCardId, searchQuery, snapshot],
    );

    const screenToWorld = useCallback((clientX: number, clientY: number, t = transform) => {
        const canvas = canvasRef.current;
        if (!canvas) return { x: 0, y: 0 };
        const rect = canvas.getBoundingClientRect();
        return {
            x: (clientX - rect.left - rect.width / 2 - t.x) / t.scale,
            y: (clientY - rect.top - rect.height / 2 - t.y) / t.scale,
        };
    }, [transform]);

    const findNodeAt = useCallback((clientX: number, clientY: number): NexusAtlasSnapshotNode | null => {
        const world = screenToWorld(clientX, clientY);
        const hitSlop = 9 / transform.scale;
        for (let i = localSnapshot.nodes.length - 1; i >= 0; i -= 1) {
            const node = localSnapshot.nodes[i];
            const dx = node.x - world.x;
            const dy = node.y - world.y;
            const maxDistance = node.radius + hitSlop;
            if (dx * dx + dy * dy <= maxDistance * maxDistance) return node;
        }
        return null;
    }, [localSnapshot.nodes, screenToWorld, transform.scale]);

    useEffect(() => {
        const el = containerRef.current;
        if (!el) return;
        const updateSize = () => {
            const rect = el.getBoundingClientRect();
            setSize({
                width: Math.max(1, Math.round(rect.width)),
                height: Math.max(1, Math.round(rect.height)),
            });
        };
        updateSize();
        const observer = new ResizeObserver(updateSize);
        observer.observe(el);
        return () => observer.disconnect();
    }, []);

    useEffect(() => {
        if (!focusedCardId) return;
        const focusedNode = localSnapshot.nodes.find((node) => node.cardId === focusedCardId || node.id === focusedCardId);
        if (!focusedNode) return;
        setTransform((current) => ({
            ...current,
            x: -focusedNode.x * current.scale,
            y: -focusedNode.y * current.scale,
        }));
    }, [focusedCardId, localSnapshot.nodes]);

    useEffect(() => {
        const canvas = canvasRef.current;
        if (!canvas) return;
        const dpr = window.devicePixelRatio || 1;
        canvas.width = Math.max(1, Math.floor(size.width * dpr));
        canvas.height = Math.max(1, Math.floor(size.height * dpr));
        canvas.style.width = `${size.width}px`;
        canvas.style.height = `${size.height}px`;

        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, size.width, size.height);

        const centerX = size.width / 2 + transform.x;
        const centerY = size.height / 2 + transform.y;
        const scale = transform.scale;
        const hasSearch = localSnapshot.matchCount > 0;

        ctx.fillStyle = '#020617';
        ctx.fillRect(0, 0, size.width, size.height);

        ctx.save();
        ctx.translate(centerX, centerY);
        ctx.scale(scale, scale);

        ctx.lineWidth = Math.max(1 / scale, 1.2);
        localSnapshot.edges.forEach((edge) => {
            const source = localSnapshot.nodes[edge.sourceIndex];
            const target = localSnapshot.nodes[edge.targetIndex];
            if (!source || !target) return;
            const sourceMatched = source.matched;
            const targetMatched = target.matched;
            if (hasSearch && !sourceMatched && !targetMatched) {
                ctx.globalAlpha = 0.14;
            } else {
                ctx.globalAlpha = 1;
            }
            ctx.strokeStyle = EDGE_COLORS[edge.type] || 'rgba(148, 163, 184, 0.16)';
            ctx.beginPath();
            ctx.moveTo(source.x, source.y);
            ctx.lineTo(target.x, target.y);
            ctx.stroke();
        });

        localSnapshot.nodes.forEach((node) => {
            const focused = node.cardId === focusedCardId || node.id === focusedCardId;
            const matched = node.matched;
            const dimmed = hasSearch && !matched && !focused;
            ctx.globalAlpha = dimmed ? 0.22 : 1;

            if (matched) {
                ctx.beginPath();
                ctx.strokeStyle = '#fbbf24';
                ctx.lineWidth = Math.max(2 / scale, 2);
                ctx.arc(node.x, node.y, node.radius + 5 / scale, 0, Math.PI * 2);
                ctx.stroke();
            }

            if (focused) {
                ctx.beginPath();
                ctx.strokeStyle = '#22d3ee';
                ctx.lineWidth = Math.max(3 / scale, 3);
                ctx.arc(node.x, node.y, node.radius + 8 / scale, 0, Math.PI * 2);
                ctx.stroke();
            }

            ctx.beginPath();
            ctx.fillStyle = node.color;
            ctx.arc(node.x, node.y, node.radius, 0, Math.PI * 2);
            ctx.fill();
        });
        ctx.restore();
        ctx.globalAlpha = 1;

        ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
        ctx.fillRect(16, size.height - 56, 252, 38);
        ctx.fillStyle = '#cbd5e1';
        ctx.font = '11px ui-monospace, SFMono-Regular, Menlo, monospace';
        ctx.fillText(`ATLAS ${localSnapshot.nodeCount} nodes / ${localSnapshot.edgeCount} edges`, 28, size.height - 34);
        ctx.fillStyle = hasSearch ? '#fbbf24' : '#64748b';
        ctx.fillText(`MATCH ${localSnapshot.matchCount} | Z ${transform.scale.toFixed(2)}`, 28, size.height - 18);
    }, [focusedCardId, localSnapshot, size.height, size.width, transform]);

    const handlePointerDown = useCallback((event: React.PointerEvent<HTMLCanvasElement>) => {
        event.currentTarget.setPointerCapture(event.pointerId);
        dragRef.current = {
            pointerId: event.pointerId,
            startX: event.clientX,
            startY: event.clientY,
            originX: transform.x,
            originY: transform.y,
            moved: false,
        };
    }, [transform.x, transform.y]);

    const handlePointerMove = useCallback((event: React.PointerEvent<HTMLCanvasElement>) => {
        const drag = dragRef.current;
        if (!drag || drag.pointerId !== event.pointerId) return;
        const dx = event.clientX - drag.startX;
        const dy = event.clientY - drag.startY;
        if (Math.abs(dx) + Math.abs(dy) > 3) drag.moved = true;
        setTransform((current) => ({
            ...current,
            x: drag.originX + dx,
            y: drag.originY + dy,
        }));
    }, []);

    const handlePointerUp = useCallback((event: React.PointerEvent<HTMLCanvasElement>) => {
        const drag = dragRef.current;
        dragRef.current = null;
        if (!drag || drag.pointerId !== event.pointerId) return;
        event.currentTarget.releasePointerCapture(event.pointerId);
        if (drag.moved) return;
        const node = findNodeAt(event.clientX, event.clientY);
        if (node) onSelectCard?.(node.cardId);
    }, [findNodeAt, onSelectCard]);

    const handleWheel = useCallback((event: React.WheelEvent<HTMLCanvasElement>) => {
        event.preventDefault();
        const before = screenToWorld(event.clientX, event.clientY);
        setTransform((current) => {
            const nextScale = clamp(current.scale * Math.exp(-event.deltaY * 0.001), 0.08, 3.8);
            const canvas = canvasRef.current;
            if (!canvas) return { ...current, scale: nextScale };
            const rect = canvas.getBoundingClientRect();
            return {
                scale: nextScale,
                x: event.clientX - rect.left - rect.width / 2 - before.x * nextScale,
                y: event.clientY - rect.top - rect.height / 2 - before.y * nextScale,
            };
        });
    }, [screenToWorld]);

    return (
        <div
            ref={containerRef}
            className="absolute inset-0 bg-gray-950"
            data-nexus-atlas2d="true"
            data-nexus-atlas-nodes={localSnapshot.nodeCount}
            data-nexus-atlas-edges={localSnapshot.edgeCount}
            data-nexus-atlas-matches={localSnapshot.matchCount}
            data-nexus-atlas-focused={focusedCardId || ''}
            data-nexus-atlas-source={snapshot ? 'worker' : 'main'}
        >
            <canvas
                ref={canvasRef}
                className="h-full w-full cursor-crosshair"
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onWheel={handleWheel}
            />
        </div>
    );
};

export default NexusAtlas2D;
