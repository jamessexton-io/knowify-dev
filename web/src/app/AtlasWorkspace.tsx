import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Filter,
  GitBranch,
  Globe2,
  LogOut,
  Network,
  Plus,
  RotateCcw,
  Search,
  SlidersHorizontal,
  UploadCloud,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { KnowifyApiClient } from '../api/client.ts';
import { AskKnowifyDock } from '../assistant/AskKnowifyDock.tsx';
import { BulkCaptureStudio } from '../capture/BulkCaptureStudio.tsx';
import { computeGraphLayout } from '../lenses/graph/layout.ts';
import { TaxonomyLens } from '../lenses/taxonomy/TaxonomyLens.tsx';
import { TimelineLens } from '../lenses/timeline/TimelineLens.tsx';
import { WorldMapLens } from '../lenses/world-map/WorldMapLens.tsx';
import {
  Pill,
  PillStage,
  usePillCamera,
  type SpringPreset,
  type ThermalPaletteId,
} from '../pill-engine/index.ts';
import { NodeInspector } from '../nodes/NodeInspector.tsx';
import { QuickCreateModal } from '../nodes/QuickCreateModal.tsx';
import { PALETTES } from '../state/palettes.ts';
import {
  applyViewCommand,
  filterNodes,
  INITIAL_VIEW_STATE,
  type AtlasLens,
  type AtlasSnapshot,
  type EdgeRelation,
  type KnowledgeNode,
  type NodeType,
  type ReadingStatus,
  type TaxonomyPivot,
  type TimelineBarEntity,
  type TimelineGroupBy,
  type ViewCommand,
  type ViewState,
} from '../state/types.ts';

interface AtlasWorkspaceProps {
  api: KnowifyApiClient;
  initialPalette: ThermalPaletteId;
  onPaletteChange: (p: ThermalPaletteId) => void;
  onSignOut: () => void;
}

const FILTER_TYPES: Array<{ type: NodeType; label: string }> = [
  { type: 'document', label: 'Books & Media' },
  { type: 'person', label: 'People' },
  { type: 'place', label: 'Places' },
  { type: 'topic', label: 'Topics' },
  { type: 'note', label: 'Notes' },
];

function AtlasStageInner({
  api,
  snapshot,
  view,
  onSetView,
  onRefreshSnapshot,
  onSignOut,
  onToast,
  lastToast,
  canUndo,
  onUndo,
}: {
  api: KnowifyApiClient;
  snapshot: AtlasSnapshot;
  view: ViewState;
  onSetView: React.Dispatch<React.SetStateAction<ViewState>>;
  onRefreshSnapshot: (snap: AtlasSnapshot, toast?: string) => void;
  onSignOut: () => void;
  onToast: (msg: string) => void;
  lastToast: string | null;
  canUndo: boolean;
  onUndo: () => void;
}) {
  const camera = usePillCamera();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [zoomLevel, setZoomLevel] = useState(1);
  const [panOffset, setPanOffset] = useState({ x: 0, y: 0 });
  const [springMode, setSpringMode] = useState<SpringPreset>('hero');
  const dragRef = useRef<{ active: boolean; sx: number; sy: number; ox: number; oy: number }>({
    active: false,
    sx: 0,
    sy: 0,
    ox: 0,
    oy: 0,
  });

  const pal = PALETTES[view.palette];
  const visibleNodes = useMemo(() => filterNodes(snapshot.nodes, view), [snapshot.nodes, view]);

  const switchLens = useCallback(
    (lens: AtlasLens, viaKeyboard = false) => {
      setSpringMode(viaKeyboard ? 'snappy' : 'hero');
      setZoomLevel(1);
      setPanOffset({ x: 0, y: 0 });
      camera.panTo({ x: 0, y: 0, z: 0, zoom: 1 }, viaKeyboard ? 'snappy' : 'hero');
      onSetView((prev) => ({ ...prev, lens }));
    },
    [camera, onSetView]
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) {
        return;
      }
      if (e.key === '1') switchLens('graph', true);
      if (e.key === '2') switchLens('timeline', true);
      if (e.key === '3') switchLens('taxonomy', true);
      if (e.key === '4') switchLens('map', true);
      if (e.key === '5') switchLens('capture', true);
      if (e.key === 'Escape') {
        setSelectedId(null);
        setCreateOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [switchLens]);

  useEffect(() => {
    if (view.focusNodeId) {
      setSelectedId(view.focusNodeId);
    }
  }, [view.focusNodeId]);

  const graphLayout = useMemo(
    () =>
      computeGraphLayout(visibleNodes, snapshot.nodes, snapshot.edges, view, {
        width: camera.viewport.width,
        height: camera.viewport.height,
      }),
    [visibleNodes, snapshot.nodes, snapshot.edges, view, camera.viewport.width, camera.viewport.height]
  );

  const highlightSet = useMemo(() => new Set(view.highlightNodeIds), [view.highlightNodeIds]);
  const hoveredNeighbors = useMemo(() => {
    if (!hoveredId || view.lens !== 'graph') return null;
    const set = new Set<string>([hoveredId]);
    for (const e of snapshot.edges) {
      if (e.sourceId === hoveredId) set.add(e.targetId);
      if (e.targetId === hoveredId) set.add(e.sourceId);
    }
    return set;
  }, [hoveredId, view.lens, snapshot.edges]);

  const applyZoom = (next: number) => {
    const clamped = Math.max(0.6, Math.min(2.4, Number(next.toFixed(2))));
    setZoomLevel(clamped);
    if (view.lens === 'graph') {
      camera.setZoom(clamped, 'snappy');
    }
  };

  const handleViewCommand = (cmd: ViewCommand) => {
    setSpringMode('hero');
    onSetView((prev) => applyViewCommand(prev, cmd));
    if (cmd.lens && cmd.lens !== view.lens) {
      setZoomLevel(1);
      setPanOffset({ x: 0, y: 0 });
      camera.panTo({ x: 0, y: 0, z: 0, zoom: 1 }, 'hero');
    }
  };

  const handleCreateNode = async (
    payload: Partial<KnowledgeNode> & { type: NodeType; title: string },
    linkToId?: string
  ) => {
    const res = await api.createNode(payload);
    if (linkToId) {
      await api.createEdge(res.node.id, linkToId, 'related_to');
    }
    const fresh = await api.getAtlas();
    onRefreshSnapshot(fresh, `Added "${res.node.title}"`);
    setSelectedId(res.node.id);
  };

  const handleUpdateNode = async (id: string, patch: Partial<KnowledgeNode>) => {
    await api.updateNode(id, patch);
    const fresh = await api.getAtlas();
    onRefreshSnapshot(fresh, 'Saved changes');
  };

  const handleDeleteNode = async (id: string) => {
    await api.deleteNode(id);
    setSelectedId(null);
    const fresh = await api.getAtlas();
    onRefreshSnapshot(fresh, 'Deleted pill');
  };

  const handleCreateEdge = async (sourceId: string, targetId: string, relation: EdgeRelation) => {
    await api.createEdge(sourceId, targetId, relation);
    const fresh = await api.getAtlas();
    onRefreshSnapshot(fresh, 'Linked pills');
  };

  const handleDeleteEdge = async (edgeId: string) => {
    await api.deleteEdge(edgeId);
    const fresh = await api.getAtlas();
    onRefreshSnapshot(fresh, 'Removed link');
  };

  const selectedNode = useMemo(
    () => snapshot.nodes.find((n) => n.id === selectedId) ?? null,
    [snapshot.nodes, selectedId]
  );

  const backdropTransform = `translate3d(${(-panOffset.x * zoomLevel).toFixed(1)}px, ${(-panOffset.y * zoomLevel).toFixed(1)}px, 0) scale(${zoomLevel})`;

  return (
    <>
      {/* LENS 1: MIND MAP (Only mounted when view.lens === 'graph' so it NEVER stays on top!) */}
      {view.lens === 'graph' && (
        <>
          <div
            style={{ position: 'fixed', inset: 0, zIndex: 10 }}
            onPointerDown={(e) => {
              if (e.target !== e.currentTarget) return;
              dragRef.current = { active: true, sx: e.clientX, sy: e.clientY, ox: panOffset.x, oy: panOffset.y };
              (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
            }}
            onPointerMove={(e) => {
              if (!dragRef.current.active) return;
              const nx = dragRef.current.ox - (e.clientX - dragRef.current.sx) / zoomLevel;
              const ny = dragRef.current.oy - (e.clientY - dragRef.current.sy) / zoomLevel;
              setPanOffset({ x: nx, y: ny });
              camera.panTo({ x: nx, y: ny }, 'direct');
            }}
            onPointerUp={() => {
              dragRef.current.active = false;
            }}
            onWheel={(e) => {
              e.preventDefault();
              applyZoom(zoomLevel + (e.deltaY < 0 ? 0.12 : -0.12));
            }}
          >
            <div
              style={{
                position: 'absolute',
                inset: 0,
                pointerEvents: 'none',
                transformOrigin: 'center center',
                transform: backdropTransform,
              }}
            >
              <svg style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', overflow: 'visible' }}>
                {graphLayout.edges.map((e) => {
                  const active =
                    selectedId === e.sourceId ||
                    selectedId === e.targetId ||
                    hoveredId === e.sourceId ||
                    hoveredId === e.targetId ||
                    (highlightSet.has(e.sourceId) && highlightSet.has(e.targetId));
                  const stroke = active ? 'rgba(245, 176, 86, 0.72)' : 'rgba(255, 255, 255, 0.16)';
                  const width = active ? 2.0 : 1.15;
                  const d = `M ${e.x1} ${e.y1} Q ${(e.x1 + e.x2) / 2} ${(e.y1 + e.y2) / 2 - 18} ${e.x2} ${e.y2}`;
                  return <path key={e.id} d={d} fill="none" stroke={stroke} strokeWidth={width} />;
                })}
              </svg>
            </div>
          </div>

          {snapshot.nodes.map((node) => {
            const pose = graphLayout.poses.get(node.id) ?? {
              x: camera.viewport.width / 2,
              y: camera.viewport.height + 140,
              z: -160,
              w: 110,
              h: 34,
              opacity: 0,
              visible: false,
            };
            const sw = pal.nodeSwatches[node.type];
            const isSelected = selectedId === node.id;
            const isHighlighted = highlightSet.has(node.id);
            const isDimmed =
              (highlightSet.size > 0 && !isHighlighted && !isSelected) ||
              (hoveredNeighbors !== null && !hoveredNeighbors.has(node.id));
            const finalPose = isDimmed ? { ...pose, opacity: (pose.opacity ?? 1) * 0.24 } : pose;
            const heat = isSelected ? 0.92 : isHighlighted ? 0.72 : node.type === 'me' ? 0.45 : 0;

            return (
              <Pill
                key={node.id}
                id={node.id}
                role="action"
                pose={finalPose}
                heat={heat}
                spring={springMode}
                swatch={sw}
                selected={isSelected}
                receded={isDimmed}
                onHoverChange={(h) => setHoveredId(h ? node.id : null)}
                onPress={() => setSelectedId(node.id)}
              >
                <span className="type-dot" style={{ background: pal.nodeDots[node.type] }} />
                <span style={{ fontSize: 12, fontWeight: node.type === 'me' || node.type === 'topic' ? 600 : 500, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {node.title}
                </span>
              </Pill>
            );
          })}
        </>
      )}

      {/* LENS 2: NATIVE-SCROLL HIERARCHICAL TIMELINE WITH NESTED PILLS-WITHIN-PILLS */}
      {view.lens === 'timeline' && (
        <TimelineLens
          visibleNodes={visibleNodes}
          allNodes={snapshot.nodes}
          edges={snapshot.edges}
          view={view}
          zoomLevel={zoomLevel}
          selectedId={selectedId}
          highlightIds={highlightSet}
          onSelectNode={(id) => setSelectedId(id)}
        />
      )}

      {/* LENS 3: NATIVE-SCROLL WIDE FAN-OUT TAXONOMY */}
      {view.lens === 'taxonomy' && (
        <TaxonomyLens
          visibleNodes={visibleNodes}
          allNodes={snapshot.nodes}
          edges={snapshot.edges}
          view={view}
          selectedId={selectedId}
          highlightIds={highlightSet}
          onSelectNode={(id) => setSelectedId(id)}
        />
      )}

      {/* LENS 4: ISOLATED DARK-ATLAS WORLD MAP + CENTURY TIME-SCRUBBER */}
      {view.lens === 'map' && (
        <WorldMapLens
          nodes={visibleNodes}
          view={view}
          selectedNodeId={selectedId}
          onSelectNode={(id) => setSelectedId(id)}
          onChangeEraWindow={(w) => onSetView((p) => ({ ...p, mapEraWindow: w }))}
        />
      )}

      {/* LENS 5: DEDICATED BULK CAPTURE STUDIO */}
      {view.lens === 'capture' && (
        <BulkCaptureStudio
          api={api}
          geminiConfigured={Boolean(snapshot.capabilities?.geminiConfigured)}
          onCommitted={(snap, summary) => {
            onRefreshSnapshot(snap, summary);
            onToast(summary);
          }}
        />
      )}

      {/* TOP FLOATING PILL NAVIGATION & UNIFIED FILTER CONTROLS */}
      <header
        style={{
          position: 'fixed',
          top: 12,
          left: 12,
          right: 12,
          zIndex: 360,
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
          pointerEvents: 'none',
        }}
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, pointerEvents: 'auto' }}>
          <div className="hud-capsule" style={{ padding: '7px 13px', display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, fontWeight: 700 }}>
            <span className="type-dot" style={{ background: pal.nodeDots.document }} />
            <span className="mono">knowify.dev</span>
          </div>

          <nav className="hud-capsule" style={{ padding: 4, display: 'flex', alignItems: 'center', gap: 2, overflowX: 'auto', maxWidth: '100%' }}>
            <button type="button" className={`btn-pill ${view.lens === 'graph' ? 'is-active' : ''}`} onClick={() => switchLens('graph')}>
              <Network size={13} />
              <span>Mind Map</span>
            </button>
            <button type="button" className={`btn-pill ${view.lens === 'timeline' ? 'is-active' : ''}`} onClick={() => switchLens('timeline')}>
              <SlidersHorizontal size={13} />
              <span>Timeline</span>
            </button>
            <button type="button" className={`btn-pill ${view.lens === 'taxonomy' ? 'is-active' : ''}`} onClick={() => switchLens('taxonomy')}>
              <GitBranch size={13} />
              <span>Taxonomy</span>
            </button>
            <button type="button" className={`btn-pill ${view.lens === 'map' ? 'is-active' : ''}`} onClick={() => switchLens('map')}>
              <Globe2 size={13} />
              <span>World Map</span>
            </button>
            <button type="button" className={`btn-pill ${view.lens === 'capture' ? 'is-active' : ''}`} onClick={() => switchLens('capture')}>
              <UploadCloud size={13} />
              <span>Capture</span>
            </button>
          </nav>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6, pointerEvents: 'auto' }}>
          <button
            type="button"
            className={`hud-capsule btn-pill ${filtersOpen || view.filterTypes.length > 0 || view.filterStatus !== 'all' || view.searchQuery ? 'is-active' : ''}`}
            style={{ padding: '7px 12px' }}
            onClick={() => setFiltersOpen((o) => !o)}
          >
            <Filter size={13} />
            <span>Filters</span>
          </button>

          <button
            type="button"
            className="btn-cta"
            style={{ padding: '7px 13px', fontSize: 12 }}
            onClick={() => setCreateOpen(true)}
          >
            <Plus size={14} />
            <span>Add Pill</span>
          </button>

          <div className="hud-capsule" style={{ padding: 3, display: 'flex', gap: 2 }}>
            {(['thermal', 'mineral', 'trends'] as ThermalPaletteId[]).map((pid) => (
              <button
                key={pid}
                type="button"
                className={`btn-pill ${view.palette === pid ? 'is-active' : ''}`}
                style={{ padding: '4px 8px', fontSize: 11, minHeight: 28 }}
                onClick={() => onSetView((prev) => ({ ...prev, palette: pid }))}
              >
                {PALETTES[pid].label}
              </button>
            ))}
          </div>

          <button type="button" className="hud-capsule btn-pill" style={{ padding: '7px 10px' }} onClick={onSignOut} title="Sign out to Pill Wall">
            <LogOut size={13} />
          </button>
        </div>
      </header>

      {/* SECONDARY CONTEXT BAR: Timeline Hierarchy, Taxonomy Pivot, Zoom, and Unified Filters */}
      <div
        style={{
          position: 'fixed',
          top: 62,
          left: 12,
          zIndex: 340,
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          gap: 8,
          maxWidth: 'calc(100vw - 24px)',
          pointerEvents: 'none',
        }}
      >
        {view.lens === 'timeline' && (
          <div className="hud-capsule" style={{ padding: '4px 12px', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, pointerEvents: 'auto', fontSize: 11 }}>
            <span className="mono" style={{ color: 'var(--text-dim)' }}>LANES</span>
            <select
              value={view.timelineGroupBy}
              onChange={(e) => onSetView((p) => ({ ...p, timelineGroupBy: e.target.value as TimelineGroupBy }))}
              style={{ background: 'transparent', color: 'var(--text-primary)', border: 'none', outline: 'none', fontSize: 12, cursor: 'pointer' }}
            >
              <option value="region" style={{ background: '#11151d' }}>Region</option>
              <option value="topic" style={{ background: '#11151d' }}>Topic</option>
              <option value="status" style={{ background: '#11151d' }}>Status</option>
              <option value="creator" style={{ background: '#11151d' }}>Author / Creator</option>
            </select>
            <span style={{ color: 'var(--border-strong)' }}>|</span>
            <span className="mono" style={{ color: 'var(--text-dim)' }}>BARS</span>
            <select
              value={view.timelineBarEntity}
              onChange={(e) => onSetView((p) => ({ ...p, timelineBarEntity: e.target.value as TimelineBarEntity }))}
              style={{ background: 'transparent', color: 'var(--text-primary)', border: 'none', outline: 'none', fontSize: 12, cursor: 'pointer' }}
            >
              <option value="document" style={{ background: '#11151d' }}>Books & Media</option>
              <option value="person" style={{ background: '#11151d' }}>People Lifespans</option>
              <option value="topic" style={{ background: '#11151d' }}>Topics & Eras</option>
              <option value="place" style={{ background: '#11151d' }}>Places</option>
            </select>
          </div>
        )}

        {view.lens === 'taxonomy' && (
          <div className="hud-capsule" style={{ padding: '4px 12px', display: 'flex', alignItems: 'center', gap: 8, pointerEvents: 'auto', fontSize: 11 }}>
            <span className="mono" style={{ color: 'var(--text-dim)' }}>SORT BRANCHES</span>
            <select
              value={view.taxonomyPivot}
              onChange={(e) => onSetView((p) => ({ ...p, taxonomyPivot: e.target.value as TaxonomyPivot }))}
              style={{ background: 'transparent', color: 'var(--text-primary)', border: 'none', outline: 'none', fontSize: 12, cursor: 'pointer' }}
            >
              <option value="topic" style={{ background: '#11151d' }}>Topic Tree</option>
              <option value="region" style={{ background: '#11151d' }}>By Region</option>
              <option value="status" style={{ background: '#11151d' }}>By Reading Status</option>
            </select>
          </div>
        )}

        {(view.lens === 'graph' || view.lens === 'timeline') && (
          <div className="hud-capsule" style={{ padding: 3, display: 'flex', alignItems: 'center', gap: 2, pointerEvents: 'auto' }}>
            <button type="button" className="btn-pill" style={{ padding: '4px 7px', minHeight: 26 }} onClick={() => applyZoom(zoomLevel - 0.2)} aria-label="Zoom out">
              <ZoomOut size={13} />
            </button>
            <span className="mono" style={{ fontSize: 11, padding: '0 6px', color: zoomLevel >= 1.35 && view.lens === 'timeline' ? pal.nodeDots.document : 'var(--text-secondary)' }}>
              {Math.round(zoomLevel * 100)}%{zoomLevel >= 1.35 && view.lens === 'timeline' ? ' · Nested' : ''}
            </span>
            <button type="button" className="btn-pill" style={{ padding: '4px 7px', minHeight: 26 }} onClick={() => applyZoom(zoomLevel + 0.2)} aria-label="Zoom in">
              <ZoomIn size={13} />
            </button>
            {(zoomLevel !== 1 || panOffset.x !== 0 || panOffset.y !== 0) && (
              <button
                type="button"
                className="btn-pill"
                style={{ padding: '4px 7px', minHeight: 26 }}
                onClick={() => {
                  setZoomLevel(1);
                  setPanOffset({ x: 0, y: 0 });
                  camera.panTo({ x: 0, y: 0, z: 0, zoom: 1 }, 'snappy');
                }}
                aria-label="Reset zoom"
              >
                <RotateCcw size={12} />
              </button>
            )}
          </div>
        )}

        {filtersOpen && (
          <div
            className="hud-capsule"
            style={{
              padding: '6px 12px',
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              gap: 8,
              pointerEvents: 'auto',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <Search size={13} color="var(--text-dim)" />
              <input
                type="text"
                value={view.searchQuery}
                onChange={(e) => onSetView((p) => ({ ...p, searchQuery: e.target.value }))}
                placeholder="Filter pills..."
                style={{
                  background: 'transparent',
                  border: 'none',
                  outline: 'none',
                  color: 'var(--text-primary)',
                  fontSize: 12,
                  width: 124,
                }}
              />
            </div>

            {FILTER_TYPES.map((ft) => {
              const active = view.filterTypes.includes(ft.type);
              return (
                <button
                  key={ft.type}
                  type="button"
                  className={`btn-pill ${active ? 'is-active' : ''}`}
                  style={{ padding: '3px 8px', minHeight: 26, fontSize: 11 }}
                  onClick={() =>
                    onSetView((p) => ({
                      ...p,
                      filterTypes: active
                        ? p.filterTypes.filter((x) => x !== ft.type)
                        : [...p.filterTypes, ft.type],
                    }))
                  }
                >
                  <span className="type-dot" style={{ background: pal.nodeDots[ft.type] }} />
                  <span>{ft.label}</span>
                </button>
              );
            })}

            <select
              value={view.filterStatus}
              onChange={(e) => onSetView((p) => ({ ...p, filterStatus: e.target.value as 'all' | ReadingStatus }))}
              style={{
                background: 'rgba(255,255,255,0.06)',
                color: 'var(--text-primary)',
                border: '1px solid var(--border-subtle)',
                borderRadius: 999,
                padding: '3px 8px',
                fontSize: 11,
                outline: 'none',
              }}
            >
              <option value="all" style={{ background: '#11151d' }}>All Statuses</option>
              <option value="finished" style={{ background: '#11151d' }}>Finished</option>
              <option value="reading" style={{ background: '#11151d' }}>Reading</option>
              <option value="owned_unread" style={{ background: '#11151d' }}>Unread on Shelf</option>
              <option value="want_to_explore" style={{ background: '#11151d' }}>Want to Explore</option>
            </select>

            {(view.filterTypes.length > 0 || view.filterStatus !== 'all' || view.searchQuery || view.highlightNodeIds.length > 0) && (
              <button
                type="button"
                className="btn-pill"
                style={{ fontSize: 11, color: pal.nodeDots.document }}
                onClick={() =>
                  onSetView((p) => ({
                    ...INITIAL_VIEW_STATE,
                    lens: p.lens,
                    palette: p.palette,
                  }))
                }
              >
                Clear
              </button>
            )}
          </div>
        )}
      </div>

      {/* FLOATING INSPECTOR DRAWER */}
      <NodeInspector
        node={selectedNode}
        allNodes={snapshot.nodes}
        edges={snapshot.edges}
        palette={view.palette}
        onClose={() => setSelectedId(null)}
        onSelectNode={(id) => setSelectedId(id)}
        onUpdateNode={handleUpdateNode}
        onDeleteNode={handleDeleteNode}
        onCreateEdge={handleCreateEdge}
        onDeleteEdge={handleDeleteEdge}
      />

      {/* MANUAL NODE CREATOR (All 5 node types) */}
      <QuickCreateModal
        open={createOpen}
        allNodes={snapshot.nodes}
        onClose={() => setCreateOpen(false)}
        onCreate={handleCreateNode}
      />

      {/* ASK KNOWIFY VOICE & TEXT ASSISTANT DOCK */}
      <AskKnowifyDock
        api={api}
        onViewCommand={handleViewCommand}
        onSnapshotUpdate={(snap, summary) => onRefreshSnapshot(snap, summary)}
        onUndo={onUndo}
        canUndo={canUndo}
        lastToast={lastToast}
      />
    </>
  );
}

export function AtlasWorkspace({
  api,
  initialPalette,
  onPaletteChange,
  onSignOut,
}: AtlasWorkspaceProps) {
  const [snapshot, setSnapshot] = useState<AtlasSnapshot | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [view, setView] = useState<ViewState>({ ...INITIAL_VIEW_STATE, palette: initialPalette });
  const [lastToast, setLastToast] = useState<string | null>(null);

  useEffect(() => {
    onPaletteChange(view.palette);
  }, [view.palette, onPaletteChange]);

  useEffect(() => {
    let active = true;
    api
      .getAtlas()
      .then((snap) => {
        if (active) setSnapshot(snap);
      })
      .catch((err) => {
        if (active) setLoadError(err instanceof Error ? err.message : 'Failed to load atlas');
      });
    return () => {
      active = false;
    };
  }, [api]);

  const handleUndo = async () => {
    try {
      const res = await api.undo();
      setSnapshot(res.snapshot);
      setLastToast(`Undid: ${res.undone.summary}`);
    } catch {
      setLastToast('Nothing left to undo');
    }
  };

  if (loadError) {
    return (
      <div style={{ display: 'grid', placeItems: 'center', height: '100dvh', padding: 24 }}>
        <div className="hud-panel" style={{ padding: 24, maxWidth: 420, textAlign: 'center' }}>
          <h2 style={{ margin: '0 0 8px', fontSize: 16 }}>Could not reach knowify-api</h2>
          <p style={{ margin: '0 0 16px', fontSize: 13, color: 'var(--text-secondary)' }}>{loadError}</p>
          <button type="button" className="btn-cta" onClick={onSignOut}>
            Back to Pill Wall
          </button>
        </div>
      </div>
    );
  }

  if (!snapshot) {
    return (
      <div style={{ display: 'grid', placeItems: 'center', height: '100dvh', fontSize: 13, color: 'var(--text-secondary)' }}>
        Loading your knowledge atlas...
      </div>
    );
  }

  const canUndo = snapshot.recentActivity.some((a) => !a.undoneAt);

  return (
    <PillStage palette={view.palette} tiltStrength={view.lens === 'graph' ? 2.6 : 0}>
      <AtlasStageInner
        api={api}
        snapshot={snapshot}
        view={view}
        onSetView={setView}
        onRefreshSnapshot={(snap, toast) => {
          setSnapshot(snap);
          if (toast) setLastToast(toast);
        }}
        onSignOut={onSignOut}
        onToast={(msg) => setLastToast(msg)}
        lastToast={lastToast}
        canUndo={canUndo}
        onUndo={() => void handleUndo()}
      />
    </PillStage>
  );
}
