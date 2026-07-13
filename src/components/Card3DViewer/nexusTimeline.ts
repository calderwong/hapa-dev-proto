export type NexusTimelineCard = {
    cardId: string;
    name?: string;
    createdAt?: string;
    updatedAt?: string;
    timestamp?: string | number;
    cardRecord?: Record<string, any>;
};

export type NexusTimelinePoint = {
    cardId: string;
    label?: string;
    step: number;
    originalIndex: number;
    timeMs?: number;
    hasTimestamp: boolean;
};

export type NexusTimelineModel = {
    points: NexusTimelinePoint[];
    maxStep: number;
    focusedStep: number;
    hasTimestamps: boolean;
};

const getCandidateTimestampValues = (card: NexusTimelineCard): unknown[] => {
    const record = card.cardRecord || {};
    return [
        card.createdAt,
        card.updatedAt,
        card.timestamp,
        record.createdAt,
        record.created_at,
        record.updatedAt,
        record.updated_at,
        record.timestamp,
        record.generatedAt,
        record.generated_at,
    ];
};

export const getNexusTimelineTimeMs = (card: NexusTimelineCard): number | undefined => {
    for (const value of getCandidateTimestampValues(card)) {
        if (value === undefined || value === null || value === '') continue;
        const ms = typeof value === 'number' ? value : new Date(String(value)).getTime();
        if (Number.isFinite(ms)) return ms;
    }
    return undefined;
};

export const buildNexusTimelineModel = (
    cards: NexusTimelineCard[],
    focusedCardId?: string,
): NexusTimelineModel => {
    const rawPoints = cards
        .filter((card) => Boolean(card.cardId))
        .map((card, originalIndex) => {
            const timeMs = getNexusTimelineTimeMs(card);
            return {
                cardId: card.cardId,
                label: card.name,
                step: 0,
                originalIndex,
                timeMs,
                hasTimestamp: typeof timeMs === 'number',
            } satisfies NexusTimelinePoint;
        });

    const points = rawPoints
        .sort((a, b) => {
            if (a.hasTimestamp && b.hasTimestamp) return (a.timeMs || 0) - (b.timeMs || 0) || a.originalIndex - b.originalIndex;
            if (a.hasTimestamp !== b.hasTimestamp) return a.hasTimestamp ? -1 : 1;
            return a.originalIndex - b.originalIndex;
        })
        .map((point, step) => ({ ...point, step }));

    const focusedPoint = focusedCardId ? points.find((point) => point.cardId === focusedCardId) : undefined;
    return {
        points,
        maxStep: Math.max(0, points.length - 1),
        focusedStep: focusedPoint?.step ?? Math.max(0, points.length - 1),
        hasTimestamps: points.some((point) => point.hasTimestamp),
    };
};

export const clampNexusTimelineStep = (model: NexusTimelineModel, step: number): number => {
    if (model.points.length === 0) return 0;
    return Math.max(0, Math.min(model.maxStep, Math.round(step)));
};

export const selectNexusTimelineVisibleIds = (
    model: NexusTimelineModel,
    step: number,
): Set<string> => {
    const clamped = clampNexusTimelineStep(model, step);
    return new Set(model.points.filter((point) => point.step <= clamped).map((point) => point.cardId));
};

export const getNexusTimelineStepLabel = (model: NexusTimelineModel, step: number): string => {
    if (model.points.length === 0) return 'NO TIME';
    const clamped = clampNexusTimelineStep(model, step);
    const point = model.points.find((item) => item.step === clamped) || model.points[model.points.length - 1];
    if (model.hasTimestamps && point?.timeMs) {
        return new Date(point.timeMs).toISOString().slice(0, 10);
    }
    return `STEP ${clamped + 1}/${model.points.length}`;
};
