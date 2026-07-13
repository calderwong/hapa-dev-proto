import { getCardLibraryOverwindConfig, getCardLibraryOverwindToken } from './card-library-overwind.ts';

export type OverwindClientOptions = { env?: NodeJS.ProcessEnv | Record<string, string | undefined>; fetchImpl?: typeof fetch };

const request = async (path: string, init: RequestInit = {}, options: OverwindClientOptions = {}) => {
  const env = options.env || process.env;
  const config = getCardLibraryOverwindConfig(env);
  const token = getCardLibraryOverwindToken(env);
  const fetchImpl = options.fetchImpl || fetch;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), Math.max(30_000, config.timeoutMs * 20));
  try {
    const headers: Record<string, string> = { accept: 'application/json', 'content-type': 'application/json', ...(init.headers as Record<string, string> || {}) };
    if (token) headers.authorization = `Bearer ${token}`;
    const response = await fetchImpl(`${config.baseUrl}${path}`, { ...init, headers, signal: controller.signal });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(`overwind_http_${response.status}:${body?.error || body?.message || 'request_failed'}`);
    return body;
  } finally { clearTimeout(timeout); }
};

export const getOverwindCard = (cardId: string, options?: OverwindClientOptions) => request(`/v1/cards/${encodeURIComponent(cardId)}`, {}, options);
export const getOverwindCardHistory = (cardId: string, options?: OverwindClientOptions) => request(`/v1/cards/${encodeURIComponent(cardId)}/history`, {}, options);
export const getOverwindCardComments = (cardId: string, options?: OverwindClientOptions) => request(`/v1/cards/${encodeURIComponent(cardId)}/comments`, {}, options);
export const getOverwindCardLineage = (cardId: string, options?: OverwindClientOptions) => request(`/v1/cards/${encodeURIComponent(cardId)}/lineage`, {}, options);
export const registerOverwindSubscriber = (subscriberId: string, options?: OverwindClientOptions) => request('/v1/cards/subscriptions/register', { method: 'POST', body: JSON.stringify({ subscriber_id: subscriberId, max_batch: 500, backpressure_threshold: 5000, config: { consumer: 'hapa-dev-proto-atlas' } }) }, options);
export const getOverwindSnapshot = (subscriberId: string, cursor = '', options?: OverwindClientOptions) => {
  const query = new URLSearchParams({ subscriber_id: subscriberId, limit: '100' }); if (cursor) query.set('cursor', cursor);
  return request(`/v1/cards/subscriptions/snapshot?${query}`, {}, options);
};
export const getOverwindDeltas = (subscriberId: string, after: number, options?: OverwindClientOptions) => request(`/v1/cards/subscriptions/deltas?${new URLSearchParams({ subscriber_id: subscriberId, after: String(after), limit: '500' })}`, {}, options);
export const acknowledgeOverwindCursor = (subscriberId: string, cursor: number, eventId: string, options?: OverwindClientOptions) => request('/v1/cards/subscriptions/ack', { method: 'POST', body: JSON.stringify({ subscriber_id: subscriberId, cursor, event_id: eventId }) }, options);
