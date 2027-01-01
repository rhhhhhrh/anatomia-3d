import * as T from "three";
import type {Part} from "./catalog";
import type {BranchVolume} from "./branchVolume";

const smooth=(a:number)=>a<=0?0:a>=1?1:a*a*(3-2*a);
type Noise=(x:number,y:number,z:number)=>number;

// One fixed registration for the left kidney in the urinary bundle. The
// origins follow branch clusters in that mesh. The fanning directions and
// extents are drawn for teaching. No pyramids were segmented in this GLB.
// Locations stay in the original organ when the cutting plane changes.
const fans=[
 [48,1065,77, -11,7,1, 15,5.8],
 [50,1066,77, 1,13,-2, 16,6.7],
 [60,1070,72, 4,13,0, 15,6.8],
 [62,1065,73, 10,6,-3, 18,7.6],
 [51,1063,78, -7,-7,2, 13,6.2],
 [75,1054,72, 9,2,-3, 13,5.1],
 [71,1052,73, 9,-10,-1, 16,7],
 [77,1032,77, 10,1,-1, 13,5.7],
 [72,1032,77, 8,-8,1, 14,6],
 [75,1013,82, 8,2,-2, 12,5.4],
 [74,1011,83, 6,-7,0, 13,6.5],
 [65,1000,86, 0,-12,1, 13,5.5],
 [55,1006,87, -5,-7,2, 13,5.8],
 [56,1010,84, -10,1,0, 11,4.9],
 [70,1054,73, 0,1,10, 16,6.6],
 [62,1062,75, 0,-2,-11, 13,6.5],
 [68,1034,77, 6,-2,10, 15,6.8],
 [66,1012,85, 0,-1,-11, 17,7.7]
].map(([x,y,z,dx,dy,dz,length,radius])=>{
 const n=new T.Vector3(dx,dy,dz).normalize();
 const a=new T.Vector3().crossVectors(n,new T.Vector3(0,0,1)).normalize();
 const b=new T.Vector3().crossVectors(n,a);
 return {x,y,z,length,radius,n,a,b};
});

export function renalMaterial(part:Part,span:number,volume:BranchVolume|undefined,noise:Noise){
 if(!volume||part.id!=="kidney-l")return;
 const [cx,cy,cz]=part.center;
 // Reuse one sample per pass. Both the surface colour and the depth
 // reconstruction call this in model coordinates, even on oblique cuts.
 const out={papilla:0,core:0,lining:0,fat:0,fibre:0,fleck:0,strand:0,margin:0,rind:0};
 return (sx:number,sy:number,sz:number,wide:number,mid:number,scale:number,filament=true)=>{
   const x=cx+span*(.8*sx-.48*sy+.36*sz);
   const y=cy+span*(.6*sx+.64*sy-.48*sz);
   const z=cz+span*(.6*sy+.8*sz);
   const deep=volume.wall(x,y,z),duct=volume.duct(x,y,z);
   const cortex=smooth((deep-3.6-.52*wide-.46*mid)/1.55);
   let weight=0,t=0,u=0,v=0,station=0,join=0,next=0;
   if(cortex)for(const f of fans){
     const dx=x-f.x,dy=y-f.y,dz=z-f.z;
     const along=dx*f.n.x+dy*f.n.y+dz*f.n.z;
     if(along<0||along>=f.length)continue;
     // Fan out in the two transverse directions at different rates.
     // Round the base and leave columns between neighbouring fans.
     const at=along/f.length;
     const radius=1.24+(f.radius-1.24)*at*(1.42-.31*at);
     const d=dx*dx+dy*dy+dz*dz-along*along;
     if(d>(radius+1.6)**2*1.8)continue;
     const qa=dx*f.a.x+dy*f.a.y+dz*f.a.z,qb=dx*f.b.x+dy*f.b.y+dz*f.b.z;
     const side=qa+.42*wide*at-.36*mid,front=qb-.28*wide;
     const offset=Math.sqrt(side*side+.68*front*front);
     const dist=radius-offset+.32*mid+.36*wide;
     const rim=f.length-along-.82*(offset/radius)**2+.48*mid;
     const taper=Math.min(dist,rim,along-.63);
     const w=smooth(.5+.434*taper);
     // Select the closest axis even in the overlap of two full-strength
     // cones. Suppress the fine rays at that change of orientation.
     const priority=w*(1+.35*taper/radius);
     if(priority>join){
       next=join;join=priority;weight=w;t=along;
       const spread=2.07/(1.91+.302*along);
       u=spread*(qa+.121*wide+.067*mid);
       v=spread*(qb-.084*wide+.046*mid);
       station=at;
     }else next=Math.max(priority,next);
   }
   const seam=duct>.21?Math.max(duct,.55-volume.lumen(x,y,z)):duct;
   out.lining=smooth((seam+.51+.16*mid)*1.2)*smooth((deep-.66)*.95);
   out.core=cortex*weight*(1-out.lining);
   out.papilla=out.core*smooth(1.42-station*2.55);
   const fat=smooth((duct+3.62+.47*wide+.44*mid)/2.12)*smooth((deep-1.44)*.67);
   out.fat=fat*(1-out.lining-out.core);
   out.rind=smooth((1.36-deep+.2*mid)*.78);
   out.margin=4*out.core*(1-out.core)*(1-fat)*(1-out.lining);
   // The wide ray goes into the physical relief. Finer strands, resolved
   // in the colour grid, converge on the same native papillary point.
   const focus=next?smooth((join-next)*8):1;
   out.fibre=weight?focus*(noise(1.61*u+.064*mid,1.49*v+.053*wide,t*.044)+
     .47*scale*noise(3.39*u+.081*wide,3.58*v+.094*mid,t*.057)):0;
   out.strand=filament&&weight&&scale?focus*scale*noise(5.6*u+.148*mid,5.29*v+.12*wide,t*.068):0;
   out.fleck=noise(x*.69+.16*wide,y*.82+.36*mid,z*.76);
   return out;
 };
}
