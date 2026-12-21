import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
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
import { buildSeedAtlas } from './seed.js';
import type { AtlasSnapshot, GraphRepository } from './types.js';

interface LocalUserBucket {
  profile: UserProfile;
  nodes: Record<string, KnowledgeNode>;
  edges: Record<string, KnowledgeEdge>;
  scanSessions: Record<string, ScanSession>;
  activityLog: ActivityEntry[];
}

export class LocalJsonRepository implements GraphRepository {
  private readonly usersDir: string;

  constructor(baseDir: string) {
    this.usersDir = path.resolve(baseDir, 'users');
  }

  private safeFile(uid: string): string {
    const clean = uid.replace(/[^a-zA-Z0-9_-]/g, '_');
    return path.join(this.usersDir, `${clean}.json`);
  }

  private async readBucket(uid: string): Promise<LocalUserBucket | null> {
    try {
      const raw = await fs.readFile(this.safeFile(uid), 'utf8');
      return JSON.parse(raw) as LocalUserBucket;
    } catch {
      return null;
    }
  }

  private async writeBucket(uid: string, bucket: LocalUserBucket): Promise<void> {
    await fs.mkdir(this.usersDir, { recursive: true });
    const file = this.safeFile(uid);
    const tmp = `${file}.tmp`;
    await fs.writeFile(tmp, JSON.stringify(bucket, null, 2), 'utf8');
    await fs.rename(tmp, file);
  }

  async ensureUser(uid: string, email: string, displayName: string): Promise<UserProfile> {
    const existing = await this.readBucket(uid);
    if (existing) return existing.profile;

    const now = new Date().toISOString();
    const seed = buildSeedAtlas(displayName);
    const profile: UserProfile = {
      uid,
      email,
      displayName,
      rootMeNodeId: 'me',
      palette: 'thermal',
      createdAt: now,
    };

    const nodes: Record<string, KnowledgeNode> = {};
    for (const n of seed.nodes) nodes[n.id] = n;
    const edges: Record<string, KnowledgeEdge> = {};
    for (const e of seed.edges) edges[e.id] = e;

    await this.writeBucket(uid, {
      profile,
      nodes,
      edges,
      scanSessions: {},
      activityLog: [],
    });

    return profile;
  }

  private async requireBucket(uid: string): Promise<LocalUserBucket> {
    const bucket = await this.readBucket(uid);
    if (!bucket) {
      await this.ensureUser(uid, `${uid}@local.knowify`, 'James');
      const created = await this.readBucket(uid);
      if (!created) throw new Error('Failed to initialise local user bucket');
      return created;
    }
    return bucket;
  }

  async getSnapshot(uid: string): Promise<AtlasSnapshot> {
    const bucket = await this.requireBucket(uid);
    return {
      profile: bucket.profile,
      nodes: Object.values(bucket.nodes),
      edges: Object.values(bucket.edges),
      recentActivity: bucket.activityLog.slice(-20).reverse(),
    };
  }

  async createNode(uid: string, input: CreateNodeInput): Promise<KnowledgeNode> {
    const bucket = await this.requireBucket(uid);
    const now = new Date().toISOString();
    const id = input.id ?? `n-${crypto.randomUUID().slice(0, 10)}`;
    const node: KnowledgeNode = {
      ...input,
      id,
      createdAt: now,
      updatedAt: now,
    };
    bucket.nodes[id] = node;
    await this.writeBucket(uid, bucket);
    return node;
  }

  async updateNode(uid: string, nodeId: string, patch: UpdateNodeInput): Promise<KnowledgeNode | null> {
    const bucket = await this.requireBucket(uid);
    const prev = bucket.nodes[nodeId];
    if (!prev) return null;
    const updated: KnowledgeNode = {
      ...prev,
      ...patch,
      id: prev.id,
      personal: patch.personal ? { ...prev.personal, ...patch.personal } : prev.personal,
      updatedAt: new Date().toISOString(),
    };
    bucket.nodes[nodeId] = updated;
    await this.writeBucket(uid, bucket);
    return updated;
  }

  async deleteNode(
    uid: string,
    nodeId: string
  ): Promise<{ deletedNode: KnowledgeNode; deletedEdges: KnowledgeEdge[] } | null> {
    if (nodeId === 'me') return null; // Never delete the root Me anchor
    const bucket = await this.requireBucket(uid);
    const target = bucket.nodes[nodeId];
    if (!target) return null;

    delete bucket.nodes[nodeId];
    const deletedEdges: KnowledgeEdge[] = [];
    for (const [eid, edge] of Object.entries(bucket.edges)) {
      if (edge.sourceId === nodeId || edge.targetId === nodeId) {
        deletedEdges.push(edge);
        delete bucket.edges[eid];
      }
    }
    await this.writeBucket(uid, bucket);
    return { deletedNode: target, deletedEdges };
  }

  async createEdge(uid: string, input: CreateEdgeInput): Promise<KnowledgeEdge> {
    const bucket = await this.requireBucket(uid);
    // Avoid exact duplicate links
    const existing = Object.values(bucket.edges).find(
      (e) =>
        e.sourceId === input.sourceId &&
        e.targetId === input.targetId &&
        e.relation === input.relation
    );
    if (existing) return existing;

    const edge: KnowledgeEdge = {
      ...input,
      id: `e-${crypto.randomUUID().slice(0, 10)}`,
      createdAt: new Date().toISOString(),
    };
    bucket.edges[edge.id] = edge;
    await this.writeBucket(uid, bucket);
    return edge;
  }

  async deleteEdge(uid: string, edgeId: string): Promise<KnowledgeEdge | null> {
    const bucket = await this.requireBucket(uid);
    const target = bucket.edges[edgeId];
    if (!target) return null;
    delete bucket.edges[edgeId];
    await this.writeBucket(uid, bucket);
    return target;
  }

  async recordActivity(
    uid: string,
    summary: string,
    source: ActivityEntry['source'],
    inverseOps: InverseOp[]
  ): Promise<ActivityEntry> {
    const bucket = await this.requireBucket(uid);
    const entry: ActivityEntry = {
      id: `act-${crypto.randomUUID().slice(0, 10)}`,
      summary,
      source,
      inverseOps,
      createdAt: new Date().toISOString(),
      undoneAt: null,
    };
    bucket.activityLog.push(entry);
    if (bucket.activityLog.length > 100) {
      bucket.activityLog = bucket.activityLog.slice(-100);
    }
    await this.writeBucket(uid, bucket);
    return entry;
  }

  async undoActivity(uid: string, activityId?: string): Promise<{ undone: ActivityEntry } | null> {
    const bucket = await this.requireBucket(uid);
    const target = activityId
      ? bucket.activityLog.find((a) => a.id === activityId && !a.undoneAt)
      : [...bucket.activityLog].reverse().find((a) => !a.undoneAt);

    if (!target) return null;

    // Replay inverse ops in reverse order for exact rollback
    for (const op of [...target.inverseOps].reverse()) {
      if (op.op === 'delete_node') {
        delete bucket.nodes[op.nodeId];
        for (const [eid, e] of Object.entries(bucket.edges)) {
          if (e.sourceId === op.nodeId || e.targetId === op.nodeId) delete bucket.edges[eid];
        }
      } else if (op.op === 'restore_node') {
        bucket.nodes[op.node.id] = op.node;
      } else if (op.op === 'delete_edge') {
        delete bucket.edges[op.edgeId];
      } else if (op.op === 'restore_edge') {
        bucket.edges[op.edge.id] = op.edge;
      }
    }

    target.undoneAt = new Date().toISOString();
    await this.writeBucket(uid, bucket);
    return { undone: target };
  }

  async saveScanSession(uid: string, session: ScanSession): Promise<ScanSession> {
    const bucket = await this.requireBucket(uid);
    bucket.scanSessions[session.id] = session;
    await this.writeBucket(uid, bucket);
    return session;
  }

  async getScanSession(uid: string, scanId: string): Promise<ScanSession | null> {
    const bucket = await this.requireBucket(uid);
    return bucket.scanSessions[scanId] ?? null;
  }

  async markScanCommitted(uid: string, scanId: string): Promise<void> {
    const bucket = await this.requireBucket(uid);
    const s = bucket.scanSessions[scanId];
    if (!s) return;
    s.status = 'committed';
    await this.writeBucket(uid, bucket);
  }
}
