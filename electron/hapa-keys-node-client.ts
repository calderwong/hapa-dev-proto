import * as fs from 'fs';

const envTruthy = (value: unknown): boolean => {
  if (typeof value !== 'string') return false;
  const v = value.trim().toLowerCase();
  return v === '1' || v === 'true' || v === 'yes' || v === 'on';
};

const normalizeToken = (value: unknown): string | undefined => {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  return trimmed.toLowerCase().startsWith('bearer ')
    ? trimmed.slice('bearer '.length).trim()
    : trimmed;
};

const readTextFile = (filePath: string): string | undefined => {
  try {
    const text = fs.readFileSync(filePath, 'utf-8').trim();
    return text || undefined;
  } catch {
    return undefined;
  }
};

export const isKeysNodeEnabled = (): boolean => {
  return envTruthy(process.env.HAPA_USE_KEY_VAULT) || envTruthy(process.env.HAPA_USE_KEYS_NODE);
};

export const getKeysNodeBaseUrl = (): string => {
  const explicit = typeof process.env.HAPA_KEYS_NODE_BASE_URL === 'string'
    ? process.env.HAPA_KEYS_NODE_BASE_URL.trim()
    : '';
  if (explicit) return explicit.replace(/\/+$/, '');

  const host = typeof process.env.HAPA_KEYS_NODE_HOST === 'string'
    ? process.env.HAPA_KEYS_NODE_HOST.trim() || '127.0.0.1'
    : '127.0.0.1';
  const portRaw = typeof process.env.HAPA_KEYS_NODE_PORT === 'string'
    ? process.env.HAPA_KEYS_NODE_PORT.trim()
    : '8733';
  const port = Number.parseInt(portRaw, 10);
  const safePort = Number.isFinite(port) && port > 0 ? port : 8733;

  return `http://${host}:${safePort}`;
};

export const getKeysNodeToken = (): string => {
  const direct = normalizeToken(process.env.HAPA_KEYS_NODE_TOKEN);
  if (direct) return direct;

  const filePath = typeof process.env.HAPA_KEYS_NODE_TOKEN_FILE === 'string'
    ? process.env.HAPA_KEYS_NODE_TOKEN_FILE.trim()
    : '';
  if (filePath) {
    const fromFile = normalizeToken(readTextFile(filePath));
    if (fromFile) return fromFile;
  }

  throw new Error(
    'Hapa Keys Node token not configured. Set HAPA_KEYS_NODE_TOKEN (or HAPA_KEYS_NODE_TOKEN_FILE).',
  );
};

const joinUrl = (base: string, pathname: string): string => {
  const baseTrimmed = base.replace(/\/+$/, '');
  const pathTrimmed = pathname.startsWith('/') ? pathname : `/${pathname}`;
  return `${baseTrimmed}${pathTrimmed}`;
};

const requestJson = async <T>(pathname: string, body: unknown): Promise<T> => {
  const baseUrl = getKeysNodeBaseUrl();
  const token = getKeysNodeToken();
  const url = joinUrl(baseUrl, pathname);

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify(body ?? {}),
  });

  if (!res.ok) {
    let detail: unknown;
    try {
      const text = await res.text();
      try {
        detail = JSON.parse(text);
      } catch {
        detail = text;
      }
    } catch {
      detail = undefined;
    }

    const suffix =
      typeof detail === 'string'
        ? detail.slice(0, 500)
        : detail
          ? JSON.stringify(detail).slice(0, 500)
          : '';

    throw new Error(
      `Hapa Keys Node request failed (${res.status}${res.statusText ? ` ${res.statusText}` : ''})${suffix ? `: ${suffix}` : ''}`,
    );
  }

  return (await res.json()) as T;
};

export type KeysNodeTextResponse = {
  text: string;
  raw: unknown;
};

export const keysNodeGeminiGenerateContent = async (params: {
  model: string;
  contents: unknown;
  config?: Record<string, unknown>;
}): Promise<KeysNodeTextResponse> => {
  return requestJson<KeysNodeTextResponse>('/v1/gemini/generateContent', params);
};

export const keysNodeOpenAIChatCompletions = async (params: {
  model: string;
  messages: unknown;
  stream?: boolean;
  [key: string]: unknown;
}): Promise<KeysNodeTextResponse> => {
  const payload = { ...params, stream: false };
  return requestJson<KeysNodeTextResponse>('/v1/openai/chat/completions', payload);
};
