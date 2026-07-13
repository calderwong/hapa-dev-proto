export type ChatProviderId = 'gemini' | 'openai' | 'llama' | 'aimlapi' | 'unknown';

export type ProviderErrorCode =
  | 'missing_api_key'
  | 'auth'
  | 'rate_limited'
  | 'model_unavailable'
  | 'network'
  | 'timeout'
  | 'invalid_request'
  | 'server_error'
  | 'unknown';

export interface NormalizedProviderError {
  schema: 'hapa.provider-error.v1';
  provider: ChatProviderId;
  code: ProviderErrorCode;
  title: string;
  message: string;
  action: string;
  retryable: boolean;
  status?: number;
  model?: string;
}

export interface OperatorProviderErrorView {
  title: string;
  message: string;
  action: string;
  meta: string;
  retryable: boolean;
}

export const PROVIDER_ERROR_PREFIX = 'HAPA_PROVIDER_ERROR:';

const MAX_MESSAGE_LENGTH = 360;
const PROVIDER_ERROR_CODES: ProviderErrorCode[] = [
  'missing_api_key',
  'auth',
  'rate_limited',
  'model_unavailable',
  'network',
  'timeout',
  'invalid_request',
  'server_error',
  'unknown',
];

function normalizeProvider(provider: unknown): ChatProviderId {
  const value = String(provider || '').toLowerCase();
  if (value === 'gemini' || value === 'openai' || value === 'llama' || value === 'aimlapi') return value;
  return 'unknown';
}

function clip(value: string, maxLength = MAX_MESSAGE_LENGTH): string {
  if (value.length <= maxLength) return value;
  return `${value.slice(0, maxLength - 1).trimEnd()}...`;
}

export function sanitizeProviderErrorText(input: unknown): string {
  const raw =
    typeof input === 'string'
      ? input
      : input instanceof Error
        ? input.message
        : JSON.stringify(input ?? '');

  return clip(
    raw
      .replace(PROVIDER_ERROR_PREFIX, '')
      .replace(/Bearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer [redacted]')
      .replace(/\bAIza[0-9A-Za-z_-]{20,}\b/g, '[redacted-api-key]')
      .replace(/\bsk-[A-Za-z0-9_-]{20,}\b/g, '[redacted-api-key]')
      .replace(/([?&]key=)[^&\s"']+/gi, '$1[redacted]')
      .replace(/data:[^;,]+;base64,[A-Za-z0-9+/=]+/gi, 'data:[redacted-base64]')
      .replace(/[A-Za-z0-9+/=]{800,}/g, '[redacted-large-payload]')
      .replace(/\s+/g, ' ')
      .trim(),
  );
}

function extractPrefixedProviderError(input: unknown): NormalizedProviderError | null {
  const message = typeof input === 'string' ? input : input instanceof Error ? input.message : '';
  const index = message.indexOf(PROVIDER_ERROR_PREFIX);
  if (index < 0) return null;

  const jsonText = message.slice(index + PROVIDER_ERROR_PREFIX.length).trim();
  try {
    const parsed = JSON.parse(jsonText);
    if (parsed?.schema !== 'hapa.provider-error.v1') return null;
    return {
      schema: 'hapa.provider-error.v1',
      provider: normalizeProvider(parsed.provider),
      code: PROVIDER_ERROR_CODES.includes(parsed.code) ? parsed.code : classifyProviderErrorCode(parsed.message, parsed.status),
      title: typeof parsed.title === 'string' ? sanitizeProviderErrorText(parsed.title) : 'Provider request failed',
      message: sanitizeProviderErrorText(parsed.message),
      action: typeof parsed.action === 'string' ? sanitizeProviderErrorText(parsed.action) : 'Review provider settings and retry.',
      retryable: Boolean(parsed.retryable),
      status: typeof parsed.status === 'number' ? parsed.status : undefined,
      model: typeof parsed.model === 'string' ? parsed.model : undefined,
    };
  } catch {
    return null;
  }
}

export function classifyProviderErrorCode(input: unknown, status?: number): ProviderErrorCode {
  const text = sanitizeProviderErrorText(input).toLowerCase();

  if (text.includes('api key not found') || text.includes('missing api key') || text.includes('configure it in settings')) {
    return 'missing_api_key';
  }
  if (status === 401 || status === 403 || text.includes('unauthorized') || text.includes('permission denied') || text.includes('invalid api key')) {
    return 'auth';
  }
  if (status === 429 || text.includes('rate limit') || text.includes('quota') || text.includes('too many requests')) {
    return 'rate_limited';
  }
  if (status === 404 || text.includes('model not found') || text.includes('model does not exist') || text.includes('not found for model') || text.includes('model unavailable')) {
    return 'model_unavailable';
  }
  if (text.includes('econnrefused') || text.includes('enotfound') || text.includes('econnreset') || text.includes('fetch failed') || text.includes('network') || text.includes('socket')) {
    return 'network';
  }
  if (text.includes('timeout') || text.includes('etimedout')) {
    return 'timeout';
  }
  if (status === 400 || text.includes('bad request') || text.includes('invalid request') || text.includes('invalid argument')) {
    return 'invalid_request';
  }
  if (typeof status === 'number' && status >= 500) {
    return 'server_error';
  }
  return 'unknown';
}

function providerLabel(provider: ChatProviderId): string {
  if (provider === 'gemini') return 'Gemini';
  if (provider === 'openai') return 'OpenAI';
  if (provider === 'llama') return 'Local Llama';
  if (provider === 'aimlapi') return 'AIMLAPI';
  return 'Provider';
}

function buildErrorCopy(provider: ChatProviderId, code: ProviderErrorCode) {
  const label = providerLabel(provider);
  switch (code) {
    case 'missing_api_key':
      return {
        title: `${label} key missing`,
        message: `${label} is not configured for chat requests.`,
        action: 'Open Settings, add the provider API key, then send again.',
        retryable: false,
      };
    case 'auth':
      return {
        title: `${label} authentication failed`,
        message: `${label} rejected the configured credentials or permissions.`,
        action: 'Check the API key, billing/project permissions, and selected account.',
        retryable: false,
      };
    case 'rate_limited':
      return {
        title: `${label} rate limit hit`,
        message: `${label} is throttling or quota-limiting this request.`,
        action: 'Wait a moment, reduce request size, or switch models/providers.',
        retryable: true,
      };
    case 'model_unavailable':
      return {
        title: 'Model unavailable',
        message: `${label} could not use the selected model.`,
        action: 'Pick another model from the dropdown and retry.',
        retryable: false,
      };
    case 'network':
      return {
        title: `${label} connection failed`,
        message: provider === 'llama' ? 'The local model server is not reachable.' : 'The provider endpoint is not reachable.',
        action: provider === 'llama' ? 'Start the local llama.cpp server or check the local endpoint.' : 'Check network connectivity and retry.',
        retryable: true,
      };
    case 'timeout':
      return {
        title: `${label} request timed out`,
        message: 'The request did not complete in time.',
        action: 'Retry with a smaller prompt or a faster model.',
        retryable: true,
      };
    case 'invalid_request':
      return {
        title: `${label} request rejected`,
        message: 'The provider rejected the request format or content.',
        action: 'Reduce attachments/history, check the selected model, and retry.',
        retryable: false,
      };
    case 'server_error':
      return {
        title: `${label} service error`,
        message: `${label} returned a temporary service error.`,
        action: 'Retry shortly or switch providers.',
        retryable: true,
      };
    default:
      return {
        title: `${label} request failed`,
        message: 'The provider returned an unexpected error.',
        action: 'Review provider settings and retry.',
        retryable: true,
      };
  }
}

export function normalizeProviderErrorForRenderer(
  input: unknown,
  fallback: { provider?: ChatProviderId | string; model?: string } = {},
): NormalizedProviderError {
  const prefixed = extractPrefixedProviderError(input);
  if (prefixed) {
    return {
      ...prefixed,
      provider: prefixed.provider === 'unknown' ? normalizeProvider(fallback.provider) : prefixed.provider,
      model: prefixed.model || fallback.model,
    };
  }

  const provider = normalizeProvider(fallback.provider);
  const status = typeof (input as any)?.status === 'number' ? (input as any).status : undefined;
  const rawMessage = sanitizeProviderErrorText(input);
  const code = classifyProviderErrorCode(rawMessage, status);
  const copy = buildErrorCopy(provider, code);
  return {
    schema: 'hapa.provider-error.v1',
    provider,
    code,
    title: copy.title,
    message: copy.message,
    action: copy.action,
    retryable: copy.retryable,
    status,
    model: fallback.model,
  };
}

export function formatProviderErrorForChat(error: NormalizedProviderError): string {
  const status = typeof error.status === 'number' ? `HTTP ${error.status}` : null;
  const model = error.model ? `Model: ${error.model}` : null;
  const meta = [providerLabel(error.provider), model, status, `Code: ${error.code}`].filter(Boolean).join(' | ');

  return [
    `**${error.title}**`,
    '',
    error.message,
    '',
    `Next: ${error.action}`,
    '',
    `_${meta}_`,
  ].join('\n');
}

export function formatProviderErrorForOperator(error: NormalizedProviderError): OperatorProviderErrorView {
  const status = typeof error.status === 'number' ? `HTTP ${error.status}` : null;
  const model = error.model ? `Model: ${sanitizeProviderErrorText(error.model)}` : null;
  const meta = [providerLabel(error.provider), model, status, `Code: ${error.code}`].filter(Boolean).join(' | ');

  return {
    title: error.title,
    message: error.message,
    action: error.action,
    meta,
    retryable: error.retryable,
  };
}
