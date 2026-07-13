import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  createPhoneBridgeEventStore,
  safePhoneBridgeEventType,
  safePhoneBridgeSessionId,
  safePhoneBridgeTarget,
  startHapaPhoneBridge,
} from '../electron/phone-bridge.ts';

test('Phone Bridge store sanitizes sessions and routes targeted events', () => {
  assert.equal(safePhoneBridgeSessionId(' tarot phone!*_01 '), 'tarotphone_01');
  assert.equal(safePhoneBridgeTarget('desktop'), 'desktop');
  assert.equal(safePhoneBridgeTarget('bad'), '');
  assert.equal(safePhoneBridgeEventType('offer<script>'), 'offerscript');

  const store = createPhoneBridgeEventStore();
  const posted = store.postEvent({
    session: 'session-1',
    from: 'mobile',
    target: 'desktop',
    type: 'offer',
    payload: { sdp: 'fake-sdp', type: 'offer' },
  });
  assert.equal(posted.ok, true);

  const desktop = store.readEvents('session-1', 'desktop', 0);
  const mobile = store.readEvents('session-1', 'mobile', 0);
  assert.equal(desktop.ok, true);
  assert.equal(desktop.events.length, 1);
  assert.equal(desktop.events[0].type, 'offer');
  assert.equal(mobile.events.length, 0);
});

test('Phone Bridge HTTP server exposes info, mobile page, and event polling', async () => {
  const bridge = await startHapaPhoneBridge({
    host: '127.0.0.1',
    port: 0,
    publicHost: '127.0.0.1',
    enableHttps: false,
  });

  try {
    const infoResponse = await fetch(`${bridge.baseUrl}/api/phone-bridge/info?session=test-session`);
    const info = await infoResponse.json();
    assert.equal(info.ok, true);
    assert.equal(info.session, 'test-session');
    assert.match(info.mobileUrl, /\/phone-card\?session=test-session$/);
    assert.equal(info.httpsEnabled, false);

    const pageResponse = await fetch(`${bridge.baseUrl}/phone-card?session=test-session`);
    const page = await pageResponse.text();
    assert.match(page, /data-phone-card-mobile="true"/);
    assert.match(page, /RTCPeerConnection/);

    const postResponse = await fetch(`${bridge.baseUrl}/api/phone-bridge/events`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        session: 'test-session',
        from: 'mobile',
        target: 'desktop',
        type: 'offer',
        payload: { type: 'offer', sdp: 'fake' },
      }),
    });
    const post = await postResponse.json();
    assert.equal(post.ok, true);

    const eventsResponse = await fetch(`${bridge.baseUrl}/api/phone-bridge/events?session=test-session&target=desktop&since=0`);
    const events = await eventsResponse.json();
    assert.equal(events.ok, true);
    assert.equal(events.events.length, 1);
    assert.equal(events.events[0].type, 'offer');
  } finally {
    await bridge.close();
  }
});
