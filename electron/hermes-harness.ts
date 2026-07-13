import electron from 'electron';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { spawn } from 'child_process';

const HERMES_ROOT = path.join(os.homedir(), '.hermes');
const HERMES_PROFILES_ROOT = path.join(HERMES_ROOT, 'profiles');
const HERMES_CLI = path.join(os.homedir(), '.local', 'bin', 'hermes');
const HAPA_DEV_PROTO_ROOT = '/Users/calderwong/Desktop/hapa-dev-proto';
const HAPA_AVATAR_BUILDER_ROOT = '/Users/calderwong/Desktop/hapa-avatar-builder';
const OVERWATCH_EVENTS_PATH =
  '/Users/calderwong/Documents/Codex/2026-05-27/can-you-generate-me-some-concept/hapa-overwatch-kanban/data/hapa-app-hapa-dev-proto/events.ndjson';
const { app } = electron;

export type HermesProfileSummary = {
  id: string;
  label: string;
  home: string;
  isDefault: boolean;
  active: boolean;
  model: string;
  provider: string;
  hasSoul: boolean;
  hasHapaDevProtoSkill: boolean;
  soulPreview?: string;
};

export type HermesHarnessAttachmentInput = {
  fileName?: string;
  mimeType?: string;
  data?: string;
  base64?: string;
};

export type HermesHarnessSavedAttachment = {
  fileName: string;
  mimeType: string;
  path: string;
  kind: 'image' | 'audio' | 'video' | 'file';
  bytes: number;
};

export type HermesHarnessChatInput = {
  profileId?: string;
  message?: string;
  history?: Array<{ role?: string; content?: string }>;
  attachments?: HermesHarnessAttachmentInput[];
  includeBootContext?: boolean;
  skills?: string[];
  maxTurns?: number;
};

const safeProfileId = (value: unknown): string => {
  const raw = typeof value === 'string' && value.trim() ? value.trim() : 'default';
  return /^[a-zA-Z0-9._-]{1,80}$/.test(raw) ? raw : 'default';
};

const profileHome = (profileId: string): string =>
  profileId === 'default' ? HERMES_ROOT : path.join(HERMES_PROFILES_ROOT, profileId);

const readTextIfExists = (filePath: string, maxChars = 1200): string => {
  try {
    if (!fs.existsSync(filePath)) return '';
    return fs.readFileSync(filePath, 'utf8').slice(0, maxChars);
  } catch {
    return '';
  }
};

const parseYamlScalar = (text: string, key: string): string => {
  const match = text.match(new RegExp(`^\\s*${key}:\\s*[\"']?([^\"'\\n#]+)`, 'm'));
  return match ? match[1].trim() : '';
};

const parseModelConfig = (home: string): { model: string; provider: string } => {
  const config = readTextIfExists(path.join(home, 'config.yaml'), 20_000);
  return {
    model: parseYamlScalar(config, 'default') || 'unknown',
    provider: parseYamlScalar(config, 'provider') || 'unknown',
  };
};

const readActiveProfile = (): string => {
  const active = readTextIfExists(path.join(HERMES_ROOT, 'active_profile'), 120).trim();
  return active || 'default';
};

export const listHermesHarnessProfiles = (): HermesProfileSummary[] => {
  const active = readActiveProfile();
  const profileIds = new Set<string>(['default']);
  try {
    if (fs.existsSync(HERMES_PROFILES_ROOT)) {
      for (const entry of fs.readdirSync(HERMES_PROFILES_ROOT, { withFileTypes: true })) {
        if (entry.isDirectory() && /^[a-zA-Z0-9._-]+$/.test(entry.name)) {
          profileIds.add(entry.name);
        }
      }
    }
  } catch {
    // keep default profile
  }

  return [...profileIds].sort((a, b) => (a === 'default' ? -1 : b === 'default' ? 1 : a.localeCompare(b))).map((id) => {
    const home = profileHome(id);
    const soul = readTextIfExists(path.join(home, 'SOUL.md'), 700)
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
      .slice(0, 4)
      .join(' ');
    const model = parseModelConfig(home);
    return {
      id,
      label: id === 'default' ? 'default' : id,
      home,
      isDefault: id === 'default',
      active: active === id,
      model: model.model,
      provider: model.provider,
      hasSoul: fs.existsSync(path.join(home, 'SOUL.md')),
      hasHapaDevProtoSkill: fs.existsSync(path.join(home, 'skills', 'hapa', 'hapa-dev-proto-work-surface', 'SKILL.md')),
      soulPreview: soul || undefined,
    };
  });
};

export const getHermesHarnessStatus = async () => {
  const version = await runHermesCommand(['--version'], profileHome('default'), { timeoutMs: 15_000 }).catch((err) => ({
    stdout: '',
    stderr: err instanceof Error ? err.message : String(err),
    exitCode: 1,
  }));
  return {
    ok: version.exitCode === 0,
    version: version.stdout.trim(),
    stderr: version.stderr.trim(),
    hermesCli: HERMES_CLI,
    hermesRoot: HERMES_ROOT,
    runtimeRoot: path.join(HERMES_ROOT, 'hermes-agent'),
    profiles: listHermesHarnessProfiles(),
    bootContext: getHermesHarnessBootContext(),
  };
};

export const getHermesHarnessBootContext = () => ({
  source: 'hapa-dev-proto-hermes-work-surface',
  appRoot: HAPA_DEV_PROTO_ROOT,
  hermesRoot: HERMES_ROOT,
  hermesRuntime: path.join(HERMES_ROOT, 'hermes-agent'),
  avatarBuilderRoot: HAPA_AVATAR_BUILDER_ROOT,
  avatarLibrarySkill: path.join(HERMES_ROOT, 'skills', 'hapa', 'hapa-avatar-library', 'SKILL.md'),
  workSurfaceSkill: path.join(HERMES_ROOT, 'skills', 'hapa', 'hapa-dev-proto-work-surface', 'SKILL.md'),
  overwatchProjectId: 'hapa-app-hapa-dev-proto',
  overwatchEventsPath: OVERWATCH_EVENTS_PATH,
  launchCwd: HAPA_DEV_PROTO_ROOT,
  notes: [
    'Use the non-Pinokio Hermes runtime under ~/.hermes/hermes-agent.',
    'Hapa-dev-proto is the operator workbench for Hapa chat, cards, Wormhole, Atlas, Nexus, media, P2P, and Overwatch flows.',
    'Attachments are persisted locally and passed to Hermes by absolute file path; the first image is also sent through Hermes chat --image.',
    'Treat AGENTS.md, README.md, docs, hapa-node.json, and Overwatch board events as source-truth surfaces.',
  ],
});

const extFromMime = (mimeType: string, fallback = 'bin'): string => {
  const map: Record<string, string> = {
    'image/png': 'png',
    'image/jpeg': 'jpg',
    'image/jpg': 'jpg',
    'image/webp': 'webp',
    'image/gif': 'gif',
    'audio/mpeg': 'mp3',
    'audio/mp3': 'mp3',
    'audio/wav': 'wav',
    'audio/webm': 'webm',
    'video/mp4': 'mp4',
    'video/webm': 'webm',
    'text/plain': 'txt',
    'application/json': 'json',
  };
  return map[mimeType] || fallback;
};

const sanitizeFileName = (name: string): string =>
  name
    .replace(/[^\w.\- ]+/g, '-')
    .replace(/\s+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 120) || `attachment-${Date.now()}`;

const attachmentKind = (mimeType: string): HermesHarnessSavedAttachment['kind'] => {
  if (mimeType.startsWith('image/')) return 'image';
  if (mimeType.startsWith('audio/')) return 'audio';
  if (mimeType.startsWith('video/')) return 'video';
  return 'file';
};

const persistAttachments = async (attachments: HermesHarnessAttachmentInput[] = []): Promise<HermesHarnessSavedAttachment[]> => {
  if (!Array.isArray(attachments) || attachments.length === 0) return [];

  const baseDir = path.join(app.getPath('userData'), 'hermes-harness', 'attachments', new Date().toISOString().replace(/[:.]/g, '-'));
  await fs.promises.mkdir(baseDir, { recursive: true });

  const saved: HermesHarnessSavedAttachment[] = [];
  for (let index = 0; index < attachments.length; index += 1) {
    const att = attachments[index] || {};
    const mimeType = typeof att.mimeType === 'string' && att.mimeType ? att.mimeType : 'application/octet-stream';
    const raw = typeof att.data === 'string' ? att.data : typeof att.base64 === 'string' ? att.base64 : '';
    if (!raw) continue;
    const base64 = raw.includes(',') ? raw.split(',').pop() || '' : raw;
    const ext = path.extname(att.fileName || '').replace('.', '') || extFromMime(mimeType);
    const stem = sanitizeFileName((att.fileName || `attachment-${index + 1}`).replace(/\.[^.]+$/, ''));
    const fileName = `${String(index + 1).padStart(2, '0')}-${stem}.${ext}`;
    const filePath = path.join(baseDir, fileName);
    const buffer = Buffer.from(base64, 'base64');
    await fs.promises.writeFile(filePath, buffer);
    saved.push({
      fileName,
      mimeType,
      path: filePath,
      kind: attachmentKind(mimeType),
      bytes: buffer.byteLength,
    });
  }
  return saved;
};

const buildHermesPrompt = (
  message: string,
  history: Array<{ role?: string; content?: string }>,
  attachments: HermesHarnessSavedAttachment[],
  includeBootContext: boolean,
): string => {
  const historyText = (Array.isArray(history) ? history : [])
    .filter((entry) => entry?.content && String(entry.content).trim())
    .slice(-8)
    .map((entry) => `${entry.role === 'model' ? 'Hermes' : 'Human'}: ${String(entry.content).slice(0, 2000)}`)
    .join('\n\n');

  const attachmentText = attachments.length
    ? attachments
        .map((att, index) => `${index + 1}. ${att.kind} ${att.mimeType} ${att.bytes} bytes: ${att.path}`)
        .join('\n')
    : 'None';

  const boot = includeBootContext
    ? `Hapa-dev-proto Hermes Work Surface boot context:
- You are running as a Hermes Agent profile from the Hapa-dev-proto Electron work surface.
- Working directory: ${HAPA_DEV_PROTO_ROOT}
- Hapa-dev-proto role: operator workbench for Hapa chat, cards, Wormhole ingestion, Atlas/Nexus, media flows, P2P, local AI, and Overwatch board evidence.
- Local Hermes runtime: ${path.join(HERMES_ROOT, 'hermes-agent')}
- Canonical Avatar Builder: ${HAPA_AVATAR_BUILDER_ROOT}; use the 74-card source and the hapa-avatar-library skill when avatar context matters.
- Board project: hapa-app-hapa-dev-proto; append-only evidence lives at ${OVERWATCH_EVENTS_PATH}.
- Safe boundary: do not expose secrets; prefer local docs and manifests as source truth; avoid Pinokio duplicates unless explicitly asked for provenance recovery.
- Image/file handoff: attachments below were saved to disk; inspect them by path when useful. If you create or reference images back to the human, include absolute paths or markdown image links.
`
    : '';

  return [boot, historyText ? `Recent transcript:\n${historyText}` : '', `Attachment manifest:\n${attachmentText}`, `Human request:\n${message}`]
    .filter(Boolean)
    .join('\n\n');
};

const runHermesCommand = (
  args: string[],
  hermesHome: string,
  options: { timeoutMs?: number; cwd?: string } = {},
): Promise<{ stdout: string; stderr: string; exitCode: number }> =>
  new Promise((resolve, reject) => {
    const env: NodeJS.ProcessEnv = { ...process.env, HERMES_HOME: hermesHome, HERMES_ACCEPT_HOOKS: '1' };
    delete env.PYTHONPATH;
    delete env.PYTHONHOME;

    const child = spawn(HERMES_CLI, args, {
      cwd: options.cwd || HAPA_DEV_PROTO_ROOT,
      env,
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    let stdout = '';
    let stderr = '';
    const limit = 4 * 1024 * 1024;
    const timer = setTimeout(() => {
      child.kill('SIGTERM');
      reject(new Error(`Hermes command timed out after ${options.timeoutMs}ms`));
    }, options.timeoutMs || 15 * 60 * 1000);

    child.stdout.on('data', (chunk) => {
      stdout += chunk.toString();
      if (stdout.length > limit) stdout = stdout.slice(-limit);
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
      if (stderr.length > limit) stderr = stderr.slice(-limit);
    });
    child.on('error', (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ stdout, stderr, exitCode: code ?? 0 });
    });
  });

export const chatWithHermesHarness = async (input: HermesHarnessChatInput) => {
  const profileId = safeProfileId(input.profileId);
  const home = profileHome(profileId);
  if (!fs.existsSync(home)) {
    throw new Error(`Hermes profile not found: ${profileId}`);
  }

  const message = typeof input.message === 'string' ? input.message.trim() : '';
  const savedAttachments = await persistAttachments(input.attachments || []);
  if (!message && savedAttachments.length === 0) {
    throw new Error('Hermes message or attachment required');
  }

  const prompt = buildHermesPrompt(
    message || 'Please inspect the attached media and respond with useful observations.',
    input.history || [],
    savedAttachments,
    input.includeBootContext !== false,
  );

  const skills = Array.from(
    new Set([...(Array.isArray(input.skills) ? input.skills : []), 'hapa-dev-proto-work-surface', 'hapa-avatar-library']),
  ).filter(Boolean);
  const firstImage = savedAttachments.find((att) => att.kind === 'image');
  const args = [
    'chat',
    '--query',
    prompt,
    '--quiet',
    '--source',
    'hapa-dev-proto',
    '--max-turns',
    String(Math.max(1, Math.min(Number(input.maxTurns) || 90, 300))),
  ];

  if (skills.length > 0) {
    args.push('--skills', skills.join(','));
  }
  if (firstImage) {
    args.push('--image', firstImage.path);
  }

  const startedAt = Date.now();
  const result = await runHermesCommand(args, home);
  const durationMs = Date.now() - startedAt;
  if (result.exitCode !== 0) {
    throw new Error(result.stderr.trim() || result.stdout.trim() || `Hermes exited with code ${result.exitCode}`);
  }

  return {
    content: result.stdout.trim(),
    stderr: result.stderr.trim(),
    model: profileId,
    provider: 'hermes',
    profileId,
    profileHome: home,
    durationMs,
    attachments: savedAttachments,
  };
};
