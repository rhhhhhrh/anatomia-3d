import type * as THREE from "three";

export type AnatomySystemId = "skin" | "superficialMuscles" | "deepMuscles" | "skeleton" | "organs" | "heart" | "arteries" | "veins" | "respiratory" | "digestive" | "nervous" | "urinary" | "lymphatic";
export type ModelLoadingState = "idle" | "loading" | "loaded" | "missing" | "error" | "unloaded";
export type ModelQuality = "placeholder" | "low" | "medium" | "high";
export type ModelAssetLevel = "placeholder" | "candidate" | "reviewed" | "production";
export type AnatomyLayer = 0 | 1 | 2 | 3 | 4 | 5 | 6;
export type LayerMode = "cumulative" | "peel-inward";
export type BodySide = "all" | "left" | "right";
export type StandardView = "front" | "back" | "left" | "right" | "top" | "bottom" | "perspective" | "oblique";
export type StructureSide = "left" | "right" | "midline" | "bilateral" | "unknown";
export type OpacityGroup = "skin" | "superficialMuscles" | "deepMuscles" | "skeleton" | "organs" | "internal";
export type HiddenReason = "not-loaded" | "system-disabled" | "layer-filtered" | "manually-hidden" | "side-filtered" | "isolation-filtered";

export interface ModelManifestEntry { id: string; systemId: AnatomySystemId; quality: ModelQuality; assetLevel: ModelAssetLevel; path: string; required: boolean; preload: boolean; enabled: boolean; placeholder: boolean; layer: AnatomyLayer; fallbackPlaceholderPath?: string; source?: string; license?: string; attribution?: string; sourceVersion?: string; unitScale?: number; mappingFile?: string; reviewStatus?: string; expectedStructureCount?: number; importTransform?: string; fallbackReason?: string; }
export interface ModelRuntimeStatus { id: string; state: ModelLoadingState; progress: number; message: string; source: string; requestId: number; }
export interface VisibilityState { systemEnabled: boolean; layerVisible: boolean; manuallyHidden: boolean; sideVisible: boolean; isolated: boolean; isolationAffected: boolean; loaded: boolean; selected: boolean; hiddenReason: HiddenReason | null; }
export interface StructureMetadata { id: string; nameZh: string; nameEn: string; system: AnatomySystemId; layer: AnatomyLayer; side: StructureSide; description: string; location: string; relations: AnatomySystemId[]; }
export interface StructureCapabilities { selectable:boolean; hideable:boolean; isolatable:boolean; opacityAdjustable:boolean; peelable:boolean; standardClipping:boolean; freeClipping:boolean; }
export interface RegisteredStructure extends StructureMetadata { nodeName: string; meshes: THREE.Mesh[]; object3D: THREE.Object3D; originalMaterial: THREE.Material | THREE.Material[]; originalPosition: THREE.Vector3; originalScale: THREE.Vector3; originalQuaternion: THREE.Quaternion; initialVisible: boolean; modelSource: string; modelId: string; isPlaceholder: boolean; assetLevel?: ModelAssetLevel; license?: string; attribution?: string; representationId?: string; fmaId?: string; capabilities:StructureCapabilities; loadingState: ModelLoadingState; visibilityState: VisibilityState; }

export interface AnatomyViewState {
  systemEnabled: Record<AnatomySystemId, boolean>;
  layerMode: LayerMode;
  activeLayer: AnatomyLayer;
  side: BodySide;
  opacity: Record<OpacityGroup, number>;
  manuallyHidden: string[];
  isolatedId: string | null;
  focusEnabled: boolean;
  focusOpacity: number;
  selectedId: string | null;
}

export interface VisibilityResolution { visible: boolean; reason: HiddenReason | null; opacity: number; }
export interface ControllerSnapshot { state: AnatomyViewState; canUndo: boolean; updateCount: number; lastAffectedMeshes: number; unknownSideCount: number; notice: string | null; }
export type AnatomyCommand =
  | { type: "set-system"; system: AnatomySystemId; enabled: boolean }
  | { type: "set-layer"; layer: AnatomyLayer; merge?: boolean }
  | { type: "set-layer-mode"; mode: LayerMode }
  | { type: "set-side"; side: BodySide }
  | { type: "set-opacity"; group: OpacityGroup; value: number; merge?: boolean }
  | { type: "set-focus"; enabled: boolean }
  | { type: "isolate"; structureId: string | null }
  | { type: "hide"; structureId: string }
  | { type: "select"; structureId: string | null }
  | { type: "undo" }
  | { type: "reset" };

export interface SceneDiagnostics { loadedModels: number; loadingModels: number; failedModels: number; registryStructures: number; sceneMeshes: number; selectableMeshes: number; selectedStructure: string | null; geometries: number; textures: number; renderCalls: number; animationRunning: boolean; canvasCount: number; stateUpdateCount: number; lastAffectedMeshes: number; unknownSideCount: number; flowEnabled: boolean; flowPlaying: boolean; flowSpeed: number; activeFlowPaths: number; flowParticles: number; flowDrawCalls: number; flowLastUpdateMs: number; flowPageHidden: boolean; clippingMode: string; clippingEnabled: boolean; clippingPlane: { normal:[number,number,number]; constant:number } | null; clippingMaterials: number; clippingMeshes: number; clippingFilteredIntersections: number; }
