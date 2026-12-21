import { useMemo, useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { PALETTES } from '../../state/palettes.ts';
import {
  formatYear,
  type KnowledgeEdge,
  type KnowledgeNode,
  type ViewState,
} from '../../state/types.ts';

const STATUS_LABELS: Record<string, string> = {
  finished: 'Finished',
  reading: 'Reading Now',
  owned_unread: 'Unread on Shelf',
  want_to_explore: 'Want to Explore',
};

const MIN_YEAR = -800;
const MAX_YEAR = 2026;
const TICKS = [-750, -250, 1, 500, 1000, 1500, 1800, 2000];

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

interface TimelineLensProps {
  visibleNodes: KnowledgeNode[];
  allNodes: KnowledgeNode[];
  edges: KnowledgeEdge[];
  view: ViewState;
  zoomLevel: number;
  selectedId: string | null;
  highlightIds: Set<string>;
  onSelectNode: (id: string) => void;
}

export function TimelineLens({
  visibleNodes,
  allNodes,
  edges,
  view,
  zoomLevel,
  selectedId,
  highlightIds,
  onSelectNode,
}: TimelineLensProps) {
  const pal = PALETTES[view.palette];
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());

  const { lanes, undated, linkedById } = useMemo(() => {
    const barNodes = visibleNodes.filter((n) => n.type === view.timelineBarEntity);
    const dated = barNodes.filter(
      (n) => typeof n.eraStartYear === 'number' || typeof n.publishedYear === 'number'
    );
    const undatedList = barNodes.filter(
      (n) => typeof n.eraStartYear !== 'number' && typeof n.publishedYear !== 'number'
    );

    const childrenMap = new Map<string, KnowledgeNode[]>();
    for (const item of dated) {
      const linked = new Set<string>();
      for (const e of edges) {
        if (e.sourceId === item.id) linked.add(e.targetId);
        if (e.targetId === item.id) linked.add(e.sourceId);
      }
      const list = allNodes.filter((n) => linked.has(n.id) && n.id !== 'me');
      if (list.length > 0) childrenMap.set(item.id, list);
    }

    const grouped = new Map<string, KnowledgeNode[]>();
    for (const n of dated) {
      const label = resolveGroupLabel(n, view.timelineGroupBy, allNodes, edges);
      const bucket = grouped.get(label) ?? [];
      bucket.push(n);
      grouped.set(label, bucket);
    }

    const sortedLanes = [...grouped.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([label, items]) => ({
        label,
        items: items.sort(
          (a, b) => (a.eraStartYear ?? a.publishedYear ?? 0) - (b.eraStartYear ?? b.publishedYear ?? 0)
        ),
      }));

    return { lanes: sortedLanes, undated: undatedList, linkedById: childrenMap };
  }, [visibleNodes, allNodes, edges, view.timelineBarEntity, view.timelineGroupBy]);

  // Horizontal canvas width expands smoothly with zoomLevel and scrolls natively!
  const trackWidthPx = Math.round(Math.max(980, 1180 * zoomLevel));
  const yearToPct = (yr: number) => {
    const c = Math.max(MIN_YEAR, Math.min(MAX_YEAR, yr));
    return ((c - MIN_YEAR) / (MAX_YEAR - MIN_YEAR)) * 100;
  };

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <div
      className="scroll-thin"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 240,
        paddingTop: 112,
        paddingBottom: 96,
        paddingLeft: 18,
        paddingRight: 18,
        overflow: 'auto',
        background: 'rgba(5, 6, 8, 0.92)',
        touchAction: 'pan-x pan-y',
      }}
    >
      <div
        style={{
          position: 'relative',
          width: `${trackWidthPx}px`,
          minWidth: '100%',
          minHeight: 'calc(100dvh - 220px)',
          paddingBottom: 40,
          margin: '0 auto',
        }}
      >
        {/* Sticky Century Axis Header (stays pinned while scrolling vertically!) */}
        <div
          style={{
            position: 'sticky',
            top: 0,
            zIndex: 20,
            height: 36,
            background: 'rgba(7, 9, 14, 0.94)',
            borderBottom: '1px solid var(--border-subtle)',
            marginBottom: 14,
            borderRadius: 12,
          }}
        >
          {TICKS.map((yr) => (
            <div
              key={yr}
              className="mono"
              style={{
                position: 'absolute',
                left: `${yearToPct(yr)}%`,
                top: 10,
                transform: 'translateX(-50%)',
                fontSize: 11,
                fontWeight: 600,
                color: 'var(--text-secondary)',
                whiteSpace: 'nowrap',
              }}
            >
              {yr < 0 ? `${Math.abs(yr)} BCE` : yr === 1 ? '1 CE' : yr}
            </div>
          ))}
        </div>

        {/* Vertical Century Gridlines */}
        <div style={{ position: 'absolute', inset: '36px 0 0 0', pointerEvents: 'none' }}>
          {TICKS.map((yr) => (
            <div
              key={`line-${yr}`}
              style={{
                position: 'absolute',
                left: `${yearToPct(yr)}%`,
                top: 0,
                bottom: 0,
                width: 1,
                background: 'rgba(255,255,255,0.06)',
              }}
            />
          ))}
        </div>

        {/* Dynamic Grouped Lanes */}
        {lanes.length === 0 ? (
          <div className="hud-panel" style={{ padding: 28, textAlign: 'center', color: 'var(--text-secondary)', fontSize: 13 }}>
            No dated {view.timelineBarEntity} pills match your active filters. Try switching the Bars selector or clearing filters.
          </div>
        ) : (
          <div style={{ position: 'relative', zIndex: 2, display: 'flex', flexDirection: 'column', gap: 16 }}>
            {lanes.map((lane) => (
              <section
                key={lane.label}
                style={{
                  borderRadius: 20,
                  background: 'rgba(18, 22, 32, 0.56)',
                  border: '1px solid rgba(255,255,255,0.08)',
                  padding: '14px 0 16px',
                  position: 'relative',
                }}
              >
                {/* Sticky-left lane label so it stays readable during horizontal scroll */}
                <div
                  className="mono"
                  style={{
                    position: 'sticky',
                    left: 14,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 8,
                    padding: '3px 12px',
                    marginBottom: 12,
                    borderRadius: 999,
                    background: 'rgba(10, 13, 20, 0.9)',
                    border: '1px solid var(--border-subtle)',
                    fontSize: 11,
                    textTransform: 'uppercase',
                    letterSpacing: '0.07em',
                    color: 'var(--text-primary)',
                  }}
                >
                  <span>{lane.label}</span>
                  <span style={{ color: 'var(--text-dim)' }}>{lane.items.length}</span>
                </div>

                {/* Era-Span Pills (stretch proportionally + expand into nested Pills within Pills!) */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {lane.items.map((item) => {
                    const startYr = item.eraStartYear ?? item.publishedYear ?? 1900;
                    const endYr = item.eraEndYear ?? startYr;
                    const leftPct = yearToPct(startYr);
                    const rightPct = yearToPct(endYr);
                    const rawWidthPct = Math.max(rightPct - leftPct, 16);
                    const clampedLeftPct = Math.min(leftPct, 100 - Math.min(rawWidthPct, 96));

                    const children = linkedById.get(item.id) ?? [];
                    const isOpen = (expandedIds.has(item.id) || zoomLevel >= 1.35) && children.length > 0;
                    const sw = pal.nodeSwatches[item.type];
                    const isSelected = selectedId === item.id;
                    const isDimmed = highlightIds.size > 0 && !highlightIds.has(item.id) && !isSelected;

                    const spanLabel =
                      startYr === endYr
                        ? formatYear(startYr)
                        : `${formatYear(startYr)} – ${formatYear(endYr)}`;

                    return (
                      <div key={item.id} style={{ position: 'relative', minHeight: isOpen ? 86 : 42 }}>
                        <div
                          role="button"
                          tabIndex={0}
                          onClick={() => {
                            if (children.length > 0) toggleExpand(item.id);
                            onSelectNode(item.id);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              if (children.length > 0) toggleExpand(item.id);
                              onSelectNode(item.id);
                            }
                          }}
                          style={{
                            position: 'relative',
                            marginLeft: `${clampedLeftPct}%`,
                            width: isOpen
                              ? `max(310px, ${Math.min(rawWidthPct, 100 - clampedLeftPct)}%)`
                              : `max(200px, ${Math.min(rawWidthPct, 100 - clampedLeftPct)}%)`,
                            maxWidth: `calc(${100 - clampedLeftPct}% - 10px)`,
                            borderRadius: isOpen ? 20 : 9999,
                            background: sw.bg,
                            color: sw.fg,
                            border: `1px solid ${isSelected ? '#ffffff' : sw.border}`,
                            boxShadow: isSelected
                              ? 'inset 0 1px 0 rgba(255,255,255,0.34), 0 0 0 2px rgba(255,255,255,0.16), 0 14px 30px rgba(0,0,0,0.85)'
                              : 'inset 0 1px 0 rgba(255,255,255,0.16), 0 10px 24px -10px rgba(0,0,0,0.85)',
                            padding: isOpen ? '10px 14px' : '9px 14px',
                            opacity: isDimmed ? 0.28 : 1,
                            cursor: 'pointer',
                            transition:
                              'width 360ms cubic-bezier(0.22,1,0.36,1), border-radius 320ms ease, opacity 220ms ease, box-shadow 200ms ease',
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                              <span className="type-dot" style={{ background: pal.nodeDots[item.type] }} />
                              <span style={{ fontSize: 13, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                {item.title}
                              </span>
                            </div>

                            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                              <span className="mono" style={{ fontSize: 10, opacity: 0.8 }}>
                                {spanLabel}
                              </span>
                              {children.length > 0 && (
                                <span
                                  className="mono"
                                  style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: 2,
                                    fontSize: 10,
                                    padding: '2px 6px',
                                    borderRadius: 999,
                                    background: 'rgba(0,0,0,0.28)',
                                  }}
                                >
                                  {isOpen ? <ChevronDown size={11} /> : <ChevronRight size={11} />}
                                  <span>{children.length}</span>
                                </span>
                              )}
                            </div>
                          </div>

                          {/* Nested Sub-Pills ("Pills within Pills") at crisp native scale */}
                          {isOpen && (
                            <div
                              style={{
                                display: 'flex',
                                flexWrap: 'wrap',
                                gap: 6,
                                marginTop: 9,
                                paddingTop: 8,
                                borderTop: '1px solid rgba(255,255,255,0.12)',
                              }}
                              onClick={(e) => e.stopPropagation()}
                            >
                              {children.map((child) => {
                                const csw = pal.nodeSwatches[child.type];
                                return (
                                  <button
                                    key={child.id}
                                    type="button"
                                    onClick={() => onSelectNode(child.id)}
                                    style={{
                                      borderRadius: 9999,
                                      padding: '4px 10px',
                                      fontSize: 11,
                                      fontWeight: 600,
                                      background: csw.bg,
                                      color: csw.fg,
                                      border: `1px solid ${csw.border}`,
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      gap: 6,
                                      cursor: 'pointer',
                                    }}
                                  >
                                    <span className="type-dot" style={{ background: pal.nodeDots[child.type], width: 6, height: 6 }} />
                                    <span>{child.title}</span>
                                    {typeof child.eraStartYear === 'number' && (
                                      <span className="mono" style={{ fontSize: 10, opacity: 0.7 }}>
                                        {formatYear(child.eraStartYear)}
                                      </span>
                                    )}
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            ))}

            {/* Undated Tray Pill */}
            {undated.length > 0 && (
              <section
                style={{
                  borderRadius: 20,
                  background: 'rgba(18, 22, 32, 0.42)',
                  border: '1px dashed rgba(255,255,255,0.12)',
                  padding: 14,
                }}
              >
                <div className="mono" style={{ fontSize: 10, textTransform: 'uppercase', color: 'var(--text-dim)', marginBottom: 10 }}>
                  Undated {view.timelineBarEntity}s ({undated.length})
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  {undated.map((u) => {
                    const sw = pal.nodeSwatches[u.type];
                    return (
                      <button
                        key={u.id}
                        type="button"
                        onClick={() => onSelectNode(u.id)}
                        style={{
                          borderRadius: 9999,
                          padding: '6px 12px',
                          fontSize: 12,
                          fontWeight: 600,
                          background: sw.bg,
                          color: sw.fg,
                          border: `1px solid ${sw.border}`,
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 6,
                          cursor: 'pointer',
                        }}
                      >
                        <span className="type-dot" style={{ background: pal.nodeDots[u.type] }} />
                        <span>{u.title}</span>
                      </button>
                    );
                  })}
                </div>
              </section>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
