/*
 * Simple OpenAI Responses API smoke test for Hapa AG.
 *
 * Usage:
 *   OPENAI_API_KEY=sk-... node scripts/test-openai-chat.js
 *   HAPA_OPENAI_MODEL=gpt-5.5 node scripts/test-openai-chat.js
 *
 * If no environment key is provided, this uses the same Electron store key
 * path as the desktop app.
 */

/* eslint-disable no-console */

const fs = require('fs');
const path = require('path');

const ENDPOINT = 'https://api.openai.com/v1/responses';
const DEFAULT_MODEL = 'gpt-5.5';

function getStoredOpenAIKey() {
  try {
    const configPath = path.join(
      process.env.HOME || '',
      'Library',
      'Application Support',
      'hapa-ag',
      'config.json',
    );
    const data = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    return typeof data.openaiKey === 'string' && data.openaiKey.trim()
      ? data.openaiKey.trim()
      : undefined;
  } catch {
    return undefined;
  }
}

function extractResponseText(data) {
  if (typeof data?.output_text === 'string') return data.output_text;
  const segments = [];
  for (const item of Array.isArray(data?.output) ? data.output : []) {
    for (const part of Array.isArray(item?.content) ? item.content : []) {
      if (typeof part?.text === 'string') segments.push(part.text);
    }
  }
  return segments.join('');
}

async function main() {
  const apiKey = process.env.OPENAI_API_KEY || process.env.HAPA_OPENAI_API_KEY || getStoredOpenAIKey();
  if (!apiKey) {
    console.error('Missing OpenAI API key. Set OPENAI_API_KEY/HAPA_OPENAI_API_KEY or save one in Hapa Settings.');
    process.exit(1);
  }

  const model = process.env.HAPA_OPENAI_MODEL || DEFAULT_MODEL;
  const payload = {
    model,
    instructions: 'Return only valid JSON.',
    input: 'Return {"ok":true,"system":"hapa-ag","model_seen":"<your model id>"} as JSON.',
    max_output_tokens: 256,
    text: {
      format: {
        type: 'json_schema',
        name: 'hapa_openai_smoke_test',
        schema: {
          type: 'object',
          properties: {
            ok: { type: 'boolean' },
            system: { type: 'string' },
            model_seen: { type: 'string' },
          },
          required: ['ok', 'system', 'model_seen'],
          additionalProperties: false,
        },
      },
    },
  };

  if (/^(gpt-5|o[0-9])/.test(model)) {
    payload.reasoning = { effort: model.includes('-pro') ? 'high' : 'low' };
  }

  const res = await fetch(ENDPOINT, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });

  const data = await res.json();
  if (!res.ok) {
    console.error('OpenAI error:', JSON.stringify(data, null, 2));
    process.exit(1);
  }

  const text = extractResponseText(data);
  console.log(`OpenAI model: ${data.model || model}`);
  console.log('OpenAI response:\n');
  console.log(text.trim());
}

main().catch((err) => {
  console.error('Unexpected error:', err);
  process.exit(1);
});
