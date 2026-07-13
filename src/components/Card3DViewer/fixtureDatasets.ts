export type NexusFixtureSize = 50 | 250 | 1000;

export type NexusFixtureIndexEntry = {
    cardId: string;
    coreName?: string;
    name?: string;
    mediaKind?: string;
    thumbnail?: string;
    mediaLocalPath?: string;
    parentCardId?: string;
    createdAt?: string;
};

export type NexusFixtureDataset = {
    id: string;
    size: NexusFixtureSize;
    entries: NexusFixtureIndexEntry[];
    records: Record<string, any>;
    cards: Array<NexusFixtureIndexEntry & { cardRecord: any }>;
    expected: {
        hasBrokenThumbnails: boolean;
        hasMissingThumbnails: boolean;
        mediaSuccessCount: number;
        relationshipKinds: string[];
    };
};

const FIXTURE_TAGS = ['atlas', 'wormhole', 'media', 'lineage', 'forge', 'wiki'];
const FIXTURE_SIZES: NexusFixtureSize[] = [50, 250, 1000];

const fixtureCardId = (index: number) => `nexus-fixture-${String(index).padStart(4, '0')}`;

const makeDataThumbnail = (index: number, mediaKind: string): string => {
    const hue = (index * 47) % 360;
    const label = `${mediaKind.toUpperCase()} ${index}`;
    const svg = [
        `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="192" viewBox="0 0 256 192">`,
        `<rect width="256" height="192" rx="18" fill="hsl(${hue},68%,12%)"/>`,
        `<rect x="14" y="14" width="228" height="164" rx="14" fill="none" stroke="hsl(${hue},82%,62%)" stroke-width="4"/>`,
        `<text x="128" y="92" text-anchor="middle" font-family="monospace" font-size="22" fill="hsl(${hue},90%,78%)">${label}</text>`,
        `<text x="128" y="122" text-anchor="middle" font-family="monospace" font-size="12" fill="white" opacity="0.66">HAPA NEXUS FIXTURE</text>`,
        `</svg>`,
    ].join('');
    return `data:image/svg+xml,${encodeURIComponent(svg)}`;
};

export const createNexusFixtureDataset = (size: NexusFixtureSize = 50): NexusFixtureDataset => {
    if (!FIXTURE_SIZES.includes(size)) {
        throw new Error(`Unsupported Nexus fixture size: ${size}`);
    }

    const entries: NexusFixtureIndexEntry[] = [];
    const records: Record<string, any> = {};
    let mediaSuccessCount = 0;
    let hasBrokenThumbnails = false;
    let hasMissingThumbnails = false;

    for (let i = 0; i < size; i += 1) {
        const index = i + 1;
        const cardId = fixtureCardId(index);
        const parentIndex = i === 0 ? null : Math.floor((i - 1) / 3) + 1;
        const parentCardId = parentIndex ? fixtureCardId(parentIndex) : undefined;
        const mediaKind = index % 9 === 0 ? 'video' : index % 4 === 0 ? 'image' : index % 13 === 0 ? 'audio' : 'document';
        const thumbnailMode = index % 17 === 0 ? 'broken' : index % 11 === 0 ? 'missing' : 'success';
        const thumbnail = thumbnailMode === 'success'
            ? makeDataThumbnail(index, mediaKind)
            : thumbnailMode === 'broken'
                ? `/tmp/hapa-nexus-fixture/broken-${String(index).padStart(4, '0')}.png`
                : undefined;

        if (thumbnailMode === 'success') mediaSuccessCount += 1;
        if (thumbnailMode === 'broken') hasBrokenThumbnails = true;
        if (thumbnailMode === 'missing') hasMissingThumbnails = true;

        const generatedFromCardId = index > 8 && index % 7 === 0 ? fixtureCardId(index - 3) : undefined;
        const referenceCardIds = index > 4 && index % 6 === 0 ? [fixtureCardId(Math.max(1, index - 4))] : [];
        const imageDataUrl = mediaKind === 'image' || mediaKind === 'video' ? makeDataThumbnail(index + 1000, 'image') : undefined;

        entries.push({
            cardId,
            coreName: cardId,
            name: `Fixture Nexus Card ${index}`,
            mediaKind,
            thumbnail,
            mediaLocalPath: mediaKind === 'image' || mediaKind === 'video' ? imageDataUrl : undefined,
            parentCardId,
            createdAt: new Date(Date.UTC(2026, 0, Math.min(index, 28), 0, index % 60)).toISOString(),
        });

        records[cardId] = {
            cardId,
            name: `Fixture Nexus Card ${index}`,
            parentCardId,
            generatedFromCardId,
            referenceCardIds,
            childCardIds: [],
            summaries: [
                {
                    kind: index % 5 === 0 ? 'long' : 'short',
                    text: `Deterministic 3D Nexus fixture card ${index} for graph, materiality, asset failure, and performance testing.`,
                    provider: 'fixture',
                },
            ],
            keyTerms: [
                { term: FIXTURE_TAGS[i % FIXTURE_TAGS.length] },
                { term: `tier-${(i % 5) + 1}` },
            ],
            transcripts: mediaKind === 'video' ? [{ text: `Video transcript fixture ${index}`, provider: 'fixture' }] : [],
            imageSet: imageDataUrl
                ? {
                    heroIndex: 0,
                    images: [
                        { localPath: imageDataUrl, mimeType: 'image/svg+xml', generatedAt: new Date(Date.UTC(2026, 1, index % 28 + 1)).toISOString() },
                        ...(index % 10 === 0 ? [{ localPath: `/tmp/hapa-nexus-fixture/missing-alt-${index}.png`, mimeType: 'image/png' }] : []),
                    ],
                }
                : undefined,
            image: mediaKind === 'image' && imageDataUrl ? { localPath: imageDataUrl, mimeType: 'image/svg+xml' } : undefined,
            video: mediaKind === 'video' ? {
                localPath: `/tmp/hapa-nexus-fixture/video-${String(index).padStart(4, '0')}.mp4`,
                mimeType: 'video/mp4',
                thumbnail,
            } : undefined,
            audio: mediaKind === 'audio' ? {
                localPath: `/tmp/hapa-nexus-fixture/audio-${String(index).padStart(4, '0')}.wav`,
                mimeType: 'audio/wav',
            } : undefined,
            text: `Fixture source text ${index}`,
            wikiEntries: index % 8 === 0 ? [{ title: `Fixture Wiki ${index}`, summary: `Reference fixture ${index}` }] : [],
            cardData: {
                lore: `Fixture lineage node ${index}.`,
                skills: [
                    { name: FIXTURE_TAGS[i % FIXTURE_TAGS.length], type: 'fixture' },
                    { name: `signal-${index % 7}`, type: 'fixture' },
                ],
            },
            truthAnalysis: {
                facts: [`fixture-card-${index}`, mediaKind],
                desires: ['stable-render', 'baseline-measurement'],
            },
        };
    }

    for (const entry of entries) {
        if (!entry.parentCardId) continue;
        const parent = records[entry.parentCardId];
        if (parent?.childCardIds) parent.childCardIds.push(entry.cardId);
    }

    return {
        id: `nexus-fixture-${size}`,
        size,
        entries,
        records,
        cards: entries.map((entry) => ({ ...entry, cardRecord: records[entry.cardId] })),
        expected: {
            hasBrokenThumbnails,
            hasMissingThumbnails,
            mediaSuccessCount,
            relationshipKinds: ['lineage', 'generated', 'derived_from', 'references', 'sibling', 'contains'],
        },
    };
};

export const NEXUS_FIXTURE_DATASETS = {
    50: () => createNexusFixtureDataset(50),
    250: () => createNexusFixtureDataset(250),
    1000: () => createNexusFixtureDataset(1000),
} as const;
