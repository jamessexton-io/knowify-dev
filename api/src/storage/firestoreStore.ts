import crypto from 'node:crypto';
import type { Firestore } from 'firebase-admin/firestore';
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

export class FirestoreRepository implements GraphRepository {
  constructor(private readonly db: Firestore) {}

  private userDoc(uid: string) {
    return this.db.collection('users').doc(uid);
  }

  async ensureUser(uid: string, email: string, displayName: string): Promise<UserProfile> {
    const ref = this.userDoc(uid);
    const snap = await ref.get();
    if (snap.exists) {
      return snap.data() as UserProfile;
    }

    const now = new Date().toISOString();
    const profile: UserProfile = {
      uid,
      email,
      displayName,
      rootMeNodeId: 'me',
      palette: 'thermal',
      createdAt: now,
    };

    const seed = buildSeedAtlas(displayName);
    const batch = this.db.batch();
    batch.set(ref, profile);
    for (const node of seed.nodes) {
      batch.set(ref.collection('nodes').doc(node.id), node);
    }
    for (const edge of seed.edges) {
      batch.set(ref.collection('edges').doc(edge.id), edge);
    }
    await batch.commit();
    return profile;
  }

  async getSnapshot(uid: string): Promise<AtlasSnapshot> {
    const ref = this.userDoc(uid);
    const [profileSnap, nodesSnap, edgesSnap, activitySnap] = await Promise.all([
      ref.get(),
      ref.collection('nodes').get(),
      ref.collection('edges').get(),
      ref.collection('activityLog').orderBy('createdAt', 'desc').limit(20).get(),
    ]);

    const profile = profileSnap.exists
      ? (profileSnap.data() as UserProfile)
      : await this.ensureUser(uid, '', 'User');

    return {
      profile,
      nodes: nodesSnap.docs.map((d) => d.data() as KnowledgeNode),
      edges: edgesSnap.docs.map((d) => d.data() as KnowledgeEdge),
      recentActivity: activitySnap.docs.map((d) => d.data() as ActivityEntry),
    };
  }

  async createNode(uid: string, input: CreateNodeInput): Promise<KnowledgeNode> {
    const now = new Date().toISOString();
    const id = input.id ?? `n-${crypto.randomUUID().slice(0, 10)}`;
    const node: KnowledgeNode = { ...input, id, createdAt: now, updatedAt: now };
    await this.userDoc(uid).collection('nodes').doc(id).set(node);
    return node;
  }

  async updateNode(uid: string, nodeId: string, patch: UpdateNodeInput): Promise<KnowledgeNode | null> {
    const ref = this.userDoc(uid).collection('nodes').doc(nodeId);
    const snap = await ref.get();
    if (!snap.exists) return null;
    const prev = snap.data() as KnowledgeNode;
    const updated: KnowledgeNode = {
      ...prev,
      ...patch,
      id: prev.id,
      personal: patch.personal ? { ...prev.personal, ...patch.personal } : prev.personal,
      updatedAt: new Date().toISOString(),
    };
    await ref.set(updated);
    return updated;
  }

  async deleteNode(
    uid: string,
    nodeId: string
  ): Promise<{ deletedNode: KnowledgeNode; deletedEdges: KnowledgeEdge[] } | null> {
    if (nodeId === 'me') return null;
    const ref = this.userDoc(uid);
    const nodeRef = ref.collection('nodes').doc(nodeId);
    const snap = await nodeRef.get();
    if (!snap.exists) return null;
    const deletedNode = snap.data() as KnowledgeNode;

    const [srcEdges, dstEdges] = await Promise.all([
      ref.collection('edges').where('sourceId', '==', nodeId).get(),
      ref.collection('edges').where('targetId', '==', nodeId).get(),
    ]);

    const seen = new Map<string, KnowledgeEdge>();
    for (const d of [...srcEdges.docs, ...dstEdges.docs]) {
      seen.set(d.id, d.data() as KnowledgeEdge);
    }

    const batch = this.db.batch();
    batch.delete(nodeRef);
    for (const eid of seen.keys()) {
      batch.delete(ref.collection('edges').doc(eid));
    }
    await batch.commit();
    return { deletedNode, deletedEdges: [...seen.values()] };
  }

  async createEdge(uid: string, input: CreateEdgeInput): Promise<KnowledgeEdge> {
    const col = this.userDoc(uid).collection('edges');
    const existing = await col
      .where('sourceId', '==', input.sourceId)
      .where('targetId', '==', input.targetId)
      .where('relation', '==', input.relation)
      .limit(1)
      .get();
    if (!existing.empty) {
      return existing.docs[0]!.data() as KnowledgeEdge;
    }

    const edge: KnowledgeEdge = {
      ...input,
      id: `e-${crypto.randomUUID().slice(0, 10)}`,
      createdAt: new Date().toISOString(),
    };
    await col.doc(edge.id).set(edge);
    return edge;
  }

  async deleteEdge(uid: string, edgeId: string): Promise<KnowledgeEdge | null> {
    const ref = this.userDoc(uid).collection('edges').doc(edgeId);
    const snap = await ref.get();
    if (!snap.exists) return null;
    await ref.delete();
    return snap.data() as KnowledgeEdge;
  }

  async recordActivity(
    uid: string,
    summary: string,
    source: ActivityEntry['source'],
    inverseOps: InverseOp[]
  ): Promise<ActivityEntry> {
    const entry: ActivityEntry = {
      id: `act-${crypto.randomUUID().slice(0, 10)}`,
      summary,
      source,
      inverseOps,
      createdAt: new Date().toISOString(),
      undoneAt: null,
    };
    await this.userDoc(uid).collection('activityLog').doc(entry.id).set(entry);
    return entry;
  }

  async undoActivity(uid: string, activityId?: string): Promise<{ undone: ActivityEntry } | null> {
    const ref = this.userDoc(uid);
    let target: ActivityEntry | null = null;

    if (activityId) {
      const snap = await ref.collection('activityLog').doc(activityId).get();
      if (snap.exists) {
        const data = snap.data() as ActivityEntry;
        if (!data.undoneAt) target = data;
      }
    } else {
      const snaps = await ref.collection('activityLog').orderBy('createdAt', 'desc').limit(15).get();
      target =
        snaps.docs.map((d) => d.data() as ActivityEntry).find((a) => !a.undoneAt) ?? null;
    }

    if (!target) return null;
    const batch = this.db.batch();
    for (const op of [...target.inverseOps].reverse()) {
      if (op.op === 'delete_node') {
        batch.delete(ref.collection('nodes').doc(op.nodeId));
      } else if (op.op === 'restore_node') {
        batch.set(ref.collection('nodes').doc(op.node.id), op.node);
      } else if (op.op === 'delete_edge') {
        batch.delete(ref.collection('edges').doc(op.edgeId));
      } else if (op.op === 'restore_edge') {
        batch.set(ref.collection('edges').doc(op.edge.id), op.edge);
      }
    }
    const undoneAt = new Date().toISOString();
    batch.update(ref.collection('activityLog').doc(target.id), { undoneAt });
    await batch.commit();
    return { undone: { ...target, undoneAt } };
  }

  async saveScanSession(uid: string, session: ScanSession): Promise<ScanSession> {
    await this.userDoc(uid).collection('scanSessions').doc(session.id).set(session);
    return session;
  }

  async getScanSession(uid: string, scanId: string): Promise<ScanSession | null> {
    const snap = await this.userDoc(uid).collection('scanSessions').doc(scanId).get();
    return snap.exists ? (snap.data() as ScanSession) : null;
  }

  async markScanCommitted(uid: string, scanId: string): Promise<void> {
    await this.userDoc(uid).collection('scanSessions').doc(scanId).update({ status: 'committed' });
  }
}
