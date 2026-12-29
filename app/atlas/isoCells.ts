import {edgeTable,triTable} from "three/addons/objects/MarchingCubes.js";

// Corner order and directed positive grid edges for both physical cut layers
// and closed inner surfaces. Edge IDs are shared by adjacent cells.
export const edges=edgeTable as unknown as Int32Array,faces=triTable as unknown as Int32Array;
export const start=[0,1,3,0,4,5,7,4,0,1,2,3],end=[1,2,2,3,5,6,6,7,4,5,6,7];
export const axis=[0,1,0,1,0,1,0,1,2,2,2,2];
export const x0=[0,1,1,0,0,1,1,0],y0=[0,0,1,1,0,0,1,1];
