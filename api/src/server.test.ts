import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { isEmailAllowed } from './auth/middleware.js';
import { flagDuplicates, parseAndEnrichBatchLines } from './ai/shelfScanner.js';
import { runAskKnowify } from './ai/askKnowify.js';
import { LocalJsonRepository } from './storage/localStore.js';

describe('knowify-api tenancy, CRUD, Undo, capture, and Ask Knowify', () => {
  let tmpDir: string;
  let repo: LocalJsonRepository;

  beforeEach(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'knowify-test-'));
    repo = new LocalJsonRepository(tmpDir);
  });

  afterEach(async () => {
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it('enforces per-user UID isolation and provisions a root Me node', async () => {
    await repo.ensureUser('uid_alice', 'alice@example.com', 'Alice');
    await repo.ensureUser('uid_bob', 'bob@example.com', 'Bob');

    const added = await repo.createNode('uid_alice', {
      type: 'document',
      mediaType: 'book',
      title: 'Alice Exclusive Book',
    });

    const aliceSnap = await repo.getSnapshot('uid_alice');
    const bobSnap = await repo.getSnapshot('uid_bob');

    expect(aliceSnap.nodes.some((n) => n.id === 'me')).toBe(true);
    expect(aliceSnap.nodes.some((n) => n.id === added.id)).toBe(true);
    expect(bobSnap.nodes.some((n) => n.id === added.id)).toBe(false);
  });

  it('enforces ALLOWED_EMAILS guard accurately', () => {
    expect(isEmailAllowed('james@knowify.dev', [])).toBe(true);
    expect(isEmailAllowed('JAMES@knowify.dev', ['james@knowify.dev'])).toBe(true);
    expect(isEmailAllowed('intruder@other.com', ['james@knowify.dev'])).toBe(false);
  });

  it('protects the root Me node from deletion and supports exact Undo rollback', async () => {
    await repo.ensureUser('u1', 'james@knowify.dev', 'James');
    const deletedMe = await repo.deleteNode('u1', 'me');
    expect(deletedMe).toBeNull();

    const created = await repo.createNode('u1', {
      type: 'document',
      mediaType: 'book',
      title: 'Sapiens',
      creator: 'Yuval Noah Harari',
      personal: { status: 'finished', rating: 5 },
    });
    const edge = await repo.createEdge('u1', {
      sourceId: created.id,
      targetId: 't-history',
      relation: 'covers_topic',
    });
    await repo.recordActivity('u1', 'Added Sapiens', 'manual', [
      { op: 'delete_node', nodeId: created.id },
      { op: 'delete_edge', edgeId: edge.id },
    ]);

    const beforeUndo = await repo.getSnapshot('u1');
    expect(beforeUndo.nodes.some((n) => n.id === created.id)).toBe(true);

    const undone = await repo.undoActivity('u1');
    expect(undone).not.toBeNull();

    const afterUndo = await repo.getSnapshot('u1');
    expect(afterUndo.nodes.some((n) => n.id === created.id)).toBe(false);
    expect(afterUndo.edges.some((e) => e.id === edge.id)).toBe(false);
  });

  it('flags duplicate titles during batch capture and supports Ask Knowify commands + Undo', async () => {
    await repo.ensureUser('u1', 'james@knowify.dev', 'James');
    const snap = await repo.getSnapshot('u1');

    const batch = await parseAndEnrichBatchLines('SPQR - Mary Beard\nDune - Frank Herbert', snap.nodes);
    const checked = flagDuplicates(batch.candidates, snap.nodes);
    expect(checked[0]?.duplicateOfNodeId).toBe('d-spqr');
    expect(checked[1]?.duplicateOfNodeId).toBeNull();

    const timelineRes = await runAskKnowify({
      uid: 'u1',
      repo,
      text: 'Show people lifespans on timeline grouped by topic',
    });
    expect(timelineRes.viewCommand?.lens).toBe('timeline');
    expect(timelineRes.viewCommand?.timelineBarEntity).toBe('person');
    expect(timelineRes.viewCommand?.timelineGroupBy).toBe('topic');

    const addRes = await runAskKnowify({
      uid: 'u1',
      repo,
      text: 'Finished Sapiens by Yuval Noah Harari',
    });
    expect(addRes.mutatedNodeIds.length).toBe(1);
    expect(addRes.activityId).toBeTruthy();

    await repo.undoActivity('u1', addRes.activityId);
    const afterUndo = await repo.getSnapshot('u1');
    expect(afterUndo.nodes.some((n) => n.title === 'Sapiens')).toBe(false);
  });

  it('handles 10 concurrent mutations on the same UID without temp-file rename races or lost writes', async () => {
    await repo.ensureUser('u_race', 'race@knowify.dev', 'Race');
    const created = await Promise.all(
      Array.from({ length: 10 }, (_, idx) =>
        repo.createNode('u_race', {
          type: 'note',
          title: `Concurrent Note ${idx}`,
        })
      )
    );
    expect(created.length).toBe(10);
    const snap = await repo.getSnapshot('u_race');
    for (let idx = 0; idx < 10; idx++) {
      expect(snap.nodes.some((n) => n.title === `Concurrent Note ${idx}`)).toBe(true);
    }
  });
});
