import type { Box3Tuple, PlaneTuple } from "./clippingMath";

export type ClippingMode = "none" | "sagittal" | "coronal" | "transverse" | "free";
export type Vector3Tuple = [number, number, number];

export interface ClippingState {
  enabled: boolean;
  mode: ClippingMode;
  normalizedPosition: number;
  invert: boolean;
  showPlaneHelper: boolean;
  freePlaneNormal: Vector3Tuple;
  freePlanePoint: Vector3Tuple;
  freeTransformMode: "translate" | "rotate";
  standardPlanes:{sagittal:boolean;coronal:boolean;transverse:boolean};
  thicknessMm:number;
}

export interface ClippingSnapshot {
  state: ClippingState;
  canUndo: boolean;
  hasBounds: boolean;
  bounds: Box3Tuple | null;
  plane: PlaneTuple | null;
  planes: PlaneTuple[];
  appliedMaterials: number;
  affectedMeshes: number;
  filteredIntersections: number;
  warning: string;
}

export type ClippingCommand =
  | { type: "set-enabled"; enabled: boolean }
  | { type: "set-mode"; mode: Exclude<ClippingMode, "none"> }
  | { type: "set-position"; value: number; merge?: boolean }
  | { type: "set-invert"; invert: boolean }
  | { type: "set-helper"; visible: boolean }
  | { type: "set-free-plane"; normal: Vector3Tuple; point: Vector3Tuple; merge?: boolean }
  | { type: "set-transform-mode"; mode: "translate" | "rotate" }
  | { type:"set-plane-active"; mode:"sagittal"|"coronal"|"transverse"; active:boolean }
  | { type:"set-thickness"; millimeters:number; merge?:boolean }
  | { type: "undo" }
  | { type: "reset" };

export const createDefaultClippingState = (): ClippingState => ({
  enabled: false,
  mode: "sagittal",
  normalizedPosition: 0,
  invert: false,
  showPlaneHelper: true,
  freePlaneNormal: [1, 0, 0],
  freePlanePoint: [0, 0, 0],
  freeTransformMode: "translate",
  standardPlanes:{sagittal:false,coronal:false,transverse:false},
  thicknessMm:0,
});

export const cloneClippingState = (state: ClippingState): ClippingState => ({
  ...state,
  freePlaneNormal: [...state.freePlaneNormal],
  freePlanePoint: [...state.freePlanePoint],
  standardPlanes:{...state.standardPlanes},
});
