import { app } from 'electron';
import * as path from 'path';
import { AtlasStore } from './atlas-store';

let atlas: AtlasStore | null = null;
let initPromise: Promise<AtlasStore | null> | null = null;

export const getAtlasDbPath = () => path.join(app.getPath('userData'), 'atlas.db');

export const initAtlasStore = async (): Promise<AtlasStore | null> => {
  if (atlas && atlas.isReady()) return atlas;
  if (initPromise) return initPromise;

  initPromise = (async () => {
    try {
      const store = new AtlasStore(getAtlasDbPath());
      await store.initialize();
      atlas = store;
      console.log('[Atlas] Initialized at', getAtlasDbPath());
      return atlas;
    } catch (err) {
      console.error('[Atlas] Failed to initialize:', err);
      atlas = null;
      return null;
    } finally {
      initPromise = null;
    }
  })();

  return initPromise;
};

export const getAtlasStore = () => atlas;

export const upsertAtlasCardFromIndex = async (record: any, seq?: number): Promise<void> => {
  const store = atlas && atlas.isReady() ? atlas : await initAtlasStore();
  if (!store || !store.isReady()) return;
  try {
    store.upsertCardFromIndex(record, seq);
  } catch (err) {
    console.warn('[Atlas] Card index projection failed:', err);
  }
};

export const appendAtlasContextAttribute = async (input: any): Promise<any> => {
  const store = atlas && atlas.isReady() ? atlas : await initAtlasStore();
  if (!store || !store.isReady()) {
    throw new Error('Atlas store is not available.');
  }
  return store.appendContextAttribute(input);
};
