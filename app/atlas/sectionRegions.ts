import * as T from "three";
import type {Vec3} from "./catalog";

// Classify the same solid that created the draw geometry. Do not guess
// from the displayed colour (lighting, shadows and clay can all change it).
export const region={plain:0,cortex:1,marrow:2,renal:3,pyramid:4,sinus:5,duct:6,lung:7,bronchial:8} as const;
const names=["切面对应点","骨皮质","黄骨髓","肾实质","肾锥体区","分支周围","肾内分支壁","肺组织","支气管壁"];
export type Regions={
 origin:Vec3;u:Vec3;v:Vec3;nx:number;ny:number;codes:Uint8Array<ArrayBuffer>;
};
export function makeRegions(grid:{origin:T.Vector3;u:T.Vector3;v:T.Vector3},nx:number,ny:number,stride:number):Regions{
 const basis=(v:T.Vector3)=>v.clone().multiplyScalar(1/(stride*v.lengthSq())).toArray() as Vec3;
 return {origin:grid.origin.toArray() as Vec3,u:basis(grid.u),v:basis(grid.v),nx,ny,codes:new Uint8Array(nx*ny)};
}
export function identifyRegion(zones:Regions|undefined,local:T.Vector3){
 if(!zones)return names[0];
 const p=local.clone().sub(new T.Vector3().fromArray(zones.origin));
 const x=Math.round(p.dot(new T.Vector3().fromArray(zones.u)));
 const y=Math.round(p.dot(new T.Vector3().fromArray(zones.v)));
 if(x<0||x>=zones.nx||y<0||y>=zones.ny)return names[0];
 return names[zones.codes[x+y*zones.nx]]??names[0];
}
