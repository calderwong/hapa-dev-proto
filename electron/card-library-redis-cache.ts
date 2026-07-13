import * as crypto from 'crypto';

export type CardLibraryRedisCacheScope = 'page' | 'facets' | 'groups' | 'media-manifest';

export type CardLibraryRedisCacheVersion = {
  backendVersion: string;
  sourceArtifactDigest?: string;
  userOverlayVersion?: string;
  overwindOutboxSeq?: string | number;
};

export type CardLibraryRedisCacheKeyInput = {
  scope: CardLibraryRedisCacheScope;
  query?: string;
  cursor?: number | string | null;
  limit?: number;
  sortBy?: string;
  groupBy?: string;
  filters?: Record<string, unknown>;
  version: CardLibraryRedisCacheVersion;
};

export type CardLibraryMediaManifestInput = {
  cardId: string;
  masterCardId?: string;
  title?: string;
  mediaKind?: string;
  thumbnail?: string;
  mediaLocalPath?: string;
  representativeMediaLocalPath?: string;
  sourceRefs?: Array<{ sourceId?: string; localId?: string; path?: string; uri?: string }>;
  mediaCounts?: { imageCount?: number; videoCount?: number; audioCount?: number; assetCount?: number };
};

const stableJson = (value: unknown): string => {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => typeof v !== 'undefined')
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => `${JSON.stringify(k)}:${stableJson(v)}`)
      .join(',')}}`;
  }
  return JSON.stringify(value ?? null);
};

const hash = (value: unknown): string => crypto.createHash('sha256').update(stableJson(value)).digest('hex').slice(0, 24);

const cleanPart = (value: unknown, fallback = 'none'): string =>
  String(value ?? fallback)
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._:-]+/g, '-')
    .slice(0, 96) || fallback;

export const buildCardLibraryRedisInvalidationToken = (version: CardLibraryRedisCacheVersion): string =>
  hash({
    backendVersion: version.backendVersion,
    sourceArtifactDigest: version.sourceArtifactDigest || 'local',
    userOverlayVersion: version.userOverlayVersion || '0',
    overwindOutboxSeq: String(version.overwindOutboxSeq ?? '0'),
  });

export const buildCardLibraryRedisCacheKey = (input: CardLibraryRedisCacheKeyInput): string => {
  const invalidation = buildCardLibraryRedisInvalidationToken(input.version);
  const queryHash = hash({
    query: input.query || '',
    cursor: input.cursor ?? 0,
    limit: input.limit || 120,
    sortBy: input.sortBy || 'newest',
    groupBy: input.groupBy || 'none',
    filters: input.filters || {},
  });
  return [
    'hapa',
    'card-library',
    cleanPart(input.version.backendVersion, 'backend'),
    cleanPart(input.scope),
    invalidation,
    queryHash,
  ].join(':');
};

export const getCardLibraryRedisTtlSeconds = (scope: CardLibraryRedisCacheScope, cacheState: 'hot' | 'warm' | 'cold' | 'fallback' = 'warm'): number => {
  if (cacheState === 'fallback') return 15;
  if (scope === 'media-manifest') return cacheState === 'hot' ? 900 : 300;
  if (scope === 'facets') return cacheState === 'hot' ? 300 : 90;
  if (scope === 'groups') return cacheState === 'hot' ? 180 : 60;
  return cacheState === 'hot' ? 120 : 45;
};

export const shouldInvalidateCardLibraryRedisCache = (
  before: CardLibraryRedisCacheVersion,
  after: CardLibraryRedisCacheVersion,
): boolean => buildCardLibraryRedisInvalidationToken(before) !== buildCardLibraryRedisInvalidationToken(after);

const redactPath = (value: unknown): string | undefined => {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  if (/token|secret|apikey|authorization/i.test(trimmed)) return '[redacted]';
  return trimmed.slice(0, 500);
};

export const buildCardLibraryMediaManifest = (input: CardLibraryMediaManifestInput) => ({
  cardId: input.cardId,
  masterCardId: input.masterCardId,
  title: input.title,
  mediaKind: input.mediaKind,
  thumbnail: redactPath(input.thumbnail),
  mediaLocalPath: redactPath(input.mediaLocalPath),
  representativeMediaLocalPath: redactPath(input.representativeMediaLocalPath),
  sourceRefs: (input.sourceRefs || []).slice(0, 8).map((ref) => ({
    sourceId: ref.sourceId,
    localId: ref.localId,
    path: redactPath(ref.path),
    uri: redactPath(ref.uri),
  })),
  mediaCounts: {
    imageCount: input.mediaCounts?.imageCount || 0,
    videoCount: input.mediaCounts?.videoCount || 0,
    audioCount: input.mediaCounts?.audioCount || 0,
    assetCount: input.mediaCounts?.assetCount || 0,
  },
});
