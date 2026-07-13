import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useDragCanvas } from './DragCanvasContext';
import { useHand } from './HandContext';
import {
  LiveCardsContext,
  PHONE_CARD_ID,
  WEBCAM_CARD_ID,
  type LiveCardsContextValue,
  type PhoneBridgeDebugState,
  type PhoneBridgeInfo,
} from './liveCardsContextValue';
import { TarotDrawOverlayLiveCard } from '../components/tarot-draw/TarotDrawOverlayLiveCard';
import {
  DEFAULT_PHONE_CARD_POSE,
  applyPhonePoseToCards,
  clampPhoneCardPose,
  createLiveTarotCard,
  type PhoneCardPose,
  type TarotDrawCard,
  type TarotLiveCardStatus,
} from '../utils/tarotDraw';
import {
  TAROT_DRAW_LIVE_CARD_TYPE,
  makeTarotLiveOverlayData,
  publishTarotLiveCardSnapshot,
} from '../utils/tarotLiveCards';

type PhoneBridgeEvent = {
  seq?: number;
  type?: string;
  payload?: Record<string, unknown>;
};

declare global {
  interface Window {
    webkitAudioContext?: typeof AudioContext;
  }
}

const stopMediaStream = (stream: MediaStream | null) => {
  stream?.getTracks().forEach((track) => track.stop());
};

const makePhoneSessionCode = () => `TD-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;

const bridgeEndpoint = (apiBase: string, path: string) => `${apiBase.replace(/\/+$/, '')}${path}`;

export function LiveCardsProvider({ children }: { children: ReactNode }) {
  const { spawnItem, setOverlayLayout, setSelectedItemId } = useDragCanvas();
  const { addCard: addHandCard } = useHand();
  const [webcamStream, setWebcamStream] = useState<MediaStream | null>(null);
  const [webcamStatus, setWebcamStatus] = useState<TarotLiveCardStatus>('offline');
  const [micEnabled, setMicEnabled] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [phonePose, setPhonePoseState] = useState<PhoneCardPose>(DEFAULT_PHONE_CARD_POSE);
  const [phoneEnabled, setPhoneEnabled] = useState(false);
  const [phoneStatus, setPhoneStatus] = useState<TarotLiveCardStatus>('offline');
  const [phoneBridgeInfo, setPhoneBridgeInfo] = useState<PhoneBridgeInfo | null>(null);
  const [phoneBridgeStatus, setPhoneBridgeStatus] = useState('Phone bridge idle');
  const [phoneBridgeConnected, setPhoneBridgeConnected] = useState(false);
  const [phoneStream, setPhoneStream] = useState<MediaStream | null>(null);
  const [statusMessage, setStatusMessage] = useState('Live cards ready');

  const webcamStreamRef = useRef<MediaStream | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const micCleanupRef = useRef<(() => void) | null>(null);
  const phoneSessionCodeRef = useRef(makePhoneSessionCode());
  const phoneBridgeInfoRef = useRef<PhoneBridgeInfo | null>(null);
  const phoneBridgeSinceRef = useRef(0);
  const phoneBridgePollRef = useRef(0);
  const phonePeerRef = useRef<RTCPeerConnection | null>(null);
  const phoneDataChannelRef = useRef<RTCDataChannel | null>(null);
  const phoneStreamRef = useRef<MediaStream | null>(null);
  const phoneBridgeActiveRef = useRef(false);
  const phonePoseRef = useRef<PhoneCardPose>(DEFAULT_PHONE_CARD_POSE);
  const sceneCardsRef = useRef<TarotDrawCard[]>([]);

  const localPhoneSessionUrl = useMemo(() => {
    if (typeof window === 'undefined') return '';
    const route = `#/phone-card?session=${encodeURIComponent(phoneSessionCodeRef.current)}`;
    return `${window.location.origin}${window.location.pathname}${route}`;
  }, []);

  const phoneSessionUrl = phoneBridgeInfo?.mobileUrl || localPhoneSessionUrl;

  const phoneBridgeDebugState = useMemo<PhoneBridgeDebugState>(() => ({
    enabled: !!phoneBridgeInfo,
    connected: phoneBridgeConnected,
    session: phoneBridgeInfo?.session || phoneSessionCodeRef.current,
    mobileUrl: phoneBridgeInfo?.mobileUrl || '',
    httpsEnabled: !!phoneBridgeInfo?.httpsEnabled,
    secureContextLikely: phoneBridgeInfo?.secureContextLikely !== false,
    status: phoneBridgeStatus,
    remoteStreamActive: !!phoneStream,
  }), [phoneBridgeConnected, phoneBridgeInfo, phoneBridgeStatus, phoneStream]);

  useEffect(() => {
    webcamStreamRef.current = webcamStream;
  }, [webcamStream]);

  useEffect(() => {
    phonePoseRef.current = phonePose;
  }, [phonePose]);

  useEffect(() => {
    phoneBridgeInfoRef.current = phoneBridgeInfo;
  }, [phoneBridgeInfo]);

  useEffect(() => {
    phoneStreamRef.current = phoneStream;
  }, [phoneStream]);

  useEffect(() => {
    const webcamCard = {
      ...createLiveTarotCard('webcam'),
      status: webcamStatus,
    };
    publishTarotLiveCardSnapshot({
      cardId: WEBCAM_CARD_ID,
      kind: 'webcam',
      title: webcamCard.title,
      subtitle: webcamCard.subtitle,
      status: webcamStatus,
      accent: webcamCard.accent,
      secondary: webcamCard.secondary,
      zone: webcamCard.zone,
      stream: webcamStream,
      micLevel,
    });

    const phoneCard = {
      ...createLiveTarotCard('phone'),
      status: phoneStatus,
    };
    publishTarotLiveCardSnapshot({
      cardId: PHONE_CARD_ID,
      kind: 'phone',
      title: phoneCard.title,
      subtitle: phoneCard.subtitle,
      status: phoneStatus,
      accent: phoneCard.accent,
      secondary: phoneCard.secondary,
      zone: phoneCard.zone,
      stream: phoneStream,
      phonePose,
      phoneBridgeStatus,
      phoneConnected: phoneBridgeConnected,
    });
  }, [micLevel, phoneBridgeConnected, phoneBridgeStatus, phonePose, phoneStatus, phoneStream, webcamStatus, webcamStream]);

  const getLiveCardForKind = useCallback((kind: 'webcam' | 'phone') => {
    const card = createLiveTarotCard(kind);
    return {
      ...card,
      status: kind === 'phone' ? phoneStatus : webcamStatus,
    };
  }, [phoneStatus, webcamStatus]);

  const spawnLiveOverlayCard = useCallback((kind: 'webcam' | 'phone') => {
    const card = getLiveCardForKind(kind);
    const shellHeaderRect = document.querySelector('[data-hapa-app-header="true"]')?.getBoundingClientRect();
    const tarotHudRect = document.querySelector('.tarot-draw-hud')?.getBoundingClientRect();
    const topBoundary = Math.max(72, (shellHeaderRect?.bottom || 56) + 22);
    const bottomBoundary = Math.min(tarotHudRect?.top || Number.POSITIVE_INFINITY, window.innerHeight - 156);
    const availableHeight = Math.max(190, bottomBoundary - topBoundary - 18);
    const overlayHeight = Math.round(Math.max(190, Math.min(kind === 'phone' ? 300 : 320, availableHeight)));
    const overlayWidth = Math.round(overlayHeight / 1.38);
    const offset = kind === 'phone' ? 18 : -overlayWidth - 18;
    const tx = Math.max(288, Math.min(window.innerWidth - overlayWidth - 28, window.innerWidth / 2 + offset));
    const ty = Math.max(topBoundary, Math.min(topBoundary + 40, bottomBoundary - overlayHeight - 18));

    spawnItem({
      id: card.id,
      type: TAROT_DRAW_LIVE_CARD_TYPE,
      data: makeTarotLiveOverlayData(card),
      render: TarotDrawOverlayLiveCard,
      initialRect: new DOMRect(0, 0, overlayWidth, overlayHeight),
      startX: tx + overlayWidth / 2,
      startY: ty + overlayHeight / 2,
      tx,
      ty,
      portalColorMode: kind === 'phone' ? 'red' : 'blue',
    });
    setSelectedItemId(card.id);
    setOverlayLayout((prev) => ({ ...prev, hover: true }));
    setStatusMessage(`${card.title} floated into the upper card space`);
  }, [getLiveCardForKind, setOverlayLayout, setSelectedItemId, spawnItem]);

  const addLiveCardToHand = useCallback((kind: 'webcam' | 'phone') => {
    const card = getLiveCardForKind(kind);
    addHandCard({
      cardId: card.id,
      name: card.title,
      mediaKind: kind,
      createdAt: card.createdAt,
      source: 'tarot-draw-live',
      kind,
      title: card.title,
      subtitle: card.subtitle,
      status: card.status,
      accent: card.accent,
      secondary: card.secondary,
      zone: card.zone,
    });
    setStatusMessage(`${card.title} added to the hand`);
  }, [addHandCard, getLiveCardForKind]);

  const startWebcamCard = useCallback(async () => {
    if (webcamStreamRef.current) {
      spawnLiveOverlayCard('webcam');
      return;
    }

    setWebcamStatus('requesting');
    spawnLiveOverlayCard('webcam');

    if (!navigator.mediaDevices?.getUserMedia) {
      setWebcamStatus('blocked');
      setStatusMessage('Webcam API is not available in this runtime');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: 'user',
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: false,
      });
      stopMediaStream(webcamStreamRef.current);
      webcamStreamRef.current = stream;
      setWebcamStream(stream);
      setWebcamStatus('live');
      setStatusMessage('Webcam Card is rendering live camera texture');
    } catch (error) {
      setWebcamStatus('blocked');
      setStatusMessage(error instanceof Error ? error.message : 'Webcam permission was blocked');
    }
  }, [spawnLiveOverlayCard]);

  const stopWebcamCard = useCallback(() => {
    stopMediaStream(webcamStreamRef.current);
    webcamStreamRef.current = null;
    setWebcamStream(null);
    setWebcamStatus('offline');
    setStatusMessage('Webcam stream stopped');
  }, []);

  const summonWebcamCard = useCallback(async () => {
    if (webcamStreamRef.current || webcamStatus === 'live') {
      spawnLiveOverlayCard('webcam');
      return;
    }
    await startWebcamCard();
  }, [spawnLiveOverlayCard, startWebcamCard, webcamStatus]);

  const addMockWebcamCard = useCallback(() => {
    setWebcamStatus('live');
    spawnLiveOverlayCard('webcam');
    setStatusMessage('Demo Webcam Card added without opening a camera');
  }, [spawnLiveOverlayCard]);

  const stopMic = useCallback(() => {
    micCleanupRef.current?.();
    micCleanupRef.current = null;
    stopMediaStream(micStreamRef.current);
    micStreamRef.current = null;
    setMicEnabled(false);
    setMicLevel(0);
    setStatusMessage('Mic waveform stopped');
  }, []);

  const toggleMic = useCallback(async () => {
    if (micEnabled) {
      stopMic();
      return;
    }

    const AudioContextCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextCtor || !navigator.mediaDevices?.getUserMedia) {
      setStatusMessage('Mic analysis is not available in this runtime');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      const context = new AudioContextCtor();
      const source = context.createMediaStreamSource(stream);
      const analyser = context.createAnalyser();
      const bins = new Uint8Array(analyser.frequencyBinCount);
      let raf = 0;
      analyser.fftSize = 256;
      source.connect(analyser);
      const sample = () => {
        analyser.getByteTimeDomainData(bins);
        let sum = 0;
        for (const value of bins) {
          const centered = (value - 128) / 128;
          sum += centered * centered;
        }
        setMicLevel(Math.min(1, Math.sqrt(sum / bins.length) * 4.5));
        raf = window.requestAnimationFrame(sample);
      };
      sample();
      micStreamRef.current = stream;
      micCleanupRef.current = () => {
        window.cancelAnimationFrame(raf);
        source.disconnect();
        analyser.disconnect();
        context.close().catch(() => undefined);
      };
      setMicEnabled(true);
      setWebcamStatus((prev) => (prev === 'offline' ? 'live' : prev));
      spawnLiveOverlayCard('webcam');
      setStatusMessage('Mic waveform is feeding the Webcam Card');
    } catch (error) {
      setStatusMessage(error instanceof Error ? error.message : 'Mic permission was blocked');
    }
  }, [micEnabled, spawnLiveOverlayCard, stopMic]);

  const updatePhonePose = useCallback((patch: Partial<PhoneCardPose>) => {
    setPhonePoseState((prev) => clampPhoneCardPose({ ...prev, ...patch }, prev));
  }, []);

  const addPhoneCard = useCallback(() => {
    setPhoneEnabled(true);
    setPhoneStatus((prev) => (prev === 'offline' ? 'live' : prev));
    spawnLiveOverlayCard('phone');
    setStatusMessage('Phone Card controller is active');
  }, [spawnLiveOverlayCard]);

  const removePhoneCard = useCallback(() => {
    setPhoneEnabled(false);
    if (!phoneBridgeInfoRef.current && !phoneStreamRef.current) {
      setPhoneStatus('offline');
    }
    setStatusMessage('Phone Card removed from local controls');
  }, []);

  const clearPhoneBridgePoll = useCallback(() => {
    if (phoneBridgePollRef.current) {
      window.clearTimeout(phoneBridgePollRef.current);
      phoneBridgePollRef.current = 0;
    }
  }, []);

  const closePhonePeer = useCallback(() => {
    phoneDataChannelRef.current?.close();
    phoneDataChannelRef.current = null;
    phonePeerRef.current?.close();
    phonePeerRef.current = null;
    stopMediaStream(phoneStreamRef.current);
    phoneStreamRef.current = null;
    setPhoneStream(null);
    setPhoneBridgeConnected(false);
  }, []);

  const postPhoneBridgeEvent = useCallback(async (target: 'desktop' | 'mobile', type: string, payload: Record<string, unknown> = {}) => {
    const info = phoneBridgeInfoRef.current;
    if (!info?.apiBase) return null;
    const response = await fetch(bridgeEndpoint(info.apiBase, '/api/phone-bridge/events'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        session: info.session,
        from: 'desktop',
        target,
        type,
        payload,
      }),
    });
    return response.json().catch(() => null);
  }, []);

  const describeRtcPayload = (payload: RTCSessionDescription | RTCIceCandidate | RTCSessionDescriptionInit | RTCIceCandidateInit | null) => (
    (payload && 'toJSON' in payload && typeof payload.toJSON === 'function' ? payload.toJSON() : payload || {}) as unknown as Record<string, unknown>
  );

  const sendPhoneToolState = useCallback((status = '') => {
    const channel = phoneDataChannelRef.current;
    if (channel?.readyState !== 'open') return false;
    try {
      channel.send(JSON.stringify({
        type: 'phone-tool-state',
        tools: {
          laserTagged: phonePoseRef.current.laserTagged,
          tractorActive: phonePoseRef.current.tractorActive,
          status,
        },
        sentAt: Date.now(),
      }));
      return true;
    } catch {
      return false;
    }
  }, []);

  const sendPhoneSceneState = useCallback(() => {
    const channel = phoneDataChannelRef.current;
    if (channel?.readyState !== 'open') return false;
    const cards = sceneCardsRef.current.length
      ? sceneCardsRef.current
      : applyPhonePoseToCards([{ ...createLiveTarotCard('phone'), status: phoneStatus }], phonePoseRef.current);
    const cardSnapshot = cards.slice(0, 16).map((card) => ({
      id: card.id,
      title: card.title,
      kind: card.kind,
      zone: card.zone,
      status: card.status,
      x: card.x,
      y: card.y,
      z: card.z,
    }));
    try {
      channel.send(JSON.stringify({
        type: 'scene-state',
        state: {
          counts: {
            cards: cards.length,
            live: cards.filter((card) => card.status === 'live').length,
          },
          cards: cardSnapshot,
          tools: {
            laserTagged: phonePoseRef.current.laserTagged,
            tractorActive: phonePoseRef.current.tractorActive,
            status: phoneBridgeStatus,
          },
          sentAt: Date.now(),
        },
      }));
      return true;
    } catch {
      return false;
    }
  }, [phoneBridgeStatus, phoneStatus]);

  const handlePhoneDataChannelMessage = useCallback((message: Record<string, unknown>) => {
    if (message.type === 'pose' && message.pose && typeof message.pose === 'object') {
      const pose = message.pose as Partial<PhoneCardPose>;
      updatePhonePose({
        ...pose,
        cameraFacing: message.cameraFacing === 'environment' ? 'environment' : pose.cameraFacing,
      });
      setPhoneBridgeStatus('Phone pose streaming');
      return;
    }

    if (message.type === 'phone-action') {
      const action = String(message.action || '');
      const pose = message.pose && typeof message.pose === 'object' ? message.pose as Partial<PhoneCardPose> : {};
      if (action === 'laser-tag') {
        updatePhonePose({ ...pose, laserTagged: true, cameraFacing: message.cameraFacing === 'environment' ? 'environment' : pose.cameraFacing });
        setPhoneBridgeStatus('Phone laser tag received');
        setStatusMessage('Phone laser tag received');
        sendPhoneToolState('Laser tag received');
        return;
      }
      if (action === 'tractor-toggle') {
        const nextTractor = !phonePoseRef.current.tractorActive;
        updatePhonePose({ ...pose, tractorActive: nextTractor, cameraFacing: message.cameraFacing === 'environment' ? 'environment' : pose.cameraFacing });
        setPhoneBridgeStatus(nextTractor ? 'Phone tractor active' : 'Phone tractor released');
        setStatusMessage(nextTractor ? 'Phone tractor active' : 'Phone tractor released');
        sendPhoneToolState(nextTractor ? 'Tractor active' : 'Tractor released');
      }
    }
  }, [sendPhoneToolState, updatePhonePose]);

  const setupPhoneDataChannel = useCallback((channel: RTCDataChannel) => {
    phoneDataChannelRef.current = channel;
    channel.onopen = () => {
      setPhoneBridgeConnected(true);
      setPhoneBridgeStatus('Phone controls online');
      setStatusMessage('Phone Card controls online');
      sendPhoneSceneState();
      sendPhoneToolState('Phone controls online');
    };
    channel.onclose = () => {
      setPhoneBridgeConnected(false);
      setPhoneBridgeStatus('Phone controls closed');
    };
    channel.onmessage = (event) => {
      try {
        const parsed = JSON.parse(String(event.data || '{}'));
        if (parsed && typeof parsed === 'object') handlePhoneDataChannelMessage(parsed as Record<string, unknown>);
      } catch {
        // Ignore malformed phone telemetry packets.
      }
    };
    if (channel.readyState === 'open') channel.onopen?.(new Event('open'));
  }, [handlePhoneDataChannelMessage, sendPhoneSceneState, sendPhoneToolState]);

  const answerPhoneBridgeOffer = useCallback(async (offer: Record<string, unknown>) => {
    if (typeof RTCPeerConnection === 'undefined') {
      setPhoneBridgeStatus('WebRTC unavailable in this renderer');
      return;
    }

    closePhonePeer();
    setPhoneEnabled(true);
    setPhoneStatus('requesting');
    spawnLiveOverlayCard('phone');
    setPhoneBridgeStatus('Answering phone camera');
    const pc = new RTCPeerConnection({ iceServers: [] });
    phonePeerRef.current = pc;
    const remoteStream = new MediaStream();

    pc.onicecandidate = (event) => {
      if (event.candidate) {
        void postPhoneBridgeEvent('mobile', 'candidate', describeRtcPayload(event.candidate));
      }
    };
    pc.ontrack = (event) => {
      const inboundStream = event.streams?.[0] || remoteStream;
      if (!event.streams?.[0] && event.track && !inboundStream.getTracks().includes(event.track)) {
        inboundStream.addTrack(event.track);
      }
      phoneStreamRef.current = inboundStream;
      setPhoneStream(inboundStream);
      setPhoneEnabled(true);
      setPhoneStatus('live');
      spawnLiveOverlayCard('phone');
      setPhoneBridgeConnected(true);
      setPhoneBridgeStatus('Phone camera stream live');
      setStatusMessage('Phone Card joined from bridge');
    };
    pc.ondatachannel = (event) => setupPhoneDataChannel(event.channel);
    pc.onconnectionstatechange = () => {
      const state = pc.connectionState;
      const connected = state === 'connected';
      setPhoneBridgeConnected(connected);
      if (connected) {
        setPhoneStatus('live');
        setPhoneBridgeStatus('Phone Card live');
        setStatusMessage('Phone Card live');
      } else if (state === 'failed' || state === 'disconnected' || state === 'closed') {
        setPhoneBridgeStatus(`Phone peer ${state}`);
      }
    };

    await pc.setRemoteDescription(new RTCSessionDescription(offer as unknown as RTCSessionDescriptionInit));
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    await postPhoneBridgeEvent('mobile', 'answer', describeRtcPayload(pc.localDescription));
    setPhoneBridgeStatus('Answer sent; pairing');
  }, [closePhonePeer, postPhoneBridgeEvent, setupPhoneDataChannel, spawnLiveOverlayCard]);

  const pollPhoneBridgeEvents = useCallback(async () => {
    const info = phoneBridgeInfoRef.current;
    if (!phoneBridgeActiveRef.current || !info?.apiBase) return;
    try {
      const response = await fetch(bridgeEndpoint(
        info.apiBase,
        `/api/phone-bridge/events?session=${encodeURIComponent(info.session)}&target=desktop&since=${phoneBridgeSinceRef.current}`,
      ));
      const payload = await response.json();
      if (payload?.nextSeq) phoneBridgeSinceRef.current = Math.max(phoneBridgeSinceRef.current, Number(payload.nextSeq) || 0);
      for (const event of (payload?.events || []) as PhoneBridgeEvent[]) {
        if (event.type === 'viewer-ready' || event.type === 'hello') {
          setPhoneBridgeStatus('Phone opened; waiting for camera');
        } else if (event.type === 'offer' && event.payload?.sdp) {
          await answerPhoneBridgeOffer(event.payload);
        } else if (event.type === 'candidate' && event.payload?.candidate && phonePeerRef.current) {
          await phonePeerRef.current.addIceCandidate(new RTCIceCandidate(event.payload as RTCIceCandidateInit)).catch(() => undefined);
        }
      }
    } catch {
      setPhoneBridgeStatus('Phone bridge polling');
    } finally {
      if (phoneBridgeActiveRef.current) {
        phoneBridgePollRef.current = window.setTimeout(pollPhoneBridgeEvents, 430);
      }
    }
  }, [answerPhoneBridgeOffer]);

  const startPhoneBridgePolling = useCallback(() => {
    clearPhoneBridgePoll();
    phoneBridgePollRef.current = window.setTimeout(pollPhoneBridgeEvents, 120);
  }, [clearPhoneBridgePoll, pollPhoneBridgeEvents]);

  const startPhoneBridge = useCallback(async () => {
    if (phoneBridgeInfoRef.current) {
      spawnLiveOverlayCard('phone');
      setPhoneBridgeStatus(phoneBridgeConnected ? 'Phone Card live' : 'Waiting for phone scan');
      return;
    }
    if (typeof RTCPeerConnection === 'undefined') {
      setPhoneBridgeStatus('WebRTC unavailable in this renderer');
      setStatusMessage('Phone bridge blocked: WebRTC unavailable');
      return;
    }
    const api = (window as unknown as { electronAPI?: { phoneBridgeStart?: (params: { session?: string }) => Promise<PhoneBridgeInfo> } }).electronAPI;
    if (!api?.phoneBridgeStart) {
      addPhoneCard();
      setPhoneBridgeStatus('Electron phone bridge is unavailable in browser-only mode');
      setStatusMessage('Phone bridge unavailable; using local Phone Card controls');
      return;
    }

    setPhoneEnabled(true);
    setPhoneStatus('requesting');
    spawnLiveOverlayCard('phone');
    setPhoneBridgeStatus('Creating phone bridge session');
    setStatusMessage('Phone bridge starting');
    try {
      const info = await api.phoneBridgeStart({ session: phoneSessionCodeRef.current });
      phoneBridgeInfoRef.current = info;
      phoneBridgeActiveRef.current = true;
      phoneBridgeSinceRef.current = 0;
      setPhoneBridgeInfo(info);
      setPhoneBridgeConnected(false);
      setPhoneBridgeStatus(info.secureContextLikely ? 'Bridge ready; open the phone URL' : 'Bridge ready; phone may require HTTPS trust');
      setStatusMessage('Phone Card bridge ready');
      startPhoneBridgePolling();
    } catch (error) {
      setPhoneBridgeStatus(error instanceof Error ? error.message : 'Phone bridge failed to start');
      setStatusMessage('Phone bridge failed');
      setPhoneStatus('blocked');
    }
  }, [addPhoneCard, phoneBridgeConnected, spawnLiveOverlayCard, startPhoneBridgePolling]);

  const stopPhoneBridge = useCallback(async () => {
    phoneBridgeActiveRef.current = false;
    clearPhoneBridgePoll();
    closePhonePeer();
    const api = (window as unknown as { electronAPI?: { phoneBridgeStop?: () => Promise<unknown> } }).electronAPI;
    await api?.phoneBridgeStop?.().catch(() => undefined);
    setPhoneBridgeInfo(null);
    phoneBridgeInfoRef.current = null;
    setPhoneBridgeStatus('Phone bridge stopped');
    setPhoneStatus(phoneEnabled ? 'live' : 'offline');
  }, [clearPhoneBridgePoll, closePhonePeer, phoneEnabled]);

  const summonPhoneCard = useCallback(async () => {
    if (phoneEnabled || phoneBridgeInfoRef.current || phoneStreamRef.current) {
      spawnLiveOverlayCard('phone');
      return;
    }
    await startPhoneBridge();
  }, [phoneEnabled, spawnLiveOverlayCard, startPhoneBridge]);

  const copyPhoneSessionUrl = useCallback(async () => {
    if (!phoneSessionUrl) return;
    await navigator.clipboard?.writeText(phoneSessionUrl).catch(() => undefined);
    setStatusMessage('Phone Card URL copied');
  }, [phoneSessionUrl]);

  const setSceneCards = useCallback((cards: TarotDrawCard[]) => {
    sceneCardsRef.current = cards;
  }, []);

  useEffect(() => () => {
    phoneBridgeActiveRef.current = false;
    clearPhoneBridgePoll();
    closePhonePeer();
    stopMediaStream(webcamStreamRef.current);
    stopMediaStream(micStreamRef.current);
    micCleanupRef.current?.();
  }, [clearPhoneBridgePoll, closePhonePeer]);

  const value = useMemo<LiveCardsContextValue>(() => ({
    webcamStream,
    webcamStatus,
    micEnabled,
    micLevel,
    phonePose,
    phoneEnabled,
    phoneStatus,
    phoneBridgeInfo,
    phoneBridgeStatus,
    phoneBridgeConnected,
    phoneStream,
    phoneSessionCode: phoneSessionCodeRef.current,
    phoneSessionUrl,
    phoneBridgeDebugState,
    statusMessage,
    startWebcamCard,
    stopWebcamCard,
    summonWebcamCard,
    addMockWebcamCard,
    toggleMic,
    stopMic,
    addPhoneCard,
    removePhoneCard,
    summonPhoneCard,
    startPhoneBridge,
    stopPhoneBridge,
    copyPhoneSessionUrl,
    updatePhonePose,
    spawnLiveOverlayCard,
    addLiveCardToHand,
    setSceneCards,
  }), [
    addLiveCardToHand,
    addMockWebcamCard,
    addPhoneCard,
    copyPhoneSessionUrl,
    micEnabled,
    micLevel,
    phoneBridgeConnected,
    phoneBridgeDebugState,
    phoneBridgeInfo,
    phoneBridgeStatus,
    phoneEnabled,
    phonePose,
    phoneSessionUrl,
    phoneStatus,
    phoneStream,
    removePhoneCard,
    setSceneCards,
    spawnLiveOverlayCard,
    startPhoneBridge,
    startWebcamCard,
    statusMessage,
    stopMic,
    stopPhoneBridge,
    stopWebcamCard,
    summonPhoneCard,
    summonWebcamCard,
    toggleMic,
    updatePhonePose,
    webcamStatus,
    webcamStream,
  ]);

  return (
    <LiveCardsContext.Provider value={value}>
      {children}
    </LiveCardsContext.Provider>
  );
}
