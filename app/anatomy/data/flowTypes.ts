import type { AnatomySystemId, AnatomyViewState } from "../types";
export type FlowLoop="systemic"|"pulmonary";
export type FlowPhase="outbound"|"capillary-transition"|"return";
export type VesselType="artery"|"vein"|"heart"|"transition";
export type Oxygenation="oxygenated"|"deoxygenated"|"mixed"|"unknown";
export type FlowColorMode="oxygenation"|"vessel";
export type FlowQuality="low"|"medium"|"high";
export type FlowCalibrationStatus="calibrated"|"approximate"|"uncalibrated"|"invalid";
export interface FlowPathDefinition{
  id:string;nameZh:string;nameEn:string;loop:FlowLoop;phase:FlowPhase;vesselType:VesselType;oxygenation:Oxygenation;
  fromStructureId:string;toStructureId:string;relatedStructureIds:string[];requiredSystems:AnatomySystemId[];
  controlPoints:[number,number,number][];coordinateSpace:"bodyparts3d-source-mm";calibrationStatus:FlowCalibrationStatus;
  closed:boolean;direction:"forward"|"reverse";speedMultiplier:number;particleDensity:number;enabled:boolean;placeholder:boolean;source:string;licenseEntry:string;
}
export interface FlowRangeValidation{insideControlPoints:number;controlPointCount:number;outsideSampleRatio:number;lengthMeters:number;warnings:string[];}
export interface RegisteredFlowPath extends FlowPathDefinition{length:number;curve:import("three").CatmullRomCurve3;transformedControlPoints:[number,number,number][];validation:FlowRangeValidation;}
export interface FlowState{enabled:boolean;playing:boolean;speed:number;loops:Record<FlowLoop,boolean>;colorMode:FlowColorMode;quality:FlowQuality;showDirections:boolean;debugPaths:boolean;selectedStructureId:string|null;}
export interface FlowSnapshot{state:FlowState;activePaths:number;particleCount:number;drawCalls:number;lastUpdateMs:number;pageHidden:boolean;warning:string;selectedPaths:Array<{id:string;nameZh:string;loop:FlowLoop;vesselType:VesselType;oxygenation:Oxygenation;from:string;to:string;length?:number;placeholder:boolean}>;}
export type FlowCommand={type:"set-enabled";enabled:boolean}|{type:"play"}|{type:"pause"}|{type:"restart"}|{type:"set-speed";speed:number}|{type:"set-loop";loop:FlowLoop;enabled:boolean}|{type:"set-color-mode";mode:FlowColorMode}|{type:"set-quality";quality:FlowQuality}|{type:"set-directions";enabled:boolean}|{type:"set-debug";enabled:boolean};
export interface FlowVisibilityContext{anatomy:AnatomyViewState;flow:FlowState;loadedSystems:Set<AnatomySystemId>;}
export function createDefaultFlowState():FlowState{return{enabled:false,playing:false,speed:1,loops:{systemic:true,pulmonary:true},colorMode:"oxygenation",quality:"medium",showDirections:false,debugPaths:false,selectedStructureId:null};}

