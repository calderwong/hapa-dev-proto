import path from 'node:path';
import {
  DEFAULT_OVERCARD_BASE_URL,
  ensureLocalOvercardHost as ensureCanonicalOvercardHost,
  migrateLegacyOvercardDataRoot,
  type LegacyOvercardDataMigrationResult,
  type LocalOvercardHostHandle,
} from '@hapa/overcard/host';

export type { LegacyOvercardDataMigrationResult, LocalOvercardHostHandle };

export interface EnsureLocalOvercardHostOptions {
  rendererOrigin?: string;
  baseUrl?: string;
  dataRoot?: string;
  fetchImpl?: typeof fetch;
}

export interface MigrateDevProtoOvercardDataOptions {
  userDataPath: string;
  dataRoot?: string;
}

export const getConfiguredOvercardHostUrl = (env: NodeJS.ProcessEnv = process.env) =>
  String(
    env.VITE_HAPA_OVERCARD_HOST_URL
      || env.HAPA_OVERCARD_HOST_URL
      || DEFAULT_OVERCARD_BASE_URL,
  ).replace(/\/+$/, '');

const normalizeRendererOrigin = (value?: string) => {
  if (!value) return [];
  if (value === 'null') return [value];
  return [new URL(value).origin];
};

/**
 * Copy the previous Dev-Proto-private host ledger into the universal data root.
 * The canonical package owns conflict detection, receipts, and copy-only safety.
 */
export function migrateDevProtoOvercardData(
  options: MigrateDevProtoOvercardDataOptions,
): Promise<LegacyOvercardDataMigrationResult> {
  return migrateLegacyOvercardDataRoot({
    legacyDataRoot: path.join(options.userDataPath, 'overcard'),
    dataRoot: options.dataRoot,
  });
}

/**
 * Dev Proto supplies only app identity/configuration. Host policy, probing,
 * discovery, persistence, origin registration, and server ownership are shared.
 */
export function ensureLocalOvercardHost(
  options: EnsureLocalOvercardHostOptions = {},
): Promise<LocalOvercardHostHandle> {
  return ensureCanonicalOvercardHost({
    baseUrl: options.baseUrl || getConfiguredOvercardHostUrl(),
    dataRoot: options.dataRoot,
    fetchImpl: options.fetchImpl,
    nodeId: 'hapa-dev-proto-overcard-host',
    allowedOrigins: normalizeRendererOrigin(options.rendererOrigin),
  });
}
