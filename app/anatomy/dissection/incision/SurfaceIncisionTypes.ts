import * as THREE from "three";
export type IncisionBackendLevel="surface-incision-mvp"|"topology-aware-deformation-prototype"|"topology"|"soft-body";
export interface SurfaceIncisionPoint{localPosition:THREE.Vector3;worldPosition:THREE.Vector3;normal:THREE.Vector3;direction:THREE.Vector3;depth:number;pressure:number;timestamp:number;}
export interface SurfaceIncisionStroke{id:string;speciesId:string;structureId:string;target:THREE.Object3D;points:SurfaceIncisionPoint[];startedAt:number;endedAt:number|null;implementationLevel:IncisionBackendLevel;}
export interface IncisionBackend{readonly level:IncisionBackendLevel;levelFor?(target:THREE.Object3D):IncisionBackendLevel;begin(stroke:SurfaceIncisionStroke):void;update(stroke:SurfaceIncisionStroke):void;remove(strokeId:string):void;reset():void;dispose():void;diagnostics?():{geometryAllocations:number;materialAllocations:number;trackedMeshes:number};}

