import type { AtlasStore } from './atlas-store.ts';
import {
  acknowledgeOverwindCursor,
  getOverwindDeltas,
  getOverwindSnapshot,
  registerOverwindSubscriber,
  type OverwindClientOptions,
} from './card-library-overwind-client.ts';

const SUBSCRIBER_ID = 'hapa-dev-proto-atlas';
const yieldTurn = () => new Promise((resolve) => setTimeout(resolve, 0));

export const getAtlasOverwindStatus = (store: AtlasStore) => ({
  ok: true,
  subscriberId: SUBSCRIBER_ID,
  ...store.getOverwindCardProjectionStatus(),
});

export const rebuildAtlasFromOverwind = async (store: AtlasStore, options: OverwindClientOptions = {}) => {
  await registerOverwindSubscriber(SUBSCRIBER_ID, options);
  let cursor = '';
  let watermark = 0;
  const records: any[] = [];
  let recordCount = 0;
  let streamed = false;
  if (typeof (store as any).beginOverwindCardProjectionRebuild === 'function') {
    (store as any).beginOverwindCardProjectionRebuild();
    streamed = true;
  }
  do {
    const page = await getOverwindSnapshot(SUBSCRIBER_ID, cursor, options);
    watermark = Number(page.watermark) || watermark;
    const items = Array.isArray(page.items) ? page.items : [];
    recordCount += items.length;
    if (streamed) (store as any).appendOverwindCardProjectionBatch(items);
    else records.push(...items);
    cursor = String(page.next_cursor || '');
    await yieldTurn();
  } while (cursor);
  const projection = streamed
    ? ((store as any).finishOverwindCardProjectionRebuild(watermark), { indexed: recordCount, watermark })
    : store.replaceOverwindCardProjection(records, watermark);
  if (watermark > 0) {
    const tail = await getOverwindDeltas(SUBSCRIBER_ID, watermark - 1, options);
    const event = (tail.items || []).find((item: any) => Number(item.cursor) === watermark);
    if (event) await acknowledgeOverwindCursor(SUBSCRIBER_ID, watermark, String(event.event_id), options);
  }
  return { ok: true, mode: 'snapshot-rebuild', subscriberId: SUBSCRIBER_ID, records: recordCount, ...projection, truthState: 'overwind-acknowledged' };
};

export const syncAtlasFromOverwind = async (store: AtlasStore, options: OverwindClientOptions = {}) => {
  await registerOverwindSubscriber(SUBSCRIBER_ID, options);
  let cursor = Number(store.getOverwindCardProjectionStatus().cursor) || 0;
  if (cursor <= 0) return rebuildAtlasFromOverwind(store, options);
  let applied = 0;
  let head = cursor;
  while (true) {
    const page = await getOverwindDeltas(SUBSCRIBER_ID, cursor, options);
    head = Number(page.head) || head;
    const items = Array.isArray(page.items) ? page.items : [];
    for (const item of items) store.applyOverwindCardDelta(item);
    applied += items.length;
    if (items.length) {
      cursor = Number(items[items.length - 1].cursor);
      await acknowledgeOverwindCursor(SUBSCRIBER_ID, cursor, String(items[items.length - 1].event_id), options);
    }
    if (!page.has_more || !items.length) break;
    await yieldTurn();
  }
  return { ok: true, mode: 'delta-sync', subscriberId: SUBSCRIBER_ID, applied, cursor, head, lag: Math.max(0, head - cursor), truthState: 'overwind-acknowledged' };
};
