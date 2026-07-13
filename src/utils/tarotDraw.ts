export type TarotDrawCardKind = 'tarot' | 'webcam' | 'phone';
export type TarotDrawZone = 'deck' | 'spread' | 'focus' | 'overlay';
export type TarotLiveCardStatus = 'idle' | 'requesting' | 'live' | 'blocked' | 'offline';

export interface TarotDrawCard {
  id: string;
  title: string;
  subtitle: string;
  kind: TarotDrawCardKind;
  zone: TarotDrawZone;
  accent: string;
  secondary: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  roll: number;
  status: TarotLiveCardStatus;
  createdAt: string;
  tags: string[];
}

export interface PhoneCardPose {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  roll: number;
  cameraFacing: 'user' | 'environment';
  laserTagged: boolean;
  tractorActive: boolean;
}

export interface TarotDrawSummary {
  total: number;
  deck: number;
  spread: number;
  focus: number;
  live: number;
  selectedCardId: string;
  phoneCardLive: boolean;
  webcamCardLive: boolean;
}

export const DEFAULT_PHONE_CARD_POSE: PhoneCardPose = {
  x: 0.32,
  y: 1.28,
  z: 1.14,
  yaw: 0,
  pitch: -0.08,
  roll: 0,
  cameraFacing: 'user',
  laserTagged: false,
  tractorActive: false,
};

export const PHONE_CARD_LIMITS = {
  x: [-3.2, 3.2],
  y: [0.55, 3.2],
  z: [-2.3, 2.7],
  pitch: [-Math.PI / 2 + 0.01, Math.PI / 2 - 0.01],
  roll: [-Math.PI, Math.PI],
} as const;

const DEFAULT_TAROT_TITLES = [
  ['Signal Mirror', 'Reads the present state of a local node.', '#4facfe', '#f6c96d'],
  ['Bridge Key', 'Connects a card to a new surface.', '#45f2c8', '#ff6df2'],
  ['Memory Lens', 'Pulls a forgotten relation into view.', '#b48cff', '#78e8ff'],
  ['Forge Spark', 'Turns an intention into an actionable step.', '#ff7448', '#f6c96d'],
  ['Garden Path', 'Chooses the next gentle route through the deck.', '#79f58f', '#43b7ff'],
] as const;

export function normalizeTarotAngle(value: unknown): number {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return 0;
  return ((((numeric + Math.PI) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)) - Math.PI;
}

export function clampTarotNumber(value: unknown, min: number, max: number, fallback: number): number {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return fallback;
  return Math.max(min, Math.min(max, numeric));
}

export function clampPhoneCardPose(input: Partial<PhoneCardPose> = {}, fallback: PhoneCardPose = DEFAULT_PHONE_CARD_POSE): PhoneCardPose {
  return {
    x: clampTarotNumber(input.x, PHONE_CARD_LIMITS.x[0], PHONE_CARD_LIMITS.x[1], fallback.x),
    y: clampTarotNumber(input.y, PHONE_CARD_LIMITS.y[0], PHONE_CARD_LIMITS.y[1], fallback.y),
    z: clampTarotNumber(input.z, PHONE_CARD_LIMITS.z[0], PHONE_CARD_LIMITS.z[1], fallback.z),
    yaw: normalizeTarotAngle(input.yaw ?? fallback.yaw),
    pitch: clampTarotNumber(input.pitch, PHONE_CARD_LIMITS.pitch[0], PHONE_CARD_LIMITS.pitch[1], fallback.pitch),
    roll: clampTarotNumber(normalizeTarotAngle(input.roll ?? fallback.roll), PHONE_CARD_LIMITS.roll[0], PHONE_CARD_LIMITS.roll[1], fallback.roll),
    cameraFacing: input.cameraFacing === 'environment' ? 'environment' : 'user',
    laserTagged: Boolean(input.laserTagged),
    tractorActive: Boolean(input.tractorActive),
  };
}

export function createDefaultTarotDrawCards(now: Date = new Date()): TarotDrawCard[] {
  const createdAt = now.toISOString();
  return DEFAULT_TAROT_TITLES.map(([title, subtitle, accent, secondary], index) => ({
    id: `tarot-draw-card-${index + 1}`,
    title,
    subtitle,
    kind: 'tarot',
    zone: 'deck',
    accent,
    secondary,
    x: -2.1 + index * 0.14,
    y: 0.08 + index * 0.015,
    z: 1.24 - index * 0.035,
    yaw: -0.18 + index * 0.035,
    pitch: -0.18,
    roll: -0.03 + index * 0.015,
    status: 'idle',
    createdAt,
    tags: ['tarot-draw', 'fixture', title.toLowerCase().replace(/\s+/g, '-')],
  }));
}

export function createLiveTarotCard(kind: Extract<TarotDrawCardKind, 'webcam' | 'phone'>, now: Date = new Date()): TarotDrawCard {
  const isPhone = kind === 'phone';
  return {
    id: isPhone ? 'tarot-draw-phone-card' : 'tarot-draw-webcam-card',
    title: isPhone ? 'Phone Card' : 'Webcam Card',
    subtitle: isPhone ? 'Mobile pose and tool telemetry' : 'Live local camera surface',
    kind,
    zone: 'focus',
    accent: isPhone ? '#45f2c8' : '#00f3ff',
    secondary: isPhone ? '#ff6df2' : '#f6c96d',
    x: isPhone ? 1.35 : -1.35,
    y: isPhone ? DEFAULT_PHONE_CARD_POSE.y : 1.04,
    z: isPhone ? DEFAULT_PHONE_CARD_POSE.z : 0.42,
    yaw: isPhone ? DEFAULT_PHONE_CARD_POSE.yaw : 0.18,
    pitch: isPhone ? DEFAULT_PHONE_CARD_POSE.pitch : 0.32,
    roll: isPhone ? DEFAULT_PHONE_CARD_POSE.roll : -0.03,
    status: 'offline',
    createdAt: now.toISOString(),
    tags: ['tarot-draw', `${kind}-card`, 'live-card'],
  };
}

export function upsertTarotDrawCard(cards: TarotDrawCard[], card: TarotDrawCard): TarotDrawCard[] {
  const index = cards.findIndex((item) => item.id === card.id);
  if (index < 0) return [...cards, card];
  return cards.map((item, itemIndex) => (itemIndex === index ? { ...item, ...card } : item));
}

export function removeTarotDrawCard(cards: TarotDrawCard[], cardId: string): TarotDrawCard[] {
  return cards.filter((card) => card.id !== cardId);
}

export function setTarotDrawCardStatus(cards: TarotDrawCard[], cardId: string, status: TarotLiveCardStatus): TarotDrawCard[] {
  return cards.map((card) => (card.id === cardId ? { ...card, status } : card));
}

export function drawNextTarotCard(cards: TarotDrawCard[]): { cards: TarotDrawCard[]; selectedCardId: string } {
  const deckCard = cards.find((card) => card.kind === 'tarot' && card.zone === 'deck');
  if (!deckCard) {
    const reset = resetTarotDrawCards(cards);
    const selected = reset.find((card) => card.kind === 'tarot')?.id || '';
    return { cards: reset, selectedCardId: selected };
  }

  const spreadIndex = cards.filter((card) => card.kind === 'tarot' && card.zone === 'spread').length;
  const lane = spreadIndex % 5;
  const x = -1.45 + lane * 0.72;
  const z = -0.48 - Math.floor(spreadIndex / 5) * 0.44;
  const next = cards.map((card) => (
    card.id === deckCard.id
      ? {
          ...card,
          zone: 'spread' as const,
          x,
          y: 0.18 + spreadIndex * 0.006,
          z,
          yaw: -0.2 + lane * 0.1,
          pitch: -0.05,
          roll: -0.06 + lane * 0.03,
        }
      : card.zone === 'focus' && card.kind === 'tarot'
        ? { ...card, zone: 'spread' as const }
        : card
  ));
  return { cards: next, selectedCardId: deckCard.id };
}

export function focusTarotDrawCard(cards: TarotDrawCard[], cardId: string): TarotDrawCard[] {
  return cards.map((card) => {
    if (card.id !== cardId) return card.kind === 'tarot' && card.zone === 'focus' ? { ...card, zone: 'spread' } : card;
    return {
      ...card,
      zone: 'focus',
      x: card.kind === 'phone' ? DEFAULT_PHONE_CARD_POSE.x : 0,
      y: card.kind === 'tarot' ? 0.82 : card.y,
      z: card.kind === 'tarot' ? 0.22 : card.z,
      yaw: card.kind === 'tarot' ? 0 : card.yaw,
      pitch: card.kind === 'tarot' ? 0.34 : card.pitch,
      roll: card.kind === 'tarot' ? 0 : card.roll,
    };
  });
}

export function applyPhonePoseToCards(cards: TarotDrawCard[], pose: PhoneCardPose): TarotDrawCard[] {
  return cards.map((card) => (
    card.kind === 'phone'
      ? {
          ...card,
          x: pose.x,
          y: pose.y,
          z: pose.z,
          yaw: pose.yaw,
          pitch: pose.pitch,
          roll: pose.roll,
          status: 'live' as const,
        }
      : card
  ));
}

export function resetTarotDrawCards(cards: TarotDrawCard[]): TarotDrawCard[] {
  let deckIndex = 0;
  return cards.map((card) => {
    if (card.kind !== 'tarot') return card;
    const next = {
      ...card,
      zone: 'deck' as const,
      x: -2.1 + deckIndex * 0.14,
      y: 0.08 + deckIndex * 0.015,
      z: 1.24 - deckIndex * 0.035,
      yaw: -0.18 + deckIndex * 0.035,
      pitch: -0.18,
      roll: -0.03 + deckIndex * 0.015,
    };
    deckIndex += 1;
    return next;
  });
}

export function summarizeTarotDraw(cards: TarotDrawCard[], selectedCardId = ''): TarotDrawSummary {
  const byZone = (zone: TarotDrawZone) => cards.filter((card) => card.zone === zone).length;
  return {
    total: cards.length,
    deck: byZone('deck'),
    spread: byZone('spread'),
    focus: byZone('focus'),
    live: cards.filter((card) => card.status === 'live').length,
    selectedCardId,
    phoneCardLive: cards.some((card) => card.kind === 'phone' && card.status === 'live'),
    webcamCardLive: cards.some((card) => card.kind === 'webcam' && card.status === 'live'),
  };
}
