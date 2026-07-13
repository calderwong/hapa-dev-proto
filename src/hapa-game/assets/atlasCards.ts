import { makeGameCard } from '../simulation/state';
import type { HapaGameCard } from '../simulation/types';

interface AtlasCardRow {
  id: string;
  name?: string;
  subtype?: string;
  assetPath?: string;
  mimeType?: string;
}

const normalizeLocalPath = (raw?: string) => {
  if (!raw) return undefined;
  const value = raw.trim();
  if (!value) return undefined;
  if (/^file:/i.test(value)) {
    try {
      return decodeURIComponent(new URL(value).pathname);
    } catch {
      const withoutScheme = value.replace(/^file:(\/\/)?/i, '');
      return decodeURIComponent(withoutScheme).replace(/\\/g, '/');
    }
  }
  const normalized = value.replace(/\\/g, '/');
  if (/^(Users|Volumes|Applications|Library|System|private|tmp|var)\//.test(normalized)) {
    return `/${normalized}`;
  }
  return normalized;
};

const toDataUrl = (value: { base64: string; mimeType?: string } | string, fallbackMime = 'image/png') => {
  if (typeof value === 'string') {
    if (value.startsWith('data:')) return value;
    return `data:${fallbackMime};base64,${value}`;
  }
  return `data:${value.mimeType || fallbackMime};base64,${value.base64}`;
};

const readCardImage = async (assetPath?: string, mimeType?: string) => {
  const normalized = normalizeLocalPath(assetPath);
  if (!normalized || !window.electronAPI?.readFileAsBase64) return undefined;
  try {
    const result = await window.electronAPI.readFileAsBase64(normalized);
    if (typeof result !== 'string' && !result?.base64) return undefined;
    if (typeof result === 'string' && !result) return undefined;
    return toDataUrl(result, mimeType || 'image/png');
  } catch {
    return undefined;
  }
};

export const loadHapaGameCards = async (): Promise<HapaGameCard[]> => {
  const api = window.electronAPI;
  if (!api?.atlasQuery) return [];

  const result = await api.atlasQuery({
    limit: 36,
    sql: `
      SELECT
        c.id,
        c.name,
        c.subtype,
        MIN(CASE WHEN a.kind = 'asset' AND a.status = 'active' AND a.mime_type LIKE 'image/%' THEN a.path END) AS assetPath,
        MIN(CASE WHEN a.kind = 'asset' AND a.status = 'active' AND a.mime_type LIKE 'image/%' THEN a.mime_type END) AS mimeType
      FROM atlas_entities c
      LEFT JOIN atlas_relationships r
        ON r.from_id = c.id
        AND r.relation_type IN ('HAS_ASSET', 'HAS_THUMBNAIL')
      LEFT JOIN atlas_entities a
        ON a.id = r.to_id
      WHERE c.kind = 'card'
        AND c.status = 'active'
      GROUP BY c.id
      ORDER BY c.updated_at DESC
    `,
  });

  const rows = (result.rows || []) as AtlasCardRow[];
  const cards = rows.map((row, index) => makeGameCard({
    id: row.id,
    name: row.name,
    subtype: row.subtype,
    assetPath: normalizeLocalPath(row.assetPath),
  }, index));

  const hydrated = await Promise.all(cards.map(async (card, index) => {
    if (index > 23) return card;
    const row = rows[index];
    const imageUrl = await readCardImage(row?.assetPath, row?.mimeType);
    return imageUrl ? { ...card, imageUrl } : card;
  }));

  return hydrated;
};
