export type HapaGameMode = 'overworld' | 'library' | 'duel';
export type DuelPhase = 'select' | 'round-result' | 'complete';
export type DuelTactic = 'strike' | 'guard' | 'spark';
export type DuelTerrain = 'glass' | 'signal' | 'wild' | 'relic';

export interface HapaGameCard {
  id: string;
  atlasId?: string;
  name: string;
  subtype?: string;
  imagePath?: string;
  imageUrl?: string;
  textureKey: string;
  attack: number;
  guard: number;
  spark: number;
  rarity: 'common' | 'rare' | 'mythic';
  owner: 'player' | 'opponent';
  won?: boolean;
}

export interface HapaNpc {
  id: string;
  name: string;
  x: number;
  y: number;
  deck: string[];
  tint: number;
  quote: string;
  rank: number;
  biome: DuelTerrain;
  badge: string;
  defeated?: boolean;
}

export interface DuelRound {
  round: number;
  playerCardId: string;
  opponentCardId: string;
  playerScore: number;
  opponentScore: number;
  playerTactic: DuelTactic;
  opponentTactic: DuelTactic;
  terrain: DuelTerrain;
  playerBonus: number;
  opponentBonus: number;
  winner: 'player' | 'opponent' | 'tie';
  message: string;
}

export interface HapaDuelState {
  npcId: string;
  opponentName: string;
  phase: DuelPhase;
  round: number;
  playerScore: number;
  opponentScore: number;
  selectedCardId?: string;
  playerTactic: DuelTactic;
  nextOpponentTactic: DuelTactic;
  prizeCardId: string;
  opponentHand: string[];
  playerHand: string[];
  neededWins: number;
  roundLimit: number;
  rounds: DuelRound[];
  message: string;
}

export interface HapaGameState {
  mode: HapaGameMode;
  player: {
    x: number;
    y: number;
    facing: 'up' | 'down' | 'left' | 'right';
  };
  cards: HapaGameCard[];
  collection: string[];
  playerDeck: string[];
  npcs: HapaNpc[];
  badges: string[];
  claimedPrizes: string[];
  activeNpcId?: string;
  duel?: HapaDuelState;
  log: string[];
}

export type HapaGameAction =
  | { type: 'SET_MODE'; mode: HapaGameMode }
  | { type: 'MOVE_PLAYER'; dx: number; dy: number }
  | { type: 'START_DUEL'; npcId: string }
  | { type: 'SELECT_CARD'; cardId: string }
  | { type: 'SET_TACTIC'; tactic: DuelTactic }
  | { type: 'PROMOTE_CARD'; cardId: string }
  | { type: 'ADD_TO_DECK'; cardId: string }
  | { type: 'REMOVE_FROM_DECK'; cardId: string }
  | { type: 'PLAY_ROUND' }
  | { type: 'CLAIM_PRIZE' }
  | { type: 'EXIT_DUEL' };
