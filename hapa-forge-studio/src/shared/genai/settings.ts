export type ModelSettings = {
  textModel: string;
  imageModel: string;
  videoModel: string;
};

export const DEFAULT_MODELS: ModelSettings = {
  textModel: 'gemini-3-flash-preview',
  imageModel: 'gemini-2.5-flash-image',
  videoModel: 'veo-3.1-fast-generate-preview',
};

const STORAGE_KEY_CREDENTIAL = 'hapa_forge_genai_credential_v1';
const LEGACY_STORAGE_KEY_CREDENTIAL = ['hapa', 'forge', 'api', 'key', 'v1'].join('_');
const STORAGE_KEY_MODELS = 'hapa_forge_models_v1';

export const getApiKey = (): string | undefined => {
  const fromLocal = localStorage.getItem(STORAGE_KEY_CREDENTIAL);
  if (fromLocal && fromLocal.trim().length > 0) return fromLocal.trim();

  const legacyLocal = localStorage.getItem(LEGACY_STORAGE_KEY_CREDENTIAL);
  if (legacyLocal && legacyLocal.trim().length > 0) {
    const cleaned = legacyLocal.trim();
    localStorage.setItem(STORAGE_KEY_CREDENTIAL, cleaned);
    localStorage.removeItem(LEGACY_STORAGE_KEY_CREDENTIAL);
    return cleaned;
  }

  // Vite define compatibility (legacy mini-app behaviour)
  const envKey = (process.env.API_KEY || process.env.GEMINI_API_KEY) as
    | string
    | undefined;
  if (envKey && envKey.trim().length > 0) return envKey.trim();

  return undefined;
};

export const setApiKey = (key: string) => {
  const cleaned = key.trim();
  if (!cleaned) {
    localStorage.removeItem(STORAGE_KEY_CREDENTIAL);
    localStorage.removeItem(LEGACY_STORAGE_KEY_CREDENTIAL);
    return;
  }
  localStorage.setItem(STORAGE_KEY_CREDENTIAL, cleaned);
  localStorage.removeItem(LEGACY_STORAGE_KEY_CREDENTIAL);
};

export const getModelSettings = (): ModelSettings => {
  const raw = localStorage.getItem(STORAGE_KEY_MODELS);
  if (!raw) return DEFAULT_MODELS;
  try {
    const parsed = JSON.parse(raw) as Partial<ModelSettings>;
    return {
      textModel: parsed.textModel || DEFAULT_MODELS.textModel,
      imageModel: parsed.imageModel || DEFAULT_MODELS.imageModel,
      videoModel: parsed.videoModel || DEFAULT_MODELS.videoModel,
    };
  } catch {
    return DEFAULT_MODELS;
  }
};

export const setModelSettings = (settings: ModelSettings) => {
  localStorage.setItem(STORAGE_KEY_MODELS, JSON.stringify(settings));
};

export const clearModelSettings = () => {
  localStorage.removeItem(STORAGE_KEY_MODELS);
};
