import type { PillPose } from '../../pill-engine/index.ts';
import type { KnowledgeEdge, KnowledgeNode, ViewState } from '../../state/types.ts';
import { estimatePillWidth, type DrawnEdge, type LensLayoutResult } from '../types.ts';

export function computeTaxonomyLayout(
  visibleNodes: KnowledgeNode[],
  allNodes: KnowledgeNode[],
  edges: KnowledgeEdge[],
  view: ViewState,
  viewport: { width: number; height: number },
  collapsedBranchIds: Set<string> = new Set()
): LensLayoutResult {
  const poses = new Map<string, PillPose>();
  const drawnEdges: DrawnEdge[] = [];
  const visibleIds = new Set(visibleNodes.map((n) => n.id));

  // Build flexible top-level branches based on taxonomyPivot
  const topTopics = allNodes.filter((n) => n.type === 'topic' && !n.parentId);
  const subTopics = allNodes.filter((n) => n.type === 'topic' && n.parentId);

  // Generous horizontal fan-out so pills breathe cleanly on pan/zoom canvas
  const branchWidth = 268;
  const branchGap = 32;
  const totalW = Math.max(1, topTopics.length) * branchWidth + Math.max(0, topTopics.length - 1) * branchGap;
  const startX = Math.max(48, (viewport.width - totalW) * 0.5) + branchWidth * 0.5;
  const rootY = 126;

  // Root Me pill at apex
  poses.set('me', {
    x: startX + (totalW - branchWidth) * 0.5,
    y: rootY,
    z: 36,
    w: 142,
    h: 40,
    opacity: 1,
    visible: true,
  });

  const placedIds = new Set<string>(['me']);

  topTopics.forEach((topic, tIdx) => {
    const colX = startX + tIdx * (branchWidth + branchGap);
    const topicY = rootY + 92;
    const topicW = estimatePillWidth(topic.title, 44, 150, 232);

    poses.set(topic.id, {
      x: colX,
      y: topicY,
      z: 24,
      w: topicW,
      h: 38,
      opacity: 1,
      visible: true,
    });
    placedIds.add(topic.id);

    const mePose = poses.get('me')!;
    drawnEdges.push({
      id: `tax-me-${topic.id}`,
      x1: mePose.x,
      y1: mePose.y + 18,
      x2: colX,
      y2: topicY - 18,
      sourceId: 'me',
      targetId: topic.id,
      curved: 'tree',
    });

    if (collapsedBranchIds.has(topic.id)) return;

    let cursorY = topicY + 66;

    // 1. Place child sub-topics indented slightly
    const childTopics = subTopics.filter((st) => st.parentId === topic.id);
    const branchTopicIds = new Set([topic.id, ...childTopics.map((st) => st.id)]);

    for (const st of childTopics) {
      const stX = colX + 18;
      const stW = estimatePillWidth(st.title, 42, 140, 214);
      poses.set(st.id, {
        x: stX,
        y: cursorY,
        z: 18,
        w: stW,
        h: 36,
        opacity: 1,
        visible: true,
      });
      placedIds.add(st.id);
      drawnEdges.push({
        id: `tax-${topic.id}-${st.id}`,
        x1: colX,
        y1: topicY + 18,
        x2: stX,
        y2: cursorY - 18,
        sourceId: topic.id,
        targetId: st.id,
        curved: 'tree',
      });
      cursorY += 54;
    }

    // 2. Place non-topic visible nodes attached to this topic (or sub-topic)
    const linkedItemIds = new Set<string>();
    for (const e of edges) {
      if (branchTopicIds.has(e.sourceId) && visibleIds.has(e.targetId)) linkedItemIds.add(e.targetId);
      if (branchTopicIds.has(e.targetId) && visibleIds.has(e.sourceId)) linkedItemIds.add(e.sourceId);
    }

    const items = visibleNodes.filter(
      (n) =>
        linkedItemIds.has(n.id) &&
        n.type !== 'topic' &&
        n.type !== 'me' &&
        !placedIds.has(n.id)
    );

    // Optional sort inside branch by pivot
    if (view.taxonomyPivot === 'region') {
      items.sort((a, b) => (a.region ?? '').localeCompare(b.region ?? ''));
    } else if (view.taxonomyPivot === 'status') {
      items.sort((a, b) => (a.personal?.status ?? 'z').localeCompare(b.personal?.status ?? 'z'));
    }

    for (const item of items) {
      const ix = colX + 26;
      const iw = estimatePillWidth(item.title, 40, 128, 224);
      poses.set(item.id, {
        x: ix,
        y: cursorY,
        z: 10,
        w: iw,
        h: 35,
        opacity: 1,
        visible: true,
      });
      placedIds.add(item.id);
      drawnEdges.push({
        id: `tax-leaf-${topic.id}-${item.id}`,
        x1: colX,
        y1: topicY + 18,
        x2: ix,
        y2: cursorY - 16,
        sourceId: topic.id,
        targetId: item.id,
        curved: 'tree',
      });
      cursorY += 48;
    }
  });

  // Hide unplaced or filtered nodes cleanly
  for (const n of allNodes) {
    if (!poses.has(n.id)) {
      poses.set(n.id, {
        x: viewport.width * 0.5,
        y: viewport.height + 140,
        z: -160,
        w: 110,
        h: 34,
        opacity: 0,
        visible: false,
      });
    }
  }

  return {
    poses,
    edges: drawnEdges,
    guides: [],
    lanes: [],
    eraMeta: new Map(),
    nestedChildren: new Map(),
    undatedCount: 0,
  };
}
