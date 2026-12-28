export interface CutPoint{position:[number,number,number];pressure:number;timestamp:string;}
export interface CutPath{id:string;toolId:string;targetId:string;tissueType:string;points:CutPoint[];depth:number;state:"recording"|"complete"|"cancelled";}
export function pathLength(path:CutPath){let length=0;for(let i=1;i<path.points.length;i++){const a=path.points[i-1].position,b=path.points[i].position;length+=Math.hypot(b[0]-a[0],b[1]-a[1],b[2]-a[2]);}return length;}
