/**
 * Isolated Pill Motion & Thermal Engine public surface (strictly 5 runtime exports).
 * Zero imports from application domain code so this library stays cleanly extractable.
 */
export { PillStage } from './PillStage.tsx';
export { Pill } from './Pill.tsx';
export { PillCluster } from './PillCluster.tsx';
export { usePillCamera, usePillLayout } from './hooks.ts';

export type { PillPose, PillStageProps, CameraTarget } from './PillStage.tsx';
export type { PillProps, PillRole, PillSwatch } from './Pill.tsx';
export type { PillClusterProps } from './PillCluster.tsx';
export type { PillLayoutSolver } from './hooks.ts';
export type { SpringPreset, Camera3D, ProjectedPose } from './springs.ts';
export type { ThermalPaletteId } from './shaders.ts';
