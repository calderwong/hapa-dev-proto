export type NexusBadgeTier = 'common' | 'uncommon' | 'rare' | 'epic' | 'legendary' | 'mythic';

export type NexusBadgeCard = {
    mediaKind?: string;
    cardRecord?: {
        summaries?: unknown[];
        keyTerms?: unknown[];
        imageSet?: {
            images?: unknown[];
        };
    };
};

export type NexusBadgeSignal = 'summary' | 'keyTerms' | 'images' | 'video';

export const getNexusBadgeSignals = (card: NexusBadgeCard): NexusBadgeSignal[] => {
    const signals: NexusBadgeSignal[] = [];

    if (card.cardRecord?.summaries?.length) signals.push('summary');
    if (card.cardRecord?.keyTerms?.length) signals.push('keyTerms');
    if (card.cardRecord?.imageSet?.images?.length) signals.push('images');
    if (card.mediaKind === 'video') signals.push('video');

    return signals;
};

export const calculateNexusBadgeTier = (card: NexusBadgeCard): NexusBadgeTier => {
    const signalCount = getNexusBadgeSignals(card).length;

    if (signalCount >= 4) return 'mythic';
    if (signalCount >= 3) return 'legendary';
    if (signalCount >= 2) return 'epic';
    if (signalCount >= 1) return 'rare';
    return 'common';
};
