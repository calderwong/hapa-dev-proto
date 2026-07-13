import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import {
  getTarotLiveCardSnapshot,
  subscribeToTarotLiveCard,
  type TarotLiveCardSnapshot,
  type TarotLiveOverlayCardData,
} from '../../utils/tarotLiveCards';

interface TarotDrawOverlayLiveCardProps {
  data: TarotLiveOverlayCardData;
}

export function TarotDrawOverlayLiveCard({ data }: TarotDrawOverlayLiveCardProps) {
  const cardId = data.cardId || data.id;
  const [snapshot, setSnapshot] = useState<TarotLiveCardSnapshot | null>(() => getTarotLiveCardSnapshot(cardId));
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => subscribeToTarotLiveCard(cardId, setSnapshot), [cardId]);

  const card = snapshot || data;
  const isHand = data.variant === 'hand';
  const hasStream = !!snapshot?.stream;
  const kind = card.kind === 'phone' ? 'phone' : 'webcam';
  const accent = card.accent || (kind === 'phone' ? '#45f2c8' : '#00f3ff');
  const secondary = card.secondary || (kind === 'phone' ? '#ff6df2' : '#f6c96d');
  const status = card.status || 'offline';
  const title = card.title || (kind === 'phone' ? 'Phone Card' : 'Webcam Card');
  const subtitle = card.subtitle || (kind === 'phone' ? 'Mobile pose surface' : 'Local camera surface');
  const pose = snapshot?.phonePose;

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return undefined;
    if (snapshot?.stream) {
      video.srcObject = snapshot.stream;
      video.play().catch(() => undefined);
    } else {
      video.pause();
      video.srcObject = null;
      video.removeAttribute('src');
      video.load();
    }
    return () => {
      video.pause();
      video.srcObject = null;
    };
  }, [snapshot?.stream]);

  const meterWidth = useMemo(() => {
    const level = Math.max(0, Math.min(1, Number(snapshot?.micLevel || 0)));
    return `${Math.round(level * 100)}%`;
  }, [snapshot?.micLevel]);

  return (
    <div
      className={`tarot-live-overlay-card ${isHand ? 'tarot-live-overlay-card--hand' : ''}`}
      style={{
        '--tarot-live-accent': accent,
        '--tarot-live-secondary': secondary,
      } as CSSProperties}
      data-tarot-live-card={kind}
      data-tarot-live-card-id={cardId}
      data-tarot-live-status={status}
    >
      <div className="tarot-live-overlay-card__media">
        {hasStream ? (
          <video
            ref={videoRef}
            muted
            playsInline
            autoPlay
            className="tarot-live-overlay-card__video"
            aria-label={`${title} live video`}
          />
        ) : (
          <div className="tarot-live-overlay-card__fallback">
            <span>{kind === 'phone' ? 'PHONE' : 'WEBCAM'}</span>
            <small>{status.toUpperCase()}</small>
          </div>
        )}
        <div className="tarot-live-overlay-card__grade" aria-hidden="true" />
        <div className="tarot-live-overlay-card__scan" />
      </div>

      <div className="tarot-live-overlay-card__chrome">
        <div className="tarot-live-overlay-card__kicker">
          <span>{kind.toUpperCase()}</span>
          <strong>{status.toUpperCase()}</strong>
        </div>
        <div className="tarot-live-overlay-card__title">{title}</div>
        {!isHand ? <div className="tarot-live-overlay-card__subtitle">{subtitle}</div> : null}
        {kind === 'webcam' ? (
          <div className="tarot-live-overlay-card__meter" aria-label="Webcam mic meter">
            <span style={{ width: meterWidth }} />
          </div>
        ) : null}
        {kind === 'phone' && pose && !isHand ? (
          <div className="tarot-live-overlay-card__pose">
            <span>x {pose.x.toFixed(2)}</span>
            <span>y {pose.y.toFixed(2)}</span>
            <span>z {pose.z.toFixed(2)}</span>
          </div>
        ) : null}
        {!isHand && snapshot?.phoneBridgeStatus ? (
          <div className="tarot-live-overlay-card__bridge">{snapshot.phoneBridgeStatus}</div>
        ) : null}
      </div>
    </div>
  );
}

export default TarotDrawOverlayLiveCard;
