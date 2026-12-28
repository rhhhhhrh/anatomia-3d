import type {AnatomySystemId,ModelAssetLevel} from "../types";
export type SupportedAssetFormat="obj"|"fbx"|"glb"|"gltf"|"stl"|"ply";
export type ReviewState="passed"|"review-required"|"blocked";
export type Bounds={min:[number,number,number];max:[number,number,number];dimensions:[number,number,number]};
export interface TechnicalInspection{fileName:string;fileSize:number;format:SupportedAssetFormat;vertexCount:number;triangleCount:number;meshCount:number;materialCount:number;textureCount:number;boundingBox:Bounds|null;units:string;coordinateAxis:string;hasNormals:boolean;invalidVertices:number;emptyMeshes:number;state:ReviewState;issues:string[];}
export interface CoordinateReport{upAxis:"X"|"Y"|"Z"|"unknown";forwardAxis:"+X"|"-X"|"+Y"|"-Y"|"+Z"|"-Z"|"unknown";handedness:"right"|"left"|"unknown";unitScale:number|null;state:ReviewState;notes:string[];}
export interface LicenseRecord{sourceUrl:string;author:string;institution:string;license:string;modificationPermission:boolean|null;redistributionPermission:boolean|null;attribution:string;state:"complete"|"candidate-blocked";issues:string[];}
export interface ImportAsset{path:string;systemId:AnatomySystemId;inspection:TechnicalInspection;coordinate:CoordinateReport;}
export interface GeneratedSpeciesManifest{id:string;assetLevel:ModelAssetLevel|"candidate-blocked";completeness:"partial"|"unavailable";availableSystems:AnatomySystemId[];unavailableSystems:AnatomySystemId[];reviewStatus:"generated-review-required";}
export interface CapabilitySuggestion{systems:Partial<Record<AnatomySystemId|"body"|"circulatory",boolean>>;tools:{peel:boolean};animation:{bloodFlow:boolean};reasons:string[];reviewRequired:true;}
