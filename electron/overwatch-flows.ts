import * as fs from 'fs';
import * as path from 'path';

export type OverwatchFlowGroup = 'ecosystem' | 'node';

export type OverwatchFlowSummary = {
  id: string;
  title: string;
  group: OverwatchFlowGroup;
  sourcePath: string;
  hasMermaid: boolean;
  updatedAtMs: number;
};

export type OverwatchListFlowsResult =
  | { ok: true; root: string; flows: OverwatchFlowSummary[] }
  | { ok: false; root: string; error: string };

export type OverwatchGetFlowResult =
  | {
      ok: true;
      root: string;
      flow: {
        id: string;
        title: string;
        group: OverwatchFlowGroup;
        sourcePath: string;
        markdown: string;
        mermaid: string;
        generated: boolean;
        hasMermaid: boolean;
        updatedAtMs: number;
      };
    }
  | { ok: false; root: string; error: string };

type Endpoint = { method: string; path: string };

const normalizeSpaces = (s: string): string => s.trim().replace(/\s+/g, ' ');

const sanitizeMermaidLabel = (label: string): string =>
  normalizeSpaces(label)
    .replace(/[\[\]"']/g, '')
    .slice(0, 120);

export const extractFirstMermaidBlock = (markdown: string): string | null => {
  const m = markdown.match(/```mermaid\s*\r?\n([\s\S]*?)```/m);
  if (!m) return null;
  const body = typeof m[1] === 'string' ? m[1].trim() : '';
  return body.length > 0 ? body : null;
};

const extractTitleFromMarkdown = (markdown: string): string | null => {
  const lines = markdown.split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    if (trimmed.startsWith('#')) {
      const title = trimmed.replace(/^#+\s*/, '').trim();
      return title.length ? normalizeSpaces(title) : null;
    }
  }
  return null;
};

const safeJoinUnderRoot = (rootAbs: string, relPath: string): string | null => {
  if (!relPath) return null;
  if (path.isAbsolute(relPath)) return null;
  if (relPath.includes('\0')) return null;

  const resolved = path.resolve(rootAbs, relPath);
  const rootResolved = path.resolve(rootAbs);
  if (resolved === rootResolved) return null;
  if (!resolved.startsWith(rootResolved + path.sep)) return null;

  return resolved;
};

const getMtimeMsOrZero = (absPath: string): number => {
  try {
    const st = fs.statSync(absPath);
    return typeof st.mtimeMs === 'number' && Number.isFinite(st.mtimeMs) ? st.mtimeMs : 0;
  } catch {
    return 0;
  }
};

const readFileUtf8 = (absPath: string): { ok: true; text: string } | { ok: false; error: string } => {
  try {
    const text = fs.readFileSync(absPath, 'utf8');
    return { ok: true, text: typeof text === 'string' ? text : String(text) };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
};

const listMarkdownFiles = (absDir: string): string[] => {
  try {
    const entries = fs.readdirSync(absDir, { withFileTypes: true });
    return entries
      .filter((e) => e.isFile() && e.name.toLowerCase().endsWith('.md'))
      .map((e) => e.name)
      .sort((a, b) => a.localeCompare(b));
  } catch {
    return [];
  }
};

const extractEndpoints = (markdown: string): Endpoint[] => {
  const endpoints: Endpoint[] = [];
  const seen = new Set<string>();
  const re = /`\s*(GET|POST|PUT|PATCH|DELETE)\s+([^`]+?)\s*`/g;
  let match: RegExpExecArray | null;

  while ((match = re.exec(markdown)) !== null) {
    const method = String(match[1] || '').trim().toUpperCase();
    const p = String(match[2] || '').trim();
    if (!method || !p) continue;
    const key = `${method} ${p}`;
    if (seen.has(key)) continue;
    seen.add(key);
    endpoints.push({ method, path: p });
  }

  return endpoints;
};

const extractDefaultPort = (markdown: string): string | null => {
  const patterns = [
    /\*\*\s*Default port\s*:\s*\*\*\s*`?(\d{2,5})/i,
    /\bDefault port\b[^\n\r]*?(\d{2,5})/i,
    /\bPort\b\s*:\s*`?(\d{2,5})/i,
  ];

  for (const re of patterns) {
    const m = markdown.match(re);
    if (m && m[1]) return String(m[1]);
  }
  return null;
};

const buildMermaidFromNodeMarkdown = (title: string, markdown: string): string => {
  const label = sanitizeMermaidLabel(title);
  const endpoints = extractEndpoints(markdown);
  const hasBearer = /\bBearer\b/i.test(markdown) || /Authorization\s*:\s*Bearer/i.test(markdown);
  const hasTokenFile = markdown.includes('.node_token');
  const port = extractDefaultPort(markdown);

  const picks: Endpoint[] = [];
  const pushIf = (ep: Endpoint | undefined) => {
    if (!ep) return;
    if (picks.some((p) => p.method === ep.method && p.path === ep.path)) return;
    picks.push(ep);
  };

  const health = endpoints.find((e) => e.method === 'GET' && e.path.startsWith('/health'));
  const caps = endpoints.find((e) => e.method === 'GET' && e.path.startsWith('/capabilities'));
  pushIf(health);
  pushIf(caps);

  const v1 = endpoints
    .filter((e) => e.path.startsWith('/v1/') && !(health && e.method === health.method && e.path === health.path))
    .filter((e) => !(caps && e.method === caps.method && e.path === caps.path))
    .sort((a, b) => {
      const methodScore = (m: string) => {
        if (m === 'POST') return 0;
        if (m === 'GET') return 1;
        return 2;
      };
      const am = methodScore(a.method);
      const bm = methodScore(b.method);
      if (am !== bm) return am - bm;
      return a.path.localeCompare(b.path);
    });

  for (const ep of v1.slice(0, 3)) {
    pushIf(ep);
  }

  if (picks.length < 2) {
    for (const ep of endpoints) {
      if (picks.length >= 4) break;
      if (ep.method === 'GET' && (ep.path === '/' || ep.path === '/*')) continue;
      pushIf(ep);
    }
  }

  const lines: string[] = [];
  lines.push('flowchart TB');
  lines.push(`  OP[Operator] -->|${hasBearer ? 'Bearer' : 'HTTP'}| NODE[${label}]`);
  if (port) {
    lines.push(`  NODE --> PORT[Port ${port}]`);
  }
  if (hasTokenFile) {
    lines.push('  NODE --> TOKEN[.node_token]');
  }

  const safeEndpointLabel = (ep: Endpoint) => sanitizeMermaidLabel(`${ep.method} ${ep.path}`);
  picks.forEach((ep, idx) => {
    const id = `EP${idx + 1}`;
    lines.push(`  NODE --> ${id}[${safeEndpointLabel(ep)}]`);
  });

  if (picks.length === 0) {
    lines.push('  NODE --> IFACE[Interfaces]');
    lines.push('  IFACE --> AUTH[Auth + Token]');
    lines.push('  AUTH --> RUN[Run + Validate]');
  }

  return lines.join('\n');
};

export const listOverwatchFlows = (rootAbs: string): OverwatchListFlowsResult => {
  const root = path.resolve(rootAbs);
  try {
    const st = fs.statSync(root);
    if (!st.isDirectory()) {
      return { ok: false, root, error: 'overwatch_root_not_a_directory' };
    }
  } catch {
    return { ok: false, root, error: 'overwatch_root_not_found' };
  }

  const flows: OverwatchFlowSummary[] = [];

  const addFlowFromFile = (group: OverwatchFlowGroup, relPath: string) => {
    const abs = safeJoinUnderRoot(root, relPath);
    if (!abs) return;

    const read = readFileUtf8(abs);
    if (!read.ok) return;

    const title =
      extractTitleFromMarkdown(read.text) ||
      normalizeSpaces(path.basename(relPath, path.extname(relPath)));

    const embeddedMermaid = extractFirstMermaidBlock(read.text);
    const hasMermaid = embeddedMermaid !== null || group === 'node';

    flows.push({
      id: relPath,
      title,
      group,
      sourcePath: relPath,
      hasMermaid,
      updatedAtMs: getMtimeMsOrZero(abs),
    });
  };

  addFlowFromFile('ecosystem', 'ecosystem/INTERACTION_MAP.md');
  addFlowFromFile('ecosystem', 'ecosystem/TOPOLOGY.md');

  const nodesDir = safeJoinUnderRoot(root, 'nodes');
  if (nodesDir) {
    for (const fileName of listMarkdownFiles(nodesDir)) {
      addFlowFromFile('node', `nodes/${fileName}`);
    }
  }

  flows.sort((a, b) => {
    if (a.group !== b.group) return a.group === 'ecosystem' ? -1 : 1;
    return a.title.localeCompare(b.title);
  });

  return { ok: true, root, flows };
};

export const getOverwatchFlow = (rootAbs: string, id: string): OverwatchGetFlowResult => {
  const root = path.resolve(rootAbs);
  if (typeof id !== 'string' || id.trim().length === 0) {
    return { ok: false, root, error: 'missing_id' };
  }
  if (!id.toLowerCase().endsWith('.md')) {
    return { ok: false, root, error: 'invalid_id' };
  }

  const abs = safeJoinUnderRoot(root, id);
  if (!abs) {
    return { ok: false, root, error: 'invalid_id' };
  }

  const group: OverwatchFlowGroup = id.startsWith('nodes/') ? 'node' : 'ecosystem';
  const updatedAtMs = getMtimeMsOrZero(abs);

  const read = readFileUtf8(abs);
  if (!read.ok) {
    return { ok: false, root, error: read.error };
  }

  const title =
    extractTitleFromMarkdown(read.text) ||
    normalizeSpaces(path.basename(id, path.extname(id)));

  const embeddedMermaid = extractFirstMermaidBlock(read.text);
  const mermaid = embeddedMermaid || (group === 'node' ? buildMermaidFromNodeMarkdown(title, read.text) : '');
  const hasMermaid = mermaid.trim().length > 0;
  const generated = embeddedMermaid === null && group === 'node';

  return {
    ok: true,
    root,
    flow: {
      id,
      title,
      group,
      sourcePath: id,
      markdown: read.text,
      mermaid,
      generated,
      hasMermaid,
      updatedAtMs,
    },
  };
};
