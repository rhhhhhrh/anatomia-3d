// Coordinates are in a top-down view of the table, in percent of the
// lamp's horizontal travel. A constant positive height keeps every shadow
// projection finite. The origin is directly above the work surface.
export type Lamp={x:number;y:number};
export const firstLamp:Lamp={x:-50,y:-33};
export const lampStops=[
 {label:"左前",x:-78,y:-45},{label:"右前",x:78,y:-45},
 {label:"顶光",x:0,y:0},{label:"逆光",x:13,y:92}
];
export function clampLamp(x:number,y:number):Lamp{
 if(!Number.isFinite(x)||!Number.isFinite(y))return firstLamp;
 const scale=Math.max(1,Math.hypot(x,y)/100);
 return {x:Math.round(x/scale),y:Math.round(y/scale)};
}
export function lightSource(lamp:Lamp){
 const {x,y}=clampLamp(lamp.x,lamp.y);
 return [x*.094,y*(3.1/33),9.8] as const;
}
