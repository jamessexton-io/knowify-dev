import { useState } from 'react';
import { Check, Film, ListPlus, Upload } from 'lucide-react';
import type { KnowifyApiClient } from '../api/client.ts';
import type { AtlasSnapshot, ReadingStatus, ScanCandidate, ScanSession } from '../state/types.ts';

interface BulkCaptureStudioProps {
  api: KnowifyApiClient;
  geminiConfigured: boolean;
  onCommitted: (snapshot: AtlasSnapshot, summary: string, activityId: string) => void;
}

export function BulkCaptureStudio({ api, geminiConfigured, onCommitted }: BulkCaptureStudioProps) {
  const [tab, setTab] = useState<'media' | 'batch'>('media');
  const [shelfLabel, setShelfLabel] = useState('Living Room Shelf');
  const [batchText, setBatchText] = useState(
    'Sapiens - Yuval Noah Harari\nThe Ottoman Centuries - Lord Kinross\nhttps://en.wikipedia.org/wiki/House_of_Wisdom'
  );
  const [defaultStatus, setDefaultStatus] = useState<ReadingStatus>('owned_unread');
  const [session, setSession] = useState<ScanSession | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const loadReviewSession = (s: ScanSession, note?: string) => {
    setSession(s);
    setSelectedIds(new Set(s.candidates.filter((c) => !c.duplicateOfNodeId).map((c) => c.tempId)));
    setNotice(note ?? null);
  };

  const handleFileUpload = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    setNotice(null);
    try {
      const res = await api.scanMedia(file, shelfLabel);
      loadReviewSession(res.session, res.note);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setBusy(false);
    }
  };

  const handleBatchParse = async () => {
    if (!batchText.trim()) return;
    setBusy(true);
    setNotice(null);
    try {
      const res = await api.scanBatchText(batchText, shelfLabel);
      loadReviewSession(
        res.session,
        res.engine === 'gemini'
          ? 'Enriched via Gemini — review and commit below.'
          : 'Parsed locally (set GEMINI_API_KEY in api/.env for automatic historical era and coordinate enrichment).'
      );
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Batch parse failed');
    } finally {
      setBusy(false);
    }
  };

  const updateCandidateTitle = (tempId: string, title: string) => {
    if (!session) return;
    setSession({
      ...session,
      candidates: session.candidates.map((c) => (c.tempId === tempId ? { ...c, title } : c)),
    });
  };

  const handleCommit = async () => {
    if (!session) return;
    const chosen: ScanCandidate[] = session.candidates.filter((c) => selectedIds.has(c.tempId));
    if (chosen.length === 0) return;
    setBusy(true);
    try {
      const res = await api.commitScan(session.id, chosen, defaultStatus, shelfLabel);
      setSession(null);
      setNotice(`Added ${chosen.length} item${chosen.length > 1 ? 's' : ''} and linked topics/people into your atlas.`);
      onCommitted(res.snapshot, res.activity.summary, res.activity.id);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Commit failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 240,
        padding: '78px 18px 94px',
        overflowY: 'auto',
        background: 'rgba(5, 6, 8, 0.94)',
        display: 'flex',
        justifyContent: 'center',
      }}
      className="scroll-thin"
    >
      <div style={{ width: 'min(760px, 100%)', display: 'flex', flexDirection: 'column', gap: 16 }}>
        {/* Header */}
        <div className="hud-panel" style={{ padding: 20 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
            <div>
              <div className="mono" style={{ fontSize: 10, textTransform: 'uppercase', color: 'var(--accent-warm)', marginBottom: 4 }}>
                Bulk Capture Studio
              </div>
              <h2 style={{ margin: 0, fontSize: 18, fontWeight: 600 }}>Ingest Shelves, Photos, and Lists Fast</h2>
            </div>

            <div className="hud-capsule" style={{ padding: 4, display: 'flex', gap: 4 }}>
              <button
                type="button"
                className={`btn-pill ${tab === 'media' ? 'is-active' : ''}`}
                onClick={() => setTab('media')}
              >
                <Film size={13} />
                <span>Shelf Video / Photo</span>
              </button>
              <button
                type="button"
                className={`btn-pill ${tab === 'batch' ? 'is-active' : ''}`}
                onClick={() => setTab('batch')}
              >
                <ListPlus size={13} />
                <span>Multi-Line Paste</span>
              </button>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginTop: 14 }}>
            <input
              className="field-input"
              value={shelfLabel}
              onChange={(e) => setShelfLabel(e.target.value)}
              placeholder="Shelf or batch label"
            />
            <select
              className="field-input"
              value={defaultStatus}
              onChange={(e) => setDefaultStatus(e.target.value as ReadingStatus)}
            >
              <option value="owned_unread">Default status: Unread on Shelf</option>
              <option value="finished">Default status: Finished</option>
              <option value="reading">Default status: Reading</option>
              <option value="want_to_explore">Default status: Want to Explore</option>
            </select>
          </div>

          {tab === 'media' ? (
            <label
              style={{
                marginTop: 14,
                border: '1px dashed var(--border-strong)',
                borderRadius: 18,
                padding: '28px 18px',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 8,
                cursor: 'pointer',
                background: 'rgba(255,255,255,0.02)',
                textAlign: 'center',
              }}
            >
              <Upload size={22} color="var(--accent-warm)" />
              <div style={{ fontSize: 14, fontWeight: 600 }}>
                {busy ? 'Scanning spines across frames...' : 'Record or Upload a Bookshelf Video or Photo'}
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-secondary)', maxWidth: 460 }}>
                Pan slowly across your bookshelf on your phone or drop an existing clip. Raw video is deleted automatically once spines are extracted.
              </div>
              {!geminiConfigured && (
                <div className="mono" style={{ fontSize: 11, color: 'var(--accent-warm)', marginTop: 4 }}>
                  Local zero-key mode active: add GEMINI_API_KEY in api/.env to enable live video extraction, or test the full review pipeline via Multi-Line Paste.
                </div>
              )}
              <input
                type="file"
                accept="video/*,image/*"
                style={{ display: 'none' }}
                disabled={busy}
                onChange={(e) => void handleFileUpload(e.target.files?.[0])}
              />
            </label>
          ) : (
            <div style={{ marginTop: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
              <textarea
                rows={5}
                className="field-input mono"
                value={batchText}
                onChange={(e) => setBatchText(e.target.value)}
                placeholder="One item per line: Title - Author, ISBN, or Article URL"
                style={{ fontSize: 12 }}
              />
              <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <button type="button" className="btn-cta" disabled={busy} onClick={() => void handleBatchParse()}>
                  {busy ? 'Extracting...' : 'Parse & Enrich Batch'}
                </button>
              </div>
            </div>
          )}

          {notice && (
            <div
              style={{
                marginTop: 12,
                padding: '9px 12px',
                borderRadius: 12,
                background: 'rgba(232, 155, 68, 0.1)',
                border: '1px solid rgba(232, 155, 68, 0.3)',
                fontSize: 12,
                color: 'var(--text-primary)',
              }}
            >
              {notice}
            </div>
          )}
        </div>

        {/* Review Queue Checklist */}
        {session && session.candidates.length > 0 && (
          <div className="hud-panel" style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
              <div>
                <div className="mono" style={{ fontSize: 10, textTransform: 'uppercase', color: 'var(--accent-green)' }}>
                  Review Queue ({selectedIds.size} of {session.candidates.length} selected)
                </div>
                <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 2 }}>
                  Edit any misread title or toggle duplicates before adding to your atlas.
                </div>
              </div>
              <button
                type="button"
                className="btn-cta"
                disabled={busy || selectedIds.size === 0}
                onClick={() => void handleCommit()}
              >
                <Check size={14} />
                <span>Add {selectedIds.size} to Atlas</span>
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {session.candidates.map((cand) => {
                const checked = selectedIds.has(cand.tempId);
                return (
                  <div
                    key={cand.tempId}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 10,
                      padding: '10px 12px',
                      borderRadius: 14,
                      background: 'rgba(255,255,255,0.03)',
                      border: `1px solid ${checked ? 'rgba(255,255,255,0.18)' : 'var(--border-subtle)'}`,
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) => {
                        setSelectedIds((prev) => {
                          const next = new Set(prev);
                          if (e.target.checked) next.add(cand.tempId);
                          else next.delete(cand.tempId);
                          return next;
                        });
                      }}
                    />
                    <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 4 }}>
                      <input
                        className="field-input"
                        value={cand.title}
                        onChange={(e) => updateCandidateTitle(cand.tempId, e.target.value)}
                        style={{ padding: '4px 8px', fontSize: 13, fontWeight: 600 }}
                      />
                      <div className="mono" style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
                        {[
                          cand.creator,
                          cand.mediaType,
                          cand.region,
                          cand.suggestedTopics.join(', '),
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </div>
                    </div>
                    <span
                      className="mono"
                      style={{
                        fontSize: 10,
                        padding: '3px 8px',
                        borderRadius: 999,
                        background: cand.duplicateOfNodeId
                          ? 'rgba(224,109,122,0.16)'
                          : cand.confidence === 'high'
                          ? 'rgba(105,199,147,0.15)'
                          : 'rgba(232,155,68,0.16)',
                        color: cand.duplicateOfNodeId
                          ? 'var(--accent-red)'
                          : cand.confidence === 'high'
                          ? 'var(--accent-green)'
                          : 'var(--accent-warm)',
                      }}
                    >
                      {cand.duplicateOfNodeId ? 'Already in Atlas' : `${cand.confidence} conf`}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
