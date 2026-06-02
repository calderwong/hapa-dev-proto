import React from 'react';
import PageContainer from '../components/PageContainer';
import { loadHapaGameCards } from '../hapa-game/assets/atlasCards';
import { createHapaPhaserGame } from '../hapa-game/phaser/createHapaGame';
import {
  TACTIC_DETAILS,
  TERRAIN_DETAILS,
  cardPower,
  createInitialGameState,
  fallbackCards,
  getCollectionProgress,
  getCurrentObjective,
  getDuelOpponentCard,
  getDuelProjection,
  getNpcDistance,
  getPlayerDeckCards,
  getPrizeCard,
  getVisiblePlayerCards,
  reduceHapaGame,
} from '../hapa-game/simulation/state';
import type { DuelTactic, HapaGameAction, HapaGameCard, HapaGameMode, HapaGameState } from '../hapa-game/simulation/types';

type LibraryScope = 'owned' | 'all' | 'rivals';
type LibrarySort = 'power' | 'rarity' | 'name';

const byId = (state: HapaGameState, id?: string) => state.cards.find((card) => card.id === id);
const rarityRank = (rarity: HapaGameCard['rarity']) => (rarity === 'mythic' ? 3 : rarity === 'rare' ? 2 : 1);

const rarityClass = (rarity: HapaGameCard['rarity']) => {
  if (rarity === 'mythic') return 'border-yellow-300/75 text-yellow-100';
  if (rarity === 'rare') return 'border-cyan-300/65 text-cyan-100';
  return 'border-gray-700 text-gray-200';
};

const CardFace = ({
  card,
  selected,
  onClick,
  compact,
  showOwner,
}: {
  card?: HapaGameCard;
  selected?: boolean;
  onClick?: () => void;
  compact?: boolean;
  showOwner?: boolean;
}) => {
  if (!card) return <div className="min-h-28 border border-gray-800 bg-black/35" />;
  return (
    <button
      type="button"
      onClick={onClick}
      className={`min-w-0 border bg-gray-950/90 text-left transition-colors hover:border-astro-primary/70 ${rarityClass(card.rarity)} ${selected ? 'ring-2 ring-astro-primary/80' : ''}`}
    >
      <div className={compact ? 'p-2' : 'p-3'}>
        <div className={`overflow-hidden bg-gray-900 ${compact ? 'h-20' : 'h-32'}`}>
          {card.imageUrl ? (
            <img src={card.imageUrl} alt="" className="h-full w-full object-cover" />
          ) : (
            <div className="flex h-full items-center justify-center bg-gradient-to-br from-cyan-950 via-gray-900 to-amber-950">
              <rux-icon icon="auto-awesome" size="small"></rux-icon>
            </div>
          )}
        </div>
        <div className="mt-2 flex items-center justify-between gap-2">
          <div className="truncate text-xs font-semibold text-white">{card.name}</div>
          <span className="font-mono text-[10px] uppercase text-gray-500">{card.rarity}</span>
        </div>
        <div className="mt-2 grid grid-cols-3 gap-1 font-mono text-[11px]">
          <span className="border border-gray-800 px-1 py-0.5">ATK {card.attack}</span>
          <span className="border border-gray-800 px-1 py-0.5">GRD {card.guard}</span>
          <span className="border border-gray-800 px-1 py-0.5">SPK {card.spark}</span>
        </div>
        <div className="mt-2 flex items-center justify-between font-mono text-[10px] text-gray-500">
          <span>PWR {cardPower(card)}</span>
          {showOwner && <span>{card.owner === 'player' ? 'owned' : 'rival'}</span>}
        </div>
      </div>
    </button>
  );
};

const ProgressBar = ({ value }: { value: number }) => (
  <div className="h-2 overflow-hidden border border-gray-800 bg-black/40">
    <div className="h-full bg-cyan-400" style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
  </div>
);

const ModeButton = ({ mode, active, icon, label, onClick }: { mode: HapaGameMode; active: boolean; icon: string; label: string; onClick: (mode: HapaGameMode) => void }) => (
  <button
    type="button"
    onClick={() => onClick(mode)}
    className={`flex h-9 items-center justify-center gap-2 border text-sm transition-colors ${active ? 'border-astro-primary/70 bg-astro-primary/15 text-astro-primary' : 'border-gray-700 bg-gray-900 text-white hover:border-astro-primary/60'}`}
  >
    <rux-icon icon={icon} size="extra-small"></rux-icon>
    {label}
  </button>
);

const TacticButton = ({ tactic, active, onClick }: { tactic: DuelTactic; active: boolean; onClick: (tactic: DuelTactic) => void }) => (
  <button
    type="button"
    onClick={() => onClick(tactic)}
    className={`h-9 border px-2 text-xs transition-colors ${active ? 'border-yellow-300/70 bg-yellow-300/15 text-yellow-100' : 'border-gray-800 bg-gray-900 text-gray-300 hover:border-yellow-300/45'}`}
  >
    {TACTIC_DETAILS[tactic].label}
  </button>
);

const questTheme = {
  '--quest-bg': '#050914',
  '--quest-panel': 'rgba(2, 6, 23, 0.78)',
  '--quest-accent': '#38bdf8',
  '--quest-reward': '#facc15',
} as React.CSSProperties;

const HapaCardQuest: React.FC = () => {
  const canvasRef = React.useRef<HTMLDivElement | null>(null);
  const gameRef = React.useRef<any>(null);
  const stateRef = React.useRef<HapaGameState>(createInitialGameState(fallbackCards()));
  const [state, setState] = React.useState<HapaGameState>(stateRef.current);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [libraryScope, setLibraryScope] = React.useState<LibraryScope>('owned');
  const [librarySort, setLibrarySort] = React.useState<LibrarySort>('power');
  const [libraryQuery, setLibraryQuery] = React.useState('');
  const [focusedCardId, setFocusedCardId] = React.useState<string | undefined>(stateRef.current.collection[0]);

  const dispatch = React.useCallback((action: HapaGameAction) => {
    setState((current) => {
      const next = reduceHapaGame(current, action);
      stateRef.current = next;
      gameRef.current?.events?.emit?.('hapa-state', next);
      return next;
    });
  }, []);

  React.useEffect(() => {
    let cancelled = false;
    loadHapaGameCards()
      .then((cards) => {
        if (cancelled) return;
        const next = createInitialGameState(cards.length ? cards : fallbackCards());
        stateRef.current = next;
        setState(next);
        setFocusedCardId(next.collection[0]);
      })
      .catch((err: any) => {
        if (!cancelled) {
          setError(err?.message || String(err));
          const next = createInitialGameState(fallbackCards());
          stateRef.current = next;
          setState(next);
          setFocusedCardId(next.collection[0]);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  React.useEffect(() => {
    if (!canvasRef.current || gameRef.current) return;
    gameRef.current = createHapaPhaserGame(canvasRef.current, {
      getState: () => stateRef.current,
      dispatch,
    });
    return () => {
      gameRef.current?.destroy?.(true);
      gameRef.current = null;
      canvasRef.current?.replaceChildren();
    };
  }, [dispatch]);

  React.useEffect(() => {
    gameRef.current?.events?.emit?.('hapa-state', state);
    (window as any).__HAPA_CARD_QUEST__ = {
      mode: state.mode,
      cards: state.cards.length,
      collection: state.collection.length,
      deck: state.playerDeck.length,
      badges: state.badges.length,
      duel: state.duel ? { opponentName: state.duel.opponentName, score: `${state.duel.playerScore}-${state.duel.opponentScore}`, phase: state.duel.phase } : null,
    };
  }, [state]);

  const progress = getCollectionProgress(state);
  const objective = getCurrentObjective(state);
  const duel = state.duel;
  const selectedCard = byId(state, duel?.selectedCardId);
  const opponentCard = getDuelOpponentCard(state);
  const projection = getDuelProjection(state);
  const prizeCard = getPrizeCard(state);
  const activeNpc = state.npcs.find((npc) => npc.id === state.activeNpcId);
  const quickDuelNpc = activeNpc || state.npcs.find((npc) => !npc.defeated) || state.npcs[0];
  const ownedCards = getVisiblePlayerCards(state);
  const deckCards = getPlayerDeckCards(state);
  const focusedCard = byId(state, focusedCardId) || selectedCard || ownedCards[0];

  const libraryCards = React.useMemo(() => {
    const query = libraryQuery.trim().toLowerCase();
    return state.cards
      .filter((card) => {
        if (libraryScope === 'owned' && !state.collection.includes(card.id)) return false;
        if (libraryScope === 'rivals' && state.collection.includes(card.id)) return false;
        if (!query) return true;
        return `${card.name} ${card.subtype || ''} ${card.rarity}`.toLowerCase().includes(query);
      })
      .sort((a, b) => {
        if (librarySort === 'name') return a.name.localeCompare(b.name);
        if (librarySort === 'rarity') return rarityRank(b.rarity) - rarityRank(a.rarity) || cardPower(b) - cardPower(a);
        return cardPower(b) - cardPower(a) || a.name.localeCompare(b.name);
      });
  }, [libraryQuery, libraryScope, librarySort, state.cards, state.collection]);

  return (
    <PageContainer title="Hapa Card Quest" icon="videogame-asset" noPadding className="bg-[#050914]">
      <div className="grid min-h-0 grid-cols-1 xl:grid-cols-[minmax(620px,1fr)_430px]" style={{ ...questTheme, height: 'calc(100vh - 3.75rem)' }}>
        <section className="relative min-h-[430px] overflow-hidden border-r border-gray-800 bg-black xl:min-h-0">
          <div ref={canvasRef} className="h-full w-full" />
          <div className="pointer-events-none absolute left-4 top-4 max-w-[520px] border border-cyan-400/35 bg-black/70 px-4 py-3 shadow-[0_0_24px_rgba(56,189,248,0.12)]">
            <div className="text-[11px] uppercase tracking-[0.16em] text-cyan-100">{objective.title}</div>
            <div className="mt-1 text-sm text-gray-200">{objective.detail}</div>
            <div className="mt-3 grid grid-cols-3 gap-2 font-mono text-[10px] text-gray-300">
              <span className="border border-gray-800 bg-black/40 px-2 py-1">Cards {state.collection.length}</span>
              <span className="border border-gray-800 bg-black/40 px-2 py-1">Deck {state.playerDeck.length}/5</span>
              <span className="border border-gray-800 bg-black/40 px-2 py-1">Badges {state.badges.length}</span>
            </div>
          </div>
          <div className="absolute bottom-4 left-4 right-4 grid grid-cols-1 gap-2 md:grid-cols-3">
            {state.log.slice(0, 3).map((line, index) => (
              <div key={`${line}-${index}`} className="border border-gray-800 bg-black/75 px-3 py-2 text-xs text-gray-300">{line}</div>
            ))}
          </div>
        </section>

        <aside className="min-h-0 overflow-auto bg-gray-950/95">
          <div className="border-b border-gray-800 p-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-xs uppercase text-astro-primary">Card stakes overworld</div>
                <div className="text-lg font-semibold text-white">Crossroads League</div>
              </div>
              {loading && <span className="border border-gray-800 px-2 py-1 text-xs text-gray-400">Loading</span>}
            </div>
            {error && <div className="mt-3 border border-rose-400/40 bg-rose-500/10 p-2 text-xs text-rose-100">{error}</div>}
            <div className="mt-4 space-y-2">
              <div className="flex items-center justify-between font-mono text-xs text-gray-400">
                <span>Collection</span>
                <span>{progress.owned}/{progress.total}</span>
              </div>
              <ProgressBar value={progress.percent} />
            </div>
            <div className="mt-3 border border-gray-800 bg-black/25 p-2">
              <div className="mb-2 flex items-center justify-between text-[10px] uppercase text-gray-500">
                <span>Travel Deck</span>
                <span>{state.playerDeck.length}/5</span>
              </div>
              <div className="grid grid-cols-5 gap-1">
                {Array.from({ length: 5 }, (_item, index) => {
                  const card = deckCards[index];
                  return (
                    <div key={card?.id || `slot-${index}`} className="h-12 overflow-hidden border border-gray-800 bg-gray-950">
                      {card?.imageUrl ? <img src={card.imageUrl} alt="" className="h-full w-full object-cover" /> : <div className="flex h-full items-center justify-center font-mono text-[10px] text-gray-600">{index + 1}</div>}
                    </div>
                  );
                })}
              </div>
            </div>
            <div className="mt-4 grid grid-cols-3 gap-2">
              <ModeButton mode="overworld" active={state.mode === 'overworld'} icon="terrain" label="World" onClick={(mode) => dispatch({ type: 'SET_MODE', mode })} />
              <ModeButton mode="library" active={state.mode === 'library'} icon="collections-bookmark" label="Library" onClick={(mode) => dispatch({ type: 'SET_MODE', mode })} />
              <button
                type="button"
                disabled={!quickDuelNpc}
                onClick={() => quickDuelNpc && dispatch({ type: 'START_DUEL', npcId: quickDuelNpc.id })}
                className="flex h-9 items-center justify-center gap-2 border border-astro-primary/50 bg-astro-primary/10 text-sm text-astro-primary hover:bg-astro-primary/20 disabled:opacity-40"
              >
                <rux-icon icon="casino" size="extra-small"></rux-icon>
                Duel
              </button>
            </div>
          </div>

          {state.mode === 'duel' && duel ? (
            <div className="space-y-4 p-4">
              <div className="border border-gray-800 bg-black/35 p-3">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <div className="text-xs uppercase text-gray-500">Opponent</div>
                    <div className="font-semibold text-white">{duel.opponentName}</div>
                  </div>
                  <div className="font-mono text-lg text-white">{duel.playerScore}-{duel.opponentScore}</div>
                </div>
                <div className="mt-3 text-sm text-gray-300">{duel.message}</div>
                {projection && (
                  <div className="mt-3 grid grid-cols-2 gap-2 font-mono text-[11px] text-gray-300 sm:grid-cols-4">
                    <span className="border border-gray-800 px-2 py-1">Field {TERRAIN_DETAILS[projection.terrain].label}</span>
                    <span className="border border-gray-800 px-2 py-1">Rival {TACTIC_DETAILS[projection.opponentTactic].label}</span>
                    <span className="border border-gray-800 px-2 py-1">You {projection.playerScore}</span>
                    <span className="border border-gray-800 px-2 py-1">Rival {projection.opponentScore}</span>
                  </div>
                )}
              </div>

              <div>
                <div className="mb-2 text-xs uppercase text-gray-500">Tactic</div>
                <div className="grid grid-cols-3 gap-2">
                  {(['strike', 'guard', 'spark'] as DuelTactic[]).map((tactic) => (
                    <TacticButton key={tactic} tactic={tactic} active={duel.playerTactic === tactic} onClick={(next) => dispatch({ type: 'SET_TACTIC', tactic: next })} />
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <div className="mb-2 text-xs uppercase text-gray-500">Selected</div>
                  <CardFace card={selectedCard} compact />
                </div>
                <div>
                  <div className="mb-2 text-xs uppercase text-gray-500">Opposing Lane</div>
                  <CardFace card={opponentCard} compact />
                </div>
              </div>

              <div>
                <div className="mb-2 text-xs uppercase text-gray-500">Hand</div>
                <div className="grid grid-cols-2 gap-2">
                  {duel.playerHand.map((id) => {
                    const card = byId(state, id);
                    return <CardFace key={id} card={card} compact selected={duel.selectedCardId === id} onClick={() => dispatch({ type: 'SELECT_CARD', cardId: id })} />;
                  })}
                </div>
              </div>

              {duel.rounds.length > 0 && (
                <div className="border border-gray-800 bg-black/35 p-3">
                  <div className="mb-2 text-xs uppercase text-gray-500">Rounds</div>
                  <div className="space-y-1">
                    {duel.rounds.map((round) => (
                      <div key={round.round} className="grid grid-cols-[64px_1fr_auto] gap-2 text-xs text-gray-300">
                        <span>Round {round.round}</span>
                        <span className="truncate">{TACTIC_DETAILS[round.playerTactic].label} vs {TACTIC_DETAILS[round.opponentTactic].label}</span>
                        <span className="font-mono uppercase text-astro-primary">{round.winner} {round.playerScore}/{round.opponentScore}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="border border-yellow-400/30 bg-yellow-400/10 p-3">
                <div className="mb-2 text-xs uppercase text-yellow-100">Ante</div>
                <CardFace card={prizeCard} compact showOwner />
              </div>

              <div className="grid grid-cols-2 gap-2">
                {duel.phase === 'complete' ? (
                  <button type="button" onClick={() => dispatch({ type: 'CLAIM_PRIZE' })} className="h-10 border border-astro-primary/50 bg-astro-primary/10 text-sm text-astro-primary hover:bg-astro-primary/20">Resolve</button>
                ) : (
                  <button type="button" onClick={() => dispatch({ type: 'PLAY_ROUND' })} className="h-10 border border-astro-primary/50 bg-astro-primary/10 text-sm text-astro-primary hover:bg-astro-primary/20">Play Round</button>
                )}
                <button type="button" onClick={() => dispatch({ type: 'EXIT_DUEL' })} className="h-10 border border-gray-700 bg-gray-900 text-sm text-white hover:border-astro-primary/50">Leave</button>
              </div>
            </div>
          ) : state.mode === 'library' ? (
            <div className="space-y-4 p-4">
              <div className="grid grid-cols-[1fr_128px] gap-2">
                <input
                  value={libraryQuery}
                  onChange={(event) => setLibraryQuery(event.target.value)}
                  className="h-9 border border-gray-800 bg-black/35 px-3 text-sm text-white outline-none focus:border-astro-primary/70"
                  placeholder="Search cards"
                />
                <select
                  value={librarySort}
                  onChange={(event) => setLibrarySort(event.target.value as LibrarySort)}
                  className="h-9 border border-gray-800 bg-black/35 px-2 text-sm text-white outline-none focus:border-astro-primary/70"
                >
                  <option value="power">Power</option>
                  <option value="rarity">Rarity</option>
                  <option value="name">Name</option>
                </select>
              </div>
              <div className="grid grid-cols-3 gap-2">
                {(['owned', 'all', 'rivals'] as LibraryScope[]).map((scope) => (
                  <button
                    key={scope}
                    type="button"
                    onClick={() => setLibraryScope(scope)}
                    className={`h-8 border text-xs uppercase ${libraryScope === scope ? 'border-cyan-300/70 bg-cyan-300/10 text-cyan-100' : 'border-gray-800 bg-gray-900 text-gray-300'}`}
                  >
                    {scope}
                  </button>
                ))}
              </div>

              {focusedCard && (
                <div className="border border-gray-800 bg-black/35 p-3">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="text-xs uppercase text-gray-500">Focus</div>
                      <div className="font-semibold text-white">{focusedCard.name}</div>
                      <div className="mt-1 font-mono text-xs text-gray-400">PWR {cardPower(focusedCard)}  {focusedCard.rarity}</div>
                    </div>
                    <div className="flex flex-col gap-2">
                      {state.collection.includes(focusedCard.id) && (
                        <button type="button" onClick={() => dispatch({ type: 'PROMOTE_CARD', cardId: focusedCard.id })} className="h-8 border border-cyan-300/50 px-3 text-xs text-cyan-100 hover:bg-cyan-300/10">Lead</button>
                      )}
                      {state.collection.includes(focusedCard.id) && (
                        state.playerDeck.includes(focusedCard.id) ? (
                          <button type="button" onClick={() => dispatch({ type: 'REMOVE_FROM_DECK', cardId: focusedCard.id })} className="h-8 border border-gray-700 px-3 text-xs text-gray-300 hover:border-rose-300/50 hover:text-rose-100">Bench</button>
                        ) : (
                          <button type="button" onClick={() => dispatch({ type: 'ADD_TO_DECK', cardId: focusedCard.id })} className="h-8 border border-yellow-300/50 px-3 text-xs text-yellow-100 hover:bg-yellow-300/10">Deck</button>
                        )
                      )}
                    </div>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                {libraryCards.map((card) => (
                  <CardFace key={card.id} card={card} compact showOwner selected={focusedCardId === card.id} onClick={() => setFocusedCardId(card.id)} />
                ))}
              </div>
            </div>
          ) : (
            <div className="space-y-4 p-4">
              <div>
                <div className="mb-3 flex items-center justify-between">
                  <div className="text-xs uppercase text-gray-500">League Board</div>
                  <div className="font-mono text-xs text-gray-500">{state.badges.length}/{state.npcs.length} badges</div>
                </div>
                <div className="space-y-2">
                  {state.npcs.map((npc) => {
                    const terrain = TERRAIN_DETAILS[npc.biome];
                    const stake = npc.deck.find((id) => !state.collection.includes(id)) || npc.deck[0];
                    const stakeCard = byId(state, stake);
                    return (
                      <div key={npc.id} className="border border-gray-800 bg-black/35 p-3">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="font-semibold text-white">{npc.name}</span>
                              {npc.defeated && <span className="border border-green-400/40 px-1.5 py-0.5 text-[10px] uppercase text-green-200">won</span>}
                            </div>
                            <div className="mt-1 text-xs text-gray-400">{terrain.label} - rank {npc.rank} - distance {getNpcDistance(state, npc)}</div>
                            <div className="mt-1 truncate text-xs text-gray-500">Stake: {stakeCard?.name || 'empty'}</div>
                          </div>
                          <button type="button" onClick={() => dispatch({ type: 'START_DUEL', npcId: npc.id })} className="h-8 border border-astro-primary/50 px-3 text-xs text-astro-primary hover:bg-astro-primary/10">
                            {npc.defeated ? 'Rematch' : 'Challenge'}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div>
                <div className="mb-3 flex items-center justify-between">
                  <div className="text-xs uppercase text-gray-500">Lead Cards</div>
                  <div className="font-mono text-xs text-gray-500">{deckCards.length}/5 deck</div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  {deckCards.map((card) => <CardFace key={card.id} card={card} compact onClick={() => setFocusedCardId(card.id)} />)}
                </div>
              </div>
            </div>
          )}
        </aside>
      </div>
    </PageContainer>
  );
};

export default HapaCardQuest;
