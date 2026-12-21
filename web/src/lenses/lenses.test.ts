import { describe, expect, it } from 'vitest';
import { INITIAL_VIEW_STATE, type KnowledgeEdge, type KnowledgeNode } from '../state/types.ts';
import { computeGraphLayout } from './graph/layout.ts';
import { computeTimelineLayout } from './timeline/layout.ts';
import { computeTaxonomyLayout } from './taxonomy/layout.ts';
import { filterNodesByEraWindow } from './world-map/WorldMapLens.tsx';

const now = new Date().toISOString();
const SAMPLE_NODES: KnowledgeNode[] = [
  { id: 'me', type: 'me', title: 'Me', createdAt: now, updatedAt: now },
  { id: 't1', type: 'topic', title: 'History & Empires', parentId: null, eraStartYear: -800, eraEndYear: 2025, region: 'Mediterranean', createdAt: now, updatedAt: now },
  { id: 't2', type: 'topic', title: 'Computing', parentId: null, eraStartYear: 1840, eraEndYear: 2025, region: 'Global & Tech', createdAt: now, updatedAt: now },
  { id: 'd1', type: 'document', mediaType: 'book', title: 'SPQR', eraStartYear: -753, eraEndYear: 212, region: 'Mediterranean', lat: 41.9, lng: 12.5, personal: { status: 'finished' }, createdAt: now, updatedAt: now },
  { id: 'd2', type: 'document', mediaType: 'book', title: 'The Silk Roads', eraStartYear: -200, eraEndYear: 2015, region: 'Asia & Silk Road', lat: 39.6, lng: 66.9, personal: { status: 'finished' }, createdAt: now, updatedAt: now },
  { id: 'd3', type: 'document', mediaType: 'book', title: 'Chip War', eraStartYear: 1947, eraEndYear: 2022, region: 'Global & Tech', lat: 37.3, lng: -122.0, personal: { status: 'owned_unread' }, createdAt: now, updatedAt: now },
  { id: 'p1', type: 'person', title: 'Ada Lovelace', eraStartYear: 1815, eraEndYear: 1852, region: 'Global & Tech', lat: 51.5, lng: -0.1, createdAt: now, updatedAt: now },
];

const SAMPLE_EDGES: KnowledgeEdge[] = [
  { id: 'e1', sourceId: 'me', targetId: 't1', relation: 'related_to', createdAt: now },
  { id: 'e2', sourceId: 'me', targetId: 't2', relation: 'related_to', createdAt: now },
  { id: 'e3', sourceId: 'd1', targetId: 't1', relation: 'covers_topic', createdAt: now },
  { id: 'e4', sourceId: 'd2', targetId: 't1', relation: 'covers_topic', createdAt: now },
  { id: 'e5', sourceId: 'd3', targetId: 't2', relation: 'covers_topic', createdAt: now },
  { id: 'e6', sourceId: 'd3', targetId: 'p1', relation: 'about_person', createdAt: now },
];

describe('modular lens layouts', () => {
  it('computes collision-free Mind Map poses with zero overlapping pill rectangles', () => {
    const res = computeGraphLayout(SAMPLE_NODES, SAMPLE_NODES, SAMPLE_EDGES, INITIAL_VIEW_STATE, {
      width: 1280,
      height: 800,
    });
    const list = [...res.poses.values()].filter((p) => p.visible);
    expect(list.length).toBe(SAMPLE_NODES.length);

    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i]!;
        const b = list[j]!;
        const overlapX = (a.w + b.w) * 0.5 - Math.abs(a.x - b.x);
        const overlapY = (a.h + b.h) * 0.5 - Math.abs(a.y - b.y);
        expect(overlapX > 0 && overlapY > 0).toBe(false);
      }
    }
  });

  it('switches Timeline bar entities (documents vs people) and opens nested pills on zoom', () => {
    const docTimeline = computeTimelineLayout(
      SAMPLE_NODES,
      SAMPLE_NODES,
      SAMPLE_EDGES,
      { ...INITIAL_VIEW_STATE, timelineBarEntity: 'document', timelineGroupBy: 'region' },
      { width: 1280, height: 800 },
      new Set(),
      1.0
    );
    expect(docTimeline.poses.get('d1')?.visible).toBe(true);
    expect(docTimeline.poses.get('p1')?.visible).toBe(false);
    expect(docTimeline.poses.get('d3')?.h).toBe(38);

    // Semantic zoom past 1.35x expands containers with linked children
    const zoomedTimeline = computeTimelineLayout(
      SAMPLE_NODES,
      SAMPLE_NODES,
      SAMPLE_EDGES,
      { ...INITIAL_VIEW_STATE, timelineBarEntity: 'document', timelineGroupBy: 'region' },
      { width: 1280, height: 800 },
      new Set(),
      1.4
    );
    expect(zoomedTimeline.poses.get('d3')?.h).toBeGreaterThan(70);
    expect(zoomedTimeline.nestedChildren.get('d3')?.some((c) => c.id === 'p1')).toBe(true);

    // Switching BarEntity to person displays lifespans
    const peopleTimeline = computeTimelineLayout(
      SAMPLE_NODES,
      SAMPLE_NODES,
      SAMPLE_EDGES,
      { ...INITIAL_VIEW_STATE, timelineBarEntity: 'person', timelineGroupBy: 'region' },
      { width: 1280, height: 800 }
    );
    expect(peopleTimeline.poses.get('p1')?.visible).toBe(true);
    expect(peopleTimeline.poses.get('d1')?.visible).toBe(false);
  });

  it('fans Taxonomy top-level branches widely without colliding columns', () => {
    const res = computeTaxonomyLayout(SAMPLE_NODES, SAMPLE_NODES, SAMPLE_EDGES, INITIAL_VIEW_STATE, {
      width: 1280,
      height: 800,
    });
    const t1 = res.poses.get('t1')!;
    const t2 = res.poses.get('t2')!;
    expect(Math.abs(t2.x - t1.x)).toBeGreaterThanOrEqual(260);
  });

  it('filters World Map pins accurately by scrubbed historical era window', () => {
    const ancient = filterNodesByEraWindow(SAMPLE_NODES, [-800, 300]);
    expect(ancient.some((n) => n.id === 'd1')).toBe(true); // SPQR (-753..212)
    expect(ancient.some((n) => n.id === 'd3')).toBe(false); // Chip War (1947..2022)
  });
});
