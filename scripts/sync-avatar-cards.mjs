#!/usr/bin/env node
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import Hypercore from 'hypercore';
import { AtlasStore } from '../electron/atlas-store.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '..');

export const DEFAULT_AVATAR_INDEX = process.env.HAPA_AVATAR_INDEX_PATH || path.join(os.homedir(), 'Desktop', 'hapa-avatar-dashboard', 'data', 'avatar-index.json');
export const DEFAULT_WIKI_AVATAR_INDEX = process.env.HAPA_WIKI_AVATAR_INDEX_PATH || path.join(os.homedir(), 'Desktop', 'Hapa_Worldbuilding_Wiki', 'Raw', 'Avatar Dashboard', 'avatar-index.json');
export const DEFAULT_ATLAS_DB = path.join(os.homedir(), 'Library', 'Application Support', 'hapa-ag', 'atlas.db');
export const DEFAULT_STORAGE_DIR = path.join(os.homedir(), 'Library', 'Application Support', 'hapa-ag', 'storage');

export function slugify(input) {
  return String(input || 'untitled')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase() || 'untitled';
}

const pickArray = (value) => Array.isArray(value) ? value.filter(Boolean) : [];
const compact = (value, max = 1200) => {
  const text = String(value || '').replace(/\s+/g, ' ').trim();
  return text.length > max ? `${text.slice(0, max - 16).trim()}… [truncated]` : text;
};

function choosePrimaryImage(avatar) {
  return avatar?.cardProfile?.primaryImagePath
    ? avatar.images?.find((image) => image.path === avatar.cardProfile.primaryImagePath) || { path: avatar.cardProfile.primaryImagePath, url: avatar.cardProfile.primaryImageUrl }
    : avatar?.images?.find((image) => image.imageKind === 'dossier')
      || avatar?.images?.find((image) => image.imageKind === 'portrait')
      || avatar?.images?.[0]
      || null;
}

export function makeAvatarCardIndexRecord(avatar, index, options = {}) {
  if (!avatar?.id || !avatar?.name) throw new Error('Avatar record must include id and name');
  const now = options.generatedAt || index?.generatedAt || new Date().toISOString();
  const cardId = `avatar-${slugify(avatar.id)}`;
  const primaryImage = choosePrimaryImage(avatar);
  const visual = avatar.visualExtraction || {};
  const cardProfile = avatar.cardProfile || {};
  const roles = pickArray(cardProfile.roles);
  const affiliations = pickArray(cardProfile.affiliations);
  const abilities = pickArray(cardProfile.abilities).slice(0, 8);
  const tags = pickArray(cardProfile.tags).slice(0, 12);
  const visualSummary = compact(avatar.summary || visual.visualSummary || avatar.dossierText || `${avatar.name} avatar dossier.`);
  const loreLines = [
    visualSummary,
    roles.length ? `Roles: ${roles.join(', ')}` : '',
    affiliations.length ? `Affiliations: ${affiliations.join(', ')}` : '',
    abilities.length ? `Abilities: ${abilities.join(', ')}` : '',
  ].filter(Boolean);
  const images = pickArray(avatar.images).map((image) => ({
    name: image.name,
    title: image.title,
    path: image.path,
    relativePath: image.relativePath,
    kind: image.imageKind,
    hasOcrText: Boolean(image.hasOcrText),
    size: image.size,
    modifiedAt: image.modifiedAt,
  }));
  const videos = pickArray(avatar.videos).map((video) => ({
    name: video.name,
    title: video.title,
    path: video.path,
    relativePath: video.relativePath,
    size: video.size,
    modifiedAt: video.modifiedAt,
  }));
  const models = pickArray(avatar.models).map((model) => ({
    name: model.name,
    title: model.title,
    path: model.path,
    relativePath: model.relativePath,
    size: model.size,
    modifiedAt: model.modifiedAt,
  }));
  const documents = pickArray(avatar.documents).map((doc) => ({
    name: doc.name,
    title: doc.title,
    path: doc.path,
    relativePath: doc.relativePath,
    kind: doc.docKind,
    text: compact(doc.text, 4000),
  }));
  const ocrRecords = pickArray(avatar.imageTextRecords).map((record) => ({
    relativePath: record.relativePath,
    path: record.path,
    textItemCount: record.textItemCount,
    plainText: compact(record.plainText, 3000),
    ocrFile: record.ocrFile,
  }));

  return {
    type: 'card-index',
    source: 'avatar-dashboard-sync',
    syncVersion: 1,
    cardId,
    coreName: cardId,
    cardType: 'avatar',
    mediaKind: 'image',
    name: avatar.name,
    thumbnail: primaryImage?.path || null,
    mediaLocalPath: primaryImage?.path || null,
    createdAt: now,
    updatedAt: now,
    sourceRoot: index?.sourceRoot || avatar.sourceRoot,
    sourceFolder: avatar.sourceFolder,
    avatarId: avatar.id,
    avatarRelativeWikiPath: `Avatars/${slugify(avatar.name)}.md`,
    cardRecord: {
      id: cardId,
      type: 'avatar',
      cardType: 'avatar',
      name: avatar.name,
      title: `${avatar.name} Avatar`,
      lore: loreLines.join('\n'),
      text: [avatar.dossierText, avatar.lookbookText, visualSummary].filter(Boolean).map((x) => compact(x, 4000)).join('\n\n'),
      mediaKind: 'image',
      mediaLocalPath: primaryImage?.path || null,
      thumbnail: primaryImage?.path || null,
      image: primaryImage?.path ? { localPath: primaryImage.path, relativePath: primaryImage.relativePath, kind: primaryImage.imageKind } : undefined,
      stats: {
        rarity: cardProfile.rarity || 'common',
        images: images.length,
        videos: videos.length,
        models: models.length,
        documents: documents.length,
        ocrPages: ocrRecords.length,
      },
      skills: abilities.map((ability, index) => ({ id: `${cardId}-skill-${index + 1}`, name: ability, type: 'Passive', description: ability })),
      tags,
      avatarData: {
        avatarId: avatar.id,
        sourceRoot: index?.sourceRoot || avatar.sourceRoot,
        sourceFolder: avatar.sourceFolder,
        relatedNames: pickArray(avatar.relatedNames),
        roles,
        affiliations,
        specialties: pickArray(cardProfile.specialties),
        callsigns: pickArray(cardProfile.callsigns),
        visualExtraction: visual,
        cardProfile,
        imageTextExtraction: index?.imageTextExtraction,
        visualExtractionSource: index?.visualExtraction,
      },
      assets: [...images, ...videos, ...models, ...documents],
      ocrRecords,
      provenance: {
        dashboardIndexPath: options.indexPath || DEFAULT_AVATAR_INDEX,
        wikiRawIndexPath: options.wikiIndexPath || DEFAULT_WIKI_AVATAR_INDEX,
        sourceRoot: index?.sourceRoot || avatar.sourceRoot,
        generatedAt: now,
        caveat: index?.visualExtraction?.caveat,
      },
    },
  };
}

export function makeAvatarCardRecords(index, options = {}) {
  return pickArray(index?.avatars).map((avatar) => makeAvatarCardIndexRecord(avatar, index, options));
}

export function upsertAvatarCardsIntoAtlas(atlas, records) {
  let indexed = 0;
  for (const record of records) {
    const entity = atlas.upsertCardFromIndex(record);
    if (entity) indexed += 1;
  }
  return { indexed };
}

const stableHash = (value) => crypto.createHash('sha1').update(value).digest('base64url').slice(0, 24);
const atlasId = (kind, external) => `atlas-${kind}-${stableHash(`${kind}:${external}`)}`;
const relId = (fromId, relationType, toId, source = 'atlas') => atlasId('rel', `${fromId}:${relationType}:${toId}:${source}`);
const ctxId = (entityId, contextId, namespace, key, value) => atlasId('ctx-sync', `${entityId}:${contextId}:${namespace}:${key}:${stableHash(JSON.stringify(value ?? null))}`);
const sqlQuote = (value) => value === null || value === undefined ? 'NULL' : `'${String(value).replace(/'/g, "''")}'`;
const inferMime = (filePath) => {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.png') return 'image/png';
  if (ext === '.jpg' || ext === '.jpeg') return 'image/jpeg';
  if (ext === '.webp') return 'image/webp';
  if (ext === '.gif') return 'image/gif';
  if (ext === '.mp4' || ext === '.m4v') return 'video/mp4';
  if (ext === '.mov') return 'video/quicktime';
  if (ext === '.md' || ext === '.markdown') return 'text/markdown';
  if (ext === '.txt') return 'text/plain';
  return 'application/octet-stream';
};
const inferSubtype = (filePath) => {
  const mime = inferMime(filePath);
  if (mime.startsWith('image/')) return 'image';
  if (mime.startsWith('video/')) return 'video';
  if (mime.startsWith('audio/')) return 'audio';
  return path.extname(filePath).slice(1).toLowerCase() || 'file';
};

function entityUpsertSql({ id, kind, subtype, name, uri, source, pathValue, mimeType, sizeBytes, contentText, metadata, document, status = 'active', createdAt, updatedAt }) {
  const now = updatedAt || createdAt || new Date().toISOString();
  const metadataJson = JSON.stringify(metadata || {});
  const documentJson = JSON.stringify(document || {});
  return `INSERT INTO atlas_entities (id, kind, subtype, name, uri, source, path, mime_type, size_bytes, sha256, content_text, status, metadata_json, document_json, created_at, updated_at, last_seen_at)
VALUES (${sqlQuote(id)}, ${sqlQuote(kind)}, ${sqlQuote(subtype)}, ${sqlQuote(name)}, ${sqlQuote(uri)}, ${sqlQuote(source)}, ${sqlQuote(pathValue)}, ${sqlQuote(mimeType)}, ${typeof sizeBytes === 'number' ? sizeBytes : 'NULL'}, NULL, ${sqlQuote(contentText)}, ${sqlQuote(status)}, ${sqlQuote(metadataJson)}, ${sqlQuote(documentJson)}, ${sqlQuote(createdAt || now)}, ${sqlQuote(now)}, ${sqlQuote(now)})
ON CONFLICT(id) DO UPDATE SET kind=excluded.kind, subtype=COALESCE(excluded.subtype, atlas_entities.subtype), name=COALESCE(excluded.name, atlas_entities.name), uri=COALESCE(excluded.uri, atlas_entities.uri), source=COALESCE(excluded.source, atlas_entities.source), path=COALESCE(excluded.path, atlas_entities.path), mime_type=COALESCE(excluded.mime_type, atlas_entities.mime_type), size_bytes=COALESCE(excluded.size_bytes, atlas_entities.size_bytes), content_text=COALESCE(excluded.content_text, atlas_entities.content_text), status=excluded.status, metadata_json=excluded.metadata_json, document_json=excluded.document_json, updated_at=excluded.updated_at, last_seen_at=excluded.last_seen_at;`;
}

function ftsRefreshSql(id, name, kind, subtype, pathValue, contentText, metadata) {
  return `DELETE FROM atlas_entity_fts WHERE id=${sqlQuote(id)};
INSERT INTO atlas_entity_fts (id, name, kind, subtype, path, content, metadata) VALUES (${sqlQuote(id)}, ${sqlQuote(name || '')}, ${sqlQuote(kind || '')}, ${sqlQuote(subtype || '')}, ${sqlQuote(pathValue || '')}, ${sqlQuote(contentText || '')}, ${sqlQuote(JSON.stringify(metadata || {}))});`;
}

function relationshipSql(fromId, toId, relationType, source = 'avatar-dashboard', metadata = {}) {
  const id = relId(fromId, relationType, toId, source);
  const now = new Date().toISOString();
  return `INSERT INTO atlas_relationships (id, from_id, to_id, relation_type, confidence, source, metadata_json, created_at, updated_at)
VALUES (${sqlQuote(id)}, ${sqlQuote(fromId)}, ${sqlQuote(toId)}, ${sqlQuote(relationType)}, NULL, ${sqlQuote(source)}, ${sqlQuote(JSON.stringify(metadata || {}))}, ${sqlQuote(now)}, ${sqlQuote(now)})
ON CONFLICT(from_id, to_id, relation_type, source) DO UPDATE SET metadata_json=excluded.metadata_json, updated_at=excluded.updated_at;`;
}

function contextSql(entityId, key, value) {
  const contextId = 'avatar-dashboard';
  const namespace = 'hapa.avatar';
  const id = ctxId(entityId, contextId, namespace, key, value);
  const now = new Date().toISOString();
  const type = Array.isArray(value) ? 'array' : value === null ? 'null' : typeof value;
  return `INSERT OR REPLACE INTO atlas_context_attributes (id, entity_id, context_id, namespace, attr_key, value_type, value_json, source, confidence, note, supersedes_id, created_at)
VALUES (${sqlQuote(id)}, ${sqlQuote(entityId)}, ${sqlQuote(contextId)}, ${sqlQuote(namespace)}, ${sqlQuote(key)}, ${sqlQuote(type)}, ${sqlQuote(JSON.stringify(value ?? null))}, 'avatar-dashboard-sync', NULL, NULL, NULL, ${sqlQuote(now)});`;
}

export async function upsertAvatarCardsIntoAtlasSqlite(records, dbPath = DEFAULT_ATLAS_DB) {
  const sql = ['BEGIN;'];
  let indexed = 0;
  let assetLinks = 0;
  for (const record of records) {
    const cardRecord = record.cardRecord || {};
    const cardId = atlasId('card', record.cardId);
    const metadata = {
      cardId: record.cardId,
      coreName: record.coreName,
      mediaKind: record.mediaKind || cardRecord.mediaKind,
      sourceRoot: record.sourceRoot || cardRecord.avatarData?.sourceRoot,
      sourceFolder: record.sourceFolder || cardRecord.avatarData?.sourceFolder,
      avatarId: record.avatarId || cardRecord.avatarData?.avatarId,
      syncVersion: record.syncVersion,
    };
    const contentText = [record.name, cardRecord.name, cardRecord.title, cardRecord.text, cardRecord.lore, cardRecord.avatarData?.roles, cardRecord.avatarData?.affiliations, cardRecord.avatarData?.specialties, cardRecord.avatarData?.callsigns, cardRecord.tags].flat().filter(Boolean).join('\n');
    sql.push(entityUpsertSql({
      id: cardId,
      kind: 'card',
      subtype: record.cardType || cardRecord.cardType || cardRecord.type || 'avatar',
      name: record.name || cardRecord.name || record.cardId,
      uri: `hapa://card/${record.cardId}`,
      source: record.source || 'avatar-dashboard-sync',
      contentText,
      metadata,
      document: record,
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
    }));
    sql.push(ftsRefreshSql(cardId, record.name || cardRecord.name, 'card', record.cardType || 'avatar', '', contentText, metadata));
    const assetPaths = new Set([record.thumbnail, record.mediaLocalPath, cardRecord.thumbnail, cardRecord.mediaLocalPath, cardRecord.image?.localPath, ...(Array.isArray(cardRecord.assets) ? cardRecord.assets.map((asset) => typeof asset === 'string' ? asset : asset?.path) : [])].filter(Boolean));
    for (const assetPath of assetPaths) {
      const normalized = path.resolve(String(assetPath));
      const assetId = atlasId('asset', normalized);
      const subtype = inferSubtype(normalized);
      const stat = fs.existsSync(normalized) ? fs.statSync(normalized) : null;
      sql.push(entityUpsertSql({
        id: assetId,
        kind: 'asset',
        subtype,
        name: path.basename(normalized),
        uri: `file://${normalized}`,
        source: 'avatar-dashboard-sync',
        pathValue: normalized,
        mimeType: inferMime(normalized),
        sizeBytes: stat?.size,
        metadata: { referencedBy: cardId },
        document: { path: normalized },
        status: stat ? 'active' : 'missing',
      }));
      sql.push(ftsRefreshSql(assetId, path.basename(normalized), 'asset', subtype, normalized, '', { referencedBy: cardId }));
      sql.push(relationshipSql(cardId, assetId, normalized === record.thumbnail ? 'HAS_THUMBNAIL' : 'HAS_ASSET', 'avatar-dashboard-sync'));
      assetLinks += 1;
    }
    const avatarData = cardRecord.avatarData || {};
    const context = {
      avatarId: avatarData.avatarId || record.avatarId,
      sourceRoot: avatarData.sourceRoot || record.sourceRoot,
      sourceFolder: avatarData.sourceFolder || record.sourceFolder,
      relatedNames: avatarData.relatedNames,
      roles: avatarData.roles,
      affiliations: avatarData.affiliations,
      specialties: avatarData.specialties,
      callsigns: avatarData.callsigns,
      visualExtraction: avatarData.visualExtraction,
      cardProfile: avatarData.cardProfile,
      ocrRecords: cardRecord.ocrRecords,
      provenance: cardRecord.provenance,
    };
    for (const [key, value] of Object.entries(context)) {
      if (value === undefined || value === null) continue;
      if (Array.isArray(value) && value.length === 0) continue;
      sql.push(contextSql(cardId, key, value));
    }
    indexed += 1;
  }
  sql.push('COMMIT;');
  const tmp = path.join(os.tmpdir(), `hapa-avatar-atlas-${Date.now()}-${Math.random().toString(36).slice(2)}.sql`);
  await fsp.writeFile(tmp, sql.join('\n'), 'utf8');
  try {
    execFileSync('sqlite3', [dbPath, `.read ${tmp}`], { stdio: 'pipe' });
  } finally {
    await fsp.unlink(tmp).catch(() => undefined);
  }
  return { indexed, assetLinks, driver: 'sqlite3-cli' };
}

async function appendJsonIfChanged(core, record) {
  await core.ready();
  let shouldAppend = true;
  if (core.length > 0) {
    const last = await core.get(core.length - 1).catch(() => null);
    if (last) {
      try {
        const parsed = JSON.parse(Buffer.isBuffer(last) ? last.toString('utf8') : String(last));
        shouldAppend = JSON.stringify(parsed) !== JSON.stringify(record);
      } catch {
        shouldAppend = true;
      }
    }
  }
  if (shouldAppend) await core.append(JSON.stringify(record));
  return shouldAppend;
}

export async function syncAvatarCardsToHypercore(records, storageDir = DEFAULT_STORAGE_DIR) {
  await fsp.mkdir(storageDir, { recursive: true });
  const library = new Hypercore(path.join(storageDir, 'card-library'), { valueEncoding: 'utf-8' });
  await library.ready();
  const existingBlocks = [];
  for (let i = 0; i < library.length; i += 1) {
    const block = await library.get(i).catch(() => null);
    if (block != null) existingBlocks.push(Buffer.isBuffer(block) ? block.toString('utf8') : String(block));
  }
  const latestByCard = new Map();
  for (const block of existingBlocks) {
    try {
      const parsed = JSON.parse(block);
      const id = String(parsed.cardId || parsed.id || parsed.coreName || '').trim();
      if (id) latestByCard.set(id, JSON.stringify(parsed));
    } catch {}
  }

  let libraryAppended = 0;
  let cardCoresAppended = 0;
  for (const record of records) {
    const serialized = JSON.stringify(record);
    if (latestByCard.get(record.cardId) !== serialized) {
      await library.append(serialized);
      libraryAppended += 1;
    }
    const cardCore = new Hypercore(path.join(storageDir, record.coreName), { valueEncoding: 'utf-8' });
    if (await appendJsonIfChanged(cardCore, record.cardRecord)) cardCoresAppended += 1;
    await cardCore.close().catch(() => undefined);
  }
  const libraryLength = library.length;
  await library.close().catch(() => undefined);
  return { libraryAppended, cardCoresAppended, libraryLength };
}

export async function copyIndexToWikiRaw(indexPath = DEFAULT_AVATAR_INDEX, wikiIndexPath = DEFAULT_WIKI_AVATAR_INDEX) {
  await fsp.mkdir(path.dirname(wikiIndexPath), { recursive: true });
  await fsp.copyFile(indexPath, wikiIndexPath);
  return { wikiIndexPath };
}

function readFlag(args, name, fallback) {
  const idx = args.indexOf(name);
  return idx >= 0 ? args[idx + 1] : fallback;
}

export async function runCli(args = process.argv.slice(2)) {
  const indexPath = readFlag(args, '--index', process.env.HAPA_AVATAR_INDEX || DEFAULT_AVATAR_INDEX);
  const wikiIndexPath = readFlag(args, '--wiki-index', process.env.HAPA_WIKI_AVATAR_INDEX || DEFAULT_WIKI_AVATAR_INDEX);
  const atlasDb = readFlag(args, '--atlas-db', process.env.HAPA_ATLAS_DB || DEFAULT_ATLAS_DB);
  const storageDir = readFlag(args, '--storage', process.env.HAPA_STORAGE_DIR || DEFAULT_STORAGE_DIR);
  const apply = args.includes('--apply');
  const noHypercore = args.includes('--no-hypercore');
  const noAtlas = args.includes('--no-atlas');
  const index = JSON.parse(await fsp.readFile(indexPath, 'utf8'));
  const records = makeAvatarCardRecords(index, { indexPath, wikiIndexPath, generatedAt: index.generatedAt });
  const result = { indexPath, wikiIndexPath, atlasDb, storageDir, avatarCount: records.length, cardIds: records.map((r) => r.cardId) };
  if (!apply) return { ...result, dryRun: true };

  await copyIndexToWikiRaw(indexPath, wikiIndexPath);
  if (!noAtlas) {
    try {
      const atlas = new AtlasStore(atlasDb);
      await atlas.initialize();
      result.atlas = upsertAvatarCardsIntoAtlas(atlas, records);
      result.atlasStats = atlas.getStats();
      atlas.close();
    } catch (error) {
      const message = error?.message || String(error);
      if (!message.includes('NODE_MODULE_VERSION') && !message.includes('ERR_DLOPEN_FAILED')) throw error;
      result.atlas = await upsertAvatarCardsIntoAtlasSqlite(records, atlasDb);
      result.atlasFallbackReason = message.split('\n')[0];
    }
  }
  if (!noHypercore) {
    result.hypercore = await syncAvatarCardsToHypercore(records, storageDir);
  }
  return { ...result, dryRun: false };
}

if (process.argv[1] === __filename) {
  runCli().then((result) => {
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  }).catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
