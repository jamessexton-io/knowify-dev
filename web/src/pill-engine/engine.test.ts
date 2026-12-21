import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { resolveClusterOpen } from './PillCluster.tsx';
import { projectPoint3D, stepSpring } from './springs.ts';

describe('pill-engine isolation, springs, 3D projection, and semantic zoom', () => {
  it('converges analytical springs cleanly without NaN across frame rates', () => {
    let state = { value: 0, velocity: 0 };
    for (let i = 0; i < 60; i++) {
      state = stepSpring(state, 200, 'morph', 1 / 60);
    }
    expect(Number.isFinite(state.value)).toBe(true);
    expect(Math.abs(state.value - 200)).toBeLessThan(1);

    // 30fps Low Power Mode convergence
    let slowState = { value: 0, velocity: 0 };
    for (let i = 0; i < 30; i++) {
      slowState = stepSpring(slowState, 200, 'snappy', 1 / 30);
    }
    expect(Math.abs(slowState.value - 200)).toBeLessThan(1);
  });

  it('projects foreground Z > 0 pills larger than receded Z < 0 pills', () => {
    const cam = { x: 0, y: 0, z: 0, zoom: 1, tiltX: 0, tiltY: 0 };
    const front = projectPoint3D(640, 400, 60, cam, 1280, 800);
    const back = projectPoint3D(640, 400, -140, cam, 1280, 800);
    expect(front.scale).toBeGreaterThan(1);
    expect(back.scale).toBeLessThan(1);
    expect(front.screenX).toBeCloseTo(640, 2);
  });

  it('enforces hysteresis deadband (1.35x open / 1.15x close) on PillCluster', () => {
    expect(resolveClusterOpen(false, 1.25)).toBe(false);
    expect(resolveClusterOpen(false, 1.36)).toBe(true);
    expect(resolveClusterOpen(true, 1.25)).toBe(true); // stays open inside deadband
    expect(resolveClusterOpen(true, 1.12)).toBe(false);
  });

  it('maintains strict zero-app-imports boundary inside web/src/pill-engine/', () => {
    const dir = path.resolve(import.meta.dirname);
    const files = fs.readdirSync(dir).filter((f) => /\.(ts|tsx)$/.test(f) && !f.endsWith('.test.ts'));
    for (const file of files) {
      const content = fs.readFileSync(path.join(dir, file), 'utf8');
      // Only 'react' or relative './...' imports are allowed inside pill-engine
      const imports = [...content.matchAll(/from\s+['"]([^'"]+)['"]/g)].map((m) => m[1] ?? '');
      for (const imp of imports) {
        expect(imp === 'react' || imp.startsWith('./')).toBe(true);
      }
    }
  });

  it('clears rafRef.current on unmount cleanup so React StrictMode double-mount never stalls the animation loop', () => {
    const src = fs.readFileSync(path.resolve(import.meta.dirname, 'PillStage.tsx'), 'utf8');
    expect(src).toMatch(/cancelAnimationFrame\(rafRef\.current\);\s*rafRef\.current\s*=\s*null;/);
  });
});
