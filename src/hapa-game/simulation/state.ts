import type { DuelTactic, DuelTerrain, HapaDuelState, HapaGameAction, HapaGameCard, HapaGameState, HapaNpc } from './types';

const WORLD_WIDTH = 18;
const WORLD_HEIGHT = 12;

export const TACTIC_DETAILS: Record<DuelTactic, { label: string; stat: 'attack' | 'guard' | 'spark'; beats: DuelTactic; color: string }> = {
  strike: { label: 'Strike', stat: 'attack', beats: 'spark', color: '#f97316' },
  guard: { label: 'Guard', stat: 'guard', beats: 'strike', color: '#38bdf8' },
  spark: { label: 'Spark', stat: 'spark', beats: 'guard', color: '#facc15' },
};

export const TERRAIN_DETAILS: Record<DuelTerrain, { label: string; favored: DuelTactic; color: number }> = {
  glass: { label: 'Glass Vale', favored: 'guard', color: 0x67e8f9 },
  signal: { label: 'Signal Field', favored: 'spark', color: 0xfacc15 },
  wild: { label: 'Wild Road', favored: 'strike', color: 0x22c55e },
  relic: { label: 'Relic Gate', favored: 'guard', color: 0xc084fc },
};

const hashValue = (value: string) => {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return Math.abs(hash >>> 0);
};

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
const statFrom = (seed: number, offset: number, min: number, span: number) => min + ((seed >>> offset) % span);

export const cardPower = (card: HapaGameCard) => card.attack + card.guard + card.spark;

export const makeGameCard = (record: {
  id: string;
  name?: string;
  subtype?: string;
  assetPath?: string;
  imageUrl?: string;
}, index: number): HapaGameCard => {
  const seed = hashValue(`${record.id}:${record.name || index}`);
  const attack = statFrom(seed, 2, 2, 8);
  const guard = statFrom(seed, 7, 1, 7);
  const spark = statFrom(seed, 12, 1, 6);
  const total = attack + guard + spark;
  return {
    id: record.id,
    atlasId: record.id,
    name: record.name || `Hapa Card ${index + 1}`,
    subtype: record.subtype || 'card',
    imagePath: record.assetPath,
    imageUrl: record.imageUrl,
    textureKey: `hapa-card-${index}`,
    attack,
    guard,
    spark,
    rarity: total >= 18 ? 'mythic' : total >= 14 ? 'rare' : 'common',
    owner: index < 8 ? 'player' : 'opponent',
  };
};

export const fallbackCards = (): HapaGameCard[] => {
  const names = [
    'Seed Breath Protocol',
    'Data Cartographer',
    'Crystal Runner',
    'Echo Orchard',
    'Moonwell Archivist',
    'Signal Warden',
    'Lantern Courier',
    'Ghost Circuit',
    'Skyroot Herald',
    'Archive Duelist',
    'Glass Vale Ranger',
    'Tide Node Adept',
  ];
  return names.map((name, index) => makeGameCard({ id: `fallback-${index}`, name }, index));
};

const buildNpcs = (cards: HapaGameCard[]): HapaNpc[] => {
  const opponentIds = cards.filter((card) => card.owner === 'opponent').map((card) => card.id);
  const split = Math.max(3, Math.floor(opponentIds.length / 3));
  return [
    {
      id: 'npc-lio',
      name: 'Lio of the Glass Vale',
      x: 12,
      y: 3,
      deck: opponentIds.slice(0, split),
      tint: 0x7dd3fc,
      quote: 'Clean guard lines win the field.',
      rank: 1,
      biome: 'glass' as const,
      badge: 'Glass Badge',
    },
    {
      id: 'npc-mara',
      name: 'Mara Signal-Smith',
      x: 5,
      y: 8,
      deck: opponentIds.slice(split, split * 2),
      tint: 0xfacc15,
      quote: 'Signals reward timing over brute force.',
      rank: 2,
      biome: 'signal' as const,
      badge: 'Signal Badge',
    },
    {
      id: 'npc-ivren',
      name: 'Ivren of the North Gate',
      x: 15,
      y: 9,
      deck: opponentIds.slice(split * 2),
      tint: 0xc084fc,
      quote: 'The gate remembers every ante.',
      rank: 3,
      biome: 'relic' as const,
      badge: 'Relic Badge',
    },
  ].map((npc, index) => ({
    ...npc,
    deck: npc.deck.length >= 3 ? npc.deck : opponentIds.slice(index, index + 3),
  }));
};

export const createInitialGameState = (cardsInput: HapaGameCard[]): HapaGameState => {
  const cards = cardsInput.length >= 12 ? cardsInput : fallbackCards();
  const playerCollection = cards.filter((card) => card.owner === 'player').map((card) => card.id);
  return {
    mode: 'overworld',
    player: { x: 3, y: 4, facing: 'down' },
    cards,
    collection: playerCollection.slice(0, 8),
    playerDeck: playerCollection.slice(0, 5),
    npcs: buildNpcs(cards),
    badges: [],
    claimedPrizes: [],
    log: ['Crossroads League opened.', 'First league ante posted.'],
  };
};

const cardById = (state: HapaGameState, id?: string) => state.cards.find((card) => card.id === id);

export const getNpcDistance = (state: HapaGameState, npc: HapaNpc) =>
  Math.abs(npc.x - state.player.x) + Math.abs(npc.y - state.player.y);

const nearestNpc = (state: HapaGameState) => {
  const inRange = state.npcs.filter((npc) => getNpcDistance(state, npc) <= 1);
  return inRange.sort((a, b) => a.rank - b.rank)[0];
};

const terrainForRound = (npc: HapaNpc, round: number): DuelTerrain => {
  if (round === 3) return 'wild';
  if (round === 2 && npc.biome !== 'signal') return 'signal';
  return npc.biome;
};

const chooseOpponentTactic = (npc: HapaNpc, round: number, cardId?: string): DuelTactic => {
  const tactics: DuelTactic[] = npc.rank === 1 ? ['guard', 'strike', 'spark'] : npc.rank === 2 ? ['spark', 'guard', 'strike'] : ['spark', 'strike', 'guard'];
  const index = hashValue(`${npc.id}:${round}:${cardId || 'card'}`) % tactics.length;
  return tactics[index];
};

const makeDuel = (state: HapaGameState, npc: HapaNpc): HapaDuelState => {
  const playerHand = state.playerDeck.filter((id) => state.collection.includes(id)).slice(0, 5);
  const opponentHand = npc.deck.filter((id) => !state.collection.includes(id)).slice(0, 5);
  const fallbackOpponentCard = state.cards.find((card) => card.owner === 'opponent' && !state.collection.includes(card.id));
  const prizeCardId = opponentHand[0] || npc.deck[0] || fallbackOpponentCard?.id || state.cards[0]?.id || '';
  const nextOpponentTactic = chooseOpponentTactic(npc, 1, prizeCardId);
  return {
    npcId: npc.id,
    opponentName: npc.name,
    phase: 'select',
    round: 1,
    playerScore: 0,
    opponentScore: 0,
    selectedCardId: playerHand[0],
    playerTactic: 'strike',
    nextOpponentTactic,
    prizeCardId,
    opponentHand,
    playerHand,
    neededWins: 2,
    roundLimit: 3,
    rounds: [],
    message: `${npc.name}: ${npc.quote}`,
  };
};

const roundOpponentCard = (duel: HapaDuelState) => {
  if (duel.opponentHand.length === 0) return duel.prizeCardId;
  return duel.opponentHand[(duel.round - 1) % duel.opponentHand.length];
};

const tacticBeats = (left: DuelTactic, right: DuelTactic) => TACTIC_DETAILS[left].beats === right;

const scoreCard = (card: HapaGameCard, tactic: DuelTactic) => {
  if (tactic === 'strike') return card.attack * 2 + Math.ceil(card.spark / 2);
  if (tactic === 'guard') return card.guard * 2 + Math.ceil(card.attack / 2);
  return card.spark * 2 + Math.ceil(card.guard / 2);
};

const roundScores = (playerCard: HapaGameCard, opponentCard: HapaGameCard, playerTactic: DuelTactic, opponentTactic: DuelTactic, terrain: DuelTerrain) => {
  const terrainFavored = TERRAIN_DETAILS[terrain].favored;
  const playerBonus = (tacticBeats(playerTactic, opponentTactic) ? 3 : 0) + (playerTactic === terrainFavored ? 2 : 0);
  const opponentBonus = (tacticBeats(opponentTactic, playerTactic) ? 3 : 0) + (opponentTactic === terrainFavored ? 2 : 0);
  const playerScore = scoreCard(playerCard, playerTactic) + playerBonus;
  const opponentScore = scoreCard(opponentCard, opponentTactic) + opponentBonus;
  return { playerScore, opponentScore, playerBonus, opponentBonus };
};

const appendLog = (state: HapaGameState, line: string) => [line, ...state.log.filter((entry) => entry !== line)].slice(0, 6);

export const reduceHapaGame = (state: HapaGameState, action: HapaGameAction): HapaGameState => {
  switch (action.type) {
    case 'SET_MODE':
      return { ...state, mode: action.mode };
    case 'MOVE_PLAYER': {
      if (state.mode !== 'overworld') return state;
      const nextX = clamp(state.player.x + action.dx, 1, WORLD_WIDTH - 2);
      const nextY = clamp(state.player.y + action.dy, 1, WORLD_HEIGHT - 2);
      const blocked = state.npcs.some((npc) => npc.x === nextX && npc.y === nextY);
      const facing: HapaGameState['player']['facing'] = action.dx < 0 ? 'left' : action.dx > 0 ? 'right' : action.dy < 0 ? 'up' : 'down';
      const next = {
        ...state,
        player: {
          x: blocked ? state.player.x : nextX,
          y: blocked ? state.player.y : nextY,
          facing,
        },
      };
      const npc = nearestNpc(next);
      return {
        ...next,
        activeNpcId: npc?.id,
        log: npc ? appendLog(next, `${npc.name} posted ${npc.badge}.`) : next.log,
      };
    }
    case 'START_DUEL': {
      const npc = state.npcs.find((item) => item.id === action.npcId) || nearestNpc(state);
      if (!npc) return { ...state, log: appendLog(state, 'No challenger selected.') };
      return {
        ...state,
        mode: 'duel',
        activeNpcId: npc.id,
        duel: makeDuel(state, npc),
        log: appendLog(state, `Duel started with ${npc.name}.`),
      };
    }
    case 'SELECT_CARD':
      if (!state.duel || state.duel.phase === 'complete') return state;
      if (!state.duel.playerHand.includes(action.cardId)) return state;
      return {
        ...state,
        duel: { ...state.duel, selectedCardId: action.cardId },
      };
    case 'SET_TACTIC':
      if (!state.duel || state.duel.phase === 'complete') return state;
      return {
        ...state,
        duel: { ...state.duel, playerTactic: action.tactic },
      };
    case 'PROMOTE_CARD': {
      if (!state.collection.includes(action.cardId)) return state;
      const nextDeck = state.playerDeck.includes(action.cardId)
        ? [action.cardId, ...state.playerDeck.filter((id) => id !== action.cardId)]
        : state.playerDeck;
      return {
        ...state,
        collection: [action.cardId, ...state.collection.filter((id) => id !== action.cardId)],
        playerDeck: nextDeck,
        log: appendLog(state, `${cardById(state, action.cardId)?.name || 'Card'} set as lead.`),
      };
    }
    case 'ADD_TO_DECK': {
      if (!state.collection.includes(action.cardId) || state.playerDeck.includes(action.cardId)) return state;
      if (state.playerDeck.length >= 5) return { ...state, log: appendLog(state, 'Travel deck is full.') };
      return {
        ...state,
        playerDeck: [...state.playerDeck, action.cardId],
        log: appendLog(state, `${cardById(state, action.cardId)?.name || 'Card'} added to deck.`),
      };
    }
    case 'REMOVE_FROM_DECK': {
      if (!state.playerDeck.includes(action.cardId)) return state;
      if (state.playerDeck.length <= 3) return { ...state, log: appendLog(state, 'Travel deck needs at least three cards.') };
      return {
        ...state,
        playerDeck: state.playerDeck.filter((id) => id !== action.cardId),
        log: appendLog(state, `${cardById(state, action.cardId)?.name || 'Card'} removed from deck.`),
      };
    }
    case 'PLAY_ROUND': {
      const duel = state.duel;
      if (!duel || duel.phase === 'complete') return state;
      const npc = state.npcs.find((item) => item.id === duel.npcId);
      const playerCard = cardById(state, duel.selectedCardId);
      const opponentCard = cardById(state, roundOpponentCard(duel));
      if (!npc || !playerCard || !opponentCard) return state;
      const terrain = terrainForRound(npc, duel.round);
      const opponentTactic = duel.nextOpponentTactic;
      const scores = roundScores(playerCard, opponentCard, duel.playerTactic, opponentTactic, terrain);
      const winner: 'player' | 'opponent' | 'tie' = scores.playerScore > scores.opponentScore ? 'player' : scores.opponentScore > scores.playerScore ? 'opponent' : 'tie';
      const nextPlayerScore = duel.playerScore + (winner === 'player' ? 1 : 0);
      const nextOpponentScore = duel.opponentScore + (winner === 'opponent' ? 1 : 0);
      const round = {
        round: duel.round,
        playerCardId: playerCard.id,
        opponentCardId: opponentCard.id,
        playerScore: scores.playerScore,
        opponentScore: scores.opponentScore,
        playerTactic: duel.playerTactic,
        opponentTactic,
        terrain,
        playerBonus: scores.playerBonus,
        opponentBonus: scores.opponentBonus,
        winner,
        message: `${TACTIC_DETAILS[duel.playerTactic].label} ${winner === 'player' ? 'wins' : winner === 'opponent' ? 'breaks' : 'locks'} the lane.`,
      };
      const complete = duel.round >= duel.roundLimit || nextPlayerScore >= duel.neededWins || nextOpponentScore >= duel.neededWins;
      const nextRound = duel.round + 1;
      const nextOpponentCardId = duel.opponentHand.length > 0 ? duel.opponentHand[(nextRound - 1) % duel.opponentHand.length] : duel.prizeCardId;
      return {
        ...state,
        duel: {
          ...duel,
          round: nextRound,
          playerScore: nextPlayerScore,
          opponentScore: nextOpponentScore,
          phase: complete ? 'complete' : 'round-result',
          rounds: [...duel.rounds, round],
          nextOpponentTactic: chooseOpponentTactic(npc, nextRound, nextOpponentCardId),
          message: `${playerCard.name} ${winner === 'player' ? 'claimed' : winner === 'opponent' ? 'lost' : 'held'} round ${duel.round}.`,
        },
      };
    }
    case 'CLAIM_PRIZE': {
      const duel = state.duel;
      if (!duel || duel.phase !== 'complete') return state;
      const won = duel.playerScore >= duel.neededWins || duel.playerScore > duel.opponentScore;
      const prizeName = cardById(state, duel.prizeCardId)?.name || 'a card';
      const npc = state.npcs.find((item) => item.id === duel.npcId);
      const nextCollection = won && duel.prizeCardId && !state.collection.includes(duel.prizeCardId)
        ? [...state.collection, duel.prizeCardId]
        : state.collection;
      const nextDeck = won && duel.prizeCardId && !state.playerDeck.includes(duel.prizeCardId) && state.playerDeck.length < 5
        ? [...state.playerDeck, duel.prizeCardId]
        : state.playerDeck;
      const nextCards = state.cards.map((card) => card.id === duel.prizeCardId && won ? { ...card, owner: 'player' as const, won: true } : card);
      const nextBadges = won && npc && !state.badges.includes(npc.badge) ? [...state.badges, npc.badge] : state.badges;
      const nextClaimed = won && duel.prizeCardId && !state.claimedPrizes.includes(duel.prizeCardId) ? [...state.claimedPrizes, duel.prizeCardId] : state.claimedPrizes;
      const nextNpcs = state.npcs.map((item) => item.id === duel.npcId && won
        ? { ...item, deck: item.deck.filter((id) => id !== duel.prizeCardId), defeated: true }
        : item);
      return {
        ...state,
        mode: 'overworld',
        cards: nextCards,
        collection: nextCollection,
        playerDeck: nextDeck,
        badges: nextBadges,
        claimedPrizes: nextClaimed,
        npcs: nextNpcs,
        duel: undefined,
        log: appendLog(state, won ? `Won ${prizeName} and ${npc?.badge || 'a badge'}.` : `${duel.opponentName} held the ante.`),
      };
    }
    case 'EXIT_DUEL':
      return {
        ...state,
        mode: 'overworld',
        duel: undefined,
        log: appendLog(state, 'Returned to the overworld.'),
      };
    default:
      return state;
  }
};

export const getVisiblePlayerCards = (state: HapaGameState) =>
  state.collection.map((id) => cardById(state, id)).filter(Boolean) as HapaGameCard[];

export const getPrizeCard = (state: HapaGameState) => cardById(state, state.duel?.prizeCardId);

export const getDuelOpponentCard = (state: HapaGameState) => cardById(state, state.duel ? roundOpponentCard(state.duel) : undefined);

export const getCollectionProgress = (state: HapaGameState) => ({
  owned: state.collection.length,
  total: state.cards.length,
  percent: state.cards.length > 0 ? Math.round((state.collection.length / state.cards.length) * 100) : 0,
});

export const getPlayerDeckCards = (state: HapaGameState) =>
  state.playerDeck.map((id) => cardById(state, id)).filter(Boolean) as HapaGameCard[];

export const getNextLeagueNpc = (state: HapaGameState) =>
  [...state.npcs].sort((a, b) => Number(a.defeated) - Number(b.defeated) || a.rank - b.rank)[0];

export const getCurrentObjective = (state: HapaGameState) => {
  if (state.duel) {
    if (state.duel.phase === 'complete') {
      const won = state.duel.playerScore >= state.duel.neededWins || state.duel.playerScore > state.duel.opponentScore;
      return {
        title: won ? 'Claim the ante' : 'Close the match',
        detail: won ? 'Resolve the duel to add the prize card and badge.' : 'Resolve the duel and regroup at the crossroads.',
      };
    }
    return {
      title: `Round ${state.duel.round}: choose a lane`,
      detail: `Rival is leaning ${TACTIC_DETAILS[state.duel.nextOpponentTactic].label}.`,
    };
  }

  if (state.badges.length >= state.npcs.length) {
    return {
      title: 'League route cleared',
      detail: 'Use rematches and Library tuning to chase rival cards.',
    };
  }

  const active = state.npcs.find((npc) => npc.id === state.activeNpcId);
  if (active) {
    return {
      title: `Challenge ${active.name.split(' ')[0]}`,
      detail: `${active.badge} is posted with ${active.deck.length} rival cards left.`,
    };
  }

  const nextNpc = getNextLeagueNpc(state);
  return {
    title: nextNpc ? `Find ${nextNpc.name.split(' ')[0]}` : 'Search the route',
    detail: nextNpc ? `${nextNpc.badge} is the next league mark.` : 'No active challengers remain.',
  };
};

export const getDuelProjection = (state: HapaGameState) => {
  const duel = state.duel;
  if (!duel) return null;
  const npc = state.npcs.find((item) => item.id === duel.npcId);
  const playerCard = cardById(state, duel.selectedCardId);
  const opponentCard = getDuelOpponentCard(state);
  if (!npc || !playerCard || !opponentCard) return null;
  const terrain = terrainForRound(npc, duel.round);
  const scores = roundScores(playerCard, opponentCard, duel.playerTactic, duel.nextOpponentTactic, terrain);
  return { ...scores, terrain, opponentTactic: duel.nextOpponentTactic };
};

export const overworldSize = { width: WORLD_WIDTH, height: WORLD_HEIGHT, tile: 48 };
