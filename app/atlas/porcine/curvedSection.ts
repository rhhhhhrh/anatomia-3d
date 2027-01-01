import {curveFaceBounds,type CurvedPath} from "./curvedPath";
import {seatRelief} from "./seamRelief";
import {lightSweep} from "./slitLight";
import {hasFootprint,type Surface} from "./serialSection";
import {samePlane,subtractWindows,type WindowCell} from "./volumeWindow";

// Build one recess from the union of all of its cells. A partition between
// adjacent stations clips two different walls, but is not itself a wall.
// Work only in specimen space. The existing surfaces remain owned by undo.
export class CurvedSection{
 private caps:Surface[]=[];
 constructor(readonly path:CurvedPath,private limits:WindowCell,private holes:readonly WindowCell[]){}
 workerBounds(i:number){
  const cell=this.path.cells[i],limits=curveFaceBounds(this.path,i,2);
  return [limits[0],limits[1],...cell.slice(2)];
 }
 add(i:number,j:number,faces:Surface[]){
  if(!faces.length)return;
  const plane=this.path.cells[i][j];
  const guard=[...this.limits,...curveFaceBounds(this.path,i,j)];
  for(const f of faces)seatRelief(f,guard,this.holes);
  // The retained mesh loses its previous floor inside the new cut.
  // Give this cap ownership of the coincident patch: a previous void
  // on the same side of its plane cannot remove the material behind it.
  // Oppositely oriented or crossing cells must still clip normally.
  // A previous cell beyond a matching internal station only touches
  // this one. Do not trim away the sub-pixel guard at that station.
  const prev=this.path.cells[i-1]?.[1],next=this.path.cells[i+1]?.[0];
  const prior=this.holes.filter(cell=>!cell.some(p=>samePlane(p,plane)||
    prev&&samePlane(p,prev)||next&&samePlane(p,next)));
  const side=subtractWindows(faces,prior,guard);
  if(!side.some(s=>s.face&&hasFootprint(s.geometry,plane.normal))){
   for(const s of side)s.geometry.dispose();
   return;
  }
  const inward=plane.normal.clone().negate();
  for(const s of side){
   if(s.face)s.wallInward=inward;
   this.caps.push(s);
  }
  lightSweep(side,this.path,i);
 }
 finish(source:Surface[]){
  if(!this.caps.length)return;
  const copies:Surface[]=[];
  try{
   const current=source.map(s=>seatRelief(s,[],this.path.cells,copies));
   const out=subtractWindows(current,this.path.cells);
   if(!out.length)return;
   out.push(...this.caps);
   this.caps=[];
   return out;
  }finally{for(const s of copies)s.geometry.dispose()}
 }
 dispose(){
  for(const s of this.caps)s.geometry.dispose();
  this.caps=[];
 }
}
