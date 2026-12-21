import { useMemo } from 'react';
import { useStageInternal, type PillPose } from './PillStage.tsx';

export function usePillCamera() {
  const stage = useStageInternal();
  return useMemo(
    () => ({
      viewport: stage.viewport,
      reducedMotion: stage.reducedMotion,
      panTo: stage.panTo,
      setZoom: stage.setZoom,
      focusPills: stage.focusPills,
      stop: stage.stopCamera,
    }),
    [stage.viewport, stage.reducedMotion, stage.panTo, stage.setZoom, stage.focusPills, stage.stopCamera]
  );
}

export type PillLayoutSolver<TItem, TMode extends string> = (
  mode: TMode,
  items: TItem[],
  viewport: { width: number; height: number }
) => Map<string, PillPose>;

export function usePillLayout<TItem, TMode extends string>(
  mode: TMode,
  items: TItem[],
  solver: PillLayoutSolver<TItem, TMode>
): Map<string, PillPose> {
  const { viewport } = useStageInternal();
  return useMemo(
    () => solver(mode, items, { width: viewport.width, height: viewport.height }),
    [mode, items, solver, viewport.width, viewport.height]
  );
}
