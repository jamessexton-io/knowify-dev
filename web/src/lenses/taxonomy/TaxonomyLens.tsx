import { useMemo, useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { PALETTES } from '../../state/palettes.ts';
import type { KnowledgeEdge, KnowledgeNode, ViewState } from '../../state/types.ts';

interface TaxonomyLensProps {
  visibleNodes: KnowledgeNode[];
  allNodes: KnowledgeNode[];
  edges: KnowledgeEdge[];
  view: ViewState;
  selectedId: string | null;
  highlightIds: Set<string>;
  onSelectNode: (id: string) => void;
}

export function TaxonomyLens({
  visibleNodes,
  allNodes,
  edges,
  view,
  selectedId,
  highlightIds,
  onSelectNode,
}: TaxonomyLensProps) {
  const pal = PALETTES[view.palette];
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());

  const branches = useMemo(() => {
    const visibleIds = new Set(visibleNodes.map((n) => n.id));
    const topTopics = allNodes.filter((n) => n.type === 'topic' && !n.parentId);
    const subTopics = allNodes.filter((n) => n.type === 'topic' && n.parentId);

    return topTopics.map((topic) => {
      const subs = subTopics.filter((st) => st.parentId === topic.id);
      const branchTopicIds = new Set([topic.id, ...subs.map((st) => st.id)]);
      const linked = new Set<string>();
      for (const e of edges) {
        if (branchTopicIds.has(e.sourceId) && visibleIds.has(e.targetId)) linked.add(e.targetId);
        if (branchTopicIds.has(e.targetId) && visibleIds.has(e.sourceId)) linked.add(e.sourceId);
      }

      const items = visibleNodes.filter(
        (n) => linked.has(n.id) && n.type !== 'topic' && n.type !== 'me'
      );

      if (view.taxonomyPivot === 'region') {
        items.sort((a, b) => (a.region ?? '').localeCompare(b.region ?? ''));
      } else if (view.taxonomyPivot === 'status') {
        items.sort((a, b) => (a.personal?.status ?? 'z').localeCompare(b.personal?.status ?? 'z'));
      }

      return { topic, subs, items };
    });
  }, [visibleNodes, allNodes, edges, view.taxonomyPivot]);

  const meNode = allNodes.find((n) => n.id === 'me');

  const toggleCollapse = (id: string) => {
    setCollapsed((prev) => {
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
        padding: '116px 24px 104px',
        overflow: 'auto',
        background: 'rgba(5, 6, 8, 0.92)',
        touchAction: 'pan-x pan-y',
      }}
    >
      <div style={{ minWidth: 'max-content', margin: '0 auto', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 28 }}>
        {/* Root Me Pill */}
        {meNode && (
          <button
            type="button"
            onClick={() => onSelectNode(meNode.id)}
            style={{
              borderRadius: 9999,
              padding: '11px 22px',
              background: pal.nodeSwatches.me.bg,
              color: pal.nodeSwatches.me.fg,
              border: `1px solid ${pal.nodeSwatches.me.border}`,
              fontSize: 14,
              fontWeight: 700,
              cursor: 'pointer',
              boxShadow: '0 14px 32px rgba(255,255,255,0.16)',
            }}
          >
            {meNode.title}
          </button>
        )}

        {/* Generous Horizontal Fan-Out Columns */}
        <div
          style={{
            display: 'flex',
            alignItems: 'flex-start',
            justifyContent: 'center',
            gap: 28,
          }}
        >
          {branches.map(({ topic, subs, items }) => {
            const isCollapsed = collapsed.has(topic.id);
            const tsw = pal.nodeSwatches.topic;
            return (
              <div
                key={topic.id}
                style={{
                  width: 280,
                  borderRadius: 22,
                  background: 'rgba(16, 20, 30, 0.62)',
                  border: '1px solid rgba(255,255,255,0.09)',
                  padding: 14,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 10,
                }}
              >
                {/* Topic Header Pill */}
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <button
                    type="button"
                    onClick={() => toggleCollapse(topic.id)}
                    style={{
                      flex: 1,
                      borderRadius: 9999,
                      padding: '9px 14px',
                      background: tsw.bg,
                      color: tsw.fg,
                      border: `1px solid ${selectedId === topic.id ? '#fff' : tsw.border}`,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                      cursor: 'pointer',
                      fontSize: 13,
                      fontWeight: 600,
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7, minWidth: 0 }}>
                      <span className="type-dot" style={{ background: pal.nodeDots.topic }} />
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {topic.title}
                      </span>
                    </span>
                    <span className="mono" style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 10, opacity: 0.78 }}>
                      <span>{items.length + subs.length}</span>
                      {isCollapsed ? <ChevronRight size={13} /> : <ChevronDown size={13} />}
                    </span>
                  </button>
                </div>

                {!isCollapsed && (
                  <div
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 8,
                      paddingLeft: 14,
                      borderLeft: '1px solid rgba(255,255,255,0.12)',
                      marginLeft: 10,
                    }}
                  >
                    {subs.map((st) => (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => onSelectNode(st.id)}
                        style={{
                          borderRadius: 9999,
                          padding: '7px 12px',
                          background: pal.nodeSwatches.topic.bg,
                          color: pal.nodeSwatches.topic.fg,
                          border: `1px dashed ${selectedId === st.id ? '#fff' : pal.nodeSwatches.topic.border}`,
                          display: 'flex',
                          alignItems: 'center',
                          gap: 7,
                          fontSize: 12,
                          fontWeight: 600,
                          cursor: 'pointer',
                          textAlign: 'left',
                        }}
                      >
                        <span className="type-dot" style={{ background: pal.nodeDots.topic }} />
                        <span>{st.title}</span>
                      </button>
                    ))}

                    {items.map((item) => {
                      const sw = pal.nodeSwatches[item.type];
                      const isSel = selectedId === item.id;
                      const isDim = highlightIds.size > 0 && !highlightIds.has(item.id) && !isSel;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => onSelectNode(item.id)}
                          style={{
                            borderRadius: 9999,
                            padding: '8px 13px',
                            background: sw.bg,
                            color: sw.fg,
                            border: `1px solid ${isSel ? '#fff' : sw.border}`,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 8,
                            fontSize: 12,
                            fontWeight: 500,
                            cursor: 'pointer',
                            opacity: isDim ? 0.28 : 1,
                            textAlign: 'left',
                          }}
                        >
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7, minWidth: 0 }}>
                            <span className="type-dot" style={{ background: pal.nodeDots[item.type] }} />
                            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                              {item.title}
                            </span>
                          </span>
                          {item.personal?.status && (
                            <span className="mono" style={{ fontSize: 10, opacity: 0.72, flexShrink: 0 }}>
                              {item.personal.status === 'owned_unread'
                                ? 'unread'
                                : item.personal.status === 'want_to_explore'
                                ? 'want'
                                : item.personal.status}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
