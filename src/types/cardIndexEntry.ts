import type { CardLibraryFacetMetadata, MasterCardSourceRef } from './masterCardLibrary.ts';

export interface CardIndexEntry {
  cardId: string;
  createdAt: string;

  cardType?: 'standard' | 'set' | 'merged-set' | 'pet' | 'system';
  name?: string;

  threadId?: string;
  messageId?: string;
  provider?: string;
  model?: string;

  coreName?: string;
  coreKey?: string;
  coreDiscoveryKey?: string;

  thumbnail?: string;
  mediaKind?: 'image' | 'video' | 'audio' | 'message' | 'pet';
  mediaLocalPath?: string;
  representativeThumbnail?: string;
  representativeMediaLocalPath?: string;
  representativeMediaKind?: 'image' | 'video' | 'audio';
  mediaRemoteUrl?: string;
  mediaMimeType?: string;
  subType?: string;

  tier?: number;

  messageContent?: string;
  messageRole?: 'user' | 'model';
  attachmentCount?: number;

  hasVideo?: boolean;
  derivedGif?: { localPath: string; cardId: string };

  cardRecord?: any;
  raw?: any;

  parentCardId?: string;

  memberOfSets?: Array<{ setCardId: string; setName?: string; joinedAt: string; addedBy: string }>;
  containedCards?: Array<{ cardId: string; cardName?: string; addedAt: string; order?: number }>;
  containedCardCount?: number;
  skills?: Array<{ id: string; name: string; type: string; description: string; icon?: string }>;

  description?: string;
  rates?: any[];
  rateSummary?: any;

  masterCardId?: string;
  stableKey?: string;
  masterTypeId?: string;
  masterTypeName?: string;
  rawTypeLabels?: string[];
  sourceGroups?: string[];
  sourceRefs?: MasterCardSourceRef[];
  tags?: string[];
  schemaVersions?: string[];
  qualityGrade?: string;
  qualityRank?: number;
  validationState?: string;
  mediaCounts?: {
    imageCount: number;
    videoCount: number;
    audioCount: number;
    assetCount: number;
  };
  relationshipCounts?: {
    inboundCount: number;
    outboundCount: number;
  };
  searchText?: string;
  masterFacetMetadata?: CardLibraryFacetMetadata;

  [key: string]: any;
}
