export type SpringPreset = 'direct' | 'snappy' | 'morph' | 'hero' | 'ambient';

export interface SpringSpec {
  duration: number; // perceptual duration in seconds
  bounce: number; // 0 = critically damped, >0 = gentle underdamped bounce
}

export const SPRING_PRESETS: Record<SpringPreset, SpringSpec> = {
  direct: { duration: 0, bounce: 0 },
  snappy: { duration: 0.26, bounce: 0 },
  morph: { duration: 0.38, bounce: 0.08 },
  hero: { duration: 0.56, bounce: 0.05 },
  ambient: { duration: 0.9, bounce: 0 },
};

export interface SpringState {
  value: number;
  velocity: number;
}

/**
 * Advances a scalar spring state toward target by dt seconds using Apple's
 * perceptual (duration, bounce) spring parameters. Frame-rate independent.
 */
export function stepSpring(
  state: SpringState,
  target: number,
  preset: SpringPreset,
  dtSec: number
): { value: number; velocity: number; settled: boolean } {
  const spec = SPRING_PRESETS[preset];
  if (spec.duration <= 0 || dtSec <= 0) {
    return { value: target, velocity: 0, settled: true };
  }

  const dt = Math.min(dtSec, 0.05); // clamp background-tab spikes
  const omega = (2 * Math.PI) / spec.duration;
  const zeta = Math.max(0.15, 1 - spec.bounce);
  const x0 = state.value - target;
  const v0 = state.velocity;

  let x: number;
  let v: number;

  if (Math.abs(zeta - 1) < 1e-4) {
    // Critically damped closed form
    const exp = Math.exp(-omega * dt);
    const c1 = x0;
    const c2 = v0 + omega * x0;
    x = (c1 + c2 * dt) * exp;
    v = (c2 - omega * (c1 + c2 * dt)) * exp;
  } else if (zeta < 1) {
    // Underdamped closed form
    const wd = omega * Math.sqrt(1 - zeta * zeta);
    const exp = Math.exp(-zeta * omega * dt);
    const cos = Math.cos(wd * dt);
    const sin = Math.sin(wd * dt);
    const c1 = x0;
    const c2 = (v0 + zeta * omega * x0) / wd;
    x = exp * (c1 * cos + c2 * sin);
    v = exp * ((-zeta * omega * c1 + wd * c2) * cos + (-zeta * omega * c2 - wd * c1) * sin);
  } else {
    // Overdamped closed form
    const s = Math.sqrt(zeta * zeta - 1);
    const r1 = -omega * (zeta - s);
    const r2 = -omega * (zeta + s);
    const c2 = (v0 - r1 * x0) / (r2 - r1);
    const c1 = x0 - c2;
    const e1 = Math.exp(r1 * dt);
    const e2 = Math.exp(r2 * dt);
    x = c1 * e1 + c2 * e2;
    v = c1 * r1 * e1 + c2 * r2 * e2;
  }

  const settled = Math.abs(x) < 0.08 && Math.abs(v) < 0.25;
  return settled
    ? { value: target, velocity: 0, settled: true }
    : { value: target + x, velocity: v, settled: false };
}

export interface Camera3D {
  x: number;
  y: number;
  z: number;
  zoom: number;
  tiltX: number; // degrees
  tiltY: number; // degrees
}

export interface ProjectedPose {
  screenX: number;
  screenY: number;
  scale: number;
  zDepth: number;
}

/**
 * Single TypeScript 3D-to-2D perspective projection shared identically by
 * DOM pills and the WebGL2 thermal canvas so zero pixel drift can occur.
 */
export function projectPoint3D(
  worldX: number,
  worldY: number,
  worldZ: number,
  camera: Camera3D,
  viewportW: number,
  viewportH: number,
  focalLength = 1150
): ProjectedPose {
  const cx = viewportW * 0.5;
  const cy = viewportH * 0.5;

  // World point relative to camera center
  let rx = (worldX - cx - camera.x) * camera.zoom;
  let ry = (worldY - cy - camera.y) * camera.zoom;
  let rz = worldZ + camera.z;

  // Apply restrained camera tilt (disabled on touch devices)
  if (camera.tiltY !== 0) {
    const radY = (camera.tiltY * Math.PI) / 180;
    const cosY = Math.cos(radY);
    const sinY = Math.sin(radY);
    const nx = rx * cosY + rz * sinY;
    const nz = -rx * sinY + rz * cosY;
    rx = nx;
    rz = nz;
  }
  if (camera.tiltX !== 0) {
    const radX = (camera.tiltX * Math.PI) / 180;
    const cosX = Math.cos(radX);
    const sinX = Math.sin(radX);
    const ny = ry * cosX - rz * sinX;
    const nz = ry * sinX + rz * cosX;
    ry = ny;
    rz = nz;
  }

  const denom = Math.max(220, focalLength - rz);
  const scale = focalLength / denom;

  return {
    screenX: cx + rx * scale,
    screenY: cy + ry * scale,
    scale,
    zDepth: rz,
  };
}
