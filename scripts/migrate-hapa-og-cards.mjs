#!/usr/bin/env node
import { createRequire } from 'node:module';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { spawnSync } from 'node:child_process';

const require = createRequire(import.meta.url);
const Hypercore = require('hypercore');
const b4a = require('b4a');

const repoRoot = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const desktopRoot = path.join(os.homedir(), 'Desktop');
const defaults = {
  ogStorage: process.env.HAPA_OG_STORAGE || path.join(desktopRoot, 'hapa-og', 'storage'),
  exportRoot: process.env.HAPA_OG_EXPORT_ROOT || path.join(desktopRoot, 'hapa-media-snapshot-12-25-2025', 'HapaExports'),
  wikiRoot: process.env.HAPA_WIKI_ROOT || path.join(desktopRoot, 'Hapa_Worldbuilding_Wiki'),
  appUserData: process.env.HAPA_AG_USER_DATA_DIR || path.join(os.homedir(), 'Library', 'Application Support', 'hapa-ag'),
};

const args = process.argv.slice(2);
const options = {
  dryRun: args.includes('--dry-run'),
  force: args.includes('--force'),
  refreshWikiOnly: args.includes('--refresh-wiki-only'),
  limit: 0,
  ogStorage: defaults.ogStorage,
  exportRoot: defaults.exportRoot,
  wikiRoot: defaults.wikiRoot,
  appUserData: defaults.appUserData,
};

for (const arg of args) {
  const [key, value] = arg.split('=');
  if (!value) continue;
  if (key === '--limit') options.limit = Number.parseInt(value, 10) || 0;
  if (key === '--og-storage') options.ogStorage = path.resolve(value);
  if (key === '--export-root') options.exportRoot = path.resolve(value);
  if (key === '--wiki-root') options.wikiRoot = path.resolve(value);
  if (key === '--app-user-data') options.appUserData = path.resolve(value);
}

const appStorage = path.join(options.appUserData, 'storage');
const appDbPath = path.join(options.appUserData, 'persistence.db');
const appImagesDir = path.join(options.appUserData, 'wormhole', 'card-images');
const appVideosDir = path.join(options.appUserData, 'wormhole', 'card-videos');
const wikiCardsRoot = path.join(options.wikiRoot, 'Cards', 'Hapa OG Cards');
const wikiCardPagesDir = path.join(wikiCardsRoot, 'Cards');
const wikiAssetsRoot = path.join(options.wikiRoot, 'Assets', 'Cards', 'HapaOG');
const wikiImagesDir = path.join(wikiAssetsRoot, 'images');
const wikiVideosDir = path.join(wikiAssetsRoot, 'videos');
const wikiRawRoot = path.join(options.wikiRoot, 'Raw', 'hapa-og-card-migration');
const wikiRawRecordsDir = path.join(wikiRawRoot, 'records');
const migrationSetId = 'set-hapa-og-migration';
const migrationSetName = 'Hapa OG Migration';
const migrationVersion = '2026-05-22';
const migrationStartedAt = new Date().toISOString();

const cardCorePrefixes = [
  'hell-week-card-card',
  'img',
  'loop-video',
  'msg',
];

const mediaExts = new Set([
  '.png',
  '.jpg',
  '.jpeg',
  '.gif',
  '.webp',
  '.bmp',
  '.svg',
  '.mp4',
  '.mov',
  '.m4v',
  '.webm',
  '.mkv',
]);

const imageExts = new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp', '.bmp', '.svg']);
const videoExts = new Set(['.mp4', '.mov', '.m4v', '.webm', '.mkv']);

function pickString(...values) {
  for (const value of values) {
    if (typeof value !== 'string') continue;
    const trimmed = value.trim();
    if (trimmed) return trimmed;
  }
  return undefined;
}

function normalizeSlashes(value) {
  return String(value || '').replace(/\\/g, '/');
}

function inferMediaKind(value) {
  const raw = pickString(value);
  if (!raw) return undefined;
  const lower = raw.toLowerCase().split('?')[0].split('#')[0];
  if (lower.startsWith('data:image/') || imageExts.has(path.extname(lower))) return 'image';
  if (lower.startsWith('data:video/') || videoExts.has(path.extname(lower))) return 'video';
  return undefined;
}

function parseDateFromId(id) {
  const match = String(id || '').match(/(?:card|img|msg|loop-video)-(\d{12,})/);
  if (!match) return undefined;
  const ms = Number.parseInt(match[1], 10);
  if (!Number.isFinite(ms)) return undefined;
  const d = new Date(ms);
  return Number.isNaN(d.getTime()) ? undefined : d.toISOString();
}

function slugify(value, fallback) {
  const base = String(value || fallback || 'card')
    .normalize('NFKD')
    .replace(/[^\w\s-]/g, '')
    .trim()
    .toLowerCase()
    .replace(/[_\s]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  return base || String(fallback || 'card');
}

function truncate(value, max) {
  const raw = String(value || '');
  if (raw.length <= max) return raw;
  return `${raw.slice(0, max - 20).trimEnd()}\n\n[truncated]`;
}

function markdownEscape(value) {
  return String(value || '').replace(/\|/g, '\\|').replace(/\n/g, ' ');
}

function yamlQuote(value) {
  return JSON.stringify(String(value ?? ''));
}

function relLink(fromFile, toFile) {
  return normalizeSlashes(path.relative(path.dirname(fromFile), toFile));
}

function getCardId(card, coreName) {
  return pickString(card?.cardId, card?.id, card?.core?.name, coreName);
}

function getTitle(card, coreName) {
  const messageText =
    typeof card?.message?.content === 'string'
      ? card.message.content
      : typeof card?.content === 'string'
        ? card.content
        : '';
  const firstMessageLine = messageText.split(/\r?\n/).find((line) => line.trim().length > 0);
  return pickString(
    card?.name,
    card?.title,
    card?.cardData?.name,
    card?.cardData?.title,
    firstMessageLine ? truncate(firstMessageLine, 80) : undefined,
    coreName,
  );
}

function getCardType(card) {
  return pickString(
    card?.cardType,
    card?.cardData?.stats?.type,
    card?.cardData?.type,
    card?.kind === 'message' ? 'message' : undefined,
    card?.type && card.type !== 'card' ? card.type : undefined,
  ) || 'standard';
}

function getParentCardId(card) {
  const parentArtifact = card?.parentArtifact;
  if (typeof parentArtifact === 'string' && parentArtifact.startsWith('card-')) return parentArtifact;
  return pickString(card?.parentCardId, card?.parentId, card?.sourceCardId);
}

function getOriginalMediaPath(card, preferredKind) {
  const imageCandidates = [
    card?.image?.localPath,
    card?.image?.imagePath,
    card?.imagePath,
    card?.thumbnail,
    card?.mediaPrompts?.generated_image_local,
    card?.sourceImage?.localPath,
    card?.sourceImage?.imagePath,
  ];
  const videoCandidates = [
    card?.mediaLocalPath,
    card?.video?.localPath,
    card?.videoPath,
    card?.outputPath,
    card?.filePath,
  ];
  const genericCandidates = [
    card?.mediaLocalPath,
    card?.localPath,
    card?.path,
    card?.url,
  ];
  const candidates =
    preferredKind === 'image'
      ? [...imageCandidates, ...genericCandidates, ...videoCandidates]
      : preferredKind === 'video'
        ? [...videoCandidates, ...genericCandidates, ...imageCandidates]
        : [...genericCandidates, ...videoCandidates, ...imageCandidates];
  return pickString(...candidates);
}

function getMediaKind(card) {
  const direct = pickString(
    card?.mediaKind,
    card?.mediaType,
    card?.kind === 'message' ? 'message' : undefined,
  );
  if (direct) return direct;
  const inferred = inferMediaKind(getOriginalMediaPath(card));
  if (inferred) return inferred;
  if (card?.image) return 'image';
  if (card?.video) return 'video';
  if (card?.message) return 'message';
  return undefined;
}

function contentTextFromCard(card) {
  const messageContent = card?.message?.content;
  const messageText =
    typeof messageContent === 'string'
      ? messageContent
      : messageContent && typeof messageContent === 'object'
        ? JSON.stringify(messageContent, null, 2)
        : undefined;
  return pickString(
    card?.blob?.text,
    card?.content,
    card?.text,
    card?.cardData?.description,
    card?.cardData?.summary,
    messageText,
    card?.mediaPrompts?.base_image,
    card?.generationParams?.prompt,
  );
}

function loreFromCard(card) {
  return pickString(card?.cardData?.lore, card?.lore, card?.leoContext?.summary);
}

async function pathExists(p) {
  try {
    await fs.access(p);
    return true;
  } catch {
    return false;
  }
}

async function ensureDirs() {
  if (options.dryRun) return;
  await Promise.all([
    fs.mkdir(appStorage, { recursive: true }),
    fs.mkdir(appImagesDir, { recursive: true }),
    fs.mkdir(appVideosDir, { recursive: true }),
    fs.mkdir(wikiCardPagesDir, { recursive: true }),
    fs.mkdir(wikiImagesDir, { recursive: true }),
    fs.mkdir(wikiVideosDir, { recursive: true }),
    fs.mkdir(wikiRawRecordsDir, { recursive: true }),
  ]);
}

function runPythonSqlite(payload) {
  const py = String.raw`
import json
import sqlite3
import sys

payload = json.loads(sys.stdin.read())
action = payload.get("action")
db_path = payload.get("dbPath")

def connect(path, readonly=False):
    if readonly:
        uri = "file:" + path + "?mode=ro"
        return sqlite3.connect(uri, uri=True)
    return sqlite3.connect(path)

if action == "existing":
    try:
        conn = connect(db_path, readonly=True)
        rows = [row[0] for row in conn.execute("SELECT id FROM cards WHERE is_deleted = 0")]
        conn.close()
        print(json.dumps({"ok": True, "ids": rows}))
    except Exception as exc:
        print(json.dumps({"ok": False, "ids": [], "error": str(exc)}))
elif action == "backup":
    backup_path = payload.get("backupPath")
    src = connect(db_path, readonly=True)
    dst = sqlite3.connect(backup_path)
    try:
        src.backup(dst)
        print(json.dumps({"ok": True, "backupPath": backup_path}))
    finally:
        dst.close()
        src.close()
elif action == "upsert":
    rows = payload.get("rows") or []
    card_library_length = payload.get("cardLibraryLength", 0)
    conn = connect(db_path)
    try:
        conn.execute("PRAGMA journal_mode = WAL")
        conn.execute("BEGIN")
        for row in rows:
            conn.execute("""
                INSERT INTO cards (id, type, media_kind, core_name, name, tier, hellweek_run_id,
                                   parent_id, thumbnail, media_local_path, lore, content_text,
                                   is_deleted, deleted_at, last_seen_at, created_at, updated_at, metadata_json)
                VALUES (:id, :type, :media_kind, :core_name, :name, :tier, :hellweek_run_id,
                        :parent_id, :thumbnail, :media_local_path, :lore, :content_text,
                        :is_deleted, :deleted_at, :last_seen_at, :created_at, :updated_at, :metadata_json)
                ON CONFLICT(id) DO UPDATE SET
                    type = excluded.type,
                    media_kind = COALESCE(excluded.media_kind, cards.media_kind),
                    core_name = COALESCE(excluded.core_name, cards.core_name),
                    name = COALESCE(excluded.name, cards.name),
                    tier = COALESCE(excluded.tier, cards.tier),
                    hellweek_run_id = COALESCE(excluded.hellweek_run_id, cards.hellweek_run_id),
                    parent_id = COALESCE(excluded.parent_id, cards.parent_id),
                    thumbnail = COALESCE(excluded.thumbnail, cards.thumbnail),
                    media_local_path = COALESCE(excluded.media_local_path, cards.media_local_path),
                    lore = COALESCE(excluded.lore, cards.lore),
                    content_text = COALESCE(excluded.content_text, cards.content_text),
                    is_deleted = 0,
                    deleted_at = NULL,
                    last_seen_at = excluded.last_seen_at,
                    updated_at = excluded.updated_at,
                    metadata_json = excluded.metadata_json
            """, row)
            conn.execute("DELETE FROM card_fts WHERE id = ?", (row["id"],))
            conn.execute(
                "INSERT INTO card_fts (id, name, content, lore) VALUES (?, ?, ?, ?)",
                (row["id"], row.get("name") or "", row.get("content_text") or "", row.get("lore") or ""),
            )
        conn.execute("""
            INSERT INTO projection_meta (key, value)
            VALUES (?, ?)
            ON CONFLICT(key) DO UPDATE SET value = excluded.value
        """, ("card_library_index_last_seq", str(card_library_length)))
        conn.commit()
        print(json.dumps({"ok": True, "rows": len(rows)}))
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()
else:
    raise SystemExit("unknown sqlite action: " + str(action))
`;
  const result = spawnSync('/usr/bin/python3', ['-c', py], {
    input: JSON.stringify(payload),
    encoding: 'utf8',
    maxBuffer: 1024 * 1024 * 64,
  });
  if (result.status !== 0) {
    throw new Error(`sqlite helper failed: ${result.stderr || result.stdout}`);
  }
  const text = result.stdout.trim() || '{}';
  const parsed = JSON.parse(text);
  if (parsed.ok === false) {
    throw new Error(parsed.error || 'sqlite helper failed');
  }
  return parsed;
}

async function walkFiles(root) {
  const out = [];
  const stack = [root];
  while (stack.length > 0) {
    const dir = stack.pop();
    let entries = [];
    try {
      entries = await fs.readdir(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) stack.push(full);
      else if (entry.isFile()) out.push(full);
    }
  }
  return out;
}

async function buildExportIndex(exportRoot) {
  const files = await walkFiles(exportRoot);
  return files
    .filter((file) => mediaExts.has(path.extname(file).toLowerCase()))
    .map((file) => ({
      path: file,
      name: path.basename(file).toLowerCase(),
      ext: path.extname(file).toLowerCase(),
    }));
}

function selectExport(exportIndex, cardId, coreName, mediaKind) {
  const idLower = String(cardId || '').toLowerCase();
  const coreLower = String(coreName || '').toLowerCase();
  const desiredExts = mediaKind === 'video' ? videoExts : mediaKind === 'image' ? imageExts : mediaExts;
  const matches = exportIndex
    .filter((item) => desiredExts.has(item.ext))
    .filter((item) => (idLower && item.name.includes(idLower)) || (coreLower && item.name.includes(coreLower)))
    .sort((a, b) => {
      const aExact = idLower && a.name.includes(idLower) ? 0 : 1;
      const bExact = idLower && b.name.includes(idLower) ? 0 : 1;
      if (aExact !== bExact) return aExact - bExact;
      return a.name.localeCompare(b.name);
    });
  return matches[0]?.path;
}

async function removeStoreGuards(root) {
  const stack = [root];
  while (stack.length > 0) {
    const dir = stack.pop();
    let entries = [];
    try {
      entries = await fs.readdir(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.name === 'CORESTORE' || entry.name === 'LOCK') {
        await fs.rm(full, { recursive: true, force: true });
        continue;
      }
      if (entry.isDirectory()) stack.push(full);
    }
  }
}

async function readLegacyCore(coreName) {
  const sourceDir = path.join(options.ogStorage, coreName);
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'hapa-og-core-'));
  const tempCoreDir = path.join(tmp, coreName);
  let core = null;
  try {
    await fs.cp(sourceDir, tempCoreDir, { recursive: true });
    await removeStoreGuards(tempCoreDir);
    core = new Hypercore(tempCoreDir);
    await core.ready();
    const records = [];
    for (let i = 0; i < core.length; i += 1) {
      const raw = b4a.toString(await core.get(i));
      let parsed = null;
      try {
        parsed = JSON.parse(raw);
      } catch {
        parsed = null;
      }
      records.push({ raw, parsed });
    }
    return {
      ok: true,
      coreName,
      coreKey: b4a.toString(core.key, 'hex'),
      discoveryKey: b4a.toString(core.discoveryKey, 'hex'),
      length: core.length,
      records,
    };
  } catch (err) {
    return {
      ok: false,
      coreName,
      error: err?.message || String(err),
    };
  } finally {
    if (core) {
      try {
        await core.close();
      } catch {
        // ignore
      }
    }
    await fs.rm(tmp, { recursive: true, force: true });
  }
}

function findLatestCardRecord(records, coreName) {
  for (let i = records.length - 1; i >= 0; i -= 1) {
    const parsed = records[i]?.parsed;
    if (!parsed || typeof parsed !== 'object') continue;
    if (parsed.type === 'card-state' && parsed.card && typeof parsed.card === 'object') {
      const cardId = getCardId(parsed.card, coreName);
      if (cardId) return { wrapperKind: 'card-state', recordIndex: i, wrapper: parsed, card: parsed.card };
    }
    if (parsed.type === 'card' && (coreName.startsWith('msg-') || parsed.kind === 'message' || parsed.message)) {
      return { wrapperKind: 'card', recordIndex: i, wrapper: parsed, card: parsed };
    }
    if (!parsed.type && (parsed.cardId || parsed.id || parsed.mediaKind || parsed.mediaLocalPath || parsed.name)) {
      return { wrapperKind: 'cardlike', recordIndex: i, wrapper: parsed, card: parsed };
    }
  }
  return null;
}

function cloneJson(value) {
  return JSON.parse(JSON.stringify(value));
}

function applyMediaPath(card, mediaKind, appMediaPath, mimeType) {
  if (!appMediaPath || !mediaKind || mediaKind === 'message') return card;
  const next = { ...card };
  next.mediaKind = mediaKind;
  next.mediaLocalPath = appMediaPath;
  if (mediaKind === 'image') {
    next.thumbnail = appMediaPath;
    next.image = {
      ...(next.image && typeof next.image === 'object' ? next.image : {}),
      localPath: appMediaPath,
      imagePath: appMediaPath,
      mimeType: mimeType || next.image?.mimeType || 'image/png',
    };
    if (next.mediaPrompts && typeof next.mediaPrompts === 'object') {
      next.mediaPrompts = {
        ...next.mediaPrompts,
        generated_image_local: appMediaPath,
      };
    }
  }
  if (mediaKind === 'video') {
    next.video = {
      ...(next.video && typeof next.video === 'object' ? next.video : {}),
      localPath: appMediaPath,
      mimeType: mimeType || next.video?.mimeType || 'video/mp4',
    };
  }
  return next;
}

function normalizeRecordForLive(rawParsed, cardId, mediaKind, appMediaPath, sourceInfo) {
  if (!rawParsed || typeof rawParsed !== 'object') return rawParsed;
  const parsed = cloneJson(rawParsed);
  const migration = {
    source: 'hapa-og',
    sourceCoreName: sourceInfo.coreName,
    sourceCoreKey: sourceInfo.coreKey,
    sourceDiscoveryKey: sourceInfo.discoveryKey,
    migratedAt: migrationStartedAt,
    migrationVersion,
    originalMediaPath: sourceInfo.originalMediaPath,
    exportPath: sourceInfo.exportPath,
  };

  if (parsed.type === 'card-state' && parsed.card && typeof parsed.card === 'object') {
    const nestedId = getCardId(parsed.card, sourceInfo.coreName);
    if (nestedId === cardId) {
      parsed.card = applyMediaPath(parsed.card, mediaKind, appMediaPath, sourceInfo.mimeType);
      parsed.card.cardId = getCardId(parsed.card, sourceInfo.coreName);
      parsed.card.migration = {
        ...(parsed.card.migration && typeof parsed.card.migration === 'object' ? parsed.card.migration : {}),
        ...migration,
      };
    }
    parsed.migration = migration;
    return parsed;
  }

  if (getCardId(parsed, sourceInfo.coreName) === cardId || parsed.cardId || parsed.id || parsed.mediaKind) {
    const next = applyMediaPath(parsed, mediaKind, appMediaPath, sourceInfo.mimeType);
    if (!next.type) next.type = 'card';
    next.cardId = getCardId(next, sourceInfo.coreName);
    next.migration = {
      ...(next.migration && typeof next.migration === 'object' ? next.migration : {}),
      ...migration,
    };
    return next;
  }

  parsed.migration = migration;
  return parsed;
}

async function copyMediaForCard(card, exportIndex) {
  const { cardId, coreName, title, mediaKind } = card;
  if (mediaKind !== 'image' && mediaKind !== 'video') {
    return { appMediaPath: undefined, wikiMediaPath: undefined, exportPath: undefined, mimeType: undefined };
  }

  const exportPath = selectExport(exportIndex, cardId, coreName, mediaKind);
  if (!exportPath) {
    return { appMediaPath: undefined, wikiMediaPath: undefined, exportPath: undefined, mimeType: undefined };
  }

  const ext = path.extname(exportPath).toLowerCase() || (mediaKind === 'video' ? '.mp4' : '.png');
  const safeStem = `hapa-og-${cardId}`;
  const fileName = `${safeStem}${ext}`;
  const appMediaPath = path.join(mediaKind === 'video' ? appVideosDir : appImagesDir, fileName);
  const wikiMediaPath = path.join(mediaKind === 'video' ? wikiVideosDir : wikiImagesDir, fileName);
  const mimeType =
    mediaKind === 'video'
      ? ext === '.webm' ? 'video/webm' : 'video/mp4'
      : ext === '.jpg' || ext === '.jpeg' ? 'image/jpeg' : ext === '.webp' ? 'image/webp' : 'image/png';

  if (!options.dryRun) {
    await fs.copyFile(exportPath, appMediaPath);
    await fs.copyFile(exportPath, wikiMediaPath);
  }

  return { appMediaPath, wikiMediaPath, exportPath, mimeType, title };
}

async function writeLiveCore(card, mediaInfo) {
  const corePath = path.join(appStorage, card.coreName);
  const core = new Hypercore(corePath);
  try {
    await core.ready();
    if (core.length === 0 || options.force) {
      for (const item of card.records) {
        const normalized = normalizeRecordForLive(
          item.parsed,
          card.cardId,
          card.mediaKind,
          mediaInfo.appMediaPath,
          {
            coreName: card.sourceCoreName,
            coreKey: card.sourceCoreKey,
            discoveryKey: card.sourceDiscoveryKey,
            originalMediaPath: card.originalMediaPath,
            exportPath: mediaInfo.exportPath,
            mimeType: mediaInfo.mimeType,
          },
        );
        const block = normalized ? JSON.stringify(normalized) : item.raw;
        await core.append(block);
      }
    }
    return {
      coreKey: b4a.toString(core.key, 'hex'),
      discoveryKey: b4a.toString(core.discoveryKey, 'hex'),
      length: core.length,
    };
  } finally {
    await core.close();
  }
}

function buildIndexEntry(card, mediaInfo, liveInfo) {
  return {
    type: 'card-index',
    cardId: card.cardId,
    coreName: card.coreName,
    coreKey: liveInfo.coreKey,
    coreDiscoveryKey: liveInfo.discoveryKey,
    name: card.title,
    cardType: card.cardType,
    mediaKind: card.mediaKind,
    mediaLocalPath: mediaInfo.appMediaPath,
    thumbnail: card.mediaKind === 'image' ? mediaInfo.appMediaPath : undefined,
    representativeThumbnail: card.mediaKind === 'image' ? mediaInfo.appMediaPath : undefined,
    representativeMediaLocalPath: mediaInfo.appMediaPath,
    representativeMediaKind: card.mediaKind,
    parentCardId: card.parentCardId,
    runId: card.runId,
    setId: migrationSetId,
    memberOfSets: [
      {
        setCardId: migrationSetId,
        setName: migrationSetName,
        joinedAt: migrationStartedAt,
        addedBy: 'hapa-og-migration',
      },
    ],
    createdAt: card.createdAt,
    updatedAt: migrationStartedAt,
    source: 'hapa-og',
    provider: 'hapa-og-migration',
    model: 'hapa-og-hypercore-import',
    cardRecord: card.latestNormalizedCard,
    migration: {
      source: 'hapa-og',
      sourceCoreName: card.sourceCoreName,
      sourceCoreKey: card.sourceCoreKey,
      sourceDiscoveryKey: card.sourceDiscoveryKey,
      migrationVersion,
      migratedAt: migrationStartedAt,
      originalMediaPath: card.originalMediaPath,
      exportPath: mediaInfo.exportPath,
      wikiPath: card.wikiPath,
    },
  };
}

function sqliteMetadata(card, mediaInfo, liveInfo) {
  return {
    source: 'hapa-og',
    provider: 'hapa-og-migration',
    model: 'hapa-og-hypercore-import',
    name: card.title,
    coreName: card.coreName,
    coreKey: liveInfo.coreKey,
    coreDiscoveryKey: liveInfo.discoveryKey,
    mediaKind: card.mediaKind,
    mediaLocalPath: mediaInfo.appMediaPath,
    thumbnail: card.mediaKind === 'image' ? mediaInfo.appMediaPath : undefined,
    representativeThumbnail: card.mediaKind === 'image' ? mediaInfo.appMediaPath : undefined,
    representativeMediaLocalPath: mediaInfo.appMediaPath,
    representativeMediaKind: card.mediaKind,
    parentCardId: card.parentCardId,
    createdAt: card.createdAt,
    updatedAt: migrationStartedAt,
    sourceCoreName: card.sourceCoreName,
    sourceCoreKey: card.sourceCoreKey,
    sourceDiscoveryKey: card.sourceDiscoveryKey,
    originalMediaPath: card.originalMediaPath,
    exportPath: mediaInfo.exportPath,
    wikiPath: card.wikiPath,
    setId: migrationSetId,
    memberOfSets: [
      {
        setCardId: migrationSetId,
        setName: migrationSetName,
        joinedAt: migrationStartedAt,
        addedBy: 'hapa-og-migration',
      },
    ],
  };
}

async function appendToNamedCore(coreName, records) {
  if (options.dryRun || records.length === 0) return { length: 0, coreKey: undefined, discoveryKey: undefined };
  const core = new Hypercore(path.join(appStorage, coreName));
  try {
    await core.ready();
    for (const record of records) {
      await core.append(JSON.stringify(record));
    }
    return {
      length: core.length,
      coreKey: b4a.toString(core.key, 'hex'),
      discoveryKey: b4a.toString(core.discoveryKey, 'hex'),
    };
  } finally {
    await core.close();
  }
}

async function readNamedCoreRecords(coreName) {
  const corePath = path.join(appStorage, coreName);
  if (!(await pathExists(corePath))) return [];
  const core = new Hypercore(corePath);
  try {
    await core.ready();
    const records = [];
    for (let i = 0; i < core.length; i += 1) {
      const raw = b4a.toString(await core.get(i));
      try {
        records.push(JSON.parse(raw));
      } catch {
        // ignore parse errors
      }
    }
    return records;
  } finally {
    await core.close();
  }
}

async function existingCardLibraryIds() {
  const records = await readNamedCoreRecords('card-library');
  const ids = new Set();
  for (const record of records) {
    if (!record || record.type !== 'card-index') continue;
    const id = pickString(record.cardId, record.id, record.coreName);
    if (id) ids.add(id);
  }
  return ids;
}

async function cardSetExists(setId) {
  const records = await readNamedCoreRecords('card-sets');
  return records.some((record) => record && record.type === 'card-set' && record.setId === setId);
}

async function getCoreLength(coreName) {
  const core = new Hypercore(path.join(appStorage, coreName));
  try {
    await core.ready();
    return core.length;
  } finally {
    await core.close();
  }
}

function dbRowForCard(card, mediaInfo, liveInfo) {
  const metadata = sqliteMetadata(card, mediaInfo, liveInfo);
  return {
    id: card.cardId,
    type: card.cardType || 'standard',
    media_kind: card.mediaKind || null,
    core_name: card.coreName,
    name: card.title || null,
    tier: null,
    hellweek_run_id: card.runId || null,
    parent_id: card.parentCardId || null,
    thumbnail: card.mediaKind === 'image' ? mediaInfo.appMediaPath || null : null,
    media_local_path: mediaInfo.appMediaPath || null,
    lore: card.lore || null,
    content_text: card.contentText || null,
    is_deleted: 0,
    deleted_at: null,
    last_seen_at: migrationStartedAt,
    created_at: card.createdAt || migrationStartedAt,
    updated_at: migrationStartedAt,
    metadata_json: JSON.stringify(metadata),
  };
}

async function backupDatabase(dbPath) {
  if (options.dryRun || !(await pathExists(dbPath))) return undefined;
  const stamp = migrationStartedAt.replace(/[:.]/g, '-');
  const backupPath = `${dbPath}.hapa-og-migration-${stamp}.bak`;
  runPythonSqlite({ action: 'backup', dbPath, backupPath });
  return backupPath;
}

function upsertSqlite(rows, cardLibraryLength) {
  if (options.dryRun || rows.length === 0) return;
  runPythonSqlite({ action: 'upsert', dbPath: appDbPath, rows, cardLibraryLength });
}

async function existingCardIds() {
  if (!(await pathExists(appDbPath))) return new Set();
  const result = runPythonSqlite({ action: 'existing', dbPath: appDbPath });
  return new Set((result.ids || []).map((id) => String(id)));
}

async function writeWikiPage(card, mediaInfo, rawPath) {
  const pagePath = card.wikiPath;
  const mediaRelative = mediaInfo.wikiMediaPath ? relLink(pagePath, mediaInfo.wikiMediaPath) : undefined;
  const rawRelative = rawPath ? relLink(pagePath, rawPath) : undefined;
  const mediaBlock =
    card.mediaKind === 'image' && mediaRelative
      ? `![${card.title}](${mediaRelative})\n`
      : card.mediaKind === 'video' && mediaRelative
        ? `<video controls src="${mediaRelative}" style="max-width: 100%;"></video>\n`
        : '';
  const prompt = pickString(card.latestNormalizedCard?.mediaPrompts?.base_image, card.latestNormalizedCard?.generationParams?.prompt);
  const videoPrompt = pickString(card.latestNormalizedCard?.mediaPrompts?.video_loop);
  const sourceContent = card.contentText ? `\n## Source Content\n\n${card.contentText}\n` : '';
  const lore = card.lore ? `\n## Lore\n\n${card.lore}\n` : '';
  const promptBlock = prompt || videoPrompt
    ? `\n## Media Prompts\n\n${prompt ? `- Base image: ${prompt}\n` : ''}${videoPrompt ? `- Video loop: ${videoPrompt}\n` : ''}`
    : '';
  const page = `---\n` +
    `title: ${yamlQuote(card.title)}\n` +
    `card_id: ${yamlQuote(card.cardId)}\n` +
    `source: ${yamlQuote('hapa-og')}\n` +
    `core_name: ${yamlQuote(card.coreName)}\n` +
    `card_type: ${yamlQuote(card.cardType)}\n` +
    `media_kind: ${yamlQuote(card.mediaKind || '')}\n` +
    `created_at: ${yamlQuote(card.createdAt)}\n` +
    `migrated_at: ${yamlQuote(migrationStartedAt)}\n` +
    `---\n\n` +
    `# ${card.title}\n\n` +
    mediaBlock +
    `## Migration\n\n` +
    `- Source core: \`${card.sourceCoreName}\`\n` +
    `- App core: \`${card.coreName}\`\n` +
    `- Card ID: \`${card.cardId}\`\n` +
    `- Source media: ${card.originalMediaPath ? `\`${card.originalMediaPath}\`` : 'none'}\n` +
    `- Imported media: ${mediaInfo.wikiMediaPath ? `\`${mediaRelative}\`` : 'none'}\n` +
    `- Raw record: ${rawRelative ? `[${path.basename(rawPath)}](${rawRelative})` : 'none'}\n` +
    lore +
    promptBlock +
    sourceContent;
  if (!options.dryRun) await fs.writeFile(pagePath, page, 'utf8');
}

async function writeWikiIndex(cards) {
  const counts = cards.reduce((acc, card) => {
    const key = card.mediaKind || 'none';
    acc[key] = (acc[key] || 0) + 1;
    return acc;
  }, {});
  const rows = cards
    .slice()
    .sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)))
    .map((card) => {
      const pageLink = relLink(path.join(wikiCardsRoot, 'Index.md'), card.wikiPath);
      return `| [${markdownEscape(card.title)}](${pageLink}) | \`${card.cardId}\` | ${markdownEscape(card.cardType)} | ${markdownEscape(card.mediaKind || '')} | ${markdownEscape(card.createdAt)} |`;
    })
    .join('\n');
  const index = `# Hapa OG Cards\n\n` +
    `Imported from \`${options.ogStorage}\` and the December 25, 2025 media export snapshot.\n\n` +
    `- Migrated at: ${migrationStartedAt}\n` +
    `- Cards migrated: ${cards.length}\n` +
    `- Media counts: ${Object.entries(counts).map(([k, v]) => `${k}=${v}`).join(', ')}\n` +
    `- Migration set: \`${migrationSetId}\`\n\n` +
    `| Card | ID | Type | Media | Created |\n` +
    `| --- | --- | --- | --- | --- |\n` +
    `${rows}\n`;
  if (!options.dryRun) await fs.writeFile(path.join(wikiCardsRoot, 'Index.md'), index, 'utf8');
}

async function writeWikiNodeSummary(cards) {
  const nodePath = path.join(options.wikiRoot, 'Nodes', 'Existing', 'hapa-og.md');
  const start = '<!-- HAPA_OG_CARD_MIGRATION_START -->';
  const end = '<!-- HAPA_OG_CARD_MIGRATION_END -->';
  const mediaCounts = cards.reduce((acc, card) => {
    const key = card.mediaKind || 'none';
    acc[key] = (acc[key] || 0) + 1;
    return acc;
  }, {});
  const block = `${start}\n` +
    `## Card Migration\n\n` +
    `The missing Hapa OG cards were migrated into the wiki and Hapa dev prototype persistence layers on ${migrationStartedAt}.\n\n` +
    `- Imported cards: ${cards.length}\n` +
    `- Media counts: ${Object.entries(mediaCounts).map(([k, v]) => `${k}=${v}`).join(', ')}\n` +
    `- Wiki index: [[Cards/Hapa OG Cards/Index]]\n` +
    `- App set ID: \`${migrationSetId}\`\n` +
    `${end}`;
  if (options.dryRun) return;
  let existing = '';
  if (await pathExists(nodePath)) {
    existing = await fs.readFile(nodePath, 'utf8');
  } else {
    existing = '# hapa-og\n';
    await fs.mkdir(path.dirname(nodePath), { recursive: true });
  }
  const next = existing.includes(start) && existing.includes(end)
    ? existing.replace(new RegExp(`${start}[\\s\\S]*?${end}`), block)
    : `${existing.trimEnd()}\n\n${block}\n`;
  await fs.writeFile(nodePath, next, 'utf8');
}

async function writeRawRecord(card, indexEntry, mediaInfo, liveInfo) {
  const rawPath = path.join(wikiRawRecordsDir, `${card.cardId}.json`);
  const payload = {
    migration: {
      source: 'hapa-og',
      migratedAt: migrationStartedAt,
      migrationVersion,
      sourceCoreName: card.sourceCoreName,
      sourceCoreKey: card.sourceCoreKey,
      sourceDiscoveryKey: card.sourceDiscoveryKey,
      liveCoreName: card.coreName,
      liveCoreKey: liveInfo.coreKey,
      liveDiscoveryKey: liveInfo.discoveryKey,
      exportPath: mediaInfo.exportPath,
      appMediaPath: mediaInfo.appMediaPath,
      wikiMediaPath: mediaInfo.wikiMediaPath,
    },
    indexEntry,
    latestRecord: card.latestWrapper,
    records: card.records.map((item) => item.parsed ?? item.raw),
  };
  if (!options.dryRun) await fs.writeFile(rawPath, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
  return rawPath;
}

async function scanOgCards(exportIndex) {
  const entries = await fs.readdir(options.ogStorage, { withFileTypes: true });
  const coreNames = entries
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .filter((name) => cardCorePrefixes.some((prefix) => name.startsWith(`${prefix}-`) || name === prefix))
    .sort();

  const cards = [];
  const errors = [];
  const seenIds = new Set();
  for (const coreName of coreNames) {
    const read = await readLegacyCore(coreName);
    if (!read.ok) {
      errors.push(read);
      continue;
    }
    const latest = findLatestCardRecord(read.records, coreName);
    if (!latest) continue;

    const card = latest.card;
    const cardId = getCardId(card, coreName);
    if (!cardId || seenIds.has(cardId)) continue;
    seenIds.add(cardId);

    const title = getTitle(card, coreName);
    const detectedMediaKind = getMediaKind(card);
    const originalMediaPath = getOriginalMediaPath(card, detectedMediaKind);
    const createdAt = pickString(card?.createdAt, latest.wrapper?.timestamp, parseDateFromId(cardId), migrationStartedAt);
    const updatedAt = pickString(card?.updatedAt, latest.wrapper?.updatedAt, latest.wrapper?.timestamp, createdAt);
    const exportPath = selectExport(exportIndex, cardId, coreName, detectedMediaKind);
    const mediaKind = detectedMediaKind === 'image' && !exportPath ? undefined : detectedMediaKind;
    const pageSlug = `${slugify(title, cardId)}-${cardId}`;
    const wikiPath = path.join(wikiCardPagesDir, `${pageSlug}.md`);

    const latestNormalizedCard = applyMediaPath(cloneJson(card), mediaKind, undefined, undefined);
    cards.push({
      sourceCoreName: coreName,
      sourceCoreKey: read.coreKey,
      sourceDiscoveryKey: read.discoveryKey,
      coreName,
      cardId,
      title,
      cardType: getCardType(card),
      mediaKind,
      originalMediaPath,
      runId: pickString(card?.runId),
      parentCardId: getParentCardId(card),
      createdAt,
      updatedAt,
      contentText: contentTextFromCard(card),
      lore: loreFromCard(card),
      records: read.records,
      latestWrapper: latest.wrapper,
      latestNormalizedCard,
      exportPath,
      wikiPath,
    });

    if (options.limit > 0 && cards.length >= options.limit) break;
  }
  return { cards, errors };
}

async function main() {
  console.log('[hapa-og-migration] Starting', {
    dryRun: options.dryRun,
    force: options.force,
    ogStorage: options.ogStorage,
    exportRoot: options.exportRoot,
    wikiRoot: options.wikiRoot,
    appStorage,
    appDbPath,
  });

  const exportIndex = await buildExportIndex(options.exportRoot);
  const { cards: scannedCards, errors } = await scanOgCards(exportIndex);

  if (options.refreshWikiOnly) {
    await ensureDirs();
    const manifestPath = path.join(wikiRawRoot, 'manifest.json');
    let priorManifest = {};
    if (await pathExists(manifestPath)) {
      try {
        priorManifest = JSON.parse(await fs.readFile(manifestPath, 'utf8'));
      } catch {
        priorManifest = {};
      }
    }
    const priorById = new Map(((priorManifest.cards || [])).map((card) => [card.cardId, card]));
    const refreshedCards = scannedCards.map((card) => ({
      ...(priorById.get(card.cardId) || {}),
      cardId: card.cardId,
      title: card.title,
      coreName: card.coreName,
      cardType: card.cardType,
      mediaKind: card.mediaKind,
      createdAt: card.createdAt,
      wikiPath: card.wikiPath,
    }));
    await writeWikiIndex(refreshedCards);
    await writeWikiNodeSummary(refreshedCards);
    if (!options.dryRun) {
      await fs.writeFile(
        manifestPath,
        `${JSON.stringify({
          ...priorManifest,
          source: 'hapa-og',
          refreshedAt: migrationStartedAt,
          migrationVersion,
          scannedCards: scannedCards.length,
          migratedCards: refreshedCards.length,
          readErrors: errors,
          cards: refreshedCards,
        }, null, 2)}\n`,
        'utf8',
      );
    }
    console.log('[hapa-og-migration] Refreshed wiki index only', {
      cards: refreshedCards.length,
      wikiIndex: path.join(wikiCardsRoot, 'Index.md'),
    });
    return;
  }

  const existing = await existingCardIds();
  const cards = options.force
    ? scannedCards
    : scannedCards.filter((card) => !existing.has(card.cardId));

  console.log('[hapa-og-migration] Scan complete', {
    exportFiles: exportIndex.length,
    scannedCards: scannedCards.length,
    existingSkipped: scannedCards.length - cards.length,
    toMigrate: cards.length,
    readErrors: errors.length,
  });

  if (cards.length === 0) {
    console.log('[hapa-og-migration] No new cards to migrate; existing wiki and app records were left untouched.');
    return;
  }

  await ensureDirs();
  const backupPath = await backupDatabase(appDbPath);
  if (backupPath) console.log('[hapa-og-migration] SQLite backup:', backupPath);

  const migrated = [];
  const indexEntries = [];
  const dbRows = [];

  for (const card of cards) {
    const mediaInfo = await copyMediaForCard(card, exportIndex);
    const normalizedLatest = normalizeRecordForLive(
      card.latestWrapper,
      card.cardId,
      card.mediaKind,
      mediaInfo.appMediaPath,
      {
        coreName: card.sourceCoreName,
        coreKey: card.sourceCoreKey,
        discoveryKey: card.sourceDiscoveryKey,
        originalMediaPath: card.originalMediaPath,
        exportPath: mediaInfo.exportPath,
        mimeType: mediaInfo.mimeType,
      },
    );
    card.latestNormalizedCard = normalizedLatest?.type === 'card-state' && normalizedLatest?.card ? normalizedLatest.card : normalizedLatest;

    const liveInfo = options.dryRun
      ? { coreKey: '(dry-run)', discoveryKey: '(dry-run)', length: card.records.length }
      : await writeLiveCore(card, mediaInfo);
    const indexEntry = buildIndexEntry(card, mediaInfo, liveInfo);
    const rawPath = await writeRawRecord(card, indexEntry, mediaInfo, liveInfo);
    await writeWikiPage(card, mediaInfo, rawPath);

    indexEntries.push(indexEntry);
    dbRows.push(dbRowForCard(card, mediaInfo, liveInfo));
    migrated.push({
      cardId: card.cardId,
      title: card.title,
      cardType: card.cardType,
      createdAt: card.createdAt,
      coreName: card.coreName,
      mediaKind: card.mediaKind,
      appMediaPath: mediaInfo.appMediaPath,
      wikiMediaPath: mediaInfo.wikiMediaPath,
      exportPath: mediaInfo.exportPath,
      wikiPath: card.wikiPath,
      liveCoreKey: liveInfo.coreKey,
      liveDiscoveryKey: liveInfo.discoveryKey,
    });
  }

  let cardLibraryLength = options.dryRun ? 0 : await getCoreLength('card-library');
  if (!options.dryRun && indexEntries.length > 0) {
    const existingIndexIds = await existingCardLibraryIds();
    const indexEntriesToAppend = options.force
      ? indexEntries
      : indexEntries.filter((entry) => !existingIndexIds.has(entry.cardId));
    if (indexEntriesToAppend.length > 0) {
      const res = await appendToNamedCore('card-library', indexEntriesToAppend);
      cardLibraryLength = res.length;
    }
  }

  if (!options.dryRun && migrated.length > 0 && (options.force || !(await cardSetExists(migrationSetId)))) {
    await appendToNamedCore('card-sets', [
      {
        type: 'card-set',
        setId: migrationSetId,
        name: migrationSetName,
        description: 'Cards migrated from the original hapa-og Hypercore storage and December 25, 2025 media export snapshot.',
        cardIds: migrated.map((card) => card.cardId),
        source: 'hapa-og',
        createdAt: migrationStartedAt,
        updatedAt: migrationStartedAt,
        migration: {
          source: 'hapa-og',
          migratedAt: migrationStartedAt,
          migrationVersion,
        },
      },
    ]);
  }

  upsertSqlite(dbRows, cardLibraryLength || (options.dryRun ? 0 : await getCoreLength('card-library')));
  await writeWikiIndex(migrated);
  await writeWikiNodeSummary(migrated);

  const manifest = {
    source: 'hapa-og',
    migratedAt: migrationStartedAt,
    migrationVersion,
    dryRun: options.dryRun,
    force: options.force,
    repoRoot,
    ogStorage: options.ogStorage,
    exportRoot: options.exportRoot,
    wikiRoot: options.wikiRoot,
    appStorage,
    appDbPath,
    cardLibraryLength,
    scannedCards: scannedCards.length,
    migratedCards: migrated.length,
    skippedExisting: scannedCards.length - cards.length,
    readErrors: errors,
    cards: migrated,
  };

  if (!options.dryRun) {
    await fs.writeFile(path.join(wikiRawRoot, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
  } else {
    console.log(JSON.stringify(manifest, null, 2));
  }

  console.log('[hapa-og-migration] Complete', {
    migratedCards: migrated.length,
    skippedExisting: scannedCards.length - cards.length,
    cardLibraryLength,
    wikiIndex: path.join(wikiCardsRoot, 'Index.md'),
  });
}

main().catch((err) => {
  console.error('[hapa-og-migration] Failed:', err);
  process.exitCode = 1;
});
