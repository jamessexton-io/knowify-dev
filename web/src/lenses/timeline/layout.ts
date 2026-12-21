import type { PillPose } from '../../pill-engine/index.ts';
import { formatYear, type KnowledgeEdge, type KnowledgeNode, type ViewState } from '../../state/types.ts';
import type { GuideLine, LaneBand, LensLayoutResult } from '../types.ts';

const STATUS_LABELS: Record<string, string> = {
  finished: 'Finished',
  reading: 'Reading Now',
  owned_unread: 'Unread on Shelf',
  want_to_explore: 'Want to Explore',
};

function resolveGroupLabel(
  node: KnowledgeNode,
  groupBy: ViewState['timelineGroupBy'],
  allNodes: KnowledgeNode[],
  edges: KnowledgeEdge[]
): string {
  if (groupBy === 'region') return node.region || 'Unmapped Region';
  if (groupBy === 'status') {
    const st = node.personal?.status;
    return st ? (STATUS_LABELS[st] ?? st) : 'Reference & Context';
  }
  if (groupBy === 'creator') return node.creator || node.nationality || 'General';
  // groupBy === 'topic'
  if (node.type === 'topic') return node.title;
  const topicEdge = edges.find(
    (e) =>
      (e.sourceId === node.id && allNodes.some((x) => x.id === e.targetId && x.type === 'topic')) ||
      (e.targetId === node.id && allNodes.some((x) => x.id === e.sourceId && x.type === 'topic'))
  );
  if (topicEdge) {
    const tid = topicEdge.sourceId === node.id ? topicEdge.targetId : topicEdge.sourceId;
    const topic = allNodes.find((x) => x.id === tid);
    if (topic) return topic.title;
  }
  return 'General';
}

export function computeTimelineLayout(
  visibleNodes: KnowledgeNode[],
  allNodes: KnowledgeNode[],
  edges: KnowledgeEdge[],
  view: ViewState,
  viewport: { width: number; height: number },
  expandedContainerIds: Set<string> = new Set(),
  semanticZoom = 1
): LensLayoutResult {
  const padL = Math.max(24, Math.min(84, viewport.width * 0.06));
  const padR = Math.max(24, Math.min(84, viewport.width * 0.06));
  const usableW = Math.max(360, viewport.width - padL - padR);

  // Select nodes matching the chosen Timeline Bar Entity (documents, people lifespans, topics, or places)
  const barNodes = visibleNodes.filter((n) => n.type === view.timelineBarEntity);
  const dated = barNodes.filter(
    (n) => typeof n.eraStartYear === 'number' || typeof n.publishedYear === 'number'
  );
  const undatedCount = barNodes.length - dated.length;

  // Dynamic time span clamped cleanly so ancient + modern stay readable
  const minYear = -800;
  const maxYear = 2026;
  const yearToX = (yr: number) => {
    const c = Math.max(minYear, Math.min(maxYear, yr));
    return padL + ((c - minYear) / (maxYear - minYear)) * usableW;
  };

  const ticks = [-750, 0, 500, 1000, 1500, 2000];
  const guides: GuideLine[] = ticks.map((yr) => ({
    id: `tick-${yr}`,
    orientation: 'vertical',
    position: yearToX(yr),
    label: yr < 0 ? `${Math.abs(yr)} BCE` : yr === 0 ? '1 CE' : String(yr),
  }));

  // Group into horizontal lanes by chosen hierarchy level
  const grouped = new Map<string, KnowledgeNode[]>();
  for (const n of dated) {
    const g = resolveGroupLabel(n, view.timelineGroupBy, allNodes, edges);
    const list = grouped.get(g) ?? [];
    list.push(n);
    grouped.set(g, list);
  }

  const laneEntries = [...grouped.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  const poses = new Map<string, PillPose>();
  const lanes: LaneBand[] = [];
  const eraMeta = new Map<string, string>();
  const nestedChildren = new Map<string, KnowledgeNode[]>();

  let cursorY = 128;

  for (const [laneLabel, items] of laneEntries) {
    items.sort((a, b) => (a.eraStartYear ?? a.publishedYear ?? 0) - (b.eraStartYear ?? b.publishedYear ?? 0));
    const laneTop = cursorY;
    cursorY += 34; // lane header height

    for (const item of items) {
      const startYr = item.eraStartYear ?? item.publishedYear ?? 1900;
      const endYr = item.eraEndYear ?? startYr;
      const x1 = yearToX(startYr);
      const x2 = yearToX(endYr);
      const barW = Math.max(176, Math.min(usableW * 0.78, Math.max(x2 - x1, 176)));
      const clampedLeft = Math.min(x1, padL + usableW - barW);

      // Find linked children that can nest inside this pill ("pills within pills")
      const childIds = new Set<string>();
      for (const e of edges) {
        if (e.sourceId === item.id) childIds.add(e.targetId);
        if (e.targetId === item.id) childIds.add(e.sourceId);
      }
      const children = allNodes.filter((n) => childIds.has(n.id) && n.id !== 'me');
      if (children.length > 0) nestedChildren.set(item.id, children);

      const isOpen = (expandedContainerIds.has(item.id) || semanticZoom >= 1.35) && children.length > 0;
      const pillH = isOpen ? 86 : 38;

      poses.set(item.id, {
        x: clampedLeft + barW / 2,
        y: cursorY + pillH / 2,
        z: isOpen ? 34 : 14,
        w: isOpen ? Math.max(barW, 270) : barW,
        h: pillH,
        opacity: 1,
        radius: isOpen ? 22 : 9999,
        visible: true,
      });

      const meta =
        startYr === endYr ? formatYear(startYr) : `${formatYear(startYr)} – ${formatYear(endYr)}`;
      eraMeta.set(item.id, meta);

      cursorY += pillH + 10;
    }

    const laneHeight = Math.max(82, cursorY - laneTop + 8);
    lanes.push({
      id: `lane-${laneLabel}`,
      label: laneLabel,
      x: padL,
      y: laneTop,
      w: usableW,
      h: laneHeight,
    });
    cursorY += 16;
  }

  // Park non-active entity nodes cleanly off-stage
  for (const n of allNodes) {
    if (!poses.has(n.id)) {
      poses.set(n.id, {
        x: viewport.width * 0.5,
        y: viewport.height + 140,
        z: -160,
        w: 120,
        h: 34,
        opacity: 0,
        visible: false,
      });
    }
  }

  return {
    poses,
    edges: [],
    guides,
    lanes,
    eraMeta,
    nestedChildren,
    undatedCount,
  };
}
