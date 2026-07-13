import type { NexusGraph, NexusGraphEdge, NexusGraphNode } from './graphTypes';

const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

export type NexusAtlasLayoutNode = {
    id: string;
    cardId: string;
    label: string;
    x: number;
    y: number;
    radius: number;
    color: string;
    searchText: string;
    source: NexusGraphNode;
};

export type NexusAtlasLayoutEdge = {
    id: string;
    sourceId: string;
    targetId: string;
    type: NexusGraphEdge['type'];
    source: NexusAtlasLayoutNode;
    target: NexusAtlasLayoutNode;
};

export type NexusAtlasLayout = {
    nodes: NexusAtlasLayoutNode[];
    edges: NexusAtlasLayoutEdge[];
    nodeById: Map<string, NexusAtlasLayoutNode>;
};

const atlasColorForNode = (node: NexusGraphNode): string => {
    if (node.tier === 'mythic') return '#f0abfc';
    if (node.tier === 'legendary') return '#fbbf24';
    if (node.tier === 'epic') return '#c084fc';
    if (node.tier === 'rare') return '#60a5fa';
    if (node.tier === 'uncommon') return '#34d399';
    if (node.color) return node.color;
    return '#94a3b8';
};

export function buildNexusAtlasLayout(graph: NexusGraph, focusedCardId?: string): NexusAtlasLayout {
    const cardNodes = graph.nodes
        .filter((node) => node.kind === 'card' && (node.cardId || node.id))
        .slice()
        .sort((a, b) => {
            const aFocused = (a.cardId || a.id) === focusedCardId ? -1 : 0;
            const bFocused = (b.cardId || b.id) === focusedCardId ? -1 : 0;
            if (aFocused !== bFocused) return aFocused - bFocused;
            return String(a.createdAt || a.id).localeCompare(String(b.createdAt || b.id));
        });

    const nodes: NexusAtlasLayoutNode[] = cardNodes.map((node, index) => {
        const isFocused = (node.cardId || node.id) === focusedCardId;
        const radius = isFocused ? 7 : Math.max(3, Math.min(6.5, 3 + Math.sqrt(node.size || 1) * 0.7));
        const ring = Math.sqrt(index) * 18;
        const angle = index * GOLDEN_ANGLE;
        const x = isFocused ? 0 : Math.cos(angle) * ring;
        const y = isFocused ? 0 : Math.sin(angle) * ring;
        const cardId = String(node.cardId || node.id);
        const label = String(node.label || cardId);

        return {
            id: node.id,
            cardId,
            label,
            x,
            y,
            radius,
            color: atlasColorForNode(node),
            searchText: `${cardId} ${label} ${node.tier || ''} ${node.provider || ''}`.toLowerCase(),
            source: node,
        };
    });

    const nodeById = new Map(nodes.map((node) => [node.id, node]));
    const nodeByCardId = new Map(nodes.map((node) => [node.cardId, node]));
    const edges: NexusAtlasLayoutEdge[] = [];

    graph.edges.forEach((edge) => {
        const source = nodeById.get(edge.sourceId) || nodeByCardId.get(edge.sourceId);
        const target = nodeById.get(edge.targetId) || nodeByCardId.get(edge.targetId);
        if (!source || !target) return;
        edges.push({
            id: edge.id,
            sourceId: source.id,
            targetId: target.id,
            type: edge.type,
            source,
            target,
        });
    });

    return { nodes, edges, nodeById };
}

export function getNexusAtlasSearchMatches(layout: NexusAtlasLayout, query: string): Set<string> {
    const q = String(query || '').trim().toLowerCase();
    if (!q) return new Set();
    return new Set(
        layout.nodes
            .filter((node) => node.searchText.includes(q))
            .map((node) => node.id)
    );
}
