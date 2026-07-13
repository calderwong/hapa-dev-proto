import { useCallback, useEffect, useMemo, useState, type CSSProperties } from 'react';
import {
  Camera,
  CameraOff,
  Copy,
  Crosshair,
  ExternalLink,
  Hand,
  Layers3,
  Link2,
  Mic,
  MicOff,
  Radio,
  RotateCcw,
  Shuffle,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Square,
  Unplug,
  Wifi,
} from 'lucide-react';
import { useDragCanvas } from '../contexts/DragCanvasContext';
import { useLiveCards, type PhoneBridgeDebugState } from '../contexts/useLiveCards';
import { TarotDraw3DManager, type TarotDraw3DStats } from '../components/tarot-draw/TarotDraw3DManager';
import {
  applyPhonePoseToCards,
  createDefaultTarotDrawCards,
  createLiveTarotCard,
  drawNextTarotCard,
  focusTarotDrawCard,
  resetTarotDrawCards,
  summarizeTarotDraw,
  upsertTarotDrawCard,
  type PhoneCardPose,
  type TarotDrawCard,
  type TarotDrawSummary,
} from '../utils/tarotDraw';

type TarotOverlayCardData = Pick<TarotDrawCard, 'accent' | 'kind' | 'status' | 'subtitle' | 'title' | 'zone'> & {
  selected: boolean;
};

type TarotDrawDiagnosticState = {
  cards: TarotDrawCard[];
  selectedCardId: string;
  summary: TarotDrawSummary;
  phonePose: PhoneCardPose;
  stats: TarotDraw3DStats | null;
  webcamActive: boolean;
  phoneBridge: PhoneBridgeDebugState;
  micLevel: number;
  gradeEnabled: boolean;
  phoneEnabled: boolean;
  statusMessage: string;
};

type TarotDrawDiagnostics = {
  kind: 'hapa-dev-proto-tarot-draw';
  state: TarotDrawDiagnosticState;
  actions: {
    draw: () => void;
    reset: () => void;
    addPhoneCard: () => void;
    removePhoneCard: () => void;
    addMockWebcamCard: () => void;
    spawnLiveOverlayCard: (kind: 'webcam' | 'phone') => void;
    focusCard: (cardId: string) => void;
    setPhonePose: (patch: Partial<PhoneCardPose>) => void;
    startPhoneBridge: () => Promise<void>;
    stopPhoneBridge: () => Promise<void>;
  };
};

declare global {
  interface Window {
    __HAPA_TAROT_DRAW_DIAGNOSTICS__?: TarotDrawDiagnostics;
    __HAPA_DEBUG_STATE__?: Record<string, unknown>;
  }
}

const TarotOverlayCard = ({ data }: { data: TarotOverlayCardData }) => (
  <div className="tarot-overlay-card" style={{ '--tarot-card-accent': data.accent } as CSSProperties}>
    <div className="tarot-overlay-card__rail" />
    <div className="tarot-overlay-card__body">
      <div className="tarot-overlay-card__kicker">{data.kind.toUpperCase()} CARD</div>
      <div className="tarot-overlay-card__title">{data.title}</div>
      <div className="tarot-overlay-card__subtitle">{data.subtitle}</div>
      <div className="tarot-overlay-card__meta">
        <span>{data.zone}</span>
        <span>{data.status}</span>
        <span>{data.selected ? 'selected' : 'managed'}</span>
      </div>
    </div>
  </div>
);

const formatPose = (value: number) => value.toFixed(2);

interface PoseSliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
}

const PoseSlider = ({ label, value, min, max, step, onChange }: PoseSliderProps) => (
  <label className="tarot-draw-slider">
    <span>
      {label}
      <strong>{formatPose(value)}</strong>
    </span>
    <input
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(event) => onChange(Number(event.currentTarget.value))}
    />
  </label>
);

export default function TarotDraw() {
  const { spawnItem, removeItem, setOverlayLayout, setSelectedItemId } = useDragCanvas();
  const liveCards = useLiveCards();
  const {
    webcamStream,
    webcamStatus,
    phonePose,
    micLevel,
    micEnabled,
    phoneEnabled,
    phoneStatus,
    phoneBridgeInfo,
    phoneBridgeStatus,
    phoneStream,
    phoneSessionCode,
    phoneSessionUrl,
    phoneBridgeDebugState,
    startWebcamCard,
    stopWebcamCard,
    addMockWebcamCard,
    toggleMic,
    addPhoneCard,
    removePhoneCard,
    startPhoneBridge,
    stopPhoneBridge,
    copyPhoneSessionUrl,
    updatePhonePose,
    spawnLiveOverlayCard,
    addLiveCardToHand,
    setSceneCards,
  } = liveCards;
  const [baseCards, setBaseCards] = useState<TarotDrawCard[]>(() => createDefaultTarotDrawCards());
  const [selectedCardId, setSelectedCardIdState] = useState('tarot-draw-card-1');
  const [gradeEnabled, setGradeEnabled] = useState(true);
  const [statusMessage, setStatusMessage] = useState('Tarot Draw ready');
  const [stats, setStats] = useState<TarotDraw3DStats | null>(null);

  const cards = useMemo(() => {
    let nextCards = baseCards;
    const shouldShowWebcam = webcamStatus !== 'offline' || !!webcamStream || micEnabled;
    const shouldShowPhone = phoneEnabled || phoneStatus !== 'offline' || !!phoneBridgeInfo || !!phoneStream;

    if (shouldShowWebcam) {
      nextCards = upsertTarotDrawCard(nextCards, {
        ...createLiveTarotCard('webcam'),
        status: webcamStatus,
      });
    }

    if (shouldShowPhone) {
      nextCards = applyPhonePoseToCards(upsertTarotDrawCard(nextCards, {
        ...createLiveTarotCard('phone'),
        status: phoneStatus,
      }), phonePose);
    }

    return nextCards;
  }, [baseCards, micEnabled, phoneBridgeInfo, phoneEnabled, phonePose, phoneStatus, phoneStream, webcamStatus, webcamStream]);

  const activeSelectedCardId = useMemo(
    () => (cards.some((card) => card.id === selectedCardId) ? selectedCardId : cards[0]?.id || ''),
    [cards, selectedCardId],
  );

  const selectedCard = useMemo(
    () => cards.find((card) => card.id === activeSelectedCardId) || cards[0] || null,
    [activeSelectedCardId, cards],
  );

  const summary = useMemo(
    () => summarizeTarotDraw(cards, activeSelectedCardId),
    [activeSelectedCardId, cards],
  );

  const focusCard = useCallback((cardId: string) => {
    setBaseCards((prev) => (
      prev.some((card) => card.id === cardId)
        ? focusTarotDrawCard(prev, cardId)
        : prev
    ));
    setSelectedCardIdState(cardId);
  }, []);

  const drawCard = useCallback(() => {
    setBaseCards((prev) => {
      const next = drawNextTarotCard(prev);
      setSelectedCardIdState(next.selectedCardId);
      return next.cards;
    });
    setStatusMessage('Drew next Tarot card into the 3D spread');
  }, []);

  const resetDeck = useCallback(() => {
    setBaseCards((prev) => resetTarotDrawCards(prev));
    setSelectedCardIdState('tarot-draw-card-1');
    setStatusMessage('Reset Tarot deck positions');
  }, []);

  const spawnSelectedOverlay = useCallback(() => {
    if (!selectedCard) return;
    const overlayId = `tarot-overlay-${selectedCard.id}`;
    removeItem(overlayId);
    spawnItem({
      id: overlayId,
      type: 'TAROT_DRAW_CARD',
      data: {
        accent: selectedCard.accent,
        kind: selectedCard.kind,
        selected: true,
        status: selectedCard.status,
        subtitle: selectedCard.subtitle,
        title: selectedCard.title,
        zone: selectedCard.zone,
      } satisfies TarotOverlayCardData,
      render: TarotOverlayCard,
      initialRect: new DOMRect(0, 0, 220, 320),
      startX: 0,
      startY: 0,
      tx: Math.max(280, window.innerWidth - 360),
      ty: 128,
      portalColorMode: 'blue',
      onClick: () => focusCard(selectedCard.id),
    });
    setSelectedItemId(overlayId);
    setOverlayLayout((prev) => ({ ...prev, hover: true }));
    setStatusMessage('Selected Tarot card spawned into the 2D overlay manager');
  }, [focusCard, removeItem, selectedCard, setOverlayLayout, setSelectedItemId, spawnItem]);

  const toggleWebcam = useCallback(async () => {
    if (webcamStream) {
      stopWebcamCard();
      setStatusMessage('Webcam stream stopped');
      return;
    }
    await startWebcamCard();
  }, [startWebcamCard, stopWebcamCard, webcamStream]);

  useEffect(() => {
    setSceneCards(cards);
  }, [cards, setSceneCards]);

  useEffect(() => () => {
    setSceneCards([]);
  }, [setSceneCards]);

  useEffect(() => {
    const diagnosticState: TarotDrawDiagnosticState = {
      cards,
      selectedCardId: activeSelectedCardId,
      summary,
      phonePose,
      stats,
      webcamActive: !!webcamStream,
      phoneBridge: phoneBridgeDebugState,
      micLevel,
      gradeEnabled,
      phoneEnabled,
      statusMessage,
    };
    window.__HAPA_TAROT_DRAW_DIAGNOSTICS__ = {
      kind: 'hapa-dev-proto-tarot-draw',
      state: diagnosticState,
      actions: {
        draw: drawCard,
        reset: resetDeck,
        addPhoneCard,
        removePhoneCard,
        addMockWebcamCard,
        spawnLiveOverlayCard,
        focusCard,
        setPhonePose: updatePhonePose,
        startPhoneBridge,
        stopPhoneBridge,
      },
    };
    window.__HAPA_DEBUG_STATE__ = {
      ...(window.__HAPA_DEBUG_STATE__ || {}),
      tarotDraw: diagnosticState,
    };
    return () => {
      if (window.__HAPA_TAROT_DRAW_DIAGNOSTICS__?.kind === 'hapa-dev-proto-tarot-draw') {
        delete window.__HAPA_TAROT_DRAW_DIAGNOSTICS__;
      }
      const rest = { ...(window.__HAPA_DEBUG_STATE__ || {}) };
      delete rest.tarotDraw;
      window.__HAPA_DEBUG_STATE__ = rest;
    };
  }, [
    addMockWebcamCard,
    addPhoneCard,
    activeSelectedCardId,
    cards,
    drawCard,
    focusCard,
    gradeEnabled,
    micLevel,
    phoneEnabled,
    phoneBridgeDebugState,
    phonePose,
    removePhoneCard,
    resetDeck,
    spawnLiveOverlayCard,
    startPhoneBridge,
    stats,
    stopPhoneBridge,
    statusMessage,
    summary,
    updatePhonePose,
    webcamStream,
  ]);

  return (
    <section className="tarot-draw-page" data-tarot-draw-route="true">
      <div className="tarot-draw-stage">
        <TarotDraw3DManager
          cards={cards}
          selectedCardId={activeSelectedCardId}
          webcamStream={webcamStream}
          phoneStream={phoneStream}
          phonePose={phonePose}
          micLevel={micLevel}
          gradeEnabled={gradeEnabled}
          onSelectCard={focusCard}
          onStats={setStats}
        />

        <header className="tarot-draw-header">
          <div>
            <span className="tarot-draw-eyebrow">Hapa Avatar Builder port</span>
            <h1>Tarot Draw</h1>
          </div>
          <div className="tarot-draw-status" data-status={statusMessage}>
            <Radio size={16} />
            <span>{statusMessage}</span>
          </div>
        </header>

        <div className="tarot-draw-hud">
          <section className="tarot-draw-panel tarot-draw-panel--primary" aria-label="Tarot card controls">
            <div className="tarot-draw-panel__title">
              <Sparkles size={16} />
              <span>Draw</span>
            </div>
            <div className="tarot-draw-button-row">
              <button type="button" className="tarot-draw-icon-button" onClick={drawCard} title="Draw next card">
                <Shuffle size={17} />
                <span>Draw</span>
              </button>
              <button type="button" className="tarot-draw-icon-button" onClick={() => selectedCard && focusCard(selectedCard.id)} title="Focus selected card">
                <Crosshair size={17} />
                <span>Focus</span>
              </button>
              <button type="button" className="tarot-draw-icon-button" onClick={resetDeck} title="Reset deck">
                <RotateCcw size={17} />
                <span>Reset</span>
              </button>
              <button type="button" className="tarot-draw-icon-button" onClick={spawnSelectedOverlay} title="Spawn selected card overlay">
                <Layers3 size={17} />
                <span>Overlay</span>
              </button>
            </div>
            <div className="tarot-draw-selected">
              <span className="tarot-draw-selected__accent" style={{ background: selectedCard?.accent || '#4facfe' }} />
              <div>
                <strong>{selectedCard?.title || 'No card selected'}</strong>
                <small>{selectedCard?.subtitle || 'Select a card in the 3D view'}</small>
              </div>
            </div>
            <div className="tarot-draw-metrics">
              <span>{summary.deck} deck</span>
              <span>{summary.spread} spread</span>
              <span>{summary.focus} focus</span>
              <span>{summary.live} live</span>
            </div>
          </section>

          <section className="tarot-draw-panel" aria-label="Webcam Card controls">
            <div className="tarot-draw-panel__title">
              <Camera size={16} />
              <span>Webcam Card</span>
            </div>
            <div className="tarot-draw-button-row">
              <button type="button" className="tarot-draw-icon-button" onClick={toggleWebcam} title={webcamStream ? 'Stop webcam' : 'Start webcam'}>
                {webcamStream ? <CameraOff size={17} /> : <Camera size={17} />}
                <span>{webcamStream ? 'Stop' : 'Start'}</span>
              </button>
              <button type="button" className="tarot-draw-icon-button" onClick={toggleMic} title={micEnabled ? 'Stop mic waveform' : 'Start mic waveform'}>
                {micEnabled ? <MicOff size={17} /> : <Mic size={17} />}
                <span>{micEnabled ? 'Mic Off' : 'Mic On'}</span>
              </button>
              <button type="button" className="tarot-draw-icon-button" onClick={addMockWebcamCard} title="Add demo Webcam Card">
                <Square size={17} />
                <span>Demo</span>
              </button>
              <button type="button" className="tarot-draw-icon-button" onClick={() => spawnLiveOverlayCard('webcam')} title="Float Webcam Card in the upper card space">
                <Layers3 size={17} />
                <span>Float</span>
              </button>
              <button type="button" className="tarot-draw-icon-button" onClick={() => addLiveCardToHand('webcam')} title="Add Webcam Card to the hand">
                <Hand size={17} />
                <span>Hand</span>
              </button>
            </div>
            <label className="tarot-draw-toggle">
              <input type="checkbox" checked={gradeEnabled} onChange={(event) => setGradeEnabled(event.currentTarget.checked)} />
              <span>Hapa grade surface</span>
            </label>
            <div className="tarot-draw-meter" aria-label="Mic level">
              <span style={{ width: `${Math.round(micLevel * 100)}%` }} />
            </div>
          </section>

          <section className="tarot-draw-panel tarot-draw-panel--phone" aria-label="Phone Card controls">
            <div className="tarot-draw-panel__title">
              <Smartphone size={16} />
              <span>Phone Card</span>
            </div>
            <div className="tarot-draw-button-row">
              <button type="button" className="tarot-draw-icon-button" onClick={phoneBridgeInfo ? stopPhoneBridge : startPhoneBridge} title={phoneBridgeInfo ? 'Stop phone bridge' : 'Start phone bridge'}>
                {phoneBridgeInfo ? <Unplug size={17} /> : <Wifi size={17} />}
                <span>{phoneBridgeInfo ? 'Stop' : 'Bridge'}</span>
              </button>
              <button type="button" className="tarot-draw-icon-button" onClick={phoneEnabled ? removePhoneCard : addPhoneCard} title={phoneEnabled ? 'Remove local Phone Card' : 'Add local Phone Card'}>
                <Smartphone size={17} />
                <span>{phoneEnabled ? 'Local Off' : 'Local'}</span>
              </button>
              <button type="button" className="tarot-draw-icon-button" onClick={() => spawnLiveOverlayCard('phone')} title="Float Phone Card in the upper card space">
                <Layers3 size={17} />
                <span>Float</span>
              </button>
              <button type="button" className="tarot-draw-icon-button" onClick={() => addLiveCardToHand('phone')} title="Add Phone Card to the hand">
                <Hand size={17} />
                <span>Hand</span>
              </button>
              <button type="button" className="tarot-draw-icon-button" onClick={copyPhoneSessionUrl} title="Copy phone bridge URL">
                <Copy size={17} />
                <span>Copy</span>
              </button>
              <button
                type="button"
                className={`tarot-draw-icon-button ${phonePose.laserTagged ? 'is-active' : ''}`}
                onClick={() => updatePhonePose({ laserTagged: !phonePose.laserTagged })}
                title="Toggle laser tag"
              >
                <Crosshair size={17} />
                <span>Laser</span>
              </button>
              <button
                type="button"
                className={`tarot-draw-icon-button ${phonePose.tractorActive ? 'is-active' : ''}`}
                onClick={() => updatePhonePose({ tractorActive: !phonePose.tractorActive })}
                title="Toggle tractor tool"
              >
                <SlidersHorizontal size={17} />
                <span>Tractor</span>
              </button>
            </div>
            <div className="tarot-draw-phone-code">
              <span>{phoneBridgeInfo?.session || phoneSessionCode}</span>
              <small>{phoneSessionUrl}</small>
              <em>{phoneBridgeStatus}</em>
              {phoneBridgeInfo?.certificateUrl ? (
                <a href={phoneBridgeInfo.certificateUrl} target="_blank" rel="noreferrer">
                  <Link2 size={13} />
                  Trust certificate
                </a>
              ) : null}
              {phoneBridgeInfo?.mobileUrl ? (
                <a href={phoneBridgeInfo.mobileUrl} target="_blank" rel="noreferrer">
                  <ExternalLink size={13} />
                  Open phone page
                </a>
              ) : null}
            </div>
            <div className="tarot-draw-slider-grid">
              <PoseSlider label="X" value={phonePose.x} min={-3.2} max={3.2} step={0.01} onChange={(value) => updatePhonePose({ x: value })} />
              <PoseSlider label="Y" value={phonePose.y} min={0.55} max={3.2} step={0.01} onChange={(value) => updatePhonePose({ y: value })} />
              <PoseSlider label="Z" value={phonePose.z} min={-2.3} max={2.7} step={0.01} onChange={(value) => updatePhonePose({ z: value })} />
              <PoseSlider label="Yaw" value={phonePose.yaw} min={-3.14} max={3.14} step={0.01} onChange={(value) => updatePhonePose({ yaw: value })} />
              <PoseSlider label="Pitch" value={phonePose.pitch} min={-1.55} max={1.55} step={0.01} onChange={(value) => updatePhonePose({ pitch: value })} />
              <PoseSlider label="Roll" value={phonePose.roll} min={-3.14} max={3.14} step={0.01} onChange={(value) => updatePhonePose({ roll: value })} />
            </div>
          </section>

          <section className="tarot-draw-panel tarot-draw-panel--compact" aria-label="3D render stats">
            <div className="tarot-draw-panel__title">
              <Layers3 size={16} />
              <span>3D</span>
            </div>
            <div className="tarot-draw-stat-grid">
              <span>cards<strong>{stats?.cards ?? cards.length}</strong></span>
              <span>textures<strong>{stats?.textures ?? 0}</strong></span>
              <span>tris<strong>{stats?.triangles ?? 0}</strong></span>
              <span>calls<strong>{stats?.calls ?? 0}</strong></span>
            </div>
          </section>
        </div>
      </div>
    </section>
  );
}
