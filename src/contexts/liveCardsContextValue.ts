import { createContext } from 'react';
import type { PhoneCardPose, TarotDrawCard, TarotLiveCardStatus } from '../utils/tarotDraw';

export const WEBCAM_CARD_ID = 'tarot-draw-webcam-card';
export const PHONE_CARD_ID = 'tarot-draw-phone-card';

export type PhoneBridgeInfo = {
  ok: true;
  session: string;
  mobileUrl: string;
  origin: string;
  apiBase: string;
  desktopApiBase?: string;
  certificateUrl: string | null;
  httpsEnabled: boolean;
  httpPort: number;
  httpsPort: number | null;
  secureContextLikely: boolean;
  expiresAt: string;
  notes: string[];
};

export type PhoneBridgeDebugState = {
  enabled: boolean;
  connected: boolean;
  session: string;
  mobileUrl: string;
  httpsEnabled: boolean;
  secureContextLikely: boolean;
  status: string;
  remoteStreamActive: boolean;
};

export interface LiveCardsContextValue {
  webcamStream: MediaStream | null;
  webcamStatus: TarotLiveCardStatus;
  micEnabled: boolean;
  micLevel: number;
  phonePose: PhoneCardPose;
  phoneEnabled: boolean;
  phoneStatus: TarotLiveCardStatus;
  phoneBridgeInfo: PhoneBridgeInfo | null;
  phoneBridgeStatus: string;
  phoneBridgeConnected: boolean;
  phoneStream: MediaStream | null;
  phoneSessionCode: string;
  phoneSessionUrl: string;
  phoneBridgeDebugState: PhoneBridgeDebugState;
  statusMessage: string;
  startWebcamCard: () => Promise<void>;
  stopWebcamCard: () => void;
  summonWebcamCard: () => Promise<void>;
  addMockWebcamCard: () => void;
  toggleMic: () => Promise<void>;
  stopMic: () => void;
  addPhoneCard: () => void;
  removePhoneCard: () => void;
  summonPhoneCard: () => Promise<void>;
  startPhoneBridge: () => Promise<void>;
  stopPhoneBridge: () => Promise<void>;
  copyPhoneSessionUrl: () => Promise<void>;
  updatePhonePose: (patch: Partial<PhoneCardPose>) => void;
  spawnLiveOverlayCard: (kind: 'webcam' | 'phone') => void;
  addLiveCardToHand: (kind: 'webcam' | 'phone') => void;
  setSceneCards: (cards: TarotDrawCard[]) => void;
}

export const LiveCardsContext = createContext<LiveCardsContextValue | null>(null);
