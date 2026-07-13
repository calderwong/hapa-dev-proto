import type { P2PTransportProfile } from './p2p-v2-protocol.ts';

export type P2PConnectivityState =
  | 'idle'
  | 'starting'
  | 'discovering'
  | 'online'
  | 'degraded'
  | 'offline'
  | 'misconfigured'
  | 'stopping'
  | 'stopped';

export type P2PReconnectPolicy = {
  baseDelayMs: number;
  maxDelayMs: number;
  maxAttempts: number;
  jitterRatio: number;
};

export const DEFAULT_P2P_RECONNECT_POLICY: Readonly<P2PReconnectPolicy> = Object.freeze({
  baseDelayMs: 1_000,
  maxDelayMs: 30_000,
  maxAttempts: 12,
  jitterRatio: 0.2,
});

export type P2PConnectivityConfigInput = {
  profile?: P2PTransportProfile;
  lanOnly?: boolean;
  bootstrap?: string[];
  explicitPeers?: string[];
  maxPeers?: number;
  reconnect?: Partial<P2PReconnectPolicy>;
};

export type P2PConnectivityProfileResolution = {
  profile: P2PTransportProfile;
  ready: boolean;
  reason: string;
  bootstrap: string[] | undefined;
  explicitPeers: string[];
  maxPeers: number;
  reconnect: P2PReconnectPolicy;
};

export type P2PConnectivitySnapshot = {
  state: P2PConnectivityState;
  profile: P2PTransportProfile;
  ready: boolean;
  reason: string;
  startedAt?: string;
  onlineAt?: string;
  lastConnectionAt?: string;
  lastDisconnectAt?: string;
  lastReconnectAt?: string;
  lastError?: string;
  reconnectAttempt: number;
  nextReconnectAt?: string;
  activeConnections: number;
  connecting: number;
  joinedTopics: number;
  explicitPeerCount: number;
  openCores: number;
  activeDownloads: number;
  presenceChannels: number;
};

export type P2PShutdownCleanupResult = {
  ok: boolean;
  stoppedDownloads: number;
  closedPresenceChannels: number;
  closedCores: number;
  destroyedConnections: number;
  errors: string[];
};

type TimerHandle = ReturnType<typeof setTimeout>;

const unique = (values: unknown): string[] => {
  if (!Array.isArray(values)) return [];
  return Array.from(new Set(values.map((value) => String(value || '').trim()).filter(Boolean)));
};

const boundedInt = (value: unknown, fallback: number, min: number, max: number): number => {
  const parsed = typeof value === 'number' ? value : Number.parseInt(String(value || ''), 10);
  return Number.isFinite(parsed) ? Math.min(max, Math.max(min, Math.trunc(parsed))) : fallback;
};

const boundedRatio = (value: unknown, fallback: number): number => {
  const parsed = typeof value === 'number' ? value : Number.parseFloat(String(value || ''));
  return Number.isFinite(parsed) ? Math.min(0.5, Math.max(0, parsed)) : fallback;
};

export function resolveP2PConnectivityProfile(input: P2PConnectivityConfigInput = {}): P2PConnectivityProfileResolution {
  const bootstrap = input.bootstrap === undefined ? undefined : unique(input.bootstrap);
  const explicitPeers = unique(input.explicitPeers).filter((key) => /^[0-9a-f]{64}$/i.test(key));
  let profile = input.profile;
  if (!profile) {
    if (input.lanOnly) profile = 'lan-only';
    else if (explicitPeers.length > 0) profile = 'explicit-peer';
    else if (bootstrap && bootstrap.length > 0) profile = 'custom-bootstrap';
    else profile = 'dht';
  }

  let ready = true;
  let reason = 'profile_ready';
  if (profile === 'lan-only' && (!bootstrap || bootstrap.length === 0) && explicitPeers.length === 0) {
    ready = false;
    reason = 'lan_only_requires_lan_bootstrap_or_explicit_peer';
  } else if (profile === 'custom-bootstrap' && (!bootstrap || bootstrap.length === 0)) {
    ready = false;
    reason = 'custom_bootstrap_requires_endpoints';
  } else if (profile === 'explicit-peer' && explicitPeers.length === 0) {
    ready = false;
    reason = 'explicit_peer_profile_requires_noise_public_keys';
  }

  const reconnect: P2PReconnectPolicy = {
    baseDelayMs: boundedInt(input.reconnect?.baseDelayMs, DEFAULT_P2P_RECONNECT_POLICY.baseDelayMs, 100, 60_000),
    maxDelayMs: boundedInt(input.reconnect?.maxDelayMs, DEFAULT_P2P_RECONNECT_POLICY.maxDelayMs, 500, 5 * 60_000),
    maxAttempts: boundedInt(input.reconnect?.maxAttempts, DEFAULT_P2P_RECONNECT_POLICY.maxAttempts, 1, 100),
    jitterRatio: boundedRatio(input.reconnect?.jitterRatio, DEFAULT_P2P_RECONNECT_POLICY.jitterRatio),
  };
  if (reconnect.maxDelayMs < reconnect.baseDelayMs) reconnect.maxDelayMs = reconnect.baseDelayMs;

  return {
    profile,
    ready,
    reason,
    bootstrap: profile === 'lan-only' && bootstrap === undefined
      ? []
      : profile === 'dht' && bootstrap?.length === 0
        ? undefined
        : bootstrap,
    explicitPeers,
    maxPeers: boundedInt(input.maxPeers, 64, 1, 512),
    reconnect,
  };
}

export function computeP2PReconnectDelay(
  attempt: number,
  policy: P2PReconnectPolicy,
  randomValue = Math.random(),
): number {
  const exponent = Math.max(0, Math.trunc(attempt) - 1);
  const base = Math.min(policy.maxDelayMs, policy.baseDelayMs * (2 ** exponent));
  const centered = Math.min(1, Math.max(0, randomValue)) * 2 - 1;
  const withJitter = base * (1 + centered * policy.jitterRatio);
  return Math.max(100, Math.min(policy.maxDelayMs, Math.round(withJitter)));
}

export async function runP2PShutdownCleanup(resources: {
  stopSupervisor?: () => Promise<void>;
  downloads?: Iterable<[string, { destroy: () => void }]>;
  presenceChannels?: Iterable<{ close: () => void }>;
  swarm?: { connections?: { size: number }; destroy: (options?: { force?: boolean }) => Promise<void> } | null;
  cores?: Iterable<[string, { closed?: boolean; close?: () => Promise<void> }]>;
}): Promise<P2PShutdownCleanupResult> {
  const errors: string[] = [];
  try {
    await resources.stopSupervisor?.();
  } catch (error: unknown) {
    errors.push(`supervisor: ${error instanceof Error ? error.message : String(error)}`);
  }

  let stoppedDownloads = 0;
  for (const [name, download] of resources.downloads || []) {
    try {
      download.destroy();
      stoppedDownloads += 1;
    } catch (error: unknown) {
      errors.push(`download ${name}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  let closedPresenceChannels = 0;
  for (const channel of resources.presenceChannels || []) {
    try {
      channel.close();
      closedPresenceChannels += 1;
    } catch (error: unknown) {
      errors.push(`presence channel: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  const destroyedConnections = resources.swarm?.connections?.size || 0;
  if (resources.swarm) {
    try {
      await resources.swarm.destroy({ force: true });
    } catch (error: unknown) {
      errors.push(`swarm: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  let closedCores = 0;
  for (const [name, core] of resources.cores || []) {
    try {
      if (core.close && !core.closed) await core.close();
      closedCores += 1;
    } catch (error: unknown) {
      errors.push(`core ${name}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  return {
    ok: errors.length === 0,
    stoppedDownloads,
    closedPresenceChannels,
    closedCores,
    destroyedConnections,
    errors,
  };
}

export class P2PConnectivitySupervisor {
  private state: P2PConnectivityState = 'idle';
  private resolution: P2PConnectivityProfileResolution;
  private readonly now: () => Date;
  private readonly random: () => number;
  private readonly setTimer: (callback: () => void, delayMs: number) => TimerHandle;
  private readonly clearTimer: (timer: TimerHandle) => void;
  private readonly onReconnect: () => Promise<boolean>;
  private timer: TimerHandle | null = null;
  private reconnectAttempt = 0;
  private startedAt?: string;
  private onlineAt?: string;
  private lastConnectionAt?: string;
  private lastDisconnectAt?: string;
  private lastReconnectAt?: string;
  private nextReconnectAt?: string;
  private lastError?: string;
  private activeConnections = 0;
  private connecting = 0;

  constructor(
    resolution: P2PConnectivityProfileResolution,
    options: {
      now?: () => Date;
      random?: () => number;
      setTimer?: (callback: () => void, delayMs: number) => TimerHandle;
      clearTimer?: (timer: TimerHandle) => void;
      onReconnect: () => Promise<boolean>;
    },
  ) {
    this.resolution = resolution;
    this.now = options.now || (() => new Date());
    this.random = options.random || Math.random;
    this.setTimer = options.setTimer || ((callback, delayMs) => setTimeout(callback, delayMs));
    this.clearTimer = options.clearTimer || clearTimeout;
    this.onReconnect = options.onReconnect;
  }

  start(): void {
    if (this.state !== 'idle' && this.state !== 'stopped') return;
    this.startedAt = this.now().toISOString();
    this.state = this.resolution.ready ? 'starting' : 'misconfigured';
  }

  setDiscoveryState(connecting: number): void {
    this.connecting = Math.max(0, Math.trunc(connecting || 0));
    if (!this.resolution.ready || this.state === 'stopping' || this.state === 'stopped') return;
    if (this.activeConnections > 0) this.state = 'online';
    else if (this.connecting > 0 || this.state === 'starting') this.state = 'discovering';
  }

  connectionOpened(activeConnections: number): void {
    if (this.state === 'stopping' || this.state === 'stopped') return;
    this.activeConnections = Math.max(1, Math.trunc(activeConnections || 1));
    const at = this.now().toISOString();
    this.lastConnectionAt = at;
    this.onlineAt ||= at;
    this.state = 'online';
    this.reconnectAttempt = 0;
    this.nextReconnectAt = undefined;
    this.lastError = undefined;
    this.cancelTimer();
  }

  connectionClosed(activeConnections: number, reason = 'peer_disconnected'): void {
    this.activeConnections = Math.max(0, Math.trunc(activeConnections || 0));
    this.lastDisconnectAt = this.now().toISOString();
    if (this.activeConnections > 0) {
      this.state = 'online';
      return;
    }
    if (!this.resolution.ready || this.state === 'stopping' || this.state === 'stopped') return;
    this.state = 'degraded';
    this.lastError = reason;
    this.scheduleReconnect();
  }

  recordError(error: unknown): void {
    this.lastError = error instanceof Error ? error.message : String(error);
    if (this.activeConnections === 0 && this.resolution.ready && this.state !== 'stopping' && this.state !== 'stopped') {
      this.state = 'degraded';
      this.scheduleReconnect();
    }
  }

  updateResolution(resolution: P2PConnectivityProfileResolution): void {
    this.resolution = resolution;
    this.reconnectAttempt = 0;
    this.cancelTimer();
    this.state = resolution.ready ? (this.activeConnections > 0 ? 'online' : 'discovering') : 'misconfigured';
  }

  async stop(): Promise<void> {
    if (this.state === 'stopped') return;
    this.state = 'stopping';
    this.cancelTimer();
    this.activeConnections = 0;
    this.connecting = 0;
    this.state = 'stopped';
  }

  snapshot(resources: {
    activeConnections?: number;
    connecting?: number;
    joinedTopics?: number;
    openCores?: number;
    activeDownloads?: number;
    presenceChannels?: number;
  } = {}): P2PConnectivitySnapshot {
    return {
      state: this.state,
      profile: this.resolution.profile,
      ready: this.resolution.ready,
      reason: this.state === 'misconfigured' ? this.resolution.reason : this.lastError || this.resolution.reason,
      startedAt: this.startedAt,
      onlineAt: this.onlineAt,
      lastConnectionAt: this.lastConnectionAt,
      lastDisconnectAt: this.lastDisconnectAt,
      lastReconnectAt: this.lastReconnectAt,
      lastError: this.lastError,
      reconnectAttempt: this.reconnectAttempt,
      nextReconnectAt: this.nextReconnectAt,
      activeConnections: resources.activeConnections ?? this.activeConnections,
      connecting: resources.connecting ?? this.connecting,
      joinedTopics: resources.joinedTopics ?? 0,
      explicitPeerCount: this.resolution.explicitPeers.length,
      openCores: resources.openCores ?? 0,
      activeDownloads: resources.activeDownloads ?? 0,
      presenceChannels: resources.presenceChannels ?? 0,
    };
  }

  private scheduleReconnect(): void {
    if (this.timer || !this.resolution.ready || this.state === 'stopping' || this.state === 'stopped') return;
    if (this.reconnectAttempt >= this.resolution.reconnect.maxAttempts) {
      this.state = 'offline';
      this.lastError = 'reconnect_attempts_exhausted';
      return;
    }
    const nextAttempt = this.reconnectAttempt + 1;
    const delay = computeP2PReconnectDelay(nextAttempt, this.resolution.reconnect, this.random());
    this.nextReconnectAt = new Date(this.now().getTime() + delay).toISOString();
    this.timer = this.setTimer(() => {
      this.timer = null;
      void this.runReconnect(nextAttempt);
    }, delay);
    const timer = this.timer as TimerHandle & { unref?: () => void };
    timer.unref?.();
  }

  private async runReconnect(attempt: number): Promise<void> {
    if (this.state === 'stopping' || this.state === 'stopped') return;
    this.reconnectAttempt = attempt;
    this.lastReconnectAt = this.now().toISOString();
    this.nextReconnectAt = undefined;
    this.state = 'discovering';
    try {
      const connected = await this.onReconnect();
      if (connected) {
        this.connectionOpened(Math.max(1, this.activeConnections));
        return;
      }
      this.state = 'degraded';
      this.lastError = 'reconnect_no_peer';
    } catch (error: unknown) {
      this.state = 'degraded';
      this.lastError = error instanceof Error ? error.message : String(error);
    }
    this.scheduleReconnect();
  }

  private cancelTimer(): void {
    if (!this.timer) return;
    this.clearTimer(this.timer);
    this.timer = null;
    this.nextReconnectAt = undefined;
  }
}
