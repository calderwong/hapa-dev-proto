export type NexusMediaKindFilter = 'all' | 'document' | 'image' | 'video' | 'audio' | 'text' | 'wiki';

export interface NexusSearchCard {
    cardId: string;
    name?: string;
    mediaKind?: string;
    parentCardId?: string;
    cardRecord?: any;
    tags?: unknown;
}

const addSearchValue = (values: string[], value: unknown) => {
    if (value === null || value === undefined) return;
    if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
        const text = String(value).trim();
        if (text) values.push(text);
        return;
    }
    if (Array.isArray(value)) {
        value.forEach((item) => addSearchValue(values, item));
        return;
    }
    if (typeof value !== 'object') return;

    const rec = value as Record<string, unknown>;
    [
        rec.term,
        rec.name,
        rec.label,
        rec.title,
        rec.type,
        rec.description,
        rec.text,
        rec.content,
        rec.tag,
        rec.value,
    ].forEach((item) => addSearchValue(values, item));
};

const getCardParentId = (card: NexusSearchCard | undefined): string | undefined => {
    if (!card) return undefined;
    return card.cardRecord?.parentCardId || card.parentCardId || card.cardRecord?.parentId;
};

const getCardChildIds = (card: NexusSearchCard | undefined): string[] => {
    if (!card) return [];
    const ids = new Set<string>();
    (card.cardRecord?.childCardIds || []).forEach((id: string) => {
        if (id) ids.add(id);
    });
    (card.cardRecord?.children || []).forEach((child: any) => {
        if (child?.cardId) ids.add(child.cardId);
    });
    return Array.from(ids);
};

export const normalizeNexusMediaKind = (card: NexusSearchCard): NexusMediaKindFilter => {
    const rec = card.cardRecord || {};
    const raw = String(card.mediaKind || rec.mediaKind || rec.kind || '').toLowerCase();
    if (raw.includes('video') || rec.video?.localPath) return 'video';
    if (raw.includes('image') || rec.image?.localPath || rec.imageSet?.images?.length) return 'image';
    if (raw.includes('audio') || rec.audio?.localPath) return 'audio';
    if (raw.includes('wiki')) return 'wiki';
    if (raw.includes('text') || raw.includes('note') || rec.text || rec.content) return 'text';
    return 'document';
};

export const cardMatchesNexusMediaFilter = (
    card: NexusSearchCard,
    filter: NexusMediaKindFilter,
): boolean => filter === 'all' || normalizeNexusMediaKind(card) === filter;

export const getNexusCardSearchText = (card: NexusSearchCard): string => {
    const rec = card.cardRecord || {};
    const cardData = rec.cardData || rec.card_data || {};
    const wormhole = rec.wormhole || {};
    const truthAnalysis = rec.truthAnalysis || rec.truth_analysis || {};
    const values: string[] = [
        card.cardId,
        card.name,
        card.mediaKind,
        normalizeNexusMediaKind(card),
        rec.parentCardId,
        rec.parentId,
        card.parentCardId,
        rec.text,
        rec.content,
        cardData.name,
        cardData.lore,
    ].filter(Boolean).map(String);

    [
        card.tags,
        rec.tags,
        rec.labels,
        rec.keyTerms,
        rec.skills,
        rec.summaries,
        rec.transcripts,
        rec.children,
        rec.imageSet?.images,
        rec.mediaPrompts,
        wormhole.keyTerms,
        wormhole.summaries,
        wormhole.transcripts,
        cardData.skills,
        cardData.tags,
        truthAnalysis.facts,
        truthAnalysis.desires,
    ].forEach((item) => addSearchValue(values, item));

    return values.join(' ').replace(/\s+/g, ' ').trim().toLowerCase();
};

export const tokenizeNexusSearchQuery = (query: string): string[] => (
    String(query || '')
        .trim()
        .toLowerCase()
        .split(/\s+/)
        .filter(Boolean)
);

export const matchesNexusCardSearch = (card: NexusSearchCard, query: string): boolean => {
    const terms = tokenizeNexusSearchQuery(query);
    if (terms.length === 0) return true;
    const haystack = getNexusCardSearchText(card);
    return terms.every((term) => haystack.includes(term));
};

export const getNexusSearchResults = (
    cards: NexusSearchCard[],
    query: string,
    mediaKindFilter: NexusMediaKindFilter = 'all',
): NexusSearchCard[] => {
    const mediaFiltered = cards.filter((card) => cardMatchesNexusMediaFilter(card, mediaKindFilter));
    const terms = tokenizeNexusSearchQuery(query);
    if (terms.length === 0) return mediaFiltered;
    return mediaFiltered.filter((card) => matchesNexusCardSearch(card, query));
};

export const getNexusSearchNeighborhoodIds = (
    cards: NexusSearchCard[],
    matchedCardIds: Iterable<string>,
): Set<string> => {
    const byId = new Map(cards.map((card) => [card.cardId, card]));
    const childrenByParent = new Map<string, Set<string>>();

    cards.forEach((card) => {
        const parentId = getCardParentId(card);
        if (parentId) {
            if (!childrenByParent.has(parentId)) childrenByParent.set(parentId, new Set());
            childrenByParent.get(parentId)!.add(card.cardId);
        }
        getCardChildIds(card).forEach((childId) => {
            if (!childrenByParent.has(card.cardId)) childrenByParent.set(card.cardId, new Set());
            childrenByParent.get(card.cardId)!.add(childId);
        });
    });

    const matched = new Set(matchedCardIds);
    const neighbors = new Set<string>();

    matched.forEach((cardId) => {
        const card = byId.get(cardId);
        if (!card) return;
        const parentId = getCardParentId(card);
        if (parentId && !matched.has(parentId)) neighbors.add(parentId);

        childrenByParent.get(cardId)?.forEach((childId) => {
            if (!matched.has(childId)) neighbors.add(childId);
        });

        if (parentId) {
            childrenByParent.get(parentId)?.forEach((siblingId) => {
                if (siblingId !== cardId && !matched.has(siblingId)) neighbors.add(siblingId);
            });
        }
    });

    return neighbors;
};
