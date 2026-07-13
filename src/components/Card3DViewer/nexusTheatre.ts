export interface NexusTheatreCard {
    cardId: string;
    name?: string;
    mediaKind?: string;
    mediaLocalPath?: string;
    parentCardId?: string;
    cardRecord?: any;
}

export interface NexusTheatreQueueItem {
    cardId: string;
    name: string;
    videoUrl: string;
    priority: number;
    source: 'focused' | 'related' | 'library';
}

export const NEXUS_THEATRE_MAX_VIDEO_TEXTURES = 3;

type NexusTheatreQueueItemWithDistance = NexusTheatreQueueItem & { distance: number };

export const getNexusCardVideoUrl = (card: NexusTheatreCard | undefined): string | undefined => {
    if (!card) return undefined;
    const rec = card.cardRecord || {};
    return card.mediaKind === 'video'
        ? card.mediaLocalPath || rec.video?.localPath
        : rec.video?.localPath;
};

export const isNexusTheatreVideoCard = (card: NexusTheatreCard | undefined): boolean => (
    Boolean(getNexusCardVideoUrl(card))
);

export const clampNexusTheatreVideoBudget = (budget: number): number => (
    Math.max(0, Math.min(NEXUS_THEATRE_MAX_VIDEO_TEXTURES, Math.floor(Number.isFinite(budget) ? budget : 0)))
);

export const buildNexusTheatreQueue = (
    cards: NexusTheatreCard[],
    options: {
        focusedCardId?: string;
        priorityByCardId?: Map<string, number>;
    } = {},
): NexusTheatreQueueItem[] => {
    const focusedIndex = Math.max(0, cards.findIndex((card) => card.cardId === options.focusedCardId));

    return cards
        .map((card, index) => {
            const videoUrl = getNexusCardVideoUrl(card);
            if (!videoUrl) return null;
            const priority = card.cardId === options.focusedCardId
                ? 0
                : options.priorityByCardId?.get(card.cardId) ?? 50;
            const source: NexusTheatreQueueItem['source'] = card.cardId === options.focusedCardId
                ? 'focused'
                : priority < 50
                    ? 'related'
                    : 'library';
            return {
                cardId: card.cardId,
                name: card.name || card.cardRecord?.name || card.cardId,
                videoUrl,
                priority,
                source,
                distance: Math.abs(index - focusedIndex),
            } satisfies NexusTheatreQueueItemWithDistance;
        })
        .filter((item): item is NexusTheatreQueueItemWithDistance => Boolean(item))
        .sort((a, b) => (
            a!.priority - b!.priority
            || a!.distance - b!.distance
            || a!.cardId.localeCompare(b!.cardId)
        ))
        .map(({ distance: _distance, ...item }) => item as NexusTheatreQueueItem);
};

export const selectActiveNexusTheatreVideos = (
    queue: NexusTheatreQueueItem[],
    budget: number,
): NexusTheatreQueueItem[] => queue.slice(0, clampNexusTheatreVideoBudget(budget));
