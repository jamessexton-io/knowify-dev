import React, { useState } from 'react';
import { X } from 'lucide-react';
import type { KnowledgeNode, MediaType, NodeType, ReadingStatus } from '../state/types.ts';

interface QuickCreateModalProps {
  open: boolean;
  allNodes: KnowledgeNode[];
  onClose: () => void;
  onCreate: (
    payload: Partial<KnowledgeNode> & { type: NodeType; title: string },
    linkToId?: string
  ) => Promise<void>;
}

const CREATABLE_TYPES: Array<{ type: NodeType; label: string }> = [
  { type: 'document', label: 'Book / Media' },
  { type: 'person', label: 'Person' },
  { type: 'place', label: 'Place' },
  { type: 'topic', label: 'Topic' },
  { type: 'note', label: 'Note' },
];

export function QuickCreateModal({ open, allNodes, onClose, onCreate }: QuickCreateModalProps) {
  const [type, setType] = useState<NodeType>('document');
  const [mediaType, setMediaType] = useState<MediaType>('book');
  const [title, setTitle] = useState('');
  const [creator, setCreator] = useState('');
  const [region, setRegion] = useState('Mediterranean');
  const [eraStart, setEraStart] = useState('');
  const [eraEnd, setEraEnd] = useState('');
  const [lat, setLat] = useState('');
  const [lng, setLng] = useState('');
  const [status, setStatus] = useState<ReadingStatus>('owned_unread');
  const [shelfLabel, setShelfLabel] = useState('');
  const [synopsis, setSynopsis] = useState('');
  const [parentId, setParentId] = useState('');
  const [linkToId, setLinkToId] = useState('');
  const [saving, setSaving] = useState(false);

  if (!open) return null;

  const topics = allNodes.filter((n) => n.type === 'topic');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setSaving(true);
    try {
      await onCreate(
        {
          type,
          title: title.trim(),
          mediaType: type === 'document' ? mediaType : undefined,
          creator: creator.trim() || undefined,
          region: region.trim() || undefined,
          eraStartYear: eraStart.trim() ? Number(eraStart) : undefined,
          eraEndYear: eraEnd.trim() ? Number(eraEnd) : undefined,
          lat: lat.trim() ? Number(lat) : undefined,
          lng: lng.trim() ? Number(lng) : undefined,
          parentId: type === 'topic' ? (parentId || null) : undefined,
          synopsis: synopsis.trim() || undefined,
          personal:
            type === 'document'
              ? { status, shelfLabel: shelfLabel.trim() || undefined }
              : undefined,
        },
        linkToId || undefined
      );
      setTitle('');
      setCreator('');
      setEraStart('');
      setEraEnd('');
      setSynopsis('');
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 500,
        background: 'rgba(2, 4, 7, 0.78)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
      }}
      onClick={onClose}
    >
      <form
        className="hud-panel"
        style={{ width: 'min(480px, 100%)', maxHeight: '90dvh', overflowY: 'auto', padding: 22 }}
        onClick={(e) => e.stopPropagation()}
        onSubmit={handleSubmit}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
          <h3 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>Add Pill Manually</h3>
          <button type="button" className="btn-pill" onClick={onClose}>
            <X size={15} />
          </button>
        </div>

        {/* Node Type Pills */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 14 }}>
          {CREATABLE_TYPES.map((t) => (
            <button
              key={t.type}
              type="button"
              className={`btn-pill ${type === t.type ? 'is-active' : ''}`}
              style={{ borderColor: 'var(--border-subtle)' }}
              onClick={() => setType(t.type)}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <input
            required
            className="field-input"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={
              type === 'person'
                ? 'Name (e.g. Ibn Khaldun)'
                : type === 'place'
                ? 'Place name (e.g. Alexandria)'
                : type === 'topic'
                ? 'Topic name (e.g. Maritime Empires)'
                : 'Title (e.g. The Muqaddimah)'
            }
          />

          {type === 'document' && (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <input
                className="field-input"
                value={creator}
                onChange={(e) => setCreator(e.target.value)}
                placeholder="Author / Creator"
              />
              <select
                className="field-input"
                value={mediaType}
                onChange={(e) => setMediaType(e.target.value as MediaType)}
              >
                <option value="book">Book</option>
                <option value="article">Article</option>
                <option value="film">Film</option>
                <option value="podcast">Podcast</option>
                <option value="paper">Paper</option>
              </select>
            </div>
          )}

          {type === 'topic' && (
            <select
              className="field-input"
              value={parentId}
              onChange={(e) => setParentId(e.target.value)}
            >
              <option value="">Top-level Topic (no parent)</option>
              {topics.map((t) => (
                <option key={t.id} value={t.id}>
                  Sub-topic of {t.title}
                </option>
              ))}
            </select>
          )}

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8 }}>
            <input
              type="number"
              className="field-input"
              value={eraStart}
              onChange={(e) => setEraStart(e.target.value)}
              placeholder="Start year (-500)"
            />
            <input
              type="number"
              className="field-input"
              value={eraEnd}
              onChange={(e) => setEraEnd(e.target.value)}
              placeholder="End year (2025)"
            />
            <input
              className="field-input"
              value={region}
              onChange={(e) => setRegion(e.target.value)}
              placeholder="Region"
            />
          </div>

          {(type === 'place' || type === 'document' || type === 'person') && (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <input
                type="number"
                step="any"
                className="field-input"
                value={lat}
                onChange={(e) => setLat(e.target.value)}
                placeholder="Latitude (optional)"
              />
              <input
                type="number"
                step="any"
                className="field-input"
                value={lng}
                onChange={(e) => setLng(e.target.value)}
                placeholder="Longitude (optional)"
              />
            </div>
          )}

          {type === 'document' && (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <select
                className="field-input"
                value={status}
                onChange={(e) => setStatus(e.target.value as ReadingStatus)}
              >
                <option value="owned_unread">Unread on Shelf</option>
                <option value="reading">Reading</option>
                <option value="finished">Finished</option>
                <option value="want_to_explore">Want to Explore</option>
              </select>
              <input
                className="field-input"
                value={shelfLabel}
                onChange={(e) => setShelfLabel(e.target.value)}
                placeholder="Shelf label"
              />
            </div>
          )}

          <select
            className="field-input"
            value={linkToId}
            onChange={(e) => setLinkToId(e.target.value)}
          >
            <option value="">Optional: link directly to existing pill...</option>
            {allNodes.map((n) => (
              <option key={n.id} value={n.id}>
                {n.title} ({n.type})
              </option>
            ))}
          </select>

          <textarea
            rows={2}
            className="field-input"
            value={synopsis}
            onChange={(e) => setSynopsis(e.target.value)}
            placeholder="Short synopsis or note..."
          />

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 6 }}>
            <button type="button" className="btn-pill" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn-cta" disabled={saving || !title.trim()}>
              {saving ? 'Saving...' : 'Create Pill'}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
