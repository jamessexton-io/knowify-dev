import type { PillPose } from '../pill-engine/index.ts';
import type { KnowledgeEdge, KnowledgeNode, ViewState } from '../state/types.ts';

export interface GuideLine {
  id: string;
  orientation: 'vertical' | 'horizontal';
  position: number;
  label?: string;
}

export interface LaneBand {
  id: string;
  label: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface DrawnEdge {
  id: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  sourceId: string;
  targetId: string;
  curved?: 'quad' | 'tree';
}

export interface LensLayoutResult {
  poses: Map<string, PillPose>;
  edges: DrawnEdge[];
  guides: GuideLine[];
  lanes: LaneBand[];
  eraMeta: Map<string, string>;
  nestedChildren: Map<string, KnowledgeNode[]>;
  undatedCount: number;
}

export function estimatePillWidth(label: string, extraPx = 42, minW = 104, maxW = 216): number {
  return Math.max(minW, Math.min(maxW, Math.round(label.length * 7.4 + extraPx)));
}

export type LensComputeFn = (
  nodes: KnowledgeNode[],
  allNodes: KnowledgeNode[],
  edges: KnowledgeEdge[],
  view: ViewState,
  viewport: { width: number; height: number }
) => LensLayoutResult;
