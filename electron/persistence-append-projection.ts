import type { HypercoreEvent } from './persistence-types.ts';
import { normalizeWikiRecordToEvent } from './wiki-projection.ts';

export const WIKI_CORE_NAME = 'wormhole-wiki-entries';

const isRecord = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);

export function parseAppendRecord(data: unknown): Record<string, unknown> | null {
  if (typeof data !== 'string') return null;
  const raw = data.trim();
  if (!raw) return null;

  try {
    const parsed = JSON.parse(raw) as unknown;
    return isRecord(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function normalizeWikiAppendProjectionEvent(
  coreName: string,
  data: unknown,
): HypercoreEvent | null {
  if (coreName !== WIKI_CORE_NAME) return null;

  const record = parseAppendRecord(data);
  if (!record) return null;

  return normalizeWikiRecordToEvent(record);
}
