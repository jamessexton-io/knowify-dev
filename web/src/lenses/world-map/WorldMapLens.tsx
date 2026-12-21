import { useEffect, useMemo, useState } from 'react';
import { APIProvider, Map as GoogleMap, AdvancedMarker } from '@vis.gl/react-google-maps';
import { Play, Pause, RotateCcw } from 'lucide-react';
import { PALETTES } from '../../state/palettes.ts';
import { formatYear, type KnowledgeNode, type ViewState } from '../../state/types.ts';

const GOOGLE_MAPS_KEY = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '';

const DARK_MAP_STYLES = [
  { elementType: 'geometry', stylers: [{ color: '#0c1118' }] },
  { elementType: 'labels.text.fill', stylers: [{ color: '#6b778c' }] },
  { elementType: 'labels.text.stroke', stylers: [{ color: '#080b10' }] },
  { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#06080d' }] },
  { featureType: 'road', stylers: [{ visibility: 'off' }] },
  { featureType: 'poi', stylers: [{ visibility: 'off' }] },
  { featureType: 'administrative.country', elementType: 'geometry.stroke', stylers: [{ color: '#243042' }] },
];

export function filterNodesByEraWindow(
  nodes: KnowledgeNode[],
  window: [number, number] | null
): KnowledgeNode[] {
  if (!window) return nodes;
  const [start, end] = window;
  return nodes.filter((n) => {
    const ns = n.eraStartYear ?? n.publishedYear;
    const ne = n.eraEndYear ?? ns;
    if (ns === undefined || ne === undefined) return true;
    return ne >= start && ns <= end;
  });
}

function projectLatLng(lat: number, lng: number): { xPct: number; yPct: number } {
  const xPct = ((lng + 180) / 360) * 100;
  const yPct = ((90 - lat) / 180) * 100;
  return { xPct, yPct };
}

interface WorldMapLensProps {
  nodes: KnowledgeNode[];
  view: ViewState;
  selectedNodeId: string | null;
  onSelectNode: (id: string) => void;
  onChangeEraWindow: (window: [number, number] | null) => void;
}

export function WorldMapLens({
  nodes,
  view,
  selectedNodeId,
  onSelectNode,
  onChangeEraWindow,
}: WorldMapLensProps) {
  const pal = PALETTES[view.palette];
  const [scrubYear, setScrubYear] = useState<number>(view.mapEraWindow?.[1] ?? 2026);
  const [scrubActive, setScrubActive] = useState<boolean>(view.mapEraWindow !== null);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    if (view.mapEraWindow) {
      setScrubActive(true);
      setScrubYear(view.mapEraWindow[1]);
    }
  }, [view.mapEraWindow]);

  useEffect(() => {
    if (!playing) return;
    const id = window.setInterval(() => {
      setScrubYear((prev) => {
        const next = prev >= 2026 ? -750 : prev + 75;
        onChangeEraWindow([-800, next]);
        return next;
      });
    }, 320);
    return () => window.clearInterval(id);
  }, [playing, onChangeEraWindow]);

  const locatedNodes = useMemo(
    () => nodes.filter((n) => typeof n.lat === 'number' && typeof n.lng === 'number'),
    [nodes]
  );

  const eraVisibleIds = useMemo(() => {
    const active = filterNodesByEraWindow(locatedNodes, scrubActive ? [-800, scrubYear] : null);
    return new Set(active.map((n) => n.id));
  }, [locatedNodes, scrubActive, scrubYear]);

  // Group co-located pins cleanly so overlapping markers fan vertically
  const groupedPins = useMemo(() => {
    const buckets = new Map<string, KnowledgeNode[]>();
    for (const n of locatedNodes) {
      const key = `${Math.round(n.lat! * 2) / 2},${Math.round(n.lng! * 2) / 2}`;
      const list = buckets.get(key) ?? [];
      list.push(n);
      buckets.set(key, list);
    }
    return [...buckets.values()];
  }, [locatedNodes]);

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        padding: '74px 18px 92px',
        zIndex: 240,
        display: 'flex',
        flexDirection: 'column',
        gap: 12,
        background: 'rgba(5, 6, 8, 0.96)',
      }}
    >
      <div
        style={{
          position: 'relative',
          flex: 1,
          borderRadius: 26,
          overflow: 'hidden',
          border: '1px solid var(--border-subtle)',
          background: '#070b11',
          boxShadow: '0 26px 64px rgba(0,0,0,0.88)',
        }}
      >
        {GOOGLE_MAPS_KEY ? (
          <APIProvider apiKey={GOOGLE_MAPS_KEY}>
            <GoogleMap
              defaultCenter={{ lat: 36, lng: 34 }}
              defaultZoom={2.5}
              gestureHandling="greedy"
              disableDefaultUI
              styles={DARK_MAP_STYLES}
              style={{ width: '100%', height: '100%' }}
            >
              {locatedNodes.map((n) => {
                const inEra = eraVisibleIds.has(n.id);
                const sw = pal.nodeSwatches[n.type];
                return (
                  <AdvancedMarker
                    key={n.id}
                    position={{ lat: n.lat!, lng: n.lng! }}
                    onClick={() => onSelectNode(n.id)}
                  >
                    <button
                      type="button"
                      style={{
                        borderRadius: 9999,
                        padding: '5px 11px',
                        fontSize: 11,
                        fontWeight: 600,
                        background: sw.bg,
                        color: sw.fg,
                        border: `1px solid ${selectedNodeId === n.id ? '#fff' : sw.border}`,
                        opacity: inEra ? 1 : 0.22,
                        display: 'flex',
                        alignItems: 'center',
                        gap: 6,
                        cursor: 'pointer',
                        transition: 'opacity 180ms ease, transform 180ms ease',
                      }}
                    >
                      <span className="type-dot" style={{ background: pal.nodeDots[n.type] }} />
                      <span>{n.title}</span>
                    </button>
                  </AdvancedMarker>
                );
              })}
            </GoogleMap>
          </APIProvider>
        ) : (
          /* Built-in Zero-Key Dark Vector Atlas matching real lat/lng coordinates */
          <div style={{ position: 'relative', width: '100%', height: '100%' }}>
            <svg viewBox="0 0 1000 500" preserveAspectRatio="none" style={{ width: '100%', height: '100%', display: 'block' }}>
              <defs>
                <pattern id="atlas-dots" width="22" height="22" patternUnits="userSpaceOnUse">
                  <circle cx="11" cy="11" r="0.9" fill="rgba(148,164,192,0.16)" />
                </pattern>
              </defs>
              <rect width="1000" height="500" fill="#06090f" />
              <rect width="1000" height="500" fill="url(#atlas-dots)" />
              <g fill="#121925" stroke="rgba(148,164,192,0.18)" strokeWidth="0.9">
                <path d="M90,95 L185,78 L260,108 L280,158 L244,205 L208,236 L176,242 L148,208 L112,174 L84,138 Z" />
                <path d="M236,256 L296,270 L328,322 L302,392 L264,446 L242,424 L236,348 L220,295 Z" />
                <path d="M446,84 L528,72 L578,96 L568,152 L530,170 L484,174 L450,158 L440,124 Z" />
                <path d="M448,186 L528,184 L578,224 L594,288 L556,378 L514,414 L482,368 L462,286 L432,240 Z" />
                <path d="M568,82 L750,74 L860,108 L878,170 L826,228 L758,250 L698,256 L645,232 L582,202 L568,154 Z" />
                <path d="M860,158 L878,174 L868,198 L852,188 Z" />
                <path d="M776,322 L864,318 L892,368 L864,414 L792,402 L768,364 Z" />
              </g>
              {/* Faint historical Eurasian trade arc */}
              <path
                d="M 535 140 Q 640 120 848 158"
                fill="none"
                stroke="rgba(232,169,92,0.34)"
                strokeWidth="1.3"
                strokeDasharray="4 5"
              />
            </svg>

            {groupedPins.map((group) =>
              group.map((n, idx) => {
                const { xPct, yPct } = projectLatLng(n.lat!, n.lng!);
                const inEra = eraVisibleIds.has(n.id);
                const sw = pal.nodeSwatches[n.type];
                const offsetPx = (idx - (group.length - 1) / 2) * 32;
                return (
                  <button
                    key={n.id}
                    type="button"
                    onClick={() => onSelectNode(n.id)}
                    style={{
                      position: 'absolute',
                      left: `${xPct}%`,
                      top: `calc(${yPct}% + ${offsetPx}px)`,
                      transform: 'translate(-50%, -50%)',
                      borderRadius: 9999,
                      padding: '5px 11px',
                      fontSize: 11,
                      fontWeight: 600,
                      background: sw.bg,
                      color: sw.fg,
                      border: `1px solid ${selectedNodeId === n.id ? '#fff' : sw.border}`,
                      boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.16), 0 10px 24px rgba(0,0,0,0.85)',
                      opacity: inEra ? 1 : 0.2,
                      display: 'flex',
                      alignItems: 'center',
                      gap: 6,
                      cursor: 'pointer',
                      whiteSpace: 'nowrap',
                      transition: 'opacity 180ms ease, transform 180ms ease',
                    }}
                  >
                    <span className="type-dot" style={{ background: pal.nodeDots[n.type] }} />
                    <span>{n.title}</span>
                  </button>
                );
              })
            )}
          </div>
        )}

        {/* Map Engine Mode Badge */}
        <div
          className="hud-capsule"
          style={{
            position: 'absolute',
            top: 12,
            left: 12,
            padding: '6px 12px',
            fontSize: 11,
            color: 'var(--text-secondary)',
            display: 'flex',
            alignItems: 'center',
            gap: 8,
          }}
        >
          <span className="type-dot" style={{ background: pal.nodeDots.place }} />
          <span>{GOOGLE_MAPS_KEY ? 'Google Maps · Dark Atlas' : 'Dark Vector Atlas (add VITE_GOOGLE_MAPS_API_KEY for street zoom)'}</span>
        </div>

        {/* Bottom Interactive Historical Time-Scrubber Pill */}
        <div
          className="hud-capsule"
          style={{
            position: 'absolute',
            bottom: 14,
            left: '50%',
            transform: 'translateX(-50%)',
            width: 'min(620px, calc(100% - 28px))',
            padding: '8px 14px',
            display: 'flex',
            alignItems: 'center',
            gap: 10,
          }}
        >
          <button
            type="button"
            className="btn-pill"
            onClick={() => {
              if (!scrubActive) {
                setScrubActive(true);
                setScrubYear(-400);
                onChangeEraWindow([-800, -400]);
              }
              setPlaying((p) => !p);
            }}
            aria-label={playing ? 'Pause timeline scrub' : 'Play timeline scrub'}
          >
            {playing ? <Pause size={13} /> : <Play size={13} />}
          </button>

          <span className="mono" style={{ fontSize: 11, color: 'var(--text-secondary)', minWidth: 74 }}>
            {scrubActive ? `Up to ${formatYear(scrubYear)}` : 'All Eras'}
          </span>

          <input
            type="range"
            min={-800}
            max={2026}
            step={25}
            value={scrubYear}
            onChange={(e) => {
              const yr = Number(e.target.value);
              setPlaying(false);
              setScrubActive(true);
              setScrubYear(yr);
              onChangeEraWindow([-800, yr]);
            }}
            style={{ flex: 1, accentColor: pal.nodeDots.document, cursor: 'pointer' }}
            aria-label="Scrub historical era on world map"
          />

          <button
            type="button"
            className="btn-pill"
            onClick={() => {
              setPlaying(false);
              setScrubActive(false);
              setScrubYear(2026);
              onChangeEraWindow(null);
            }}
          >
            <RotateCcw size={12} />
            <span>All</span>
          </button>
        </div>
      </div>
    </div>
  );
}
