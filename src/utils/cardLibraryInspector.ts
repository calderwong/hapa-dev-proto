import type { CardIndexEntry } from '../types/cardIndexEntry.ts';
import type {
  MasterCardMediaSample,
  MasterCardQualityEvaluation,
  MasterCardRelationshipSample,
  MasterCardSourceRef,
} from '../types/masterCardLibrary.ts';

export type CardLibraryInspectorSourceMode = 'dev-proto-live' | 'external-master-ledger' | 'promoted-imported';

export type CardLibraryInspectorActionId =
  | 'copyIds'
  | 'copySourcePath'
  | 'openSourcePath'
  | 'rebuildProjection'
  | 'editLocalOverlay'
  | 'promoteImport'
  | 'queueFollowup';

export type CardLibraryInspectorAction = {
  id: CardLibraryInspectorActionId;
  label: string;
  enabled: boolean;
  reason?: string;
};

export type CardLibraryInspectorModel = {
  cardId: string;
  title: string;
  sourceMode: CardLibraryInspectorSourceMode;
  readOnly: boolean;
  sourceLabel: string;
  masterCardId?: string;
  stableKey?: string;
  typeId?: string;
  typeName?: string;
  sourceGroups: string[];
  sourceRefs: MasterCardSourceRef[];
  primarySourcePath?: string;
  tags: string[];
  schemaVersions: string[];
  qualityGrade?: string;
  qualityRank?: number;
  qualityEvaluation?: MasterCardQualityEvaluation;
  qualityGateSummary: Array<{ gate: string; passed: boolean }>;
  validationState?: string;
  validationWarnings: string[];
  validationMissing: string[];
  overlays: Array<{ key: string; schemaVersion?: string; updatedAt?: string; label: string }>;
  mediaCounts: { imageCount: number; videoCount: number; audioCount: number; assetCount: number };
  mediaSamples: MasterCardMediaSample[];
  relationshipCounts: { inboundCount: number; outboundCount: number };
  relationshipClasses: Array<{ label: string; count: number }>;
  relationshipSamples: MasterCardRelationshipSample[];
  actions: CardLibraryInspectorAction[];
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);

const stringValue = (value: unknown): string | undefined => {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
};

const numberValue = (value: unknown): number | undefined =>
  typeof value === 'number' && Number.isFinite(value) ? value : undefined;

const recordValue = (value: unknown): Record<string, unknown> => (isRecord(value) ? value : {});

const firstString = (...values: unknown[]): string | undefined => {
  for (const value of values) {
    const text = stringValue(value);
    if (text) return text;
  }
  return undefined;
};

const uniqueStrings = (...values: unknown[]): string[] => {
  const out: string[] = [];
  const seen = new Set<string>();
  const visit = (value: unknown) => {
    if (Array.isArray(value)) {
      for (const item of value) visit(item);
      return;
    }
    if (isRecord(value)) {
      visit(value.label);
      visit(value.name);
      visit(value.title);
      visit(value.id);
      return;
    }
    const text = stringValue(value);
    if (!text) return;
    const key = text.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    out.push(text);
  };
  for (const value of values) visit(value);
  return out;
};

const sourceRefsFrom = (...values: unknown[]): MasterCardSourceRef[] => {
  const refs: MasterCardSourceRef[] = [];
  for (const value of values) {
    if (!Array.isArray(value)) continue;
    for (const item of value) {
      if (!isRecord(item)) continue;
      const sourceId = firstString(item.sourceId, item.source, item.sourceGroup);
      if (!sourceId) continue;
      refs.push({
        sourceId,
        localId: firstString(item.localId, item.id),
        rawType: firstString(item.rawType, item.rawLabel),
        path: firstString(item.path),
        uri: firstString(item.uri),
        observedAt: firstString(item.observedAt, item.updatedAt, item.createdAt),
      });
    }
  }
  return refs;
};

const mediaCountsFrom = (card: CardIndexEntry, raw: Record<string, unknown>, rec: Record<string, unknown>) => {
  const rawMedia = recordValue(raw.media);
  const recMedia = recordValue(rec.media);
  const counts = recordValue(raw.mediaCounts);
  return {
    imageCount: numberValue(card.mediaCounts?.imageCount) ?? numberValue(rawMedia.imageCount) ?? numberValue(recMedia.imageCount) ?? numberValue(counts.imageCount) ?? numberValue((card as any).imageCount) ?? 0,
    videoCount: numberValue(card.mediaCounts?.videoCount) ?? numberValue(rawMedia.videoCount) ?? numberValue(recMedia.videoCount) ?? numberValue(counts.videoCount) ?? 0,
    audioCount: numberValue(card.mediaCounts?.audioCount) ?? numberValue(rawMedia.audioCount) ?? numberValue(recMedia.audioCount) ?? numberValue(counts.audioCount) ?? 0,
    assetCount: numberValue(card.mediaCounts?.assetCount) ?? numberValue(rawMedia.assetCount) ?? numberValue(recMedia.assetCount) ?? numberValue(counts.assetCount) ?? 0,
  };
};

const mediaSamplesFrom = (...values: unknown[]): MasterCardMediaSample[] => {
  const samples: MasterCardMediaSample[] = [];
  for (const value of values) {
    const media = recordValue(value);
    const rawSamples = Array.isArray(media.samples) ? media.samples : [];
    for (const sample of rawSamples) {
      if (!isRecord(sample)) continue;
      const item = {
        kind: firstString(sample.kind),
        path: firstString(sample.path),
        mime: firstString(sample.mime),
        bytes: numberValue(sample.bytes),
      };
      if (item.kind || item.path || item.mime || typeof item.bytes === 'number') samples.push(item);
    }
  }
  return samples.slice(0, 8);
};

const relationshipsFrom = (card: CardIndexEntry, raw: Record<string, unknown>, rec: Record<string, unknown>) => {
  const rawRelationships = recordValue(raw.relationships);
  const recRelationships = recordValue(rec.relationships);
  const byClass = recordValue(rawRelationships.byClass);
  const sourceClass = Object.keys(byClass).length > 0 ? byClass : recordValue(recRelationships.byClass);
  const classes = Object.entries(sourceClass)
    .map(([label, count]) => ({ label, count: numberValue(count) ?? 0 }))
    .filter((item) => item.label)
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
  const samples = [
    ...(Array.isArray(rawRelationships.samples) ? rawRelationships.samples : []),
    ...(Array.isArray(recRelationships.samples) ? recRelationships.samples : []),
  ]
    .filter(isRecord)
    .map((sample) => ({
      from: firstString(sample.from),
      fromTitle: firstString(sample.fromTitle),
      relation: firstString(sample.relation),
      relationClass: firstString(sample.relationClass),
      to: firstString(sample.to),
      toTitle: firstString(sample.toTitle),
      sourceId: firstString(sample.sourceId),
    }))
    .slice(0, 6);

  return {
    counts: {
      inboundCount: numberValue(card.relationshipCounts?.inboundCount) ?? numberValue(rawRelationships.inboundCount) ?? numberValue(recRelationships.inboundCount) ?? 0,
      outboundCount: numberValue(card.relationshipCounts?.outboundCount) ?? numberValue(rawRelationships.outboundCount) ?? numberValue(recRelationships.outboundCount) ?? 0,
    },
    classes,
    samples,
  };
};

const overlaysFrom = (...values: unknown[]) => {
  const source = values.find((value) => isRecord(value) && Object.keys(value).length > 0);
  if (!isRecord(source)) return [];
  return Object.entries(source).map(([key, value]) => {
    const rec = recordValue(value);
    const sample = recordValue(rec.sample);
    return {
      key,
      schemaVersion: firstString(rec.schemaVersion, sample.schemaVersion),
      updatedAt: firstString(rec.updatedAt, sample.updatedAt),
      label: firstString(rec.label, rec.name, sample.label, sample.name) || key,
    };
  });
};

const qualityEvaluationFrom = (...values: unknown[]): MasterCardQualityEvaluation | undefined => {
  const found = values.find(isRecord);
  return found as MasterCardQualityEvaluation | undefined;
};

const qualityGateSummaryFrom = (qualityEvaluation?: MasterCardQualityEvaluation) => {
  const gates = recordValue(qualityEvaluation?.gates);
  return Object.entries(gates)
    .map(([gate, passed]) => ({ gate, passed: passed === true }))
    .sort((a, b) => a.gate.localeCompare(b.gate));
};

const validationList = (validation: Record<string, unknown>, key: string): string[] =>
  uniqueStrings(validation[key]);

const isDevProtoSource = (sourceGroups: string[], sourceRefs: MasterCardSourceRef[], card: CardIndexEntry): boolean => {
  const values = [
    ...sourceGroups,
    ...sourceRefs.map((ref) => ref.sourceId),
    card.provider,
    card.coreName,
  ]
    .filter(Boolean)
    .map((value) => String(value).toLowerCase());
  return values.some((value) => value.includes('hapa-dev-proto') || value.includes('hapadevproto'));
};

export const buildCardLibraryInspectorModel = (card: CardIndexEntry): CardLibraryInspectorModel => {
  const raw = recordValue(card.raw);
  const rec = recordValue(card.cardRecord);
  const rawValidation = recordValue(raw.validation);
  const recValidation = recordValue(rec.validation);
  const rawImport = recordValue(raw.masterLedgerImport);
  const recImport = recordValue(rec.masterLedgerImport);
  const qualityEvaluation = qualityEvaluationFrom(raw.qualityEvaluation, rec.qualityEvaluation, (card as any).qualityEvaluation);
  const sourceRefs = sourceRefsFrom(card.sourceRefs, raw.sourceRefs, rec.sourceRefs);
  const sourceGroups = uniqueStrings(card.sourceGroups, raw.sourceGroups, rec.sourceGroups, card.provider);
  const masterCardId = firstString(card.masterCardId, raw.masterCardId, rec.masterCardId);
  const stableKey = firstString(card.stableKey, raw.stableKey, rec.stableKey);
  const projectionOnly = rawImport.projectionOnly === true || recImport.projectionOnly === true || raw.projectionOnly === true;
  const devProto = isDevProtoSource(sourceGroups, sourceRefs, card);
  const sourceMode: CardLibraryInspectorSourceMode =
    masterCardId && projectionOnly
      ? 'external-master-ledger'
      : masterCardId && devProto
        ? 'promoted-imported'
        : masterCardId
          ? 'external-master-ledger'
          : 'dev-proto-live';
  const readOnly = sourceMode === 'external-master-ledger';
  const relationships = relationshipsFrom(card, raw, rec);
  const mediaCounts = mediaCountsFrom(card, raw, rec);
  const primarySourcePath = sourceRefs.find((ref) => ref.path || ref.uri)?.path || sourceRefs.find((ref) => ref.path || ref.uri)?.uri;

  return {
    cardId: card.cardId,
    title: firstString(card.name, raw.title, raw.name, rec.title, rec.name) || 'Untitled Card',
    sourceMode,
    readOnly,
    sourceLabel:
      sourceMode === 'dev-proto-live'
        ? 'Dev Proto Live Card'
        : sourceMode === 'promoted-imported'
          ? 'Promoted / Imported Card'
          : 'External Master Ledger Card',
    masterCardId,
    stableKey,
    typeId: firstString(card.masterTypeId, raw.typeId, rec.typeId, card.cardType, raw.cardType),
    typeName: firstString(card.masterTypeName, raw.typeName, rec.typeName, card.cardType, raw.cardType),
    sourceGroups,
    sourceRefs,
    primarySourcePath,
    tags: uniqueStrings(card.tags, raw.tags, rec.tags),
    schemaVersions: uniqueStrings(card.schemaVersions, raw.schemaVersions, rec.schemaVersions, raw.schemaVersion, rec.schemaVersion),
    qualityGrade: firstString(card.qualityGrade, raw.qualityGrade, rec.qualityGrade, qualityEvaluation?.grade, raw.grade, rec.grade),
    qualityRank: numberValue(card.qualityRank) ?? numberValue(raw.qualityRank) ?? numberValue(rec.qualityRank) ?? numberValue(qualityEvaluation?.rank),
    qualityEvaluation,
    qualityGateSummary: qualityGateSummaryFrom(qualityEvaluation),
    validationState: firstString(card.validationState, raw.validationState, rec.validationState, rawValidation.state, recValidation.state),
    validationWarnings: uniqueStrings(validationList(rawValidation, 'warnings'), validationList(recValidation, 'warnings')),
    validationMissing: uniqueStrings(validationList(rawValidation, 'missing'), validationList(recValidation, 'missing')),
    overlays: overlaysFrom(raw.overlays, rec.overlays, (card as any).overlays),
    mediaCounts,
    mediaSamples: mediaSamplesFrom(raw.media, rec.media),
    relationshipCounts: relationships.counts,
    relationshipClasses: relationships.classes,
    relationshipSamples: relationships.samples,
    actions: [
      { id: 'copyIds', label: 'Copy IDs', enabled: true },
      { id: 'copySourcePath', label: 'Copy Source', enabled: !!primarySourcePath, reason: primarySourcePath ? undefined : 'No source path available' },
      { id: 'openSourcePath', label: 'Open Source', enabled: !!primarySourcePath, reason: primarySourcePath ? undefined : 'No source path available' },
      { id: 'rebuildProjection', label: 'Rebuild Projection', enabled: true },
      { id: 'editLocalOverlay', label: 'Edit Tags / Notes', enabled: !readOnly, reason: readOnly ? 'External ledger cards require a local overlay or promotion first' : undefined },
      { id: 'promoteImport', label: readOnly ? 'Promote / Import' : 'Already Local', enabled: readOnly, reason: readOnly ? undefined : 'Card is already local or promoted' },
      { id: 'queueFollowup', label: 'Queue Follow-up', enabled: true },
    ],
  };
};
