import crypto from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { runAskKnowify } from '../ai/askKnowify.js';
import { hasLiveGemini } from '../ai/client.js';
import { parseAndEnrichBatchLines, scanMediaFile } from '../ai/shelfScanner.js';
import { config } from '../config.js';
import {
  CreateEdgeInputSchema,
  CreateNodeInputSchema,
  ReadingStatusSchema,
  ScanCandidateSchema,
  UpdateNodeInputSchema,
  type InverseOp,
  type ScanSession,
} from '../domain/schemas.js';
import type { GraphRepository } from '../storage/types.js';

const uploadDisk = multer({
  dest: path.join(os.tmpdir(), 'knowify-uploads'),
  limits: { fileSize: 100 * 1024 * 1024 },
});

const uploadMem = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 },
});

export function createAtlasRouter(repo: GraphRepository): Router {
  const router = Router();

  router.get('/health', (_req, res) => {
    res.json({
      ok: true,
      storageMode: config.storageMode,
      authMode: config.authMode,
      geminiConfigured: hasLiveGemini(),
    });
  });

  router.get('/atlas', async (req, res) => {
    const user = req.user!;
    await repo.ensureUser(user.uid, user.email, user.displayName);
    const snapshot = await repo.getSnapshot(user.uid);
    res.json({
      ...snapshot,
      capabilities: {
        storageMode: config.storageMode,
        authMode: config.authMode,
        geminiConfigured: hasLiveGemini(),
      },
    });
  });

  router.post('/nodes', async (req, res) => {
    const parsed = CreateNodeInputSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid node payload', details: parsed.error.flatten() });
      return;
    }
    const uid = req.user!.uid;
    const node = await repo.createNode(uid, parsed.data);
    const activity = await repo.recordActivity(uid, `Added "${node.title}"`, 'manual', [
      { op: 'delete_node', nodeId: node.id },
    ]);
    res.status(201).json({ node, activity });
  });

  router.patch('/nodes/:id', async (req, res) => {
    const parsed = UpdateNodeInputSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid update payload', details: parsed.error.flatten() });
      return;
    }
    const uid = req.user!.uid;
    const snapshot = await repo.getSnapshot(uid);
    const prev = snapshot.nodes.find((n) => n.id === req.params.id);
    if (!prev) {
      res.status(404).json({ error: 'Node not found' });
      return;
    }
    const node = await repo.updateNode(uid, req.params.id, parsed.data);
    const activity = await repo.recordActivity(uid, `Updated "${prev.title}"`, 'manual', [
      { op: 'restore_node', node: prev },
    ]);
    res.json({ node, activity });
  });

  router.delete('/nodes/:id', async (req, res) => {
    const uid = req.user!.uid;
    const result = await repo.deleteNode(uid, req.params.id);
    if (!result) {
      res.status(404).json({ error: 'Node not found or protected root node' });
      return;
    }
    const inverseOps: InverseOp[] = [
      { op: 'restore_node', node: result.deletedNode },
      ...result.deletedEdges.map((edge): InverseOp => ({ op: 'restore_edge', edge })),
    ];
    const activity = await repo.recordActivity(
      uid,
      `Deleted "${result.deletedNode.title}"`,
      'manual',
      inverseOps
    );
    res.json({ deletedId: result.deletedNode.id, activity });
  });

  router.post('/edges', async (req, res) => {
    const parsed = CreateEdgeInputSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid edge payload', details: parsed.error.flatten() });
      return;
    }
    const uid = req.user!.uid;
    const edge = await repo.createEdge(uid, parsed.data);
    const activity = await repo.recordActivity(uid, `Linked nodes (${edge.relation})`, 'manual', [
      { op: 'delete_edge', edgeId: edge.id },
    ]);
    res.status(201).json({ edge, activity });
  });

  router.delete('/edges/:id', async (req, res) => {
    const uid = req.user!.uid;
    const removed = await repo.deleteEdge(uid, req.params.id);
    if (!removed) {
      res.status(404).json({ error: 'Edge not found' });
      return;
    }
    const activity = await repo.recordActivity(uid, 'Removed link', 'manual', [
      { op: 'restore_edge', edge: removed },
    ]);
    res.json({ deletedId: removed.id, activity });
  });

  router.post('/undo', async (req, res) => {
    const uid = req.user!.uid;
    const activityId = typeof req.body?.activityId === 'string' ? req.body.activityId : undefined;
    const result = await repo.undoActivity(uid, activityId);
    if (!result) {
      res.status(404).json({ error: 'Nothing left to undo' });
      return;
    }
    const snapshot = await repo.getSnapshot(uid);
    res.json({ undone: result.undone, snapshot });
  });

  // Bulk Capture: Video or Photo bookshelf scan
  router.post('/capture/scan', uploadDisk.single('file'), async (req, res) => {
    const uid = req.user!.uid;
    const file = req.file;
    if (!file) {
      res.status(400).json({ error: 'Attach a bookshelf video or photo file.' });
      return;
    }
    const shelfLabel = typeof req.body?.shelfLabel === 'string' ? req.body.shelfLabel.trim() : undefined;
    const snapshot = await repo.getSnapshot(uid);
    const scan = await scanMediaFile(file.path, file.mimetype, snapshot.nodes);

    const session: ScanSession = {
      id: `scan-${crypto.randomUUID().slice(0, 8)}`,
      shelfLabel,
      sourceType: file.mimetype.startsWith('video/') ? 'video' : 'photo',
      status: 'pending_review',
      candidates: scan.candidates,
      createdAt: new Date().toISOString(),
    };
    await repo.saveScanSession(uid, session);
    res.json({ session, engine: scan.engine, note: scan.note });
  });

  // Bulk Capture: Rapid multi-line paste (titles, ISBNs, URLs)
  router.post('/capture/batch', async (req, res) => {
    const rawText = typeof req.body?.text === 'string' ? req.body.text : '';
    const shelfLabel = typeof req.body?.shelfLabel === 'string' ? req.body.shelfLabel.trim() : undefined;
    if (!rawText.trim()) {
      res.status(400).json({ error: 'Provide at least one title, ISBN, or URL.' });
      return;
    }
    const uid = req.user!.uid;
    const snapshot = await repo.getSnapshot(uid);
    const result = await parseAndEnrichBatchLines(rawText, snapshot.nodes);

    const session: ScanSession = {
      id: `scan-${crypto.randomUUID().slice(0, 8)}`,
      shelfLabel,
      sourceType: 'batch_text',
      status: 'pending_review',
      candidates: result.candidates,
      createdAt: new Date().toISOString(),
    };
    await repo.saveScanSession(uid, session);
    res.json({ session, engine: result.engine });
  });

  // Commit reviewed candidates + auto-create linked Topics, People, and Places in one undoable batch
  const CommitScanBodySchema = z.object({
    candidates: z.array(ScanCandidateSchema),
    defaultStatus: ReadingStatusSchema.default('owned_unread'),
    shelfLabel: z.string().max(80).optional(),
  });

  router.post('/capture/commit/:scanId', async (req, res) => {
    const parsed = CommitScanBodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid commit payload', details: parsed.error.flatten() });
      return;
    }
    const uid = req.user!.uid;
    const snapshot = await repo.getSnapshot(uid);
    const nodeByKey = new Map<string, string>();
    for (const n of snapshot.nodes) {
      nodeByKey.set(`${n.type}:${n.title.trim().toLowerCase()}`, n.id);
    }

    const inverseOps: InverseOp[] = [];
    const createdNodeIds: string[] = [];

    const ensureAuxNode = async (
      type: 'topic' | 'person' | 'place',
      title: string,
      region?: string
    ): Promise<string> => {
      const key = `${type}:${title.trim().toLowerCase()}`;
      const existingId = nodeByKey.get(key);
      if (existingId) return existingId;
      const node = await repo.createNode(uid, {
        type,
        title: title.trim(),
        region,
        parentId: type === 'topic' ? null : undefined,
      });
      nodeByKey.set(key, node.id);
      createdNodeIds.push(node.id);
      inverseOps.push({ op: 'delete_node', nodeId: node.id });
      return node.id;
    };

    for (const cand of parsed.data.candidates) {
      const doc = await repo.createNode(uid, {
        type: 'document',
        mediaType: cand.mediaType,
        title: cand.title,
        creator: cand.creator,
        publishedYear: cand.publishedYear,
        eraStartYear: cand.eraStartYear,
        eraEndYear: cand.eraEndYear,
        region: cand.region,
        lat: cand.lat,
        lng: cand.lng,
        synopsis: cand.synopsis,
        personal: {
          status: parsed.data.defaultStatus,
          shelfLabel: parsed.data.shelfLabel,
        },
      });
      createdNodeIds.push(doc.id);
      inverseOps.push({ op: 'delete_node', nodeId: doc.id });

      for (const topicTitle of cand.suggestedTopics) {
        if (!topicTitle.trim()) continue;
        const tid = await ensureAuxNode('topic', topicTitle, cand.region);
        const edge = await repo.createEdge(uid, { sourceId: doc.id, targetId: tid, relation: 'covers_topic' });
        inverseOps.push({ op: 'delete_edge', edgeId: edge.id });
      }
      for (const personName of cand.suggestedPeople) {
        if (!personName.trim()) continue;
        const pid = await ensureAuxNode('person', personName, cand.region);
        const edge = await repo.createEdge(uid, { sourceId: doc.id, targetId: pid, relation: 'authored_by' });
        inverseOps.push({ op: 'delete_edge', edgeId: edge.id });
      }
      for (const placeName of cand.suggestedPlaces) {
        if (!placeName.trim()) continue;
        const gid = await ensureAuxNode('place', placeName, cand.region);
        const edge = await repo.createEdge(uid, { sourceId: doc.id, targetId: gid, relation: 'set_in' });
        inverseOps.push({ op: 'delete_edge', edgeId: edge.id });
      }
    }

    await repo.markScanCommitted(uid, req.params.scanId);
    const activity = await repo.recordActivity(
      uid,
      `Imported ${parsed.data.candidates.length} item${parsed.data.candidates.length > 1 ? 's' : ''} via Bulk Capture`,
      'scan',
      inverseOps
    );

    const updatedSnapshot = await repo.getSnapshot(uid);
    res.json({ createdNodeIds, activity, snapshot: updatedSnapshot });
  });

  // Ask Knowify: text or push-to-talk audio commands
  router.post('/ask', uploadMem.single('audio'), async (req, res) => {
    const uid = req.user!.uid;
    const text = typeof req.body?.text === 'string' ? req.body.text : undefined;
    const audio = req.file;
    if (!text?.trim() && !audio) {
      res.status(400).json({ error: 'Provide a text prompt or voice recording.' });
      return;
    }

    const result = await runAskKnowify({
      uid,
      repo,
      text,
      audioBuffer: audio?.buffer,
      audioMimeType: audio?.mimetype,
    });

    const snapshot = result.mutatedNodeIds.length > 0 ? await repo.getSnapshot(uid) : undefined;
    res.json({ ...result, snapshot });
  });

  return router;
}
