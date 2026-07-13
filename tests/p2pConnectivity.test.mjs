import assert from 'node:assert/strict';
import test from 'node:test';

import {
  computeP2PReconnectDelay,
  P2PConnectivitySupervisor,
  resolveP2PConnectivityProfile,
  runP2PShutdownCleanup,
} from '../electron/p2p-connectivity.ts';

test('connectivity profiles distinguish DHT, LAN, custom bootstrap, and explicit peer routes', () => {
  assert.deepEqual(resolveP2PConnectivityProfile({}).profile, 'dht');
  assert.equal(resolveP2PConnectivityProfile({}).ready, true);

  const badLan = resolveP2PConnectivityProfile({ profile: 'lan-only', bootstrap: [], explicitPeers: [] });
  assert.equal(badLan.ready, false);
  assert.equal(badLan.reason, 'lan_only_requires_lan_bootstrap_or_explicit_peer');
  assert.deepEqual(badLan.bootstrap, []);

  const lan = resolveP2PConnectivityProfile({ profile: 'lan-only', bootstrap: ['192.168.1.20:49737'] });
  assert.equal(lan.ready, true);
  assert.deepEqual(lan.bootstrap, ['192.168.1.20:49737']);

  const custom = resolveP2PConnectivityProfile({ bootstrap: ['dht.example:49737'] });
  assert.equal(custom.profile, 'custom-bootstrap');
  assert.equal(custom.ready, true);

  const explicit = resolveP2PConnectivityProfile({ explicitPeers: ['a'.repeat(64), 'not-a-key', 'a'.repeat(64)] });
  assert.equal(explicit.profile, 'explicit-peer');
  assert.deepEqual(explicit.explicitPeers, ['a'.repeat(64)]);
});

test('reconnect delay is exponential, jittered, and bounded', () => {
  const policy = { baseDelayMs: 1_000, maxDelayMs: 8_000, maxAttempts: 5, jitterRatio: 0.2 };
  assert.equal(computeP2PReconnectDelay(1, policy, 0.5), 1_000);
  assert.equal(computeP2PReconnectDelay(2, policy, 0.5), 2_000);
  assert.equal(computeP2PReconnectDelay(6, policy, 0.5), 8_000);
  assert.equal(computeP2PReconnectDelay(1, policy, 0), 800);
  assert.equal(computeP2PReconnectDelay(1, policy, 1), 1_200);
});

test('supervisor reconnects after disconnect and online state cancels pending retries', async () => {
  const timers = [];
  const cleared = [];
  const resolution = resolveP2PConnectivityProfile({ reconnect: { baseDelayMs: 100, maxDelayMs: 1_000, maxAttempts: 3, jitterRatio: 0 } });
  let nowMs = Date.parse('2026-07-09T20:00:00Z');
  let reconnects = 0;
  const supervisor = new P2PConnectivitySupervisor(resolution, {
    now: () => new Date(nowMs),
    random: () => 0.5,
    setTimer: (callback, delay) => {
      const timer = { callback, delay, unref() {} };
      timers.push(timer);
      return timer;
    },
    clearTimer: (timer) => cleared.push(timer),
    onReconnect: async () => {
      reconnects += 1;
      return reconnects >= 2;
    },
  });
  supervisor.start();
  supervisor.setDiscoveryState(1);
  assert.equal(supervisor.snapshot().state, 'discovering');
  supervisor.connectionOpened(1);
  assert.equal(supervisor.snapshot().state, 'online');
  supervisor.connectionClosed(0);
  assert.equal(supervisor.snapshot().state, 'degraded');
  assert.equal(timers[0].delay, 100);

  nowMs += timers[0].delay;
  timers.shift().callback();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(reconnects, 1);
  assert.equal(supervisor.snapshot().state, 'degraded');
  assert.equal(timers[0].delay, 200);

  nowMs += timers[0].delay;
  timers.shift().callback();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(reconnects, 2);
  assert.equal(supervisor.snapshot().state, 'online');

  supervisor.connectionClosed(0);
  assert.equal(timers.length, 1);
  supervisor.connectionOpened(1);
  assert.equal(cleared.length, 1);
  assert.equal(supervisor.snapshot().nextReconnectAt, undefined);
  await supervisor.stop();
  assert.equal(supervisor.snapshot().state, 'stopped');
});

test('supervisor reports misconfiguration and exhausts bounded attempts', async () => {
  const misconfigured = new P2PConnectivitySupervisor(
    resolveP2PConnectivityProfile({ profile: 'lan-only', bootstrap: [] }),
    { onReconnect: async () => false },
  );
  misconfigured.start();
  assert.equal(misconfigured.snapshot().state, 'misconfigured');
  assert.equal(misconfigured.snapshot().ready, false);

  const timers = [];
  const supervisor = new P2PConnectivitySupervisor(
    resolveP2PConnectivityProfile({ reconnect: { baseDelayMs: 100, maxDelayMs: 100, maxAttempts: 2, jitterRatio: 0 } }),
    {
      setTimer: (callback, delay) => {
        const timer = { callback, delay, unref() {} };
        timers.push(timer);
        return timer;
      },
      clearTimer: () => {},
      onReconnect: async () => false,
    },
  );
  supervisor.start();
  supervisor.connectionClosed(0);
  for (let index = 0; index < 2; index += 1) {
    timers.shift().callback();
    await new Promise((resolve) => setImmediate(resolve));
  }
  assert.equal(supervisor.snapshot().state, 'offline');
  assert.equal(supervisor.snapshot().reason, 'reconnect_attempts_exhausted');
});

test('shutdown cleanup deterministically closes every resource and reports individual failures', async () => {
  const calls = [];
  const result = await runP2PShutdownCleanup({
    stopSupervisor: async () => calls.push('supervisor'),
    downloads: [
      ['ok-download', { destroy: () => calls.push('download') }],
      ['bad-download', { destroy: () => { throw new Error('download failed'); } }],
    ],
    presenceChannels: [{ close: () => calls.push('presence') }],
    swarm: { connections: { size: 2 }, destroy: async ({ force }) => calls.push(`swarm:${force}`) },
    cores: [
      ['open-core', { close: async () => calls.push('core') }],
      ['bad-core', { close: async () => { throw new Error('core failed'); } }],
    ],
  });
  assert.equal(result.ok, false);
  assert.equal(result.stoppedDownloads, 1);
  assert.equal(result.closedPresenceChannels, 1);
  assert.equal(result.closedCores, 1);
  assert.equal(result.destroyedConnections, 2);
  assert.deepEqual(calls, ['supervisor', 'download', 'presence', 'swarm:true', 'core']);
  assert.equal(result.errors.some((error) => error.includes('bad-download')), true);
  assert.equal(result.errors.some((error) => error.includes('bad-core')), true);
});
