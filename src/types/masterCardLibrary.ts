export type MasterCardQualityGrade =
  | 'Ephemeral'
  | 'Common'
  | 'Uncommon'
  | 'Rare'
  | 'Unique'
  | 'Epic'
  | 'Legendary'
  | 'Mythic'
  | 'Protocol'
  | string;

export type MasterCardSourceRef = {
  sourceId: string;
  localId?: string;
  rawType?: string;
  path?: string;
  uri?: string;
  observedAt?: string;
};

export type MasterCardMediaSample = {
  kind?: string;
  path?: string;
  mime?: string;
  bytes?: number;
};

export type MasterCardMediaSummary = {
  imageCount: number;
  videoCount: number;
  audioCount: number;
  assetCount: number;
  weightBytes?: number;
  imageWeightBytes?: number;
  videoWeightBytes?: number;
  audioWeightBytes?: number;
  assetWeightBytes?: number;
  primaryPath?: string;
  samples?: MasterCardMediaSample[];
};

export type MasterCardRelationshipSample = {
  from?: string;
  fromTitle?: string;
  relation?: string;
  relationClass?: string;
  to?: string;
  toTitle?: string;
  sourceId?: string;
};

export type MasterCardRelationshipSummary = {
  inboundCount: number;
  outboundCount: number;
  byRelation?: Record<string, number>;
  byClass?: Record<string, number>;
  samples?: MasterCardRelationshipSample[];
};

export type MasterCardValidationSummary = {
  state?: string;
  missing?: string[];
  warnings?: string[];
};

export type MasterCardQualityEvaluation = {
  rubricVersion?: string;
  evaluatedAt?: string;
  previousGrade?: MasterCardQualityGrade;
  grade?: MasterCardQualityGrade;
  rank?: number;
  nextGate?: string;
  firstMissingGate?: string;
  gates?: Record<string, boolean>;
  missingByGate?: Record<string, string[]>;
  evidence?: Record<string, unknown>;
  [key: string]: unknown;
};

export type MasterCardLibraryRecord = {
  masterCardId: string;
  stableKey?: string;
  title?: string;
  typeId?: string;
  typeName?: string;
  qualityGrade?: MasterCardQualityGrade;
  qualityRank?: number;
  status?: string;
  summary?: string;
  excerpt?: string;
  tags?: string[];
  rawTypeLabels?: string[];
  sourceGroups?: string[];
  sourceRefs?: MasterCardSourceRef[];
  media?: MasterCardMediaSummary;
  relationships?: MasterCardRelationshipSummary;
  overlays?: Record<string, unknown>;
  validation?: MasterCardValidationSummary;
  qualityEvaluation?: MasterCardQualityEvaluation;
  createdAt?: string;
  updatedAt?: string;
  searchText?: string;
  stableKeyDigest?: string;
  raw?: unknown;
};

export type CardLibraryFacetMetadata = {
  masterCardId?: string;
  stableKey?: string;
  typeId?: string;
  typeName?: string;
  rawTypeLabels: string[];
  sourceGroups: string[];
  sourceRefs: MasterCardSourceRef[];
  tags: string[];
  schemaVersions: string[];
  qualityGrade?: MasterCardQualityGrade;
  qualityRank?: number;
  validationState?: string;
  mediaCounts: Pick<MasterCardMediaSummary, 'imageCount' | 'videoCount' | 'audioCount' | 'assetCount'>;
  relationshipCounts: Pick<MasterCardRelationshipSummary, 'inboundCount' | 'outboundCount'>;
  searchText?: string;
};
