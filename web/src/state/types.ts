import type { ThermalPaletteId } from '../pill-engine/index.ts';

export type NodeType = 'me' | 'topic' | 'person' | 'place' | 'document' | 'note';
export type MediaType = 'book' | 'film' | 'article' | 'podcast' | 'paper';
export type ReadingStatus = 'owned_unread' | 'reading' | 'finished' | 'want_to_explore';
export type EdgeRelation =
  | 'authored_by'
  | 'set_in'
  | 'lived_in'
  | 'covers_topic'
  | 'about_person'
  | 'related_to'
  | 'personal_note_on';

export interface PersonalState {
  status?: ReadingStatus;
  rating?: number;
  dateFinished?: string;
  shelfLabel?: string;
  notes?: string;
}

export interface KnowledgeNode {
  id: string;
  type: NodeType;
  title: string;
  subtitle?: string;
  synopsis?: string;
  parentId?: string | null;
  mediaType?: MediaType;
  creator?: string;
  isbn?: string;
  url?: string;
  publishedYear?: number;
  eraStartYear?: number;
  eraEndYear?: number;
  region?: string;
  geoType?: 'continent' | 'country' | 'region' | 'city';
  lat?: number;
  lng?: number;
  nationality?: string;
  personal?: PersonalState;
  createdAt: string;
  updatedAt: string;
}

export interface KnowledgeEdge {
  id: string;
  sourceId: string;
  targetId: string;
  relation: EdgeRelation;
  label?: string;
  createdAt: string;
}

export interface ActivityEntry {
  id: string;
  summary: string;
  source: 'manual' | 'scan' | 'ask_knowify' | 'bulk_drop';
  createdAt: string;
  undoneAt?: string | null;
}

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  rootMeNodeId: string;
  palette: ThermalPaletteId;
  createdAt: string;
}

export interface AtlasCapabilities {
  storageMode: 'local' | 'firestore';
  authMode: 'dev' | 'firebase';
  geminiConfigured: boolean;
}

export interface AtlasSnapshot {
  profile: UserProfile;
  nodes: KnowledgeNode[];
  edges: KnowledgeEdge[];
  recentActivity: ActivityEntry[];
  capabilities?: AtlasCapabilities;
}

export interface ScanCandidate {
  tempId: string;
  title: string;
  creator?: string;
  mediaType: MediaType;
  confidence: 'high' | 'medium' | 'low';
  frameHint?: string;
  duplicateOfNodeId?: string | null;
  eraStartYear?: number;
  eraEndYear?: number;
  publishedYear?: number;
  region?: string;
  lat?: number;
  lng?: number;
  synopsis?: string;
  suggestedTopics: string[];
  suggestedPeople: string[];
  suggestedPlaces: string[];
}

export interface ScanSession {
  id: string;
  shelfLabel?: string;
  sourceType: 'video' | 'photo' | 'batch_text';
  status: 'pending_review' | 'committed';
  candidates: ScanCandidate[];
  createdAt: string;
}

export type AtlasLens = 'graph' | 'timeline' | 'taxonomy' | 'map' | 'capture';
export type TimelineGroupBy = 'region' | 'topic' | 'status' | 'creator';
export type TimelineBarEntity = 'document' | 'person' | 'topic' | 'place';
export type TaxonomyPivot = 'topic' | 'region' | 'status';

export interface ViewCommand {
  lens?: AtlasLens;
  filterTypes?: NodeType[];
  filterStatus?: 'all' | ReadingStatus;
  timelineGroupBy?: TimelineGroupBy;
  timelineBarEntity?: TimelineBarEntity;
  mapEraWindow?: [number, number] | null;
  focusNodeId?: string | null;
  highlightNodeIds?: string[];
  searchQuery?: string;
  reset?: boolean;
}

export interface ViewState {
  lens: AtlasLens;
  palette: ThermalPaletteId;
  filterTypes: NodeType[]; // empty = all types
  filterStatus: 'all' | ReadingStatus;
  searchQuery: string;
  timelineGroupBy: TimelineGroupBy;
  timelineBarEntity: TimelineBarEntity;
  taxonomyPivot: TaxonomyPivot;
  mapEraWindow: [number, number] | null;
  focusNodeId: string | null;
  highlightNodeIds: string[];
}

export const INITIAL_VIEW_STATE: ViewState = {
  lens: 'graph',
  palette: 'thermal',
  filterTypes: [],
  filterStatus: 'all',
  searchQuery: '',
  timelineGroupBy: 'region',
  timelineBarEntity: 'document',
  taxonomyPivot: 'topic',
  mapEraWindow: null,
  focusNodeId: null,
  highlightNodeIds: [],
};

export function applyViewCommand(prev: ViewState, cmd: ViewCommand): ViewState {
  if (cmd.reset) {
    return {
      ...INITIAL_VIEW_STATE,
      lens: cmd.lens ?? prev.lens,
      palette: prev.palette,
    };
  }
  return {
    ...prev,
    lens: cmd.lens ?? prev.lens,
    filterTypes: cmd.filterTypes ?? prev.filterTypes,
    filterStatus: cmd.filterStatus ?? prev.filterStatus,
    timelineGroupBy: cmd.timelineGroupBy ?? prev.timelineGroupBy,
    timelineBarEntity: cmd.timelineBarEntity ?? prev.timelineBarEntity,
    mapEraWindow: cmd.mapEraWindow !== undefined ? cmd.mapEraWindow : prev.mapEraWindow,
    focusNodeId: cmd.focusNodeId !== undefined ? cmd.focusNodeId : prev.focusNodeId,
    highlightNodeIds: cmd.highlightNodeIds ?? prev.highlightNodeIds,
    searchQuery: cmd.searchQuery !== undefined ? cmd.searchQuery : prev.searchQuery,
  };
}

export function formatYear(year?: number): string {
  if (year === undefined || year === null) return '';
  if (year < 0) return `${Math.abs(year)} BCE`;
  return `${year}`;
}

export function filterNodes(nodes: KnowledgeNode[], view: ViewState): KnowledgeNode[] {
  const q = view.searchQuery.trim().toLowerCase();
  return nodes.filter((n) => {
    if (view.filterTypes.length > 0 && n.type !== 'me' && !view.filterTypes.includes(n.type)) {
      return false;
    }
    if (view.filterStatus !== 'all' && n.type === 'document') {
      if (n.personal?.status !== view.filterStatus) return false;
    }
    if (q) {
      const hay = `${n.title} ${n.subtitle ?? ''} ${n.creator ?? ''} ${n.region ?? ''} ${n.synopsis ?? ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}
