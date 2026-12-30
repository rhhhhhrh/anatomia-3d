import * as T from "three";
import type {SectionTexture} from "./sectionTissue";
import {region,type Regions} from "./sectionRegions";
import type {CutCells} from "./sectionCells";
import type {specimenVolume} from "./specimenVolume";

type Volume=ReturnType<typeof specimenVolume>;

// Sample all directions in the material frame. Equal and opposite pairs
// keep light access independent of which half of the section is selected.
const directions:T.Vector3[]=[];
for(let z=-1;z<=1;z++)for(let y=-1;y<=1;y++)for(let x=-1;x<=1;x++){
 if(x||y||z)directions.push(new T.Vector3(x,y,z).normalize());
}

// Local diffuse visibility is static on a rigid specimen. Estimate it here,
// while the density grid still exists. Screen-space contact and light-space
// shadows remain dynamic. A recess can see a large opening or a close wall
// even at the very same distance from the section plane.
export function volumeExposure({field,steps,dz}:Volume,
  {cols,rows,stride,span,pitch}:Pick<CutCells,"cols"|"rows"|"stride"|"span"|"pitch">){
 const rate=pitch/dz;
 function occlusion(x:number,y:number,z:number){
   if(z<=0||x<0||y<0||x>=cols||y>=rows)return 0;
   if(z>=steps)return 1;
   const a=Math.floor(x),b=Math.floor(y),k=Math.floor(z);
   const id=a+stride*b+span*k,m=id+stride;
   const u=x-a,v=y-b,w=z-k;
   const l0=field[id]*(1-u)+field[id+1]*u,l1=field[m]*(1-u)+field[m+1]*u;
   const l2=field[id+span]*(1-u)+field[id+span+1]*u,l3=field[m+span]*(1-u)+field[m+span+1]*u;
   const density=(l0*(1-v)+l1*v)*(1-w)+(l2*(1-v)+l3*v)*w;
   return Math.min(1,Math.max(0,.50+density*1.35));
 }
 return (x:number,y:number,z:number,nx:number,ny:number,nz:number)=>{
   let blocked=0,weight=0;
   for(const v of directions){
     const cosine=v.x*nx+v.y*ny+v.z*nz;
     if(cosine<=0)continue;
     const h=v.z*rate;
     // Both samples are taken along one ray, with distance measured in
     // world units. Count a wall once, even when it covers both samples.
     const close=occlusion(x+1.38*v.x,y+1.38*v.y,z+1.38*h);
     const far=occlusion(x+3.18*v.x,y+3.18*v.y,z+3.18*h);
     blocked+=cosine*Math.max(close,.77*far);
     weight+=cosine;
   }
   return weight?1-blocked/weight:1;
 };
}


// The section chart is a projection. In particular, a deep arch can put
// several points on the same texel. Measure its weakest direction after
// vertex relaxation, while both the metric and the original chart are known.
// The smaller singular value is |det(UV)| / sigmaMax in an orthonormal
// triangle frame. Use squared lengths to avoid an inverse near a thin face.
function wallWeights(xyz:Float32Array,faces:number[],uv:number[],cells:CutCells,skin:SectionTexture){
 const count=xyz.length/3,area=new Float32Array(count),scores=new Float32Array(count);
 const pixel=cells.pitch/cells.tile,sx=pixel*skin.width,sy=pixel*skin.height;
 const add=(id:number,w:number,s:number)=>{area[id]+=w;scores[id]+=w*s};
 for(let i=0;i<faces.length;i+=3){
   const a=faces[i],b=faces[i+1],c=faces[i+2],p=3*a,q=3*b,r=3*c;
   const x=xyz[q]-xyz[p],y=xyz[q+1]-xyz[p+1],z=xyz[q+2]-xyz[p+2];
   const u=xyz[r]-xyz[p],v=xyz[r+1]-xyz[p+1],w=xyz[r+2]-xyz[p+2];
   const dx=y*w-z*v,dy=z*u-x*w,dz=x*v-y*u;
   const size=dx*dx+dy*dy+dz*dz;
   if(size<1e-24)continue;
   const m=(uv[2*b]-uv[2*a])*sx,n=(uv[2*b+1]-uv[2*a+1])*sy;
   const h=(uv[2*c]-uv[2*a])*sx,k=(uv[2*c+1]-uv[2*a+1])*sy;
   const det=m*k-n*h,d2=det*det;
   const trace=(m*m+n*n)*(u*u+v*v+w*w)+(h*h+k*k)*(x*x+y*y+z*z)-2*(m*h+n*k)*(x*u+y*v+z*w);
   const den=trace+Math.sqrt(Math.max(0,trace*trace-4*size*d2));
   const scale=den>0?Math.sqrt(2*d2/den):0;
   // Blend neighbouring triangles at shared vertices. A sliver or one
   // nearly edge-on face must not switch the material of an entire fan.
   const gain=Math.min(1,Math.max(0,(.82-scale)/.52));
   const weight=Math.sqrt(size),score=gain*gain*(3-2*gain);
   add(a,weight,score);add(b,weight,score);add(c,weight,score);
 }
 for(let i=0;i<count;i++)scores[i]=area[i]?scores[i]/area[i]:0;
 return scores;
}

function protectedZone(regions:Regions,x:number,y:number,z:number){
 const {origin,u,v,nx,ny,codes}=regions;
 x-=origin[0];y-=origin[1];z-=origin[2];
 const i=Math.round(x*u[0]+y*u[1]+z*u[2]),j=Math.round(x*v[0]+y*v[1]+z*v[2]);
 if(i<0||j<0||i>=nx||j>=ny)return true;
 const code=codes[i+j*nx];
 return code!==region.plain&&code!==region.lung;
}

export function wallColours(coordinates:Float32Array,normals:T.BufferAttribute|T.InterleavedBufferAttribute,
  cells:CutCells,volume:Volume,porous:boolean,chart?:{faces:number[];uv:number[];skin:SectionTexture}){
 const {plane,pitch,inward,u,v}=cells;
 const base=plane.projectPoint(cells.origin,new T.Vector3());
 const expose=volumeExposure(volume,cells);
 const walls=chart?wallWeights(coordinates,chart.faces,chart.uv,cells,chart.skin):undefined;
 const regions=chart?.skin.regions;
 const stride=walls?4:3,result=new Float32Array(normals.count*stride);
 const p=new T.Vector3(),n=new T.Vector3(),scale=1/(pitch*pitch);
 for(let i=0;i<normals.count;i++){
   p.fromArray(coordinates,3*i).sub(base);
   const d=Math.max(0,p.dot(inward)),level=Math.min(1,d/volume.depth);
   n.fromBufferAttribute(normals,i);
   const nz=n.dot(inward);
   // The exact rim of a wide flat seat sees an unobstructed hemisphere.
   const open=level<.003&&nz<-.998?1:expose(p.dot(u)*scale,p.dot(v)*scale,d/volume.dz+.5,
     n.dot(u)/pitch,n.dot(v)/pitch,nz);
   const shade=(1-open)*(porous?.49:.33);
   const red=1-level*.13-shade*.81;
   const j=stride*i;
   result[j]=red;
   result[j+1]=1-level*.185-shade;
   result[j+2]=1-level*.21-shade*1.05;
   if(walls){
     // RGB remains the original exposure. The fourth component is trust
     // in the planar pigment, not opacity. Never tint a labelled structure
     // or the cut seam, even next to a steep triangle.
     let weight=0;
     if(d>.00025&&walls[i]>0&&!(regions&&protectedZone(regions,coordinates[3*i],coordinates[3*i+1],coordinates[3*i+2]))){
       const depth=Math.min(1,d/volume.dz);
       const slope=Math.min(1,Math.max(0,(.88-Math.abs(nz))/.54));
       const fan=Math.min(1,Math.max(0,(walls[i]-.1)/.74));
       weight=Math.min(.94,fan*fan*(3-2*fan)*(.84+.22*slope))*depth*(2-depth);
     }
     result[j+3]=1-weight;
   }
 }
 return result;
}
