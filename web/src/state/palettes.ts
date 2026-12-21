import type { PillSwatch, ThermalPaletteId } from '../pill-engine/index.ts';
import type { NodeType } from './types.ts';

export interface PaletteSpec {
  id: ThermalPaletteId;
  label: string;
  /** Rich, lush, cohesive dark-mode pigments so the Pill Wall looks vibrant and unmistakable */
  wallSwatches: PillSwatch[];
  nodeSwatches: Record<NodeType, PillSwatch>;
  nodeDots: Record<NodeType, string>;
  cta: PillSwatch;
  accentCta: PillSwatch;
  input: PillSwatch;
  brand: PillSwatch;
}

export const PALETTES: Record<ThermalPaletteId, PaletteSpec> = {
  thermal: {
    id: 'thermal',
    label: 'Thermal',
    wallSwatches: [
      { bg: 'linear-gradient(135deg, #1b2234 0%, #111622 100%)', fg: '#b8c4dc', border: 'rgba(170,192,235,0.18)' },
      { bg: 'linear-gradient(135deg, #183b8c 0%, #10255c 100%)', fg: '#dceaff', border: 'rgba(116,174,255,0.42)' },
      { bg: 'linear-gradient(135deg, #3c2a96 0%, #241862 100%)', fg: '#e8e0ff', border: 'rgba(164,142,255,0.42)' },
      { bg: 'linear-gradient(135deg, #9c1f4e 0%, #661233 100%)', fg: '#ffe0ec', border: 'rgba(255,112,162,0.46)' },
      { bg: 'linear-gradient(135deg, #cf3c28 0%, #8f2216 100%)', fg: '#ffe7e0', border: 'rgba(255,134,104,0.48)' },
      { bg: 'linear-gradient(135deg, #e06d1b 0%, #a6460c 100%)', fg: '#fff3e6', border: 'rgba(255,178,96,0.52)' },
      { bg: 'linear-gradient(135deg, #e8a428 0%, #b57310 100%)', fg: '#171005', border: 'rgba(255,224,142,0.62)' },
      { bg: 'linear-gradient(135deg, #175c78 0%, #0d3a4e 100%)', fg: '#d4f6ff', border: 'rgba(98,214,242,0.44)' },
    ],
    nodeSwatches: {
      me: { bg: 'linear-gradient(180deg, #ffffff 0%, #dce3ef 100%)', fg: '#090b10', border: 'rgba(255,255,255,0.96)' },
      document: { bg: 'linear-gradient(135deg, #5c3714 0%, #341d0b 100%)', fg: '#ffebd0', border: 'rgba(245,176,86,0.55)' },
      person: { bg: 'linear-gradient(135deg, #273256 0%, #171e36 100%)', fg: '#e8f0ff', border: 'rgba(146,178,255,0.44)' },
      place: { bg: 'linear-gradient(135deg, #134a5c 0%, #0b2c38 100%)', fg: '#d2f7ff', border: 'rgba(92,216,238,0.52)' },
      topic: { bg: 'linear-gradient(135deg, #184d3b 0%, #0e2e23 100%)', fg: '#d2fae9', border: 'rgba(98,224,168,0.50)' },
      note: { bg: 'linear-gradient(135deg, #681e36 0%, #3b101f 100%)', fg: '#ffe0ea', border: 'rgba(245,112,152,0.52)' },
    },
    nodeDots: {
      me: '#090b10',
      document: '#f5b056',
      person: '#9ec0ff',
      place: '#5cd8ee',
      topic: '#62e0a8',
      note: '#f57098',
    },
    cta: {
      bg: 'linear-gradient(180deg, #ffffff 0%, #e4e9f2 100%)',
      fg: '#07090e',
      border: 'rgba(255,255,255,0.98)',
    },
    accentCta: {
      bg: 'linear-gradient(90deg, #ff4e2a 0%, #ff9824 55%, #ffd25a 100%)',
      fg: '#0b0805',
      border: 'rgba(255,232,168,0.85)',
    },
    input: {
      bg: 'linear-gradient(180deg, #161d2e 0%, #0d121d 100%)',
      fg: '#ffffff',
      border: 'rgba(255,176,82,0.78)',
    },
    brand: {
      bg: 'linear-gradient(120deg, #1a1026 0%, #5e1836 52%, #d95b1e 100%)',
      fg: '#fff8ec',
      border: 'rgba(255,204,132,0.75)',
    },
  },

  mineral: {
    id: 'mineral',
    label: 'Mineral',
    wallSwatches: [
      { bg: 'linear-gradient(135deg, #1d2228 0%, #12161b 100%)', fg: '#c2cbd4', border: 'rgba(200,214,228,0.18)' },
      { bg: 'linear-gradient(135deg, #176170 0%, #0e3d47 100%)', fg: '#d6f8ff', border: 'rgba(104,224,242,0.45)' },
      { bg: 'linear-gradient(135deg, #1b6b54 0%, #104535 100%)', fg: '#d4ffee', border: 'rgba(98,232,188,0.45)' },
      { bg: 'linear-gradient(135deg, #9c4832 0%, #662b1c 100%)', fg: '#ffe7df', border: 'rgba(248,148,118,0.48)' },
      { bg: 'linear-gradient(135deg, #b58328 0%, #785514 100%)', fg: '#fff6de', border: 'rgba(252,208,118,0.52)' },
      { bg: 'linear-gradient(135deg, #32547d 0%, #1e3552 100%)', fg: '#dcecff', border: 'rgba(142,192,248,0.42)' },
      { bg: 'linear-gradient(135deg, #6b527a 0%, #44324f 100%)', fg: '#f2e4fa', border: 'rgba(206,168,232,0.42)' },
      { bg: 'linear-gradient(135deg, #d8cab2 0%, #b09f84 100%)', fg: '#16130e', border: 'rgba(252,244,228,0.65)' },
    ],
    nodeSwatches: {
      me: { bg: 'linear-gradient(180deg, #f7f1e6 0%, #dfd5c4 100%)', fg: '#12100d', border: 'rgba(255,248,236,0.92)' },
      document: { bg: 'linear-gradient(135deg, #63491c 0%, #3b2b0f 100%)', fg: '#fff0d4', border: 'rgba(235,192,106,0.52)' },
      person: { bg: 'linear-gradient(135deg, #2b3c4f 0%, #192430 100%)', fg: '#e6f0fa', border: 'rgba(156,192,226,0.44)' },
      place: { bg: 'linear-gradient(135deg, #165561 0%, #0c343d 100%)', fg: '#d6f8ff', border: 'rgba(104,218,238,0.52)' },
      topic: { bg: 'linear-gradient(135deg, #175946 0%, #0d362a 100%)', fg: '#d4fced', border: 'rgba(98,224,182,0.50)' },
      note: { bg: 'linear-gradient(135deg, #6e3424 0%, #421d13 100%)', fg: '#ffe3da', border: 'rgba(240,142,114,0.50)' },
    },
    nodeDots: {
      me: '#12100d',
      document: '#ebc06a',
      person: '#9cc0e2',
      place: '#68daee',
      topic: '#62e0b6',
      note: '#f08e72',
    },
    cta: { bg: '#f5efe2', fg: '#12100d', border: 'rgba(255,248,236,0.95)' },
    accentCta: { bg: 'linear-gradient(90deg, #32b8ad 0%, #7ce2c3 100%)', fg: '#061513', border: 'rgba(164,248,220,0.75)' },
    input: { bg: '#131b21', fg: '#f7fafc', border: 'rgba(104,218,238,0.72)' },
    brand: { bg: 'linear-gradient(120deg, #123a44 0%, #1d6b58 55%, #b58328 100%)', fg: '#f6fcfb', border: 'rgba(156,238,224,0.7)' },
  },

  trends: {
    id: 'trends',
    label: 'Trends',
    wallSwatches: [
      { bg: 'linear-gradient(135deg, #1d222e 0%, #12151d 100%)', fg: '#c4cddb', border: 'rgba(186,200,224,0.18)' },
      { bg: 'linear-gradient(135deg, #2563eb 0%, #1740a6 100%)', fg: '#eef5ff', border: 'rgba(130,186,255,0.55)' },
      { bg: 'linear-gradient(135deg, #10945a 0%, #0b633c 100%)', fg: '#e6fff2', border: 'rgba(92,238,168,0.52)' },
      { bg: 'linear-gradient(135deg, #d9383a 0%, #961e20 100%)', fg: '#ffecec', border: 'rgba(255,134,136,0.54)' },
      { bg: 'linear-gradient(135deg, #e5a317 0%, #ab7409 100%)', fg: '#171104', border: 'rgba(255,222,120,0.64)' },
      { bg: 'linear-gradient(135deg, #0891b2 0%, #065f75 100%)', fg: '#e4faff', border: 'rgba(102,224,248,0.52)' },
      { bg: 'linear-gradient(135deg, #4f46e5 0%, #342ca6 100%)', fg: '#eeecff', border: 'rgba(156,148,255,0.50)' },
      { bg: 'linear-gradient(135deg, #2e7df6 0%, #1c54b8 100%)', fg: '#f2f7ff', border: 'rgba(148,200,255,0.55)' },
    ],
    nodeSwatches: {
      me: { bg: '#ffffff', fg: '#090b10', border: 'rgba(255,255,255,0.96)' },
      document: { bg: 'linear-gradient(135deg, #694c10 0%, #3d2c08 100%)', fg: '#fff1cc', border: 'rgba(245,196,74,0.58)' },
      person: { bg: 'linear-gradient(135deg, #1d4694 0%, #112a5c 100%)', fg: '#e6f0ff', border: 'rgba(116,174,255,0.54)' },
      place: { bg: 'linear-gradient(135deg, #115e3d 0%, #093824 100%)', fg: '#dcffed', border: 'rgba(84,224,158,0.54)' },
      topic: { bg: 'linear-gradient(135deg, #322f8a 0%, #1e1c57 100%)', fg: '#ecebff', border: 'rgba(146,142,255,0.52)' },
      note: { bg: 'linear-gradient(135deg, #7d1f24 0%, #4a1014 100%)', fg: '#ffe4e6', border: 'rgba(248,118,124,0.54)' },
    },
    nodeDots: {
      me: '#090b10',
      document: '#f5c44a',
      person: '#74aeff',
      place: '#54e09e',
      topic: '#928eff',
      note: '#f8767c',
    },
    cta: { bg: '#ffffff', fg: '#080b10', border: 'rgba(255,255,255,0.96)' },
    accentCta: { bg: 'linear-gradient(90deg, #2563eb 0%, #10b981 100%)', fg: '#ffffff', border: 'rgba(148,224,255,0.75)' },
    input: { bg: '#131a29', fg: '#ffffff', border: 'rgba(96,165,250,0.78)' },
    brand: { bg: 'linear-gradient(120deg, #1d4ed8 0%, #059669 52%, #d97706 100%)', fg: '#ffffff', border: 'rgba(180,226,255,0.75)' },
  },
};
