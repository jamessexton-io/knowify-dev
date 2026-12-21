import type {
  ActivityEntry,
  CreateEdgeInput,
  CreateNodeInput,
  InverseOp,
  KnowledgeEdge,
  KnowledgeNode,
  ScanSession,
  UpdateNodeInput,
  UserProfile,
} from '../domain/schemas.js';

export interface AtlasSnapshot {
  profile: UserProfile;
  nodes: KnowledgeNode[];
  edges: KnowledgeEdge[];
  recentActivity: ActivityEntry[];
}

export interface GraphRepository {
  ensureUser(uid: string, email: string, displayName: string): Promise<UserProfile>;
  getSnapshot(uid: string): Promise<AtlasSnapshot>;
  createNode(uid: string, input: CreateNodeInput): Promise<KnowledgeNode>;
  updateNode(uid: string, nodeId: string, patch: UpdateNodeInput): Promise<KnowledgeNode | null>;
  deleteNode(uid: string, nodeId: string): Promise<{ deletedNode: KnowledgeNode; deletedEdges: KnowledgeEdge[] } | null>;
  createEdge(uid: string, input: CreateEdgeInput): Promise<KnowledgeEdge>;
  deleteEdge(uid: string, edgeId: string): Promise<KnowledgeEdge | null>;
  recordActivity(
    uid: string,
    summary: string,
    source: ActivityEntry['source'],
    inverseOps: InverseOp[]
  ): Promise<ActivityEntry>;
  undoActivity(uid: string, activityId?: string): Promise<{ undone: ActivityEntry } | null>;
  saveScanSession(uid: string, session: ScanSession): Promise<ScanSession>;
  getScanSession(uid: string, scanId: string): Promise<ScanSession | null>;
  markScanCommitted(uid: string, scanId: string): Promise<void>;
}
