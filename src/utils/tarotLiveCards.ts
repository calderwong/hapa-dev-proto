import type { PhoneCardPose, TarotDrawCard, TarotDrawCardKind, TarotLiveCardStatus } from './tarotDraw';

export const TAROT_DRAW_LIVE_CARD_TYPE = 'TAROT_DRAW_LIVE_CARD';

export type TarotLiveCardKind = Extract<TarotDrawCardKind, 'webcam' | 'phone'>;

export interface TarotLiveCardSnapshot {
  cardId: string;
  kind: TarotLiveCardKind;
  title: string;
  subtitle: string;
  status: TarotLiveCardStatus;
  accent: string;
  secondary: string;
  zone?: string;
  stream?: MediaStream | null;
  micLevel?: number;
  phonePose?: PhoneCardPose;
  phoneBridgeStatus?: string;
  phoneConnected?: boolean;
  updatedAt: number;
}

export type TarotLiveOverlayCardData = Omit<TarotLiveCardSnapshot, 'stream' | 'updatedAt'> & {
  id: string;
  source: 'tarot-draw-live';
  mediaKind: TarotLiveCardKind;
  variant?: 'overlay' | 'hand';
};

type Listener = (snapshot: TarotLiveCardSnapshot | null) => void;

const snapshots = new Map<string, TarotLiveCardSnapshot>();
const listeners = new Map<string, Set<Listener>>();

function notify(cardId: string) {
  const snapshot = getTarotLiveCardSnapshot(cardId);
  listeners.get(cardId)?.forEach((listener) => listener(snapshot));
}

export function publishTarotLiveCardSnapshot(input: Omit<TarotLiveCardSnapshot, 'updatedAt'> & { updatedAt?: number }) {
  const cardId = String(input.cardId || '').trim();
  if (!cardId) return null;
  const current = snapshots.get(cardId);
  const snapshot: TarotLiveCardSnapshot = {
    ...current,
    ...input,
    cardId,
    updatedAt: input.updatedAt ?? Date.now(),
  };
  snapshots.set(cardId, snapshot);
  notify(cardId);
  return snapshot;
}

export function getTarotLiveCardSnapshot(cardId: string) {
  return snapshots.get(cardId) || null;
}

export function removeTarotLiveCardSnapshot(cardId: string) {
  snapshots.delete(cardId);
  notify(cardId);
}

export function subscribeToTarotLiveCard(cardId: string, listener: Listener) {
  const key = String(cardId || '').trim();
  if (!key) return () => undefined;
  const set = listeners.get(key) || new Set<Listener>();
  set.add(listener);
  listeners.set(key, set);
  listener(getTarotLiveCardSnapshot(key));
  return () => {
    const current = listeners.get(key);
    current?.delete(listener);
    if (current && current.size === 0) listeners.delete(key);
  };
}

export function makeTarotLiveOverlayData(card: TarotDrawCard | TarotLiveCardSnapshot): TarotLiveOverlayCardData {
  const kind = card.kind === 'phone' ? 'phone' : 'webcam';
  const cardId = 'cardId' in card ? card.cardId : card.id;
  return {
    id: cardId,
    cardId,
    source: 'tarot-draw-live',
    mediaKind: kind,
    kind,
    title: card.title,
    subtitle: card.subtitle,
    status: card.status,
    accent: card.accent,
    secondary: card.secondary,
    zone: card.zone,
    micLevel: 'micLevel' in card ? card.micLevel : undefined,
    phonePose: 'phonePose' in card ? card.phonePose : undefined,
    phoneBridgeStatus: 'phoneBridgeStatus' in card ? card.phoneBridgeStatus : undefined,
    phoneConnected: 'phoneConnected' in card ? card.phoneConnected : undefined,
  };
}

export function isTarotLiveOverlayData(data: unknown): data is TarotLiveOverlayCardData {
  if (!data || typeof data !== 'object') return false;
  const item = data as Partial<TarotLiveOverlayCardData>;
  return item.source === 'tarot-draw-live' || item.mediaKind === 'webcam' || item.mediaKind === 'phone';
}
