import { buildNexusGraphFromCards } from './graphTypes.ts';
import { buildNexusAtlasLayout } from './nexusAtlasLayout.ts';
import { getNexusSearchResults, tokenizeNexusSearchQuery } from './nexusSearch.ts';

export type NexusAtlasSnapshotNode = {
    id: string;
    cardId: string;
    label: string;
    x: number;
    y: number;
    radius: number;
    color: string;
    matched: boolean;
};

export type NexusAtlasSnapshotEdge = {
    id: string;
    sourceIndex: number;
    targetIndex: number;
    type: string;
};

export type NexusAtlasSnapshot = {
    focusedCardId?: string;
    nodeCount: number;
    edgeCount: number;
    matchCount: number;
    nodes: NexusAtlasSnapshotNode[];
    edges: NexusAtlasSnapshotEdge[];
};

export function buildNexusAtlasSnapshot(
    cards: any[],
    options: { focusedCardId?: string; searchQuery?: string } = {},
): NexusAtlasSnapshot {
    const graph = buildNexusGraphFromCards(cards, { focusedCardId: options.focusedCardId });
    const layout = buildNexusAtlasLayout(graph, options.focusedCardId);
    const hasSearch = tokenizeNexusSearchQuery(options.searchQuery || '').length > 0;
    const matches = hasSearch
        ? new Set(getNexusSearchResults(cards, options.searchQuery || '').map((card) => card.cardId))
        : new Set<string>();
    const indexById = new Map<string, number>();

    const nodes: NexusAtlasSnapshotNode[] = layout.nodes.map((node, index) => {
        indexById.set(node.id, index);
        indexById.set(node.cardId, index);
        return {
            id: node.id,
            cardId: node.cardId,
            label: node.label,
            x: node.x,
            y: node.y,
            radius: node.radius,
            color: node.color,
            matched: matches.has(node.cardId),
        };
    });

    const edges: NexusAtlasSnapshotEdge[] = layout.edges
        .map((edge) => {
            const sourceIndex = indexById.get(edge.sourceId);
            const targetIndex = indexById.get(edge.targetId);
            if (sourceIndex === undefined || targetIndex === undefined) return null;
            return {
                id: edge.id,
                sourceIndex,
                targetIndex,
                type: edge.type,
            };
        })
        .filter(Boolean) as NexusAtlasSnapshotEdge[];

    return {
        focusedCardId: options.focusedCardId,
        nodeCount: nodes.length,
        edgeCount: edges.length,
        matchCount: matches.size,
        nodes,
        edges,
    };
}
