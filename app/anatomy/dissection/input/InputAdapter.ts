import * as THREE from "three";export interface ToolInputState{position:THREE.Vector3;rotation:THREE.Quaternion;active:boolean;pressure:number;source:"mouse"|"vr-controller"|"vr-glove";}
export interface InputAdapter{connect():void;disconnect():void;read():ToolInputState;onChange(listener:(state:ToolInputState)=>void):()=>void;}
