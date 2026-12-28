import * as THREE from "three";
import {createPlane} from "./clippingMath";
import type {ClippingMode,ClippingState} from "./clippingTypes";
const modes=(Object.keys({sagittal:1,coronal:1,transverse:1}) as ("sagittal"|"coronal"|"transverse")[]);
export function createSectionPlanes(state:ClippingState,bounds:THREE.Box3):THREE.Plane[]{if(!state.enabled)return[];const active=modes.filter(mode=>state.standardPlanes[mode]),selected:ClippingMode[]=state.mode==="free"?["free"]:active.length?active:[state.mode];const primary=selected.map(mode=>createPlane({...state,mode},bounds)).filter((plane):plane is THREE.Plane=>Boolean(plane));if(state.thicknessMm<=0)return primary;const half=state.thicknessMm/2000;return primary.flatMap(plane=>[new THREE.Plane(plane.normal.clone(),plane.constant+half),new THREE.Plane(plane.normal.clone().negate(),-plane.constant+half)]);}
