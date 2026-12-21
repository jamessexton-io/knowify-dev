import { useEffect, useState } from 'react';
import { Link2, Trash2, X } from 'lucide-react';
import { PALETTES } from '../state/palettes.ts';
import {
  formatYear,
  type EdgeRelation,
  type KnowledgeEdge,
  type KnowledgeNode,
  type ReadingStatus,
  type ViewState,
} from '../state/types.ts';

interface NodeInspectorProps {
  node: KnowledgeNode | null;
  allNodes: KnowledgeNode[];
  edges: KnowledgeEdge[];
  palette: ViewState['palette'];
  onClose: () => void;
  onSelectNode: (id: string) => void;
  onUpdateNode: (id: string, patch: Partial<KnowledgeNode>) => Promise<void>;
  onDeleteNode: (id: string) => Promise<void>;
  onCreateEdge: (sourceId: string, targetId: string, relation: EdgeRelation) => Promise<void>;
  onDeleteEdge: (edgeId: string) => Promise<void>;
}

const STATUS_OPTIONS: Array<{ key: ReadingStatus; label: string }> = [
  { key: 'finished', label: 'Finished' },
  { key: 'reading', label: 'Reading' },
  { key: 'owned_unread', label: 'Unread on Shelf' },
  { key: 'want_to_explore', label: 'Want to Explore' },
];

export function NodeInspector({
  node,
  allNodes,
  edges,
  palette,
  onClose,
  onSelectNode,
  onUpdateNode,
  onDeleteNode,
  onCreateEdge,
  onDeleteEdge,
}: NodeInspectorProps) {
  const pal = PALETTES[palette];
  const [notesDraft, setNotesDraft] = useState('');
  const [shelfDraft, setShelfDraft] = useState('');
  const [linkTargetId, setLinkTargetId] = useState('');
  const [linkRelation, setLinkRelation] = useState<EdgeRelation>('related_to');

  useEffect(() => {
    setNotesDraft(node?.personal?.notes ?? '');
    setShelfDraft(node?.personal?.shelfLabel ?? '');
    setLinkTargetId('');
  }, [node?.id, node?.personal?.notes, node?.personal?.shelfLabel]);

  if (!node) return null;

  const connectedEdges = edges.filter((e) => e.sourceId === node.id || e.targetId === node.id);
  const linkableNodes = allNodes.filter((n) => n.id !== node.id);

  return (
    <aside
      className="hud-panel"
      style={{
        position: 'fixed',
        top: 72,
        right: 16,
        bottom: 88,
        width: 'min(360px, calc(100vw - 32px))',
        zIndex: 350,
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
      }}
    >
      {/* Header */}
      <div
        style={{
          padding: '18px 18px 14px',
          borderBottom: '1px solid var(--border-subtle)',
          display: 'flex',
          alignItems: 'flex-start',
          justifyContent: 'space-between',
          gap: 12,
        }}
      >
        <div style={{ minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
            <span className="type-dot" style={{ background: pal.nodeDots[node.type] }} />
            <span className="mono" style={{ fontSize: 10, textTransform: 'uppercase', color: 'var(--text-secondary)' }}>
              {node.type}{node.mediaType ? ` · ${node.mediaType}` : ''}
            </span>
            {typeof node.eraStartYear === 'number' && (
              <span
                className="mono"
                style={{
                  fontSize: 10,
                  padding: '2px 7px',
                  borderRadius: 999,
                  background: 'rgba(255,255,255,0.06)',
                  color: pal.nodeDots.document,
                }}
              >
                {formatYear(node.eraStartYear)}
                {typeof node.eraEndYear === 'number' && node.eraEndYear !== node.eraStartYear
                  ? ` – ${formatYear(node.eraEndYear)}`
                  : ''}
              </span>
            )}
          </div>
          <h2 style={{ margin: 0, fontSize: 17, fontWeight: 600, lineHeight: 1.25 }}>{node.title}</h2>
          {(node.creator || node.subtitle || node.region) && (
            <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 3 }}>
              {[node.creator, node.subtitle, node.region].filter(Boolean).join(' · ')}
            </div>
          )}
        </div>
        <button type="button" className="btn-pill" onClick={onClose} aria-label="Close inspector">
          <X size={15} />
        </button>
      </div>

      {/* Scrollable Body */}
      <div className="scroll-thin" style={{ padding: 18, overflowY: 'auto', flex: 1, display: 'flex', flexDirection: 'column', gap: 18 }}>
        {node.synopsis && (
          <p style={{ margin: 0, fontSize: 13, lineHeight: 1.55, color: 'var(--text-primary)' }}>{node.synopsis}</p>
        )}

        {/* Personal Status & Rating for Documents */}
        {node.type === 'document' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div className="mono" style={{ fontSize: 10, textTransform: 'uppercase', color: 'var(--text-secondary)' }}>
              Personal Status
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {STATUS_OPTIONS.map((opt) => {
                const active = node.personal?.status === opt.key;
                return (
                  <button
                    key={opt.key}
                    type="button"
                    className={`btn-pill ${active ? 'is-active' : ''}`}
                    style={
                      active
                        ? { borderColor: pal.nodeDots.document, color: pal.nodeDots.document }
                        : { borderColor: 'var(--border-subtle)' }
                    }
                    onClick={() => void onUpdateNode(node.id, { personal: { status: opt.key } })}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                <span className="mono" style={{ fontSize: 10, color: 'var(--text-secondary)', marginRight: 4 }}>
                  RATING
                </span>
                {[1, 2, 3, 4, 5].map((r) => (
                  <button
                    key={r}
                    type="button"
                    className="btn-pill"
                    style={{
                      padding: '2px 7px',
                      minHeight: 26,
                      color: (node.personal?.rating ?? 0) >= r ? pal.nodeDots.document : 'var(--text-dim)',
                    }}
                    onClick={() => void onUpdateNode(node.id, { personal: { rating: r } })}
                  >
                    {r}
                  </button>
                ))}
              </div>
            </div>

            <div style={{ display: 'flex', gap: 6 }}>
              <input
                type="text"
                className="field-input"
                value={shelfDraft}
                onChange={(e) => setShelfDraft(e.target.value)}
                onBlur={() => {
                  if (shelfDraft !== (node.personal?.shelfLabel ?? '')) {
                    void onUpdateNode(node.id, { personal: { shelfLabel: shelfDraft } });
                  }
                }}
                placeholder="Shelf label (e.g. Living Room Top)"
                style={{ fontSize: 12, padding: '7px 10px' }}
              />
            </div>
          </div>
        )}

        {/* Personal Takeaway Note */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div className="mono" style={{ fontSize: 10, textTransform: 'uppercase', color: 'var(--text-secondary)' }}>
            Personal Notes
          </div>
          <textarea
            rows={3}
            className="field-input"
            value={notesDraft}
            onChange={(e) => setNotesDraft(e.target.value)}
            onBlur={() => {
              if (notesDraft !== (node.personal?.notes ?? '')) {
                void onUpdateNode(node.id, { personal: { notes: notesDraft } });
              }
            }}
            placeholder="Write a personal reflection or takeaway..."
            style={{ fontSize: 12, resize: 'vertical' }}
          />
        </div>

        {/* Connected Pills */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div className="mono" style={{ fontSize: 10, textTransform: 'uppercase', color: 'var(--text-secondary)' }}>
            Connected Pills ({connectedEdges.length})
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {connectedEdges.map((edge) => {
              const otherId = edge.sourceId === node.id ? edge.targetId : edge.sourceId;
              const other = allNodes.find((x) => x.id === otherId);
              if (!other) return null;
              return (
                <div
                  key={edge.id}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                    borderRadius: 999,
                    background: pal.nodeSwatches[other.type].bg,
                    border: `1px solid ${pal.nodeSwatches[other.type].border}`,
                    padding: '4px 8px 4px 10px',
                    fontSize: 11,
                  }}
                >
                  <button
                    type="button"
                    onClick={() => onSelectNode(other.id)}
                    style={{
                      background: 'transparent',
                      border: 'none',
                      color: pal.nodeSwatches[other.type].fg,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                      padding: 0,
                      fontSize: 11,
                    }}
                  >
                    <span className="type-dot" style={{ background: pal.nodeDots[other.type] }} />
                    <span>{other.title}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void onDeleteEdge(edge.id)}
                    aria-label={`Unlink ${other.title}`}
                    style={{
                      background: 'transparent',
                      border: 'none',
                      color: 'var(--text-dim)',
                      cursor: 'pointer',
                      padding: '0 2px',
                      fontSize: 11,
                    }}
                  >
                    ×
                  </button>
                </div>
              );
            })}
          </div>

          {/* Add new link */}
          <div style={{ display: 'flex', gap: 6, marginTop: 4 }}>
            <select
              className="field-input"
              value={linkTargetId}
              onChange={(e) => setLinkTargetId(e.target.value)}
              style={{ flex: 1, fontSize: 12, padding: '7px 9px' }}
            >
              <option value="">Link to pill...</option>
              {linkableNodes.map((n) => (
                <option key={n.id} value={n.id}>
                  {n.title} ({n.type})
                </option>
              ))}
            </select>
            <select
              className="field-input"
              value={linkRelation}
              onChange={(e) => setLinkRelation(e.target.value as EdgeRelation)}
              style={{ width: 112, fontSize: 11, padding: '7px 6px' }}
            >
              <option value="related_to">related to</option>
              <option value="covers_topic">topic</option>
              <option value="authored_by">authored by</option>
              <option value="set_in">set in</option>
              <option value="lived_in">lived in</option>
              <option value="about_person">about</option>
            </select>
            <button
              type="button"
              className="btn-pill is-active"
              disabled={!linkTargetId}
              onClick={() => {
                if (!linkTargetId) return;
                void onCreateEdge(node.id, linkTargetId, linkRelation);
                setLinkTargetId('');
              }}
              aria-label="Create link"
            >
              <Link2 size={13} />
            </button>
          </div>
        </div>
      </div>

      {/* Footer Delete (protected Me node cannot be deleted) */}
      {node.type !== 'me' && (
        <div
          style={{
            padding: '10px 18px',
            borderTop: '1px solid var(--border-subtle)',
            display: 'flex',
            justifyContent: 'flex-end',
          }}
        >
          <button
            type="button"
            className="btn-pill"
            style={{ color: 'var(--accent-red)' }}
            onClick={() => void onDeleteNode(node.id)}
          >
            <Trash2 size={13} />
            <span>Delete pill</span>
          </button>
        </div>
      )}
    </aside>
  );
}
