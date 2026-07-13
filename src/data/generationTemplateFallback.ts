import type { GenerationTemplateSettings } from '../types';

const localImagePrompt = `A symbolic representation of "{{cardName}}"{{tagsClause}}{{seriesNote}}, set inside a clean cybernetic archival data grid with faint digital light networks, styled as modern editorial concept art with vector graphic design elements, soft dark-mode gradient backdrop, and glowing amber accent lines, clean flat-style illustration, centered isometric view, high-contrast silhouette, sharp focus`;

const cmsImagePrompt = `You are an expert at crafting image generation prompts for Flux 2 Klein. Given context about a data card/document, create a clear, evocative prompt.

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

const seriesPrompt = `You are crafting image #{{imageNumber}} in a visual series representing this content.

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

const hellWeekPrompt = `You are "Thor" 🐈, the Truth-Seeker and Forge Master.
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

const wormholePrompt = `REQUIREMENT: Create a pixel-art sprite sheet animation arranged in a grid layout (e.g. 4x4 or 3x3).

CRITICAL RULES:
- SOLID BACKGROUND ONLY: Use a plain, solid color background (white or single flat color). NO grid lines, NO guidelines, NO patterns.
- NO TEXT: Do not include any text, labels, titles, frame numbers, or annotations anywhere on the image.
- EVENLY SPACED FRAMES: All animation frames must be perfectly aligned in a uniform grid with equal spacing between each frame.
- CONSISTENT SIZE: Each frame must be the exact same dimensions.
- CONSISTENT STYLE: Maintain the same art style, colors, and proportions across all frames.

The sprites should show the character in fluid motion (e.g. walking cycle, attack sequence, idle animation).

USER REQUEST: {{context}}`;

const loopVideoPrompt = `Create a seamless 4-second looping animation for {{cardName}}. The provided image is both the required first frame and last frame, so the motion must return to the exact starting composition. Use subtle cinematic camera drift, breathing interface light, soft particles, and gentle parallax. Keep the main subject stable and readable; avoid cuts, scene changes, fast motion, text distortion, and end-frame drift. Source image prompt: {{previousPrompt}}`;

const forgePrompt = `A cinematic, mystical portrait of {{cardName}}, {{tags}}. {{context}}. 8k resolution, highly detailed, rpg character art style.`;

export const FALLBACK_GENERATION_TEMPLATE_SETTINGS: GenerationTemplateSettings = {
    catalogVersion: 2,
    templates: [
        { id: 'image-hapa-media-flux', name: 'CMS / Healing · Existing Local Flux Prompt', mediaType: 'image', capability: 'image-generation', node: 'hapa-media', model: 'flux2-klein-9b', promptTemplate: localImagePrompt, origin: 'built-in', workflow: 'shared', promptStage: 'media-generation', source: 'electron/main.ts · craftLocalImagePromptInternal', description: 'The direct image prompt used by CMS and healing.' },
        { id: 'image-gemini', name: 'CMS · Existing Flux Prompt Authoring', mediaType: 'image', capability: 'prompt-authoring', node: 'gemini', model: 'configured prompt LLM', promptTemplate: cmsImagePrompt, origin: 'built-in', workflow: 'cms', promptStage: 'prompt-authoring', source: 'electron/main.ts · craftImagePromptInternal', description: 'The existing request that asks an LLM to author the final image prompt.' },
        { id: 'cms-image-series-continuation', name: 'CMS · Existing Image Series Continuation', mediaType: 'image', capability: 'prompt-authoring', node: 'cloud-auto', model: 'fast-llm', promptTemplate: seriesPrompt, origin: 'built-in', workflow: 'cms', promptStage: 'prompt-authoring', source: 'electron/main.ts · craftImagePromptInternal', description: 'The existing image #2+ continuation prompt.' },
        { id: 'hell-week-thor-media-authoring', name: 'Hell Week · Existing Thor Media Authoring', mediaType: 'image', capability: 'prompt-authoring', node: 'cloud-auto', model: 'fast-llm / smart-llm', promptTemplate: hellWeekPrompt, origin: 'built-in', workflow: 'hell-week', promptStage: 'prompt-authoring', source: 'electron/pipeline.ts · Thor basePrompt', description: 'The existing Thor prompt that creates card data and media prompts.' },
        { id: 'wormhole-sprite-sheet', name: 'Wormhole · Existing Sprite Sheet Generator', mediaType: 'image', capability: 'image-generation', node: 'gemini', model: 'selected at runtime', promptTemplate: wormholePrompt, origin: 'built-in', workflow: 'wormhole', promptStage: 'media-generation', source: 'src/components/CardWorkspace.tsx · defaultPromptTemplate', description: 'The existing sprite-sheet constraints.' },
        { id: 'video-hapa-ltx-loop', name: 'CMS / Healing · Existing Loop Video', mediaType: 'video', capability: 'video-generation', node: 'hapa-ltx', model: 'dgrauet/ltx-2.3-mlx-q8', promptTemplate: loopVideoPrompt, origin: 'built-in', workflow: 'shared', promptStage: 'motion-generation', source: 'electron/main.ts · buildLocalLoopVideoPromptInternal', description: 'The existing seamless loop prompt.' },
        { id: 'forge-motion-portrait', name: 'Forge · Existing Motion Portrait', mediaType: 'video', capability: 'video-generation', node: 'vertex-veo', model: 'Veo (selected at runtime)', promptTemplate: forgePrompt, origin: 'built-in', workflow: 'forge', promptStage: 'motion-generation', source: 'src/pages/Forge.tsx · handleManifestAppearance', description: 'The existing Forge motion portrait prompt.' },
    ],
    defaults: {
        cms: { image: 'image-hapa-media-flux', video: 'video-hapa-ltx-loop' },
        healing: { image: 'image-hapa-media-flux', video: 'video-hapa-ltx-loop' },
        'hell-week': { image: 'image-hapa-media-flux', video: 'video-hapa-ltx-loop' },
        wormhole: { image: 'wormhole-sprite-sheet', video: 'video-hapa-ltx-loop' },
        forge: { image: 'image-hapa-media-flux', video: 'forge-motion-portrait' },
    },
};
