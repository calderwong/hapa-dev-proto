import type { SkillClusterSource, SkillExampleSource, SkillLinkSource } from './skill-card-forge-core';

export const SKILL_FORGE_SOURCE_APP_ID = 'world.hapa.second-brain';
export const SKILL_FORGE_SOURCE_MAX_CLUSTERS = 500;

export interface SkillForgeSourceHealth {
  configured: boolean;
  ok: boolean;
  sourceUrl?: string;
  appId?: string;
  name?: string;
  version?: string;
  generatedAt?: string;
  error?: string;
}

export interface SkillForgeClusterPayload {
  query?: string;
  summary?: string;
  clusters?: SkillClusterSource[];
  examples?: SkillExampleSource[];
  links?: SkillLinkSource[];
  counts?: Record<string, number>;
  action_counts?: Array<Record<string, unknown>>;
  relation_counts?: Array<Record<string, unknown>>;
}

export const projectSkillForgeClusterListForRenderer = (payload: SkillForgeClusterPayload) => ({
  query: payload.query,
  summary: payload.summary,
  counts: payload.counts || {},
  action_counts: payload.action_counts || [],
  clusters: (payload.clusters || []).map((cluster) => ({
    turn_skill_id: cluster.turn_skill_id,
    source_skill_id: cluster.source_skill_id,
    source_skill_label: cluster.source_skill_label,
    label: cluster.label,
    label_norm: cluster.label_norm,
    skill_family: cluster.skill_family,
    ask_action: cluster.ask_action,
    ask_pattern: cluster.ask_pattern,
    response_pattern: cluster.response_pattern,
    learning_notes: cluster.learning_notes,
    bruce_lee_compression: cluster.bruce_lee_compression,
    turn_count: cluster.turn_count,
    card_count: cluster.card_count,
    example_count: cluster.example_count,
    repeated_ask_count: cluster.repeated_ask_count,
    updated_at: cluster.updated_at,
  })),
  examples: (payload.examples || []).map((example) => ({
    example_id: example.example_id,
    turn_skill_id: example.turn_skill_id,
    turn_id: example.turn_id,
    card_id: example.card_id,
    thread_id: example.thread_id,
    platform: example.platform,
    model_slug: example.model_slug,
    turn_type: example.turn_type,
    example_rank: example.example_rank,
    example_role: example.example_role,
    ask_signature: example.ask_signature,
    response_signature: example.response_signature,
    usage_note: example.usage_note,
    bruce_lee_line: example.bruce_lee_line,
  })),
});

const compact = (value: unknown, fallback = '', max = 600) => {
  const text = String(value ?? '').replace(/\s+/g, ' ').trim();
  return (text || fallback).slice(0, max);
};

export const normalizeSkillForgeSourceUrl = (value: unknown) => {
  const raw = compact(value, '', 400);
  if (!raw) throw new Error('Set the Hapa Second Brain URL before discovering Skill clusters.');
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    throw new Error('The Hapa Second Brain URL is not valid.');
  }
  if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error('The source URL must use HTTP or HTTPS.');
  const host = parsed.hostname.toLowerCase();
  if (!['127.0.0.1', 'localhost', '::1', '[::1]'].includes(host)) {
    throw new Error('Skill Forge only connects to a loopback Hapa Second Brain service.');
  }
  if (parsed.username || parsed.password) throw new Error('Do not place credentials in the source URL.');
  parsed.pathname = parsed.pathname.replace(/\/+$/, '');
  parsed.search = '';
  parsed.hash = '';
  return parsed.toString().replace(/\/$/, '');
};

export const requestSkillForgeJson = async <T>(url: string, timeoutMs = 5_000): Promise<T> => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, { method: 'GET', signal: controller.signal, headers: { Accept: 'application/json' } });
    const body = await response.json().catch(() => null);
    if (!response.ok) {
      const detail = compact(body?.message || body?.error, response.statusText, 180);
      throw new Error(`Second Brain request failed (${response.status}): ${detail}`);
    }
    return body as T;
  } catch (error: unknown) {
    if ((error as { name?: string })?.name === 'AbortError') throw new Error('Hapa Second Brain did not respond before the request timeout.');
    throw error;
  } finally {
    clearTimeout(timer);
  }
};

export const inspectSkillForgeSource = async (value: unknown): Promise<SkillForgeSourceHealth> => {
  if (!compact(value, '', 400)) return { configured: false, ok: false, error: 'HAPA_SECOND_BRAIN_URL is not configured.' };
  try {
    const sourceUrl = normalizeSkillForgeSourceUrl(value);
    const health = await requestSkillForgeJson<Record<string, unknown>>(`${sourceUrl}/api/health`, 4_000);
    const appId = compact(health?.app_id, '', 120);
    if (appId !== SKILL_FORGE_SOURCE_APP_ID) {
      return { configured: true, ok: false, sourceUrl, appId, error: `Source identity mismatch. Expected ${SKILL_FORGE_SOURCE_APP_ID}.` };
    }
    return {
      configured: true,
      ok: health?.ok !== false,
      sourceUrl,
      appId,
      name: compact(health?.name, 'Hapa Second Brain', 120),
      version: compact(health?.version, '', 60) || undefined,
      generatedAt: compact(health?.generated_at, '', 80) || undefined,
      error: health?.ok === false ? compact((health?.errors as unknown[])?.join(', '), 'Second Brain reported degraded health.', 240) : undefined,
    };
  } catch (error: unknown) {
    return { configured: true, ok: false, sourceUrl: compact(value, '', 400), error: error instanceof Error ? error.message : String(error) };
  }
};

export const fetchSkillForgeClusters = async (
  value: unknown,
  input?: { q?: string; action?: string; limit?: number },
) => {
  const source = await inspectSkillForgeSource(value);
  if (!source.ok || !source.sourceUrl) throw new Error(source.error || 'Hapa Second Brain is unavailable.');
  const limit = Math.max(1, Math.min(SKILL_FORGE_SOURCE_MAX_CLUSTERS, Math.round(Number(input?.limit) || 80)));
  const query = new URLSearchParams({ limit: String(limit) });
  const q = compact(input?.q, '', 180);
  const action = compact(input?.action, '', 80);
  if (q) query.set('q', q);
  if (action) query.set('action', action);
  const payload = await requestSkillForgeJson<SkillForgeClusterPayload>(`${source.sourceUrl}/api/turn-skills?${query.toString()}`, 12_000);
  return { source, payload };
};

export const fetchSkillForgeClusterDetail = async (value: unknown, clusterId: string, examplesPerSkill: number) => {
  const sourceUrl = normalizeSkillForgeSourceUrl(value);
  const encoded = encodeURIComponent(compact(clusterId, '', 180));
  const limit = Math.max(1, Math.min(8, Math.round(Number(examplesPerSkill) || 4)));
  return requestSkillForgeJson<SkillForgeClusterPayload>(`${sourceUrl}/api/turn-skills/${encoded}?limit=${limit}`, 12_000);
};
