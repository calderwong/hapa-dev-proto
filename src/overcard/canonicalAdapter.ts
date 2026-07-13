import {
  OvercardAdapterLoadError,
  OvercardSyncAdapter,
  type OvercardReactSnapshot,
  type OvercardRepositoryAdapter,
  type OvercardUiCommand,
  type PendingSyncCommand,
} from '@hapa/overcard/react';

const defaultBaseUrl = import.meta.env?.VITE_HAPA_OVERCARD_HOST_URL || 'http://127.0.0.1:8794';

export const DEVPROTO_OVERCARD_STARTUP_SCHEMA = 'hapa.dev-proto-overcard-startup.v1' as const;

export interface DevProtoOvercardStartupStatus {
  schema: typeof DEVPROTO_OVERCARD_STARTUP_SCHEMA;
  allowed: boolean;
  state: 'starting' | 'ready' | 'migration-target-in-use' | 'migration-failed' | 'host-start-failed';
  reason: string | null;
  baseUrl: string | null;
  migrationStatus?: 'migrated' | 'already-migrated' | 'source-missing' | 'target-in-use';
}

export interface DevProtoOvercardAdapterOptions {
  baseUrl?: string;
  token?: string;
  actor?: string;
  reconnect?: { initialMs?: number; maxMs?: number };
  startupGuard?: DevProtoOvercardStartupStatus;
}

export interface DevProtoOvercardAdapter extends OvercardRepositoryAdapter {
  pendingCommands(): PendingSyncCommand[];
  retryPending(queueId: string, options?: { rebase?: boolean; signal?: AbortSignal }): Promise<unknown>;
  discardPending(queueId: string): boolean;
}

export class DevProtoOvercardStartupBlockedError extends OvercardAdapterLoadError {
  readonly code = 'overcard_startup_blocked';
  readonly startupStatus: DevProtoOvercardStartupStatus;

  constructor(status: DevProtoOvercardStartupStatus) {
    const reason = status.reason || 'Complete the Dev Proto Overcard data migration, then relaunch the app.';
    super(
      `Shared Hand access is blocked before network startup (${status.state}): ${reason}`,
      blockedSnapshot(reason),
    );
    this.name = 'DevProtoOvercardStartupBlockedError';
    this.startupStatus = structuredClone(status);
  }
}

class StartupGuardedOvercardAdapter implements DevProtoOvercardAdapter {
  readonly #delegate: OvercardSyncAdapter;
  readonly #startupGuard: DevProtoOvercardStartupStatus;

  constructor(delegate: OvercardSyncAdapter, startupGuard: DevProtoOvercardStartupStatus) {
    this.#delegate = delegate;
    this.#startupGuard = structuredClone(startupGuard);
  }

  async load(signal?: AbortSignal): Promise<Partial<OvercardReactSnapshot>> {
    this.#assertAllowed();
    return await this.#delegate.load(signal);
  }

  async commit(command: OvercardUiCommand, signal?: AbortSignal): Promise<Partial<OvercardReactSnapshot>> {
    this.#assertAllowed();
    return await this.#delegate.commit(command, signal);
  }

  subscribe(listener: (patch: Partial<OvercardReactSnapshot>) => void, signal?: AbortSignal): () => void {
    if (!this.#isAllowed()) return () => undefined;
    return this.#delegate.subscribe(listener, signal);
  }

  pendingCommands(): PendingSyncCommand[] {
    return this.#delegate.pendingCommands();
  }

  async retryPending(queueId: string, options?: { rebase?: boolean; signal?: AbortSignal }): Promise<unknown> {
    this.#assertAllowed();
    return await this.#delegate.retryPending(queueId, options);
  }

  discardPending(queueId: string): boolean {
    return this.#delegate.discardPending(queueId);
  }

  #isAllowed() {
    return this.#startupGuard.allowed && this.#startupGuard.state === 'ready';
  }

  #assertAllowed(): void {
    if (!this.#isAllowed()) throw new DevProtoOvercardStartupBlockedError(this.#startupGuard);
  }
}

export function createDevProtoOvercardAdapter(
  options: DevProtoOvercardAdapterOptions = {},
): DevProtoOvercardAdapter {
  const startupGuard = options.startupGuard ?? standaloneBrowserStartupStatus(options.baseUrl || defaultBaseUrl);
  const delegate = new OvercardSyncAdapter({
    baseUrl: options.baseUrl || startupGuard.baseUrl || defaultBaseUrl,
    token: options.token,
    actor: options.actor || 'hapa-dev-proto',
    reconnect: options.reconnect,
    queuePolicy: 'reject',
  });
  return new StartupGuardedOvercardAdapter(delegate, startupGuard);
}

export function configureDevProtoOvercardAdapter(
  status: DevProtoOvercardStartupStatus,
  options: { token?: string } = {},
) {
  canonicalOvercardAdapter = createDevProtoOvercardAdapter({
    baseUrl: status.baseUrl || undefined,
    token: options.token,
    startupGuard: status,
  });
  return canonicalOvercardAdapter;
}

export function standaloneBrowserStartupStatus(baseUrl = defaultBaseUrl): DevProtoOvercardStartupStatus {
  return {
    schema: DEVPROTO_OVERCARD_STARTUP_SCHEMA,
    allowed: true,
    state: 'ready',
    reason: null,
    baseUrl,
  };
}

export function blockedBridgeStartupStatus(reason: string): DevProtoOvercardStartupStatus {
  return {
    schema: DEVPROTO_OVERCARD_STARTUP_SCHEMA,
    allowed: false,
    state: 'host-start-failed',
    reason,
    baseUrl: null,
  };
}

export let canonicalOvercardAdapter: DevProtoOvercardAdapter = createDevProtoOvercardAdapter();

function blockedSnapshot(reason: string): Partial<OvercardReactSnapshot> {
  return {
    status: 'offline',
    lastError: reason,
    sync: {
      connection: 'offline',
      pendingCount: 0,
      conflictCount: 0,
      lastEventRevision: 0,
      reconnectAttempt: 0,
      nextRetryAt: null,
    },
  };
}
