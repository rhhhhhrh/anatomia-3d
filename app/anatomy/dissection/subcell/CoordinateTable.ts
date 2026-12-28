export interface Point2 {x:number;y:number}
/** Canonical XY shared by rim, floor and walls, including untouched grid vertices. */
export class CoordinateTable {
 readonly positions:number[]=[];private xy=new Map<string,Point2>();private vertices=new Map<string,number>();
 constructor(original:ArrayLike<number>,private readonly limit:number){
  for(let i=0;i<original.length;i+=3){const p={x:original[i],y:original[i+1]},key=this.key(p);this.xy.set(key,p);this.vertices.set(key+":0",i/3);this.positions.push(p.x,p.y,original[i+2]);}
 }
 private key(p:Point2){return Math.round(p.x*1e9)+":"+Math.round(p.y*1e9);}
 canonical(p:Point2){if(![p.x,p.y].every(Number.isFinite))throw new Error("non-finite-coordinate");const key=this.key(p),existing=this.xy.get(key);if(existing)return existing;const value={x:Math.round(p.x*1e9)/1e9,y:Math.round(p.y*1e9)/1e9};this.xy.set(key,value);return value;}
 vertex(p:Point2,z:number){p=this.canonical(p);if(!Number.isFinite(z))throw new Error("non-finite-depth");const key=this.key(p)+":"+Math.round(z*1e9),prior=this.vertices.get(key);if(prior!==undefined)return prior;if(this.positions.length/3>=this.limit)throw new Error("vertex-capacity");const id=this.positions.length/3;this.vertices.set(key,id);this.positions.push(p.x,p.y,z);return id;}
 point(id:number):Point2{return{x:this.positions[id*3],y:this.positions[id*3+1]};}
}
