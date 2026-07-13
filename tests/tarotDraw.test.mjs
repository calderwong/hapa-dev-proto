import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  DEFAULT_PHONE_CARD_POSE,
  PHONE_CARD_LIMITS,
  applyPhonePoseToCards,
  clampPhoneCardPose,
  createDefaultTarotDrawCards,
  createLiveTarotCard,
  drawNextTarotCard,
  removeTarotDrawCard,
  setTarotDrawCardStatus,
  summarizeTarotDraw,
  upsertTarotDrawCard,
} from '../src/utils/tarotDraw.ts';
import {
  TAROT_DRAW_LIVE_CARD_TYPE,
  getTarotLiveCardSnapshot,
  makeTarotLiveOverlayData,
  publishTarotLiveCardSnapshot,
  subscribeToTarotLiveCard,
} from '../src/utils/tarotLiveCards.ts';

const closeTo = (actual, expected, delta = 0.000001) => {
  assert.ok(Math.abs(actual - expected) <= delta, `${actual} should be close to ${expected}`);
};

test('Phone Card pose input is clamped to the 3D table limits', () => {
  const pose = clampPhoneCardPose({
    x: 50,
    y: -4,
    z: 10,
    yaw: Math.PI * 3,
    pitch: 5,
    roll: -Math.PI * 3,
    cameraFacing: 'environment',
    laserTagged: true,
    tractorActive: true,
  });

  assert.equal(pose.x, PHONE_CARD_LIMITS.x[1]);
  assert.equal(pose.y, PHONE_CARD_LIMITS.y[0]);
  assert.equal(pose.z, PHONE_CARD_LIMITS.z[1]);
  closeTo(pose.yaw, -Math.PI);
  assert.equal(pose.pitch, PHONE_CARD_LIMITS.pitch[1]);
  closeTo(pose.roll, -Math.PI);
  assert.equal(pose.cameraFacing, 'environment');
  assert.equal(pose.laserTagged, true);
  assert.equal(pose.tractorActive, true);
});

test('drawing Tarot cards moves the next deck card into the spread', () => {
  const createdAt = new Date('2026-06-28T00:00:00.000Z');
  const initial = createDefaultTarotDrawCards(createdAt);
  const first = drawNextTarotCard(initial);
  const summary = summarizeTarotDraw(first.cards, first.selectedCardId);

  assert.equal(first.selectedCardId, 'tarot-draw-card-1');
  assert.equal(summary.deck, 4);
  assert.equal(summary.spread, 1);
  assert.equal(summary.focus, 0);
  assert.equal(first.cards.find((card) => card.id === first.selectedCardId)?.zone, 'spread');
});

test('live Webcam and Phone cards can be inserted, updated, summarized, and removed', () => {
  let cards = createDefaultTarotDrawCards(new Date('2026-06-28T00:00:00.000Z'));
  const webcam = { ...createLiveTarotCard('webcam'), status: 'requesting' };
  const phone = { ...createLiveTarotCard('phone'), status: 'live' };

  cards = upsertTarotDrawCard(cards, webcam);
  cards = setTarotDrawCardStatus(cards, webcam.id, 'live');
  cards = upsertTarotDrawCard(cards, phone);
  cards = applyPhonePoseToCards(cards, {
    ...DEFAULT_PHONE_CARD_POSE,
    x: 1.2,
    y: 1.6,
    z: 0.8,
    laserTagged: true,
  });

  let summary = summarizeTarotDraw(cards, phone.id);
  assert.equal(summary.total, 7);
  assert.equal(summary.live, 2);
  assert.equal(summary.phoneCardLive, true);
  assert.equal(summary.webcamCardLive, true);
  assert.equal(cards.find((card) => card.id === phone.id)?.x, 1.2);

  cards = removeTarotDrawCard(cards, phone.id);
  summary = summarizeTarotDraw(cards, webcam.id);
  assert.equal(summary.total, 6);
  assert.equal(summary.phoneCardLive, false);
  assert.equal(summary.webcamCardLive, true);
});

test('live Tarot cards publish lightweight overlay data for the global card space', () => {
  const webcam = { ...createLiveTarotCard('webcam', new Date('2026-06-28T00:00:00.000Z')), status: 'live' };
  let updates = 0;
  const unsubscribe = subscribeToTarotLiveCard(webcam.id, () => {
    updates += 1;
  });

  const snapshot = publishTarotLiveCardSnapshot({
    cardId: webcam.id,
    kind: 'webcam',
    title: webcam.title,
    subtitle: webcam.subtitle,
    status: webcam.status,
    accent: webcam.accent,
    secondary: webcam.secondary,
    zone: webcam.zone,
    micLevel: 0.42,
  });

  assert.equal(snapshot?.cardId, webcam.id);
  assert.equal(getTarotLiveCardSnapshot(webcam.id)?.micLevel, 0.42);
  assert.equal(updates, 2);

  unsubscribe();
  publishTarotLiveCardSnapshot({
    cardId: webcam.id,
    kind: 'webcam',
    title: webcam.title,
    subtitle: webcam.subtitle,
    status: 'offline',
    accent: webcam.accent,
    secondary: webcam.secondary,
    zone: webcam.zone,
    micLevel: 0,
  });
  assert.equal(updates, 2);

  const overlayData = makeTarotLiveOverlayData(webcam);
  assert.equal(TAROT_DRAW_LIVE_CARD_TYPE, 'TAROT_DRAW_LIVE_CARD');
  assert.equal(overlayData.source, 'tarot-draw-live');
  assert.equal(overlayData.mediaKind, 'webcam');
  assert.equal(overlayData.cardId, webcam.id);
});
