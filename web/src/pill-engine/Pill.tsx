import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useStageInternal, type PillPose } from './PillStage.tsx';
import type { SpringPreset } from './springs.ts';

export type PillRole = 'ambient' | 'action' | 'input' | 'container' | 'pin';

export interface PillSwatch {
  bg: string;
  fg: string;
  border: string;
}

export interface PillProps {
  id: string;
  role?: PillRole;
  pose: PillPose;
  heat?: number; // 0..1 drives WebGL2 thermal ignition aura around this exact pill
  spring?: SpringPreset;
  swatch?: PillSwatch;
  selected?: boolean;
  receded?: boolean;
  className?: string;
  onPress?: () => void;
  onHoverChange?: (hovering: boolean) => void;
  ariaLabel?: string;
  children?: React.ReactNode;
}

const DEFAULT_SWATCH: PillSwatch = {
  bg: '#141821',
  fg: '#e8edf5',
  border: 'rgba(255, 255, 255, 0.12)',
};

export function Pill({
  id,
  role = 'action',
  pose,
  heat = 0,
  spring = 'morph',
  swatch = DEFAULT_SWATCH,
  selected = false,
  receded = false,
  className = '',
  onPress,
  onHoverChange,
  ariaLabel,
  children,
}: PillProps) {
  const stage = useStageInternal();
  const elRef = useRef<HTMLDivElement | null>(null);
  const [pressed, setPressed] = useState(false);
  const [hovered, setHovered] = useState(false);

  const effectiveHeat = Math.max(heat, hovered && role !== 'ambient' ? 0.55 : selected ? 0.72 : 0);

  useLayoutEffect(() => {
    const el = elRef.current;
    if (!el) return;
    stage.registerPill(id, el, pose, effectiveHeat, spring);
    return () => stage.unregisterPill(id);
    // Registration happens once per mounted Pill ID; pose updates flow through updatePill.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  useEffect(() => {
    stage.updatePill(id, pose, effectiveHeat, spring, pressed);
  }, [stage, id, pose.x, pose.y, pose.z, pose.w, pose.h, pose.opacity, pose.visible, effectiveHeat, spring, pressed]);

  const radius = pose.radius ?? 9999;

  return (
    <div
      ref={elRef}
      role={role === 'action' || role === 'pin' ? 'button' : undefined}
      tabIndex={role === 'action' || role === 'pin' ? 0 : undefined}
      aria-label={ariaLabel}
      data-pill-id={id}
      data-pill-role={role}
      className={`pe-pill ${selected ? 'pe-pill-selected' : ''} ${receded ? 'pe-pill-receded' : ''} ${className}`}
      style={{
        position: 'absolute',
        left: 0,
        top: 0,
        borderRadius: `${radius}px`,
        background: swatch.bg,
        color: swatch.fg,
        border: `1px solid ${selected ? 'rgba(255,255,255,0.46)' : swatch.border}`,
        boxShadow: selected
          ? 'inset 0 1px 0 rgba(255,255,255,0.34), 0 18px 36px -14px rgba(0,0,0,0.92)'
          : 'inset 0 1px 0 rgba(255,255,255,0.14), 0 12px 26px -14px rgba(0,0,0,0.85)',
        display: 'flex',
        alignItems: 'center',
        padding: role === 'container' ? '8px 12px' : '0 14px',
        gap: '8px',
        overflow: 'hidden',
        whiteSpace: 'nowrap',
        cursor: role === 'input' || role === 'ambient' ? 'default' : 'pointer',
        userSelect: role === 'input' ? 'text' : 'none',
        // Invisible touch hit cushion handled via min-height on interactive pills
        transformOrigin: 'center center',
        willChange: 'transform, opacity',
        transition: 'background 220ms ease, border-color 180ms ease, color 200ms ease',
      }}
      onPointerDown={() => {
        if (role !== 'input' && role !== 'ambient') setPressed(true);
      }}
      onPointerUp={() => setPressed(false)}
      onPointerCancel={() => setPressed(false)}
      onPointerEnter={() => {
        setHovered(true);
        onHoverChange?.(true);
      }}
      onPointerLeave={() => {
        setHovered(false);
        setPressed(false);
        onHoverChange?.(false);
      }}
      onClick={(e) => {
        if (role === 'input') return;
        e.stopPropagation();
        onPress?.();
      }}
      onKeyDown={(e) => {
        if (role === 'input') return;
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onPress?.();
        }
      }}
    >
      {children}
    </div>
  );
}
