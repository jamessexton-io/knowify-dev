import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { ThermalMatrixRenderer, type HotPillUniform, type ThermalPaletteId } from './shaders.ts';
import {
  projectPoint3D,
  stepSpring,
  type Camera3D,
  type SpringPreset,
  type SpringState,
} from './springs.ts';

export interface PillPose {
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  opacity?: number;
  radius?: number;
  visible?: boolean;
}

export interface PillRegistration {
  el: HTMLElement;
  target: PillPose;
  heat: number;
  spring: SpringPreset;
  pressed: boolean;
  sx: SpringState;
  sy: SpringState;
  sz: SpringState;
  sw: SpringState;
  sh: SpringState;
  so: SpringState;
  shHeat: SpringState;
  initialized: boolean;
}

export interface CameraTarget {
  x?: number;
  y?: number;
  z?: number;
  zoom?: number;
}

export interface StageContextValue {
  viewport: { width: number; height: number; keyboardInset: number; isTouch: boolean };
  reducedMotion: boolean;
  cameraRef: React.MutableRefObject<Camera3D>;
  registerPill: (id: string, el: HTMLElement, pose: PillPose, heat: number, spring: SpringPreset) => void;
  updatePill: (id: string, pose: PillPose, heat: number, spring: SpringPreset, pressed: boolean) => void;
  unregisterPill: (id: string) => void;
  panTo: (target: CameraTarget, preset?: SpringPreset) => void;
  setZoom: (zoom: number, preset?: SpringPreset) => void;
  focusPills: (poses: PillPose[], opts?: { padding?: number; avoidKeyboard?: boolean; preset?: SpringPreset }) => void;
  stopCamera: () => void;
  wake: () => void;
}

const StageContext = createContext<StageContextValue | null>(null);

export function useStageInternal(): StageContextValue {
  const ctx = useContext(StageContext);
  if (!ctx) throw new Error('Pill primitives must be rendered inside <PillStage>');
  return ctx;
}

export interface PillStageProps {
  palette?: ThermalPaletteId;
  tiltStrength?: number;
  baseTiltX?: number;
  baseTiltY?: number;
  cameraOffset?: CameraTarget;
  cameraPreset?: SpringPreset;
  onBackgroundTap?: () => void;
  className?: string;
  children?: React.ReactNode;
}

export function PillStage({
  palette = 'thermal',
  tiltStrength = 4.5,
  baseTiltX = 0,
  baseTiltY = 0,
  cameraOffset,
  cameraPreset = 'hero',
  onBackgroundTap,
  className = '',
  children,
}: PillStageProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rendererRef = useRef<ThermalMatrixRenderer | null>(null);
  const pillsRef = useRef<Map<string, PillRegistration>>(new Map());

  const [viewport, setViewport] = useState(() => ({
    width: typeof window !== 'undefined' ? window.innerWidth : 1280,
    height: typeof window !== 'undefined' ? window.innerHeight : 800,
    keyboardInset: 0,
    isTouch: typeof window !== 'undefined' ? window.matchMedia('(pointer: coarse)').matches : false,
  }));

  const [reducedMotion, setReducedMotion] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia('(prefers-reduced-motion: reduce)').matches : false
  );

  const camTargetRef = useRef<{ x: number; y: number; z: number; zoom: number; preset: SpringPreset }>({
    x: 0,
    y: 0,
    z: 0,
    zoom: 1,
    preset: 'hero',
  });
  const camSpringsRef = useRef({
    x: { value: 0, velocity: 0 },
    y: { value: 0, velocity: 0 },
    z: { value: 0, velocity: 0 },
    zoom: { value: 1, velocity: 0 },
  });
  const cameraRef = useRef<Camera3D>({
    x: 0,
    y: 0,
    z: 0,
    zoom: 1,
    tiltX: baseTiltX,
    tiltY: baseTiltY,
  });

  const mouseRef = useRef({ x: -999, y: -999, nx: 0, ny: 0, heat: 0, active: false });
  const rafRef = useRef<number | null>(null);
  const lastFrameRef = useRef<number>(0);
  const startRef = useRef<number>(typeof performance !== 'undefined' ? performance.now() : 0);
  const paletteRef = useRef<ThermalPaletteId>(palette);
  const tiltRef = useRef<number>(tiltStrength);
  const baseTiltXRef = useRef<number>(baseTiltX);
  const baseTiltYRef = useRef<number>(baseTiltY);
  const viewportRef = useRef(viewport);
  const reducedRef = useRef(reducedMotion);

  paletteRef.current = palette;
  tiltRef.current = tiltStrength;
  baseTiltXRef.current = baseTiltX;
  baseTiltYRef.current = baseTiltY;
  viewportRef.current = viewport;
  reducedRef.current = reducedMotion;

  // Define stepLoop BEFORE wake so there is zero closure/TDZ ambiguity.
  const stepLoop = useCallback((now: number) => {
    rafRef.current = null;
    if (typeof document !== 'undefined' && document.hidden) return;

    const dt = Math.min(0.05, Math.max(0.001, (now - lastFrameRef.current) / 1000));
    lastFrameRef.current = now;
    const vp = viewportRef.current;
    const isReduced = reducedRef.current;
    const presetOverride = isReduced ? 'direct' : null;

    let anyActive = false;

    // 1. Step camera springs
    const ct = camTargetRef.current;
    const cs = camSpringsRef.current;
    const cPreset = presetOverride ?? ct.preset;
    const sx = stepSpring(cs.x, ct.x, cPreset, dt);
    const sy = stepSpring(cs.y, ct.y, cPreset, dt);
    const sz = stepSpring(cs.z, ct.z, cPreset, dt);
    const szoom = stepSpring(cs.zoom, ct.zoom, cPreset, dt);
    cs.x = sx;
    cs.y = sy;
    cs.z = sz;
    cs.zoom = szoom;
    if (!sx.settled || !sy.settled || !sz.settled || !szoom.settled) anyActive = true;

    // 2. Pointer warmth & 3D perspective tilt (resting 3D tilt + pointer parallax on desktop)
    const m = mouseRef.current;
    const targetMouseHeat = m.active && !vp.isTouch ? 1 : 0;
    const heatDelta = targetMouseHeat - m.heat;
    if (Math.abs(heatDelta) > 0.005) {
      m.heat += heatDelta * Math.min(1, dt * 6);
      anyActive = true;
    } else {
      m.heat = targetMouseHeat;
    }

    const allowParallax = !vp.isTouch && !isReduced && tiltRef.current > 0;
    const targetTiltX = (isReduced ? 0 : baseTiltXRef.current) + (allowParallax ? m.ny * tiltRef.current : 0);
    const targetTiltY = (isReduced ? 0 : baseTiltYRef.current) + (allowParallax ? -m.nx * tiltRef.current : 0);
    const cam = cameraRef.current;
    cam.x = sx.value;
    cam.y = sy.value;
    cam.z = sz.value;
    cam.zoom = szoom.value;
    cam.tiltX += (targetTiltX - cam.tiltX) * Math.min(1, dt * 8);
    cam.tiltY += (targetTiltY - cam.tiltY) * Math.min(1, dt * 8);
    if (Math.abs(targetTiltX - cam.tiltX) > 0.02 || Math.abs(targetTiltY - cam.tiltY) > 0.02) {
      anyActive = true;
    }

    // 3. Single TS projection pass synced identically to DOM pills & WebGL2 thermal shader
    const hotPills: HotPillUniform[] = [];

    for (const reg of pillsRef.current.values()) {
      const p = presetOverride ?? reg.spring;
      const t = reg.target;
      const targetOp = t.visible === false ? 0 : (t.opacity ?? 1);

      if (!reg.initialized || isReduced) {
        reg.sx = { value: t.x, velocity: 0 };
        reg.sy = { value: t.y, velocity: 0 };
        reg.sz = { value: t.z, velocity: 0 };
        reg.sw = { value: t.w, velocity: 0 };
        reg.sh = { value: t.h, velocity: 0 };
        reg.so = { value: targetOp, velocity: 0 };
        reg.shHeat = { value: reg.heat, velocity: 0 };
        reg.initialized = true;
      } else {
        const nx = stepSpring(reg.sx, t.x, p, dt);
        const ny = stepSpring(reg.sy, t.y, p, dt);
        const nz = stepSpring(reg.sz, t.z, p, dt);
        const nw = stepSpring(reg.sw, t.w, p, dt);
        const nh = stepSpring(reg.sh, t.h, p, dt);
        const no = stepSpring(reg.so, targetOp, p, dt);
        const nheat = stepSpring(reg.shHeat, reg.heat, 'snappy', dt);
        reg.sx = nx;
        reg.sy = ny;
        reg.sz = nz;
        reg.sw = nw;
        reg.sh = nh;
        reg.so = no;
        reg.shHeat = nheat;
        if (!nx.settled || !ny.settled || !nz.settled || !nw.settled || !nh.settled || !no.settled || !nheat.settled) {
          anyActive = true;
        }
      }

      const proj = projectPoint3D(reg.sx.value, reg.sy.value, reg.sz.value, cam, vp.width, vp.height);
      const pressFactor = reg.pressed ? 0.97 : 1;
      const finalScale = proj.scale * pressFactor;
      const w = Math.max(24, reg.sw.value);
      const h = Math.max(24, reg.sh.value);
      const op = Math.max(0, Math.min(1, reg.so.value));

      const left = proj.screenX - w * 0.5;
      const top = proj.screenY - h * 0.5;

      reg.el.style.width = `${w.toFixed(1)}px`;
      reg.el.style.height = `${h.toFixed(1)}px`;
      reg.el.style.opacity = op.toFixed(3);
      reg.el.style.pointerEvents = op < 0.05 ? 'none' : 'auto';
      reg.el.style.zIndex = String(Math.round(100 + proj.zDepth));
      reg.el.style.transform = `translate3d(${left.toFixed(1)}px, ${top.toFixed(1)}px, 0) scale(${finalScale.toFixed(4)})`;

      if (reg.shHeat.value > 0.02 && op > 0.08) {
        hotPills.push({
          cx: proj.screenX,
          cy: proj.screenY,
          hw: w * finalScale * 0.5,
          hh: h * finalScale * 0.5,
          heat: reg.shHeat.value * op,
        });
        if (!isReduced) anyActive = true;
      }
    }

    // 4. Render single shared WebGL2 thermal matrix canvas
    rendererRef.current?.render({
      width: vp.width,
      height: vp.height,
      isTouch: vp.isTouch,
      timeSec: (now - startRef.current) / 1000,
      camX: cam.x,
      camY: cam.y,
      mouseX: m.x,
      mouseY: m.y,
      mouseHeat: m.heat,
      palette: paletteRef.current,
      hotPills,
    });

    if (anyActive && !isReduced) {
      rafRef.current = requestAnimationFrame(stepLoop);
    }
  }, []);

  const wake = useCallback(() => {
    if (rafRef.current !== null || typeof document === 'undefined' || document.hidden) return;
    lastFrameRef.current = performance.now();
    rafRef.current = requestAnimationFrame(stepLoop);
  }, [stepLoop]);

  useEffect(() => {
    if (!cameraOffset) return;
    camTargetRef.current = {
      x: cameraOffset.x ?? camTargetRef.current.x,
      y: cameraOffset.y ?? camTargetRef.current.y,
      z: cameraOffset.z ?? camTargetRef.current.z,
      zoom: cameraOffset.zoom ?? camTargetRef.current.zoom,
      preset: cameraPreset,
    };
    wake();
  }, [cameraOffset?.x, cameraOffset?.y, cameraOffset?.z, cameraOffset?.zoom, cameraPreset, wake]);

  useEffect(() => {
    if (canvasRef.current) {
      rendererRef.current = new ThermalMatrixRenderer(canvasRef.current);
    }

    const updateVP = () => {
      const vv = window.visualViewport;
      const kbInset = vv ? Math.max(0, window.innerHeight - vv.height - vv.offsetTop) : 0;
      setViewport({
        width: window.innerWidth,
        height: window.innerHeight,
        keyboardInset: kbInset,
        isTouch: window.matchMedia('(pointer: coarse)').matches,
      });
      wake();
    };

    const rmQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onRmChange = () => setReducedMotion(rmQuery.matches);
    rmQuery.addEventListener('change', onRmChange);

    const onVis = () => {
      if (!document.hidden) wake();
    };

    window.addEventListener('resize', updateVP);
    window.visualViewport?.addEventListener('resize', updateVP);
    document.addEventListener('visibilitychange', onVis);

    wake();

    return () => {
      // CRITICAL: Always clear rafRef on unmount so React StrictMode double-mount restarts cleanly!
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      window.removeEventListener('resize', updateVP);
      window.visualViewport?.removeEventListener('resize', updateVP);
      document.removeEventListener('visibilitychange', onVis);
      rmQuery.removeEventListener('change', onRmChange);
      rendererRef.current?.dispose();
      rendererRef.current = null;
    };
  }, [wake]);

  useEffect(() => {
    wake();
  }, [palette, baseTiltX, baseTiltY, wake]);

  const registerPill = useCallback(
    (id: string, el: HTMLElement, pose: PillPose, heat: number, spring: SpringPreset) => {
      pillsRef.current.set(id, {
        el,
        target: pose,
        heat,
        spring,
        pressed: false,
        sx: { value: pose.x, velocity: 0 },
        sy: { value: pose.y, velocity: 0 },
        sz: { value: pose.z, velocity: 0 },
        sw: { value: pose.w, velocity: 0 },
        sh: { value: pose.h, velocity: 0 },
        so: { value: pose.visible === false ? 0 : (pose.opacity ?? 1), velocity: 0 },
        shHeat: { value: heat, velocity: 0 },
        initialized: false,
      });
      wake();
    },
    [wake]
  );

  const updatePill = useCallback(
    (id: string, pose: PillPose, heat: number, spring: SpringPreset, pressed: boolean) => {
      const reg = pillsRef.current.get(id);
      if (!reg) return;
      reg.target = pose;
      reg.heat = heat;
      reg.spring = spring;
      reg.pressed = pressed;
      wake();
    },
    [wake]
  );

  const unregisterPill = useCallback(
    (id: string) => {
      pillsRef.current.delete(id);
      wake();
    },
    [wake]
  );

  const panTo = useCallback(
    (target: CameraTarget, preset: SpringPreset = 'hero') => {
      camTargetRef.current = {
        x: target.x ?? camTargetRef.current.x,
        y: target.y ?? camTargetRef.current.y,
        z: target.z ?? camTargetRef.current.z,
        zoom: target.zoom ?? camTargetRef.current.zoom,
        preset,
      };
      wake();
    },
    [wake]
  );

  const setZoom = useCallback(
    (zoom: number, preset: SpringPreset = 'snappy') => {
      camTargetRef.current = {
        ...camTargetRef.current,
        zoom: Math.max(0.45, Math.min(2.6, zoom)),
        preset,
      };
      wake();
    },
    [wake]
  );

  const focusPills = useCallback(
    (poses: PillPose[], opts?: { padding?: number; avoidKeyboard?: boolean; preset?: SpringPreset }) => {
      if (poses.length === 0) return;
      const vp = viewportRef.current;
      let minX = Infinity,
        maxX = -Infinity,
        minY = Infinity,
        maxY = -Infinity;
      for (const p of poses) {
        minX = Math.min(minX, p.x - p.w / 2);
        maxX = Math.max(maxX, p.x + p.w / 2);
        minY = Math.min(minY, p.y - p.h / 2);
        maxY = Math.max(maxY, p.y + p.h / 2);
      }
      const centerX = (minX + maxX) / 2;
      const centerY = (minY + maxY) / 2;
      const safeOffsetY = opts?.avoidKeyboard ? vp.keyboardInset * 0.42 : 0;
      panTo(
        {
          x: centerX - vp.width / 2,
          y: centerY - (vp.height / 2 - safeOffsetY),
        },
        opts?.preset ?? 'morph'
      );
    },
    [panTo]
  );

  const stopCamera = useCallback(() => {
    const cs = camSpringsRef.current;
    camTargetRef.current = {
      x: cs.x.value,
      y: cs.y.value,
      z: cs.z.value,
      zoom: cs.zoom.value,
      preset: 'direct',
    };
  }, []);

  const ctxValue = useMemo<StageContextValue>(
    () => ({
      viewport,
      reducedMotion,
      cameraRef,
      registerPill,
      updatePill,
      unregisterPill,
      panTo,
      setZoom,
      focusPills,
      stopCamera,
      wake,
    }),
    [viewport, reducedMotion, registerPill, updatePill, unregisterPill, panTo, setZoom, focusPills, stopCamera, wake]
  );

  return (
    <StageContext.Provider value={ctxValue}>
      <div
        className={`pill-stage-root ${className}`}
        style={{
          position: 'fixed',
          inset: 0,
          width: '100vw',
          height: '100dvh',
          overflow: 'hidden',
          background: '#050608',
          touchAction: 'none',
        }}
        onPointerMove={(e) => {
          if (e.pointerType === 'touch') return;
          const vp = viewportRef.current;
          mouseRef.current.x = e.clientX;
          mouseRef.current.y = e.clientY;
          mouseRef.current.nx = (e.clientX / Math.max(1, vp.width) - 0.5) * 2;
          mouseRef.current.ny = (e.clientY / Math.max(1, vp.height) - 0.5) * 2;
          mouseRef.current.active = true;
          wake();
        }}
        onPointerLeave={() => {
          mouseRef.current.active = false;
          mouseRef.current.nx = 0;
          mouseRef.current.ny = 0;
          wake();
        }}
        onClick={(e) => {
          if (e.target === e.currentTarget || e.target === canvasRef.current) {
            onBackgroundTap?.();
          }
        }}
      >
        <canvas
          ref={canvasRef}
          aria-hidden="true"
          style={{
            position: 'absolute',
            inset: 0,
            width: '100%',
            height: '100%',
            display: 'block',
            pointerEvents: 'none',
          }}
        />
        {children}
      </div>
    </StageContext.Provider>
  );
}
