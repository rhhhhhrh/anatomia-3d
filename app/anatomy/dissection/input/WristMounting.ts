import {Euler,MathUtils,Quaternion} from "three";
export type WristSide="left"|"right";
/** Proper rotation only: these candidate presets are not measured board axes. */
export function wristMounting(side:WristSide,angles:[number,number,number]){
 if(!angles.every(n=>Number.isFinite(n)&&Math.abs(n)<=180))throw new Error("Mount angles must be finite within +/-180 degrees");
 const q=new Quaternion().setFromEuler(new Euler(...angles.map(MathUtils.degToRad) as [number,number,number],"XYZ"));
 if(side==="left")q.premultiply(new Quaternion().setFromEuler(new Euler(0,0,Math.PI)));
 return q.normalize();
}
