import type {CutCells} from "./sectionCells";

// Only vertices in the interior of the shallow volume may relax. The
// attachment line, material silhouette, and holes are fixed. This rounds
// the small facets of a sampled porous wall without blurring the image.
export function softenIntersections(points:number[],index:number[],uv:number[],heights:number[],
 cells:CutCells,du:number,dv:number,dz:number){
 const {pitch,stride,clearance}=cells;
 const count=points.length/3,limit=.27*Math.min(pitch,dz);
 const delta=new Float32Array(points.length),degree=new Uint16Array(count);
 const movable=new Uint8Array(count);
 for(let i=0;i<count;i++){
   const height=heights[i];
   if(height<limit*1.5)continue;
   const x=Math.round(uv[i*2]/du),y=Math.round(uv[i*2+1]/dv);
   let safe=true;
   // Check a neighbourhood larger than the maximum movement of any
   // triangle touching this edge. Thin septa must not reach the other wall.
   for(let j=y-1;j<=y+1&&safe;j++)for(let k=x-1;k<=x+1;k++){
     if(!(clearance[k+stride*j]>height+dz+limit*3)){safe=false;break}
   }
   if(safe)movable[i]=1;
 }
 const add=(a:number,b:number,c:number)=>{
   if(!movable[a])return;
   degree[a]+=2;
   a*=3;b*=3;c*=3;
   for(let i=0;i<3;i++)delta[a+i]+=points[b+i]+points[c+i]-2*points[a+i];
 };
 for(let i=0;i<index.length;i+=3){
   const a=index[i],b=index[i+1],c=index[i+2];
   add(a,b,c);add(b,c,a);add(c,a,b);
 }
 const p=new Float32Array(points);
 for(let k=0;k<count;k++){
   if(!degree[k])continue;
   const i=3*k,x=delta[i],y=delta[i+1],z=delta[i+2];
   const s=Math.min(.56/degree[k],limit/Math.sqrt(x*x+y*y+z*z));
   p[i]+=s*x;p[i+1]+=s*y;p[i+2]+=s*z;
 }
 // Do not trade rounding for an inversion on a very skinny cell.
 for(let pass=0;pass<4;pass++){
   let rejected=false;
   for(let k=0;k<index.length;k+=3){
     const a=index[k],b=index[k+1],c=index[k+2];
     if(!(movable[a]||movable[b]||movable[c]))continue;
     const i=a*3,j=b*3,l=c*3;
     const x=points[j]-points[i],y=points[j+1]-points[i+1],z=points[j+2]-points[i+2];
     const u=points[l]-points[i],v=points[l+1]-points[i+1],w=points[l+2]-points[i+2];
     const nx=y*w-z*v,ny=z*u-x*w,nz=x*v-y*u;
     const px=p[j]-p[i],py=p[j+1]-p[i+1],pz=p[j+2]-p[i+2];
     const qx=p[l]-p[i],qy=p[l+1]-p[i+1],qz=p[l+2]-p[i+2];
     if((py*qz-pz*qy)*nx+(pz*qx-px*qz)*ny+(px*qy-py*qx)*nz>.11*(nx*nx+ny*ny+nz*nz))continue;
     for(const h of [a,b,c]){
       movable[h]=0;
       for(let coord=3*h;coord<3*h+3;coord++)p[coord]=points[coord];
     }
     rejected=true;
   }
   if(!rejected)return p;
 }
 return new Float32Array(points);
}

// A clipped planar triangle can touch a full cell midway along its edge.
// Split that same edge on the volume side as well, avoiding tiny pinholes
// in a grazing or heavily zoomed view. Winding stays in display order.
export function stitchMargin(indices:number[],surfaceEnd:number,points:number[],uv:number[],
  edgeIds:Map<number,number>,du:number,dv:number,gridKey:(x:number,y:number)=>number){
 const size=points.length/3;
 const split=new Map<number,{id:number;t:number}[]>();
 for(const id of edgeIds.values()){
   const x=uv[id*2]/du,y=uv[id*2+1]/dv;
   const column=Math.round(x),row=Math.round(y);
   const vertical=Math.abs(column-x)<1e-8,horizontal=Math.abs(row-y)<1e-8;
   if(vertical===horizontal)continue;
   const ax=vertical?column:Math.floor(x),ay=vertical?Math.floor(y):row;
   const a=edgeIds.get(gridKey(ax,ay)),b=edgeIds.get(gridKey(ax+Number(!vertical),ay+Number(vertical)));
   if(a===undefined||b===undefined||a===id||b===id)continue;
   const key=Math.min(a,b)*size+Math.max(a,b);
   let list=split.get(key);
   if(!list){list=[];split.set(key,list)}
   const f=vertical?y-ay:x-ax;
   list.push({id,t:a<b?f:1-f});
 }
 if(!split.size)return indices;
 const out:number[]=[];
 const append=(a:number,b:number,c:number)=>{
   const i=a*3,j=b*3,k=c*3;
   const x=points[j]-points[i],y=points[j+1]-points[i+1],z=points[j+2]-points[i+2];
   const u=points[k]-points[i],v=points[k+1]-points[i+1],w=points[k+2]-points[i+2];
   const nx=y*w-z*v,ny=z*u-x*w,nz=x*v-y*u;
   if(nx*nx+ny*ny+nz*nz>=1e-24)out.push(a,b,c);
 };
 const cut=(a:number,b:number,c:number,level:number)=>{
   for(let j=0;j<3;j++){
     const list=split.get(Math.min(a,b)*size+Math.max(a,b));
     if(list&&level<3){
       list.sort(a<b?(a,b)=>a.t-b.t:(a,b)=>b.t-a.t);
       let last=a;
       for(const d of list){cut(last,d.id,c,level+1);last=d.id}
       cut(last,b,c,level+1);
       return;
     }
     const t=a;a=b;b=c;c=t;
   }
   if(!level)out.push(a,b,c);else append(a,b,c);
 };
 for(let i=0;i<surfaceEnd;i+=3)cut(indices[i],indices[i+1],indices[i+2],0);
 for(let i=surfaceEnd;i<indices.length;i++)out.push(indices[i]);
 return out;
}
