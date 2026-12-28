import * as THREE from "three";

export type ToolActionPhase="idle"|"active"|"cancelled";
export interface ToolPose{position:THREE.Vector3;quaternion:THREE.Quaternion;timestamp:number;}
export interface ToolActionState{pose:ToolPose;primaryTrigger:boolean;secondaryGrip:boolean;pressure:number;penetrationTravel?:number;penetrationVelocity?:number;segmentBreak?:boolean;surfaceFrameId?:string;surfaceContactValid?:boolean;interactionMode?:"move"|"press-only";phase:ToolActionPhase;fine:boolean;source:"mouse"|"webxr"|"camera";sequence:number;}
export interface ToolInputAdapter{
 readonly source:ToolActionState["source"];
 enable():void;disable():void;dispose():void;getState():ToolActionState;
 subscribe(listener:(state:ToolActionState)=>void):()=>void;
}
export function cloneToolActionState(state:ToolActionState):ToolActionState{return{...state,pose:{position:state.pose.position.clone(),quaternion:state.pose.quaternion.clone(),timestamp:state.pose.timestamp}};}
export function createIdleToolAction(source:ToolActionState["source"]):ToolActionState{return{pose:{position:new THREE.Vector3(),quaternion:new THREE.Quaternion(),timestamp:performance.now()},primaryTrigger:false,secondaryGrip:false,pressure:0,penetrationTravel:0,penetrationVelocity:0,phase:"idle",fine:false,source,sequence:0};}
