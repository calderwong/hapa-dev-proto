/**
 * Graph Node Types for 3D Card Nexus Visualization
 * 
 * Treats cards and their internal components as nodes in a graph.
 * Components include: images, videos, transcripts, summaries, key terms, avatars.
 */

export type NodeType = 
    | 'card'           // Main card node
    | 'image'          // Image from imageSet
    | 'video'          // Video attachment
    | 'audio'          // Audio file
    | 'transcript'     // Transcription
    | 'summary'        // AI-generated summary
    | 'keyterm'        // Extracted key term
    | 'avatar'         // Profile/pet avatar
    | 'text'           // Text content origin
    | 'wiki'           // Wiki entry reference
    ;

export type EdgeType =
    | 'parent-child'       // Card parent → child relationship
    | 'card-component'     // Card → its internal component
    | 'derived-from'       // Component derived from another (e.g., video from images)
    | 'extraction'
    | 'generated'
    | 'sibling'            // Cards share same parent
    | 'reference'          // Reference/link between items
    ;

export interface GraphNode {
    id: string;                     // Unique ID for this node
    type: NodeType;                 // Type of node
    label: string;                  // Display label
    cardId?: string;                // Parent card ID (for components)
    
    // Visual properties
    thumbnailUrl?: string;          // Preview image
    tier?: string;                  // Quality tier (for cards)
    color?: string;                 // Node color
    size?: number;                  // Relative size (0.5-1.5)
    
    // Component-specific data
    localPath?: string;             // File path for media
    text?: string;                  // Text content (for summaries, transcripts)
    index?: number;                 // Position in array (for images)
    isHero?: boolean;               // Is this the hero image?
    
    // Metadata
    createdAt?: string;
    provider?: string;              // AI provider for generated content
    mimeType?: string;
}

export interface GraphEdge {
    id: string;
    fromId: string;
    toId: string;
    type: EdgeType;
    label?: string;
}

export interface CardGraphData {
    nodes: GraphNode[];
    edges: GraphEdge[];
    focusedNodeId: string;
}

export type NexusNodeKind =
    | 'card'
    | 'artifact'
    | 'media'
    | 'summary'
    | 'transcript'
    | 'keyterm'
    | 'wiki';

export type NexusEdgeType =
    | 'lineage'
    | 'sibling'
    | 'generated'
    | 'derived_from'
    | 'references'
    | 'contains';

export interface NexusGraphNode {
    id: string;
    kind: NexusNodeKind;
    label: string;
    cardId?: string;
    componentType?: NodeType;
    stableKey: string;
    provenance: string[];
    thumbnailUrl?: string;
    tier?: string;
    color?: string;
    size?: number;
    localPath?: string;
    text?: string;
    index?: number;
    isHero?: boolean;
    createdAt?: string;
    provider?: string;
    mimeType?: string;
}

export interface NexusGraphEdge {
    id: string;
    sourceId: string;
    targetId: string;
    type: NexusEdgeType;
    label?: string;
    confidence: number;
    provenance: string[];
}

export interface NexusGraph {
    nodes: NexusGraphNode[];
    edges: NexusGraphEdge[];
    focusedNodeId?: string;
}

type NexusGraphAccumulator = {
    nodes: Map<string, NexusGraphNode>;
    edges: Map<string, NexusGraphEdge>;
};

const createNexusGraphAccumulator = (): NexusGraphAccumulator => ({
    nodes: new Map(),
    edges: new Map(),
});

const addNexusNode = (acc: NexusGraphAccumulator, node: NexusGraphNode) => {
    if (!node.id || acc.nodes.has(node.id)) return;
    acc.nodes.set(node.id, node);
};

const addNexusEdge = (acc: NexusGraphAccumulator, edge: NexusGraphEdge) => {
    if (!edge.id || !edge.sourceId || !edge.targetId || acc.edges.has(edge.id)) return;
    acc.edges.set(edge.id, edge);
};

const finishNexusGraph = (acc: NexusGraphAccumulator, focusedNodeId?: string): NexusGraph => ({
    nodes: Array.from(acc.nodes.values()),
    edges: Array.from(acc.edges.values()),
    focusedNodeId,
});

const cardNodeFromCard = (card: any): NexusGraphNode => {
    const cardId = String(card?.cardId || card?.id || '');
    return {
        id: cardId,
        kind: 'card',
        label: card?.name || card?.title || 'Untitled',
        cardId,
        stableKey: `card:${cardId}`,
        provenance: ['card-index-entry'],
        tier: calculateSimpleTier(card),
        size: 1,
        thumbnailUrl: getCardThumbnail(card),
        createdAt: card?.createdAt || card?.cardRecord?.createdAt,
    };
};

const containsEdge = (cardId: string, componentId: string, label?: string): NexusGraphEdge => ({
    id: `${cardId}->${componentId}:contains`,
    sourceId: cardId,
    targetId: componentId,
    type: 'contains',
    label,
    confidence: 1,
    provenance: ['card-record-component'],
});

const derivedFromEdge = (sourceId: string, targetId: string): NexusGraphEdge => ({
    id: `${sourceId}->${targetId}:derived_from`,
    sourceId,
    targetId,
    type: 'derived_from',
    confidence: 0.85,
    provenance: ['inferred-media-derivation'],
});

const lineageEdge = (parentId: string, childId: string): NexusGraphEdge => ({
    id: `${parentId}->${childId}:lineage`,
    sourceId: parentId,
    targetId: childId,
    type: 'lineage',
    confidence: 1,
    provenance: ['card-parent-link'],
});

const siblingEdge = (sourceId: string, targetId: string): NexusGraphEdge => ({
    id: `${sourceId}->${targetId}:sibling`,
    sourceId,
    targetId,
    type: 'sibling',
    confidence: 0.7,
    provenance: ['shared-parent-inference'],
});

const generatedEdge = (sourceId: string, targetId: string): NexusGraphEdge => ({
    id: `${sourceId}->${targetId}:generated`,
    sourceId,
    targetId,
    type: 'generated',
    confidence: 0.8,
    provenance: ['generated-from-card-link'],
});

const referenceEdge = (sourceId: string, targetId: string, label?: string): NexusGraphEdge => ({
    id: `${sourceId}->${targetId}:references`,
    sourceId,
    targetId,
    type: 'references',
    label,
    confidence: 0.75,
    provenance: ['card-reference'],
});

const addCardComponentsToNexusGraph = (acc: NexusGraphAccumulator, card: any) => {
    const cardId = String(card?.cardId || card?.id || '');
    if (!cardId) return;

    const rec = card.cardRecord || {};
    const imageSet = rec.imageSet || {};
    const images = Array.isArray(imageSet.images) ? imageSet.images : [];
    const heroIndex = imageSet.heroIndex || 0;

    images.forEach((img: any, i: number) => {
        const id = `${cardId}:image:${i}`;
        addNexusNode(acc, {
            id,
            kind: 'media',
            componentType: 'image',
            label: `Image ${i + 1}`,
            cardId,
            stableKey: `card:${cardId}:image:${i}`,
            provenance: ['card-record-imageSet'],
            localPath: img.localPath,
            thumbnailUrl: img.localPath ? `file://${img.localPath}` : undefined,
            index: i,
            isHero: i === heroIndex,
            size: i === heroIndex ? 0.8 : 0.6,
            color: i === heroIndex ? '#22d3ee' : '#6b7280',
            createdAt: img.generatedAt,
            mimeType: img.mimeType,
        });
        addNexusEdge(acc, containsEdge(cardId, id, i === heroIndex ? 'hero' : undefined));
    });

    if (rec.video?.localPath) {
        const id = `${cardId}:video`;
        addNexusNode(acc, {
            id,
            kind: 'media',
            componentType: 'video',
            label: 'Video',
            cardId,
            stableKey: `card:${cardId}:video`,
            provenance: ['card-record-video'],
            localPath: rec.video.localPath,
            thumbnailUrl: rec.video.thumbnail,
            size: 0.7,
            color: '#a855f7',
            mimeType: rec.video.mimeType,
        });
        addNexusEdge(acc, containsEdge(cardId, id));
        images.forEach((_img: any, i: number) => addNexusEdge(acc, derivedFromEdge(`${cardId}:image:${i}`, id)));
    }

    if (rec.audio?.localPath) {
        const id = `${cardId}:audio`;
        addNexusNode(acc, {
            id,
            kind: 'media',
            componentType: 'audio',
            label: 'Audio',
            cardId,
            stableKey: `card:${cardId}:audio`,
            provenance: ['card-record-audio'],
            localPath: rec.audio.localPath,
            size: 0.6,
            color: '#f59e0b',
            mimeType: rec.audio.mimeType,
        });
        addNexusEdge(acc, containsEdge(cardId, id));
    }

    const transcripts = rec.transcripts || rec.wormhole?.transcripts || [];
    transcripts.forEach((t: any, i: number) => {
        const id = `${cardId}:transcript:${i}`;
        addNexusNode(acc, {
            id,
            kind: 'transcript',
            componentType: 'transcript',
            label: 'Transcript',
            cardId,
            stableKey: `card:${cardId}:transcript:${i}`,
            provenance: ['card-record-transcript'],
            text: t.text?.substring(0, 100),
            size: 0.5,
            color: '#10b981',
            createdAt: t.createdAt,
            provider: t.provider,
        });
        addNexusEdge(acc, containsEdge(cardId, id));
    });

    const summaries = rec.summaries || rec.wormhole?.summaries || [];
    summaries.forEach((s: any, i: number) => {
        const id = `${cardId}:summary:${i}`;
        addNexusNode(acc, {
            id,
            kind: 'summary',
            componentType: 'summary',
            label: `${s.kind || 'Summary'}`,
            cardId,
            stableKey: `card:${cardId}:summary:${i}`,
            provenance: ['card-record-summary'],
            text: s.text?.substring(0, 100),
            size: 0.5,
            color: '#3b82f6',
            createdAt: s.createdAt,
            provider: s.provider,
        });
        addNexusEdge(acc, containsEdge(cardId, id));
    });

    const keyTerms = rec.keyTerms || rec.wormhole?.keyTerms || [];
    keyTerms.slice(0, 8).forEach((kt: any, i: number) => {
        const term = typeof kt === 'string' ? kt : kt.term || kt.name;
        const id = `${cardId}:keyterm:${i}`;
        addNexusNode(acc, {
            id,
            kind: 'keyterm',
            componentType: 'keyterm',
            label: term || `Term ${i + 1}`,
            cardId,
            stableKey: `card:${cardId}:keyterm:${i}`,
            provenance: ['card-record-keyterm'],
            size: 0.4,
            color: '#ec4899',
        });
        addNexusEdge(acc, containsEdge(cardId, id));
    });

    if (rec.text || rec.content || card.mediaKind === 'text' || card.mediaKind === 'document') {
        const id = `${cardId}:text`;
        addNexusNode(acc, {
            id,
            kind: 'artifact',
            componentType: 'text',
            label: 'Source Text',
            cardId,
            stableKey: `card:${cardId}:text`,
            provenance: ['card-record-text'],
            text: (rec.text || rec.content || '').substring(0, 100),
            size: 0.5,
            color: '#64748b',
            localPath: rec.textFile?.localPath,
        });
        addNexusEdge(acc, containsEdge(cardId, id));
    }

    const wikiRefs = [
        ...(Array.isArray(rec.wikiEntries) ? rec.wikiEntries : []),
        ...(Array.isArray(rec.wiki?.entries) ? rec.wiki.entries : []),
        ...(Array.isArray(rec.wormhole?.wikiEntries) ? rec.wormhole.wikiEntries : []),
    ];

    wikiRefs.slice(0, 16).forEach((ref: any, i: number) => {
        const rawLabel = typeof ref === 'string' ? ref : ref.title || ref.term || ref.label || ref.id;
        const label = String(rawLabel || `Wiki ${i + 1}`);
        const id = `${cardId}:wiki:${encodeURIComponent(label).slice(0, 80)}`;
        addNexusNode(acc, {
            id,
            kind: 'wiki',
            componentType: 'wiki',
            label,
            cardId,
            stableKey: `card:${cardId}:wiki:${label}`,
            provenance: ['card-record-wiki-reference'],
            size: 0.45,
            color: '#14b8a6',
            text: typeof ref === 'object' ? ref.summary || ref.text : undefined,
        });
        addNexusEdge(acc, referenceEdge(cardId, id, 'wiki'));
    });
};

export function buildNexusGraphFromCards(
    cards: any[],
    options: { focusedCardId?: string; includeComponentsForAllCards?: boolean } = {},
): NexusGraph {
    const acc = createNexusGraphAccumulator();
    const focusedCardId = options.focusedCardId || cards[0]?.cardId;

    for (const card of cards) {
        if (!card?.cardId) continue;
        addNexusNode(acc, cardNodeFromCard(card));
        if (options.includeComponentsForAllCards || card.cardId === focusedCardId) {
            addCardComponentsToNexusGraph(acc, card);
        }
    }

    const byId = new Map(cards.filter((card) => card?.cardId).map((card) => [card.cardId, card]));
    const siblingsByParent = new Map<string, string[]>();
    for (const card of cards) {
        const cardId = String(card?.cardId || '');
        if (!cardId) continue;
        const rec = card.cardRecord || {};
        const parentId = rec.parentCardId || rec.parentId || card.parentCardId;
        if (parentId && byId.has(parentId)) {
            addNexusEdge(acc, lineageEdge(parentId, cardId));
            const siblings = siblingsByParent.get(parentId) || [];
            siblings.push(cardId);
            siblingsByParent.set(parentId, siblings);
        }

        const generatedFromCardId = rec.generatedFromCardId || rec.generatedFromId || rec.sourceCardId;
        if (generatedFromCardId && byId.has(generatedFromCardId)) {
            addNexusEdge(acc, generatedEdge(generatedFromCardId, cardId));
        }

        const referenceCardIds = [
            ...(Array.isArray(rec.referenceCardIds) ? rec.referenceCardIds : []),
            ...(Array.isArray(rec.referencesCardIds) ? rec.referencesCardIds : []),
            ...(Array.isArray(rec.relatedCardIds) ? rec.relatedCardIds : []),
        ];
        referenceCardIds.forEach((targetId: string) => {
            if (targetId && byId.has(targetId)) addNexusEdge(acc, referenceEdge(cardId, targetId, 'card'));
        });

        const childIds = new Set<string>([
            ...(Array.isArray(rec.childCardIds) ? rec.childCardIds : []),
            ...(Array.isArray(rec.children) ? rec.children.map((child: any) => child?.cardId).filter(Boolean) : []),
        ]);
        childIds.forEach((childId) => {
            if (byId.has(childId)) addNexusEdge(acc, lineageEdge(cardId, childId));
        });
    }

    siblingsByParent.forEach((siblings) => {
        for (let i = 1; i < siblings.length; i += 1) {
            addNexusEdge(acc, siblingEdge(siblings[i - 1], siblings[i]));
        }
    });

    return finishNexusGraph(acc, focusedCardId);
}

export function buildFocusedNexusGraph(cards: any[], focusedCardId: string): NexusGraph {
    const focused = cards.find((card) => card?.cardId === focusedCardId);
    if (!focused) return buildNexusGraphFromCards([], { focusedCardId });

    const rec = focused.cardRecord || {};
    const relatedIds = new Set<string>([focusedCardId]);
    const parentId = rec.parentCardId || rec.parentId || focused.parentCardId;
    if (parentId) relatedIds.add(parentId);

    cards.forEach((card) => {
        if (card?.cardRecord?.parentCardId === focusedCardId || card?.parentCardId === focusedCardId) {
            relatedIds.add(card.cardId);
        }
    });
    (Array.isArray(rec.childCardIds) ? rec.childCardIds : []).forEach((id: string) => relatedIds.add(id));
    (Array.isArray(rec.children) ? rec.children : []).forEach((child: any) => {
        if (child?.cardId) relatedIds.add(child.cardId);
    });

    const scopedCards = cards.filter((card) => card?.cardId && relatedIds.has(card.cardId));
    return buildNexusGraphFromCards(scopedCards, { focusedCardId });
}

const legacyNodeType = (node: NexusGraphNode): NodeType => {
    if (node.kind === 'card') return 'card';
    if (node.componentType) return node.componentType;
    if (node.kind === 'media') return 'image';
    if (node.kind === 'artifact') return 'text';
    return node.kind;
};

const legacyEdgeType = (edge: NexusGraphEdge): EdgeType => {
    if (edge.type === 'lineage') return 'parent-child';
    if (edge.type === 'sibling') return 'sibling';
    if (edge.type === 'generated') return 'generated';
    if (edge.type === 'contains') return 'card-component';
    if (edge.type === 'derived_from') return 'derived-from';
    return 'reference';
};

export function toLegacyGraphData(graph: NexusGraph): { nodes: GraphNode[]; edges: GraphEdge[] } {
    return {
        nodes: graph.nodes.map((node) => ({
            id: node.id,
            type: legacyNodeType(node),
            label: node.label,
            cardId: node.cardId,
            thumbnailUrl: node.thumbnailUrl,
            tier: node.tier,
            color: node.color,
            size: node.size,
            localPath: node.localPath,
            text: node.text,
            index: node.index,
            isHero: node.isHero,
            createdAt: node.createdAt,
            provider: node.provider,
            mimeType: node.mimeType,
        })),
        edges: graph.edges.map((edge) => ({
            id: edge.id,
            fromId: edge.sourceId,
            toId: edge.targetId,
            type: legacyEdgeType(edge),
            label: edge.label,
        })),
    };
}

// Extract graph nodes and edges from a CardData object
export function extractGraphFromCard(card: any): { nodes: GraphNode[]; edges: GraphEdge[] } {
    return toLegacyGraphData(buildNexusGraphFromCards([card], {
        focusedCardId: card?.cardId,
        includeComponentsForAllCards: true,
    }));
}

// Add parent-child relationships between cards
export function addCardRelationships(
    allCards: any[],
    cardId: string,
    _existingNodes: GraphNode[],
    _existingEdges: GraphEdge[]
): { nodes: GraphNode[]; edges: GraphEdge[] } {
    return toLegacyGraphData(buildFocusedNexusGraph(allCards, cardId));
}

// Helper functions
function calculateSimpleTier(card: any): string {
    const rec = card.cardRecord || {};
    let score = 0;
    
    if (rec.summaries?.length) score++;
    if (rec.keyTerms?.length) score++;
    if (rec.imageSet?.images?.length > 3) score++;
    if (rec.video) score++;
    if (rec.transcripts?.length) score++;
    if (card.mediaKind === 'video') score++;
    
    if (score >= 5) return 'mythic';
    if (score >= 4) return 'legendary';
    if (score >= 3) return 'epic';
    if (score >= 2) return 'rare';
    if (score >= 1) return 'uncommon';
    return 'common';
}

function toFileUrl(p?: string): string | undefined {
    if (!p) return undefined;
    const raw = String(p);
    if (raw.startsWith('file://')) {
        if (!raw.startsWith('file:///')) {
            const after = raw.slice('file://'.length).replace(/\\/g, '/');
            if (/^[A-Za-z]:\//.test(after)) return `file:///${encodeURI(after)}`;
        }
        return raw;
    }
    if (raw.startsWith('data:') || raw.startsWith('blob:') || raw.startsWith('http://') || raw.startsWith('https://')) {
        return raw;
    }
    const normalized = raw.replace(/\\/g, '/');
    return `file:///${encodeURI(normalized)}`;
}

function getCardThumbnail(card: any): string | undefined {
    if (card.thumbnail) return toFileUrl(card.thumbnail);
    const rec = card.cardRecord || {};

    if (rec.video?.thumbnailDataUrl) {
        return String(rec.video.thumbnailDataUrl);
    }
    if (rec.video?.thumbnail) {
        return toFileUrl(rec.video.thumbnail);
    }
    
    if (rec.imageSet?.images?.[rec.imageSet.heroIndex || 0]?.localPath) {
        return toFileUrl(rec.imageSet.images[rec.imageSet.heroIndex || 0].localPath);
    }
    if (rec.image?.localPath) {
        return toFileUrl(rec.image.localPath);
    }
    if (card.mediaLocalPath && card.mediaKind === 'image') {
        return toFileUrl(card.mediaLocalPath);
    }
    return undefined;
}
