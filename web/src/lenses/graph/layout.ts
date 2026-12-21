import { forceCenter, forceLink, forceManyBody, forceSimulation, forceX, forceY, type SimulationNodeDatum } from 'd3-force';
import type { PillPose } from '../../pill-engine/index.ts';
import type { KnowledgeEdge, KnowledgeNode, ViewState } from '../../state/types.ts';
import { estimatePillWidth, type DrawnEdge, type LensLayoutResult } from '../types.ts';

interface GraphSimNode extends SimulationNodeDatum {
  id: string;
  w: number;
  h: number;
  z: number;
  x: number;
  y: number;
}

/**
 * Custom Rectangular Pill AABB Collision Force.
 * Resolves overlap between pill bounding boxes with generous padding so pills
 * never cross or stack on top of each other.
 */
function resolveRectCollisions(simNodes: GraphSimNode[], padX = 16, padY = 12, passes = 12): void {
  for (let pass = 0; pass < passes; pass++) {
    let moved = false;
    for (let i = 0; i < simNodes.length; i++) {
      const a = simNodes[i]!;
      for (let j = i + 1; j < simNodes.length; j++) {
        const b = simNodes[j]!;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const minW = (a.w + b.w) * 0.5 + padX;
        const minH = (a.h + b.h) * 0.5 + padY;
        const overlapX = minW - Math.abs(dx);
        const overlapY = minH - Math.abs(dy);

        if (overlapX > 0 && overlapY > 0) {
          moved = true;
          if (overlapX < overlapY) {
            const sign = dx === 0 ? (i % 2 === 0 ? 1 : -1) : Math.sign(dx);
            const push = overlapX * 0.52;
            if (a.id !== 'me') a.x -= sign * push;
            if (b.id !== 'me') b.x += sign * push;
          } else {
            const sign = dy === 0 ? (j % 2 === 0 ? 1 : -1) : Math.sign(dy);
            const push = overlapY * 0.52;
            if (a.id !== 'me') a.y -= sign * push;
            if (b.id !== 'me') b.y += sign * push;
          }
        }
      }
    }
    if (!moved) break;
  }
}

export function computeGraphLayout(
  visibleNodes: KnowledgeNode[],
  allNodes: KnowledgeNode[],
  edges: KnowledgeEdge[],
  _view: ViewState,
  viewport: { width: number; height: number }
): LensLayoutResult {
  const cx = viewport.width * 0.5;
  const cy = viewport.height * 0.5;
  const visibleIds = new Set(visibleNodes.map((n) => n.id));

  // Deterministic seeded initial ring so layout stays stable across re-renders
  const simNodes: GraphSimNode[] = visibleNodes.map((n, i) => {
    const angle = (i / Math.max(1, visibleNodes.length)) * Math.PI * 2;
    const ring = n.type === 'me' ? 0 : n.type === 'topic' ? 140 : 260;
    const w = n.type === 'me' ? 136 : estimatePillWidth(n.title, 38, 102, 200);
    const h = n.type === 'me' ? 42 : 36;
    const z = n.type === 'me' ? 42 : n.type === 'topic' ? 24 : n.type === 'document' ? 12 : 0;
    return {
      id: n.id,
      w,
      h,
      z,
      x: cx + Math.cos(angle) * ring,
      y: cy + Math.sin(angle) * ring,
      fx: n.type === 'me' ? cx : undefined,
      fy: n.type === 'me' ? cy : undefined,
    };
  });

  const simLinks = edges
    .filter((e) => visibleIds.has(e.sourceId) && visibleIds.has(e.targetId))
    .map((e) => ({ source: e.sourceId, target: e.targetId }));

  const sim = forceSimulation(simNodes)
    .force(
      'link',
      forceLink<GraphSimNode, { source: string; target: string }>(simLinks)
        .id((d) => d.id)
        .distance(155)
        .strength(0.45)
    )
    .force('charge', forceManyBody().strength(-420))
    .force('center', forceCenter(cx, cy))
    .force('x', forceX(cx).strength(0.06))
    .force('y', forceY(cy).strength(0.08))
    .stop();

  for (let i = 0; i < 160; i++) {
    sim.tick();
    if (i % 8 === 0) resolveRectCollisions(simNodes, 14, 10, 2);
  }
  // Final strict AABB pass guaranteeing zero overlap
  resolveRectCollisions(simNodes, 16, 12, 24);

  const poses = new Map<string, PillPose>();
  const byId = new Map<string, GraphSimNode>();
  for (const sn of simNodes) {
    byId.set(sn.id, sn);
    poses.set(sn.id, {
      x: sn.x,
      y: sn.y,
      z: sn.z,
      w: sn.w,
      h: sn.h,
      opacity: 1,
      visible: true,
    });
  }

  // Park filtered-out nodes cleanly off-stage
  for (const n of allNodes) {
    if (!poses.has(n.id)) {
      poses.set(n.id, {
        x: cx,
        y: viewport.height + 120,
        z: -160,
        w: 110,
        h: 34,
        opacity: 0,
        visible: false,
      });
    }
  }

  const drawnEdges: DrawnEdge[] = [];
  for (const e of edges) {
    const a = byId.get(e.sourceId);
    const b = byId.get(e.targetId);
    if (!a || !b) continue;
    drawnEdges.push({
      id: e.id,
      x1: a.x,
      y1: a.y,
      x2: b.x,
      y2: b.y,
      sourceId: e.sourceId,
      targetId: e.targetId,
      curved: 'quad',
    });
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
