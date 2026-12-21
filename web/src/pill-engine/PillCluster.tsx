import React, { useEffect, useState } from 'react';
import { Pill, type PillSwatch } from './Pill.tsx';
import type { PillPose } from './PillStage.tsx';
import type { SpringPreset } from './springs.ts';

export interface PillClusterProps {
  id: string;
  pose: PillPose;
  zoom: number;
  openAt?: number;
  closeAt?: number;
  forceOpen?: boolean;
  heat?: number;
  spring?: SpringPreset;
  swatch?: PillSwatch;
  onToggle?: (nextOpen: boolean) => void;
  summary: React.ReactNode;
  children?: React.ReactNode;
}

/**
 * Pure hysteresis helper exported for unit testing: prevents jittery flickering
 * when semantic zoom hovers near the open/close threshold.
 */
export function resolveClusterOpen(
  wasOpen: boolean,
  zoom: number,
  openAt = 1.35,
  closeAt = 1.15,
  forceOpen?: boolean
): boolean {
  if (typeof forceOpen === 'boolean') return forceOpen;
  if (!wasOpen && zoom >= openAt) return true;
  if (wasOpen && zoom <= closeAt) return false;
  return wasOpen;
}

/**
 * Semantic zoom "Pills within Pills" container.
 * Animates outer capsule bounds cleanly via clip-path while rendering nested
 * child pills inside at true native scale(1) with zero text distortion.
 */
export function PillCluster({
  id,
  pose,
  zoom,
  openAt = 1.35,
  closeAt = 1.15,
  forceOpen,
  heat = 0,
  spring = 'morph',
  swatch,
  onToggle,
  summary,
  children,
}: PillClusterProps) {
  const [isOpen, setIsOpen] = useState<boolean>(() =>
    resolveClusterOpen(false, zoom, openAt, closeAt, forceOpen)
  );

  useEffect(() => {
    setIsOpen((prev) => resolveClusterOpen(prev, zoom, openAt, closeAt, forceOpen));
  }, [zoom, openAt, closeAt, forceOpen]);

  const effectivePose: PillPose = {
    ...pose,
    radius: isOpen ? 22 : (pose.radius ?? 9999),
  };

  return (
    <Pill
      id={id}
      role="container"
      pose={effectivePose}
      heat={isOpen ? Math.max(heat, 0.35) : heat}
      spring={spring}
      swatch={swatch}
      onPress={() => {
        const next = !isOpen;
        setIsOpen(next);
        onToggle?.(next);
      }}
    >
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: isOpen ? 'flex-start' : 'center',
          gap: '8px',
          clipPath: isOpen ? 'inset(0px round 18px)' : 'inset(0px round 9999px)',
          transition: 'clip-path 320ms cubic-bezier(0.22, 1, 0.36, 1)',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '8px',
            width: '100%',
          }}
        >
          {summary}
        </div>
        {isOpen && (
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: '6px',
              alignItems: 'center',
              opacity: 1,
              transform: 'translateY(0)',
              transition: 'opacity 220ms ease, transform 240ms ease',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {children}
          </div>
        )}
      </div>
    </Pill>
  );
}
