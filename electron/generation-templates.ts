import Store from 'electron-store';

export type GenerationMediaType = 'image' | 'video';
export type GenerationWorkflow = 'cms' | 'healing' | 'hell-week' | 'wormhole' | 'forge';

export interface GenerationTemplate {
  id: string;
  name: string;
  mediaType: GenerationMediaType;
  capability: string;
  node: string;
  model: string;
  promptTemplate: string;
  origin?: 'built-in' | 'custom';
  workflow?: GenerationWorkflow | 'shared';
  promptStage?: 'prompt-authoring' | 'media-generation' | 'motion-generation';
  source?: string;
  description?: string;
}

export interface GenerationTemplateSettings {
  catalogVersion?: number;
  templates: GenerationTemplate[];
  defaults: Record<GenerationWorkflow, Partial<Record<GenerationMediaType, string>>>;
}

const STORE_KEY = 'generationTemplateSettings';
const store = new Store() as unknown as {
  get: (key: string, fallback?: unknown) => unknown;
  set: (key: string, value: unknown) => void;
};

const LOCAL_LINEAR_IMAGE_PROMPT = `A symbolic representation of "{{cardName}}"{{tagsClause}}{{seriesNote}}, set inside a clean cybernetic archival data grid with faint digital light networks, styled as modern editorial concept art with vector graphic design elements, soft dark-mode gradient backdrop, and glowing amber accent lines, clean flat-style illustration, centered isometric view, high-contrast silhouette, sharp focus`;

const CMS_IMAGE_PROMPT = `You are an expert at crafting image generation prompts for Flux 2 Klein. Given context about a data card/document, create a clear, evocative prompt.

Rules:
1. Output ONLY the image prompt, no explanations or preamble.
2. Structure the prompt linearly: [Subject] -> [Environment] -> [Style] -> [Technical Details].
3. Keep the prompt concise, strictly under 100 words.
4. Avoid vague quality buzzwords (e.g., do NOT use "highly detailed", "photorealistic", "hyperrealistic", "4k", "beautiful").
5. Focus on concrete, specific visual nouns and descriptions.
6. Use natural language emphasis (e.g., "prominently featuring [subject]", "with particular attention to [detail]") instead of weighting syntax.
7. If the content is abstract or technical, represent it metaphorically or symbolically as a premium sci-fi/technological worldbuilding artifact.
8. If the card contains text, place it in double quotes (e.g. text "DATA").
9. If an image is provided, USE IT as the primary visual reference for the character/object.

Document/Card Context:
{{context}}

Create a structured Flux 2 Klein prompt representing this content:`;

const CMS_SERIES_PROMPT = `You are crafting image #{{imageNumber}} in a visual series representing this content.

PREVIOUS IMAGE was created with this prompt:
"{{previousPrompt}}"

Now create a NEW, DIFFERENT prompt for image #{{imageNumber}} that:
1. Continues the visual narrative/theme established in the series
2. Explores a DIFFERENT aspect, angle, or perspective of the content
3. Maintains stylistic consistency with the previous image(s)
4. Adds new visual elements while honoring the series aesthetic
5. Output ONLY the new image prompt, no explanations

Document/Card Context (for reference):
{{context}}

Create prompt for image #{{imageNumber}} in the series:`;

const LOOP_VIDEO_PROMPT = `Create a seamless 4-second looping animation for {{cardName}}. The provided image is both the required first frame and last frame, so the motion must return to the exact starting composition. Use subtle cinematic camera drift, breathing interface light, soft particles, and gentle parallax. Keep the main subject stable and readable; avoid cuts, scene changes, fast motion, text distortion, and end-frame drift. Source image prompt: {{previousPrompt}}`;

const HELL_WEEK_MEDIA_AUTHORING_PROMPT = `You are "Thor" 🐈, the Truth-Seeker and Forge Master.
Your task is to extract a sovereign "Card" from the PRIMARY TEXT CHUNK below.

PRIMARY TEXT CHUNK (index {{chunkIndex}}/{{chunkCount}}):
{{context}}

LEO CONTEXT (secondary):
{{leoContext}}

PRIOR CARDS (avoid repeating their lore/skills; must be meaningfully distinct):
{{priorCards}}

INSTRUCTIONS:
1. The card MUST be specific to the PRIMARY TEXT CHUNK. Do not generalize across the whole artifact.
2. If the chunk is thin, focus on a small but real detail rather than repeating earlier cards.
3. Lore and skills must not be reused from prior cards.
4. Design a visual prompt for this card ("base_image"). This prompt will run on a Flux 2 Klein model: it must follow a linear structure ([Subject] -> [Environment] -> [Style] -> [Technical]), be strictly under 100 words, use concrete specific visual descriptors, avoid vague quality buzzwords (like "highly detailed" or "4k"), and place exact text in double quotes.
5. Design a video loop prompt ("video_loop") for a seamless, cyclic animation where the generated card image can be used as both the first frame and last frame. Favor subtle repeating motion and avoid cuts, scene changes, fast camera moves, text distortion, or anything that would prevent a clean loop.

OUTPUT JSON SCHEMA:
{
  "chunk_id": "{{chunkId}}",
  "truth_analysis": {"facts": ["string"], "desires": ["string"]},
  "card_data": {
    "name": "Card Title",
    "lore": "Flavor text...",
    "skills": [{"name": "string", "description": "string", "type": "Passive/Active"}],
    "stats": {"level": 1, "type": "Concept/Entity/Rule"}
  },
  "media_prompts": {
    "base_image": "Visual prompt under 100 words following linear hierarchy (Subject -> Environment -> Style -> Technical) without quality buzzwords",
    "video_loop": "Motion description for video loop"
  }
}`;

const WORMHOLE_SPRITE_PROMPT = `REQUIREMENT: Create a pixel-art sprite sheet animation arranged in a grid layout (e.g. 4x4 or 3x3).

CRITICAL RULES:
- SOLID BACKGROUND ONLY: Use a plain, solid color background (white or single flat color). NO grid lines, NO guidelines, NO patterns.
- NO TEXT: Do not include any text, labels, titles, frame numbers, or annotations anywhere on the image.
- EVENLY SPACED FRAMES: All animation frames must be perfectly aligned in a uniform grid with equal spacing between each frame.
- CONSISTENT SIZE: Each frame must be the exact same dimensions.
- CONSISTENT STYLE: Maintain the same art style, colors, and proportions across all frames.

The sprites should show the character in fluid motion (e.g. walking cycle, attack sequence, idle animation).

USER REQUEST: {{context}}`;

const FORGE_MOTION_PORTRAIT_PROMPT = `A cinematic, mystical portrait of {{cardName}}, {{tags}}. {{context}}. 8k resolution, highly detailed, rpg character art style.`;

export const DEFAULT_GENERATION_TEMPLATE_SETTINGS: GenerationTemplateSettings = {
  catalogVersion: 2,
  templates: [
    {
      id: 'image-hapa-media-flux',
      name: 'Hapa Media · Flux 2 Klein',
      mediaType: 'image',
      capability: 'image-generation',
      node: 'hapa-media',
      model: 'flux2-klein-9b',
      promptTemplate: LOCAL_LINEAR_IMAGE_PROMPT,
      origin: 'built-in', workflow: 'shared', promptStage: 'media-generation',
      source: 'electron/main.ts · craftLocalImagePromptInternal',
      description: 'Direct prompt currently used by local Hapa Media image generation for CMS and healing cards.',
    },
    {
      id: 'image-hapa-ltx-ernie',
      name: 'Hapa LTX · ERNIE Image Turbo',
      mediaType: 'image',
      capability: 'image-generation',
      node: 'hapa-ltx',
      model: 'baidu/ERNIE-Image-Turbo',
      promptTemplate: LOCAL_LINEAR_IMAGE_PROMPT,
      origin: 'built-in', workflow: 'shared', promptStage: 'media-generation',
      source: 'electron/main.ts · craftLocalImagePromptInternal',
      description: 'Direct local prompt currently sent to the Hapa LTX ERNIE image node.',
    },
    {
      id: 'image-openai-gpt',
      name: 'OpenAI · GPT Image',
      mediaType: 'image',
      capability: 'image-generation',
      node: 'openai-image',
      model: 'gpt-image-2',
      promptTemplate: LOCAL_LINEAR_IMAGE_PROMPT,
      origin: 'built-in', workflow: 'shared', promptStage: 'media-generation',
      source: 'electron/main.ts · craftLocalImagePromptInternal',
      description: 'Direct prompt currently sent to OpenAI Images when that provider is selected.',
    },
    {
      id: 'image-gemini',
      name: 'Gemini · Image Generation',
      mediaType: 'image',
      capability: 'image-generation',
      node: 'gemini',
      model: 'gemini-2.0-flash-preview-image-generation',
      promptTemplate: CMS_IMAGE_PROMPT,
      origin: 'built-in', workflow: 'cms', promptStage: 'prompt-authoring',
      source: 'electron/main.ts · craftImagePromptInternal',
      description: 'The existing CMS prompt-authoring request used to turn card context into a Flux 2 Klein image prompt.',
    },
    {
      id: 'image-local-vision-linear',
      name: 'Local Vision · Existing Linear Card Prompt',
      mediaType: 'image', capability: 'image-generation', node: 'local-vision', model: 'active local model',
      promptTemplate: LOCAL_LINEAR_IMAGE_PROMPT,
      origin: 'built-in', workflow: 'shared', promptStage: 'media-generation',
      source: 'electron/main.ts · craftLocalImagePromptInternal',
      description: 'Existing direct prompt used for the Local Vision generation route.',
    },
    {
      id: 'cms-image-series-continuation',
      name: 'CMS · Existing Image Series Continuation',
      mediaType: 'image', capability: 'prompt-authoring', node: 'cloud-auto', model: 'fast-llm',
      promptTemplate: CMS_SERIES_PROMPT,
      origin: 'built-in', workflow: 'cms', promptStage: 'prompt-authoring',
      source: 'electron/main.ts · craftImagePromptInternal',
      description: 'Existing request used for image #2 and later so a series stays consistent while changing perspective.',
    },
    {
      id: 'hell-week-thor-media-authoring',
      name: 'Hell Week · Existing Thor Media Prompt Authoring',
      mediaType: 'image', capability: 'prompt-authoring', node: 'cloud-auto', model: 'fast-llm / smart-llm',
      promptTemplate: HELL_WEEK_MEDIA_AUTHORING_PROMPT,
      origin: 'built-in', workflow: 'hell-week', promptStage: 'prompt-authoring',
      source: 'electron/pipeline.ts · Thor basePrompt',
      description: 'The existing Thor instructions that create each card’s base_image and video_loop fields before media generation.',
    },
    {
      id: 'wormhole-sprite-sheet',
      name: 'Wormhole · Existing Sprite Sheet Generator',
      mediaType: 'image', capability: 'image-generation', node: 'gemini', model: 'selected at runtime',
      promptTemplate: WORMHOLE_SPRITE_PROMPT,
      origin: 'built-in', workflow: 'wormhole', promptStage: 'media-generation',
      source: 'src/components/CardWorkspace.tsx · defaultPromptTemplate',
      description: 'Existing grid/sprite constraints used by Card Workspace animation generation.',
    },
    {
      id: 'video-hapa-ltx-loop',
      name: 'Hapa LTX · Loop Video',
      mediaType: 'video',
      capability: 'video-generation',
      node: 'hapa-ltx',
      model: 'dgrauet/ltx-2.3-mlx-q8',
      promptTemplate: LOOP_VIDEO_PROMPT,
      origin: 'built-in', workflow: 'shared', promptStage: 'motion-generation',
      source: 'electron/main.ts · buildLocalLoopVideoPromptInternal',
      description: 'Existing first-frame/last-frame loop prompt used by the Hapa LTX route.',
    },
    {
      id: 'video-sora-2',
      name: 'OpenAI · Sora 2',
      mediaType: 'video',
      capability: 'video-generation',
      node: 'sora-2',
      model: 'sora-2',
      promptTemplate: LOOP_VIDEO_PROMPT,
      origin: 'built-in', workflow: 'shared', promptStage: 'motion-generation',
      source: 'electron/main.ts · buildLocalLoopVideoPromptInternal',
      description: 'Existing loop structure passed to Sora when selected.',
    },
    {
      id: 'video-veo-31',
      name: 'OpenRouter · Veo 3.1',
      mediaType: 'video',
      capability: 'video-generation',
      node: 'openrouter-veo-3.1',
      model: 'google/veo-3.1',
      promptTemplate: LOOP_VIDEO_PROMPT,
      origin: 'built-in', workflow: 'shared', promptStage: 'motion-generation',
      source: 'electron/main.ts · buildLocalLoopVideoPromptInternal',
      description: 'Existing loop structure passed to OpenRouter Veo when selected.',
    },
    {
      id: 'forge-motion-portrait',
      name: 'Forge · Existing Motion Portrait',
      mediaType: 'video', capability: 'video-generation', node: 'vertex-veo', model: 'Veo (selected at runtime)',
      promptTemplate: FORGE_MOTION_PORTRAIT_PROMPT,
      origin: 'built-in', workflow: 'forge', promptStage: 'motion-generation',
      source: 'src/pages/Forge.tsx · handleManifestAppearance',
      description: 'Existing Forge prompt that turns a synthesized avatar visualPrompt into a portrait video.',
    },
  ],
  defaults: {
    cms: { image: 'image-hapa-media-flux', video: 'video-hapa-ltx-loop' },
    healing: { image: 'image-hapa-media-flux', video: 'video-hapa-ltx-loop' },
    'hell-week': { image: 'image-hapa-media-flux', video: 'video-hapa-ltx-loop' },
    wormhole: { image: 'wormhole-sprite-sheet', video: 'video-hapa-ltx-loop' },
    forge: { image: 'image-hapa-media-flux', video: 'forge-motion-portrait' },
  },
};

const cleanTemplate = (value: unknown): GenerationTemplate | null => {
  if (!value || typeof value !== 'object') return null;
  const candidate = value as Partial<GenerationTemplate>;
  const id = String(candidate.id || '').trim();
  const mediaType = candidate.mediaType === 'video' ? 'video' : candidate.mediaType === 'image' ? 'image' : null;
  if (!id || !mediaType) return null;
  return {
    id,
    name: String(candidate.name || id).trim() || id,
    mediaType,
    capability: String(candidate.capability || `${mediaType}-generation`).trim(),
    node: String(candidate.node || '').trim(),
    model: String(candidate.model || '').trim(),
    promptTemplate: String(candidate.promptTemplate || '').trim(),
    origin: candidate.origin === 'built-in' ? 'built-in' : 'custom',
    workflow: candidate.workflow && ['cms', 'healing', 'hell-week', 'wormhole', 'forge', 'shared'].includes(candidate.workflow)
      ? candidate.workflow
      : 'shared',
    promptStage: candidate.promptStage && ['prompt-authoring', 'media-generation', 'motion-generation'].includes(candidate.promptStage)
      ? candidate.promptStage
      : mediaType === 'video' ? 'motion-generation' : 'media-generation',
    source: String(candidate.source || '').trim(),
    description: String(candidate.description || '').trim(),
  };
};

export const normalizeGenerationTemplateSettings = (value?: Partial<GenerationTemplateSettings> | null): GenerationTemplateSettings => {
  const custom = Array.isArray(value?.templates) ? value!.templates.map(cleanTemplate).filter(Boolean) as GenerationTemplate[] : [];
  const templateMap = new Map(DEFAULT_GENERATION_TEMPLATE_SETTINGS.templates.map((item) => [item.id, item]));
  for (const item of custom) {
    const isLegacyBuiltIn = Number(value?.catalogVersion || 0) < 2 && templateMap.has(item.id);
    if (!isLegacyBuiltIn) templateMap.set(item.id, item);
  }
  const templates = Array.from(templateMap.values());
  const defaults = { ...DEFAULT_GENERATION_TEMPLATE_SETTINGS.defaults } as GenerationTemplateSettings['defaults'];
  for (const workflow of Object.keys(defaults) as GenerationWorkflow[]) {
    defaults[workflow] = { ...defaults[workflow], ...(value?.defaults?.[workflow] || {}) };
  }
  return { catalogVersion: 2, templates, defaults };
};

export const getGenerationTemplateSettings = (): GenerationTemplateSettings =>
  normalizeGenerationTemplateSettings(store.get(STORE_KEY, {}) as Partial<GenerationTemplateSettings>);

export const saveGenerationTemplateSettings = (value: Partial<GenerationTemplateSettings>): GenerationTemplateSettings => {
  const next = normalizeGenerationTemplateSettings(value);
  store.set(STORE_KEY, next);
  return next;
};

export const resolveGenerationTemplate = (
  workflow: GenerationWorkflow,
  mediaType: GenerationMediaType,
  templateId?: string,
): GenerationTemplate => {
  const settings = getGenerationTemplateSettings();
  const selectedId = templateId || settings.defaults[workflow]?.[mediaType];
  return settings.templates.find((item) => item.id === selectedId && item.mediaType === mediaType)
    || settings.templates.find((item) => item.mediaType === mediaType)
    || DEFAULT_GENERATION_TEMPLATE_SETTINGS.templates.find((item) => item.mediaType === mediaType)!;
};

export const renderGenerationPromptTemplate = (
  template: string,
  values: Record<string, string | number | undefined>,
): string => template.replace(/\{\{\s*([a-zA-Z0-9_-]+)\s*\}\}/g, (_match, key) => String(values[key] ?? ''));
