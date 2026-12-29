import * as T from "three";

type Attribute=T.BufferAttribute|T.InterleavedBufferAttribute;
type PointField=(p:T.Vector3,i:number)=>number;
export type DetailOptions={
 budget?:number;referenceFaces?:number;plane?:T.Plane;
};
export type GeometryFinish={
 field:(g:T.BufferGeometry)=>PointField;
 maxLift:number;
 alignCharts?:boolean;
};

const clamp=T.MathUtils.clamp;

const next=(i:number)=>i%3===2?i-2:i+1;
const faceOf=(i:number)=>Math.floor(i/3);

function vector(a:Attribute,i:number,p:T.Vector3){
 return p.set(a.getX(i),a.getY(i),a.getZ(i));
}

// Vertex charts can disagree about pigment, UVs or normals at one physical
// vertex. All topology tests and all geometric offsets use its canonical ID.
function welded(p:Attribute,extent:number,bounds:T.Box3){
 const n=p.count,h=extent*1e-9;
 const center=bounds.getCenter(new T.Vector3());
 const mask=2**Math.ceil(Math.log2(n*2))-1,heads=new Uint32Array(mask+1);
 const links=new Uint32Array(n),ids=new Uint32Array(n);
 for(let i=0;i<n;i++){
   const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
   const key=(Math.imul(Math.round((x-center.x)/h),73856093)^
     Math.imul(Math.round((y-center.y)/h),19349663)^
     Math.imul(Math.round((z-center.z)/h),83492791))&mask;
   let j=heads[key]-1;
   while(j>=0){
     const u=x-p.getX(j),v=y-p.getY(j),w=z-p.getZ(j);
     if(u*u+v*v+w*w<=h*h)break;
     j=links[j]-1;
   }
   if(j<0){links[i]=heads[key];heads[key]=i+1;j=i}
   ids[i]=j;
 }
 return ids;
}

type Shell={
 source:T.BufferGeometry;p:Attribute;n:Attribute;index:Uint32Array;
 ids:Uint32Array;mate:Int32Array;unit:Float64Array;area:Float64Array;
 room:Float64Array;lock:Uint8Array;distance?:Float64Array;epsilon:number;
};
function shell(source:T.BufferGeometry,plane?:T.Plane,remaining?:Float64Array,freezeInvalid=false):Shell|undefined{
 const p=source.getAttribute("position"),n=source.getAttribute("normal");
 const count=source.index?.count??p?.count??0;
 if(!count||count%3!==0||count>3*220000||!p||!n||p.itemSize!==3||n.itemSize!==3||
   p.count>660000||!(p.array instanceof Float32Array||p.array instanceof Float64Array)||
   source.drawRange.start!==0||source.drawRange.count<count||
   Object.keys(source.morphAttributes).length||source.attributes.skinIndex||source.attributes.skinWeight||
   Object.values(source.attributes).some(a=>a.count!==p.count||a instanceof T.Float16BufferAttribute||
    a instanceof T.InstancedBufferAttribute)||source.groups.some(g=>g.start%3||g.count%3||g.start+g.count>count))return;
 const index=new Uint32Array(count),bounds=new T.Box3();
 const a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3();
 for(let i=0;i<count;i++){
   const j=source.index?source.index.getX(i):i;
   if(!Number.isInteger(j)||j>=p.count||j<0)return;
   index[i]=j;
 }
 for(let i=0;i<p.count;i++){
   vector(p,i,a);vector(n,i,b);
   if(!Number.isFinite(a.lengthSq()+b.lengthSq())||b.lengthSq()<1e-12)return;
   bounds.expandByPoint(a);
 }
 const span=bounds.getSize(a),extent=Math.max(span.x,span.y,span.z);
 if(!(extent>0))return;
 const ids=welded(p,extent,bounds);
 const precision=p.array instanceof Float64Array?Number.EPSILON:2**-23;
 const epsilon=Math.max(extent,bounds.min.length(),bounds.max.length())*precision;
 const size=count/3,unit=new Float64Array(count),area=new Float64Array(size);
 const room=new Float64Array(size),lock=new Uint8Array(p.count);
 const distance=plane?new Float64Array(p.count):undefined;
 if(plane&&distance){
   const magnitude=plane.normal.length();
   if(!Number.isFinite(magnitude+plane.constant)||magnitude<1e-12)return;
   for(let i=0;i<p.count;i++){
     const d=Math.abs(plane.distanceToPoint(vector(p,i,a)))/magnitude;
     distance[i]=d;
     if(d<=4*epsilon)lock[ids[i]]=1;
   }
 }
 // A mate is the corner at the other end of the same edge, in the adjacent
 // triangle. Its absence marks an inherited edge which must not be rounded.
 const mate=new Int32Array(count).fill(-1);
 const mask=2**Math.ceil(Math.log2(count))-1;
 const heads=new Uint32Array(mask+1),links=new Uint32Array(count);
 for(let i=0;i<count;i++){
   const u=ids[index[i]],v=ids[index[next(i)]];
   if(u===v){
     if(!freezeInvalid)return;
     lock[u]=1;mate[i]=-2;continue;
   }
   const h=(Math.imul(Math.min(u,v),73856093)^Math.imul(Math.max(u,v),19349663))&mask;
   let j=heads[h]-1;
   for(;j>=0;j=links[j]-1){
     const x=ids[index[j]],y=ids[index[next(j)]];
     if(x===v&&y===u&&mate[j]===-1){mate[i]=j;mate[j]=i;break}
     if((x===v&&y===u)||(x===u&&y===v)){
       // Some teaching models contain two joined solids with a shared
       // physical edge. Pin all incidences, including the first two.
       if(!freezeInvalid)return;
       if(mate[j]>=0)mate[mate[j]]=-2;
       mate[j]=mate[i]=-2;lock[u]=lock[v]=1;break;
     }
   }
   if(j<0){links[i]=heads[h];heads[h]=i+1}
 }
 for(let i=0;i<count;i+=3){
   const f=i/3;
   vector(p,index[i],a);vector(p,index[i+1],b);vector(p,index[i+2],c);
   const longest=Math.sqrt(Math.max(a.distanceToSquared(b),b.distanceToSquared(c),a.distanceToSquared(c)));
   b.sub(a).cross(c.sub(a));
   const twice=area[f]=b.length();
   if(!(twice>0)){
     // Preserve collapsed facets verbatim in imported multipart models.
     // Their vertices and all touching edges must stay fixed.
     if(!freezeInvalid)return;
     for(let j=i;j<i+3;j++){
       lock[ids[index[j]]]=1;
       if(mate[j]>=0)mate[mate[j]]=-2;
       mate[j]=-2;
     }
     continue;
   }
   b.divideScalar(twice).toArray(unit,i);
   // A local altitude, rather than a global displacement, also protects
   // very thin triangles created when the plane just grazes a vertex.
   const altitude=twice/longest;
   room[f]=altitude>epsilon*12?Math.min(.16*altitude,remaining?.[f]??Infinity):0;
 }
 for(let i=0;i<count;i++){
   const j=mate[i],u=index[i];
   if(j<0){
     lock[ids[u]]=1;lock[ids[index[next(i)]]]=1;continue;
   }
   const v=index[next(j)];
   if(u!==v&&vector(n,u,a).normalize().dot(vector(n,v,b).normalize())<.86)lock[ids[u]]=1;
   const f=faceOf(i),g=faceOf(j);
   // A few source muscles include a pair of opposite, coincident triangles.
   // Their three edges have mates, but adding a midpoint to any edge would
   // make the new internal diagonal a four-way junction. Keep the pair whole.
   if(ids[index[next(next(i))]]===ids[index[next(next(j))]]){
     room[f]=room[g]=0;mate[i]=mate[j]=-1;
     lock[ids[u]]=1;lock[ids[index[next(i)]]]=1;
     continue;
   }
   if(a.fromArray(unit,3*f).dot(b.fromArray(unit,3*g))<.54){
     lock[ids[u]]=1;lock[ids[index[next(i)]]]=1;
   }
 }
 return {source,p,n,index,ids,mate,unit,area,room,lock,distance,epsilon};
}

// Some source scans split smooth, closed surfaces into shading charts with
// different normals and different grey ambient occlusion at one position.
// Follow the half-edges around each such point. Only a single complete ring
// may share a normal. Do not smooth across cut rims, folded sheets, material
// groups, painted samples or two components that merely touch at a vertex.
function alignCharts(s:Shell){
 const {source,ids,index,p,mate,unit}=s,colour=source.attributes.color;
 if(!colour||colour.itemSize!==4||!colour.normalized||!(colour.array instanceof Uint8Array)||
    source.groups.length||source.attributes.uv||!ids.some((id,i)=>id!==i))return;
 const seen=new Uint8Array(p.count),degree=new Uint32Array(p.count);
 for(let i=0;i<ids.length;i++)if(ids[i]!==i)seen[ids[i]]=1;
 for(const k of index)degree[ids[k]]++;
 const pole=new T.Vector3(),a=new T.Vector3(),b=new T.Vector3(),face=new T.Vector3(),avg=new T.Vector3();
 let copy:T.BufferGeometry|undefined;
 for(let i=0;i<index.length;i++){
   const id=ids[index[i]];
   if(!seen[id])continue;
   seen[id]=0;
   vector(p,id,pole);avg.set(0,0,0);
   let j=i,weight=0,shade=0,count=0;
   do{
     const f=faceOf(j),k=index[j],other=mate[j];
     if(other<0||ids[k]!==id||colour.getX(k)!==colour.getY(k)||colour.getX(k)!==colour.getZ(k)||
       colour.getW(k)!==colour.getW(id)||!s.area[f]||
       face.fromArray(unit,f*3).dot(a.fromArray(unit,faceOf(other)*3))<.02)break;
     vector(p,index[next(j)],a).sub(pole);vector(p,index[next(next(j))],b).sub(pole);
     // Corner angles give the same influence to a face split into many
     // narrow triangles as to a single face covering that angular span.
     const angle=a.angleTo(b);
     weight+=angle;shade+=angle*colour.getX(k);avg.addScaledVector(face,angle);
     j=next(other);count++;
   }while(j!==i&&count<degree[id]);
   if(j!==i||count!==degree[id]||!weight)continue;
   avg.normalize();
   // A small, steep facet can be under-represented in an otherwise smooth
   // ring. Keep the result well inside every contributing hemisphere, or
   // leave the whole fan alone if no common direction is found.
   let aligned=false;
   for(let pass=0;pass<6&&!aligned;pass++){
     aligned=true;
     do{
       face.fromArray(unit,3*faceOf(j));
       const cosine=avg.dot(face);
       if(cosine<.38){
         avg.addScaledVector(face,.45-cosine).normalize();aligned=false;
       }
       j=next(mate[j]);
     }while(j!==i);
   }
   if(!aligned)continue;
   const dst=copy??=source.clone();
   const occlusion=shade/weight;
   do{
     const k=index[j];
     dst.attributes.normal.setXYZ(k,avg.x,avg.y,avg.z);
     dst.attributes.color.setXYZ(k,occlusion,occlusion,occlusion);
     j=next(mate[j]);
   }while(j!==i);
 }
 if(copy){
   s.source=copy;
   s.p=copy.attributes.position;s.n=copy.attributes.normal;
 }
}

function separated(a:T.Vector3,b:T.Vector3,c:T.Vector3,u:T.Vector3,v:T.Vector3,w:T.Vector3,axis:T.Vector3,margin:number){
 const x=axis.dot(a),y=axis.dot(b),z=axis.dot(c);
 const l=axis.dot(u),m=axis.dot(v),n=axis.dot(w);
 const gap=Math.max(Math.min(x,y,z)-Math.max(l,m,n),Math.min(l,m,n)-Math.max(x,y,z));
 return gap>0&&gap*gap>margin*margin*axis.lengthSq();
}

// Prove that two unrelated sheets keep their separation through all rounds.
// The expansion budget belongs to the original triangle, and each child
// inherits only what remains after its parent's largest midpoint movement.
function protect(s:Shell){
 const {index,ids,p,unit,room}=s,count=room.length;
 const ranges=new Float64Array(6*count),min=new T.Vector3(),max=new T.Vector3(),v=new T.Vector3();
 const extent=new T.Box3();
 for(let i=0;i<count;i++){
   vector(p,index[3*i],min);max.copy(min);
   for(let j=1;j<3;j++){vector(p,index[3*i+j],v);min.min(v);max.max(v)}
   min.addScalar(-room[i]);max.addScalar(room[i]);
   extent.expandByPoint(min).expandByPoint(max);
   min.toArray(ranges,i*6);max.toArray(ranges,i*6+3);
 }
 // Bucket the expanded boxes, not just face centroids. Long narrow
 // triangles may span many cells; adapt cell width to cap scratch space.
 const bounds=extent.getSize(v);
 const width=Math.max(bounds.x,bounds.y,bounds.z);
 const cells=new Uint8Array(6*count);
 let resolution=Math.min(144,Math.max(2,Math.ceil(Math.sqrt(count*.28))));
 let entries=0;
 for(;;){
   const inv=resolution/width;
   entries=0;
   for(let i=0;i<ranges.length;i+=6){
     for(let k=i;k<i+6;k+=3){
       cells[k]=Math.min(resolution-1,Math.floor((ranges[k]-extent.min.x)*inv));
       cells[k+1]=Math.min(resolution-1,Math.floor((ranges[k+1]-extent.min.y)*inv));
       cells[k+2]=Math.min(resolution-1,Math.floor((ranges[k+2]-extent.min.z)*inv));
     }
     entries+=(1+cells[i+3]-cells[i])*(1+cells[i+4]-cells[i+1])*(1+cells[i+5]-cells[i+2]);
   }
   if(entries<=count*14||resolution<=2)break;
   resolution=Math.max(2,Math.floor(resolution*.66));
 }
 const heads=new Uint32Array(resolution**3),seen=new Uint32Array(count);
 const refs=new Uint32Array(entries+1),links=new Uint32Array(entries+1);
 const a=[new T.Vector3(),new T.Vector3(),new T.Vector3()];
 const b=[new T.Vector3(),new T.Vector3(),new T.Vector3()];
 const n=new T.Vector3(),m=new T.Vector3(),edge=new T.Vector3(),line=new T.Vector3(),cross=new T.Vector3();
 const c=Uint32Array.from(index,i=>ids[i]);
 let scans=0,checks=0,entry=0;
 for(let f=0;f<count;f++){
   const fi=f*3,t=6*f;
   n.fromArray(unit,fi);
   const x0=c[fi],x1=c[fi+1],x2=c[fi+2];
   let loaded=false;
   for(let z=cells[t+2];z<=cells[t+5];z++)for(let y=cells[t+1];y<=cells[t+4];y++){
    const row=resolution*(y+z*resolution);
    for(let x=cells[t];x<=cells[t+3];x++){
     let item=heads[row+x];
     heads[row+x]=++entry;refs[entry]=f;links[entry]=item;
     for(;item;item=links[item]){
     if(++scans>count*1250)return false;
     const g=refs[item];
     if(seen[g]===f)continue;
     seen[g]=f;
     const cell=6*g;
     if(ranges[cell]>ranges[t+3]||ranges[cell+3]<ranges[t]||
        ranges[cell+1]>ranges[t+4]||ranges[cell+4]<ranges[t+1]||
        ranges[cell+2]>ranges[t+5]||ranges[cell+5]<ranges[t+2])continue;
     const gi=g*3,r=room[f]+room[g];
     if(!r)continue;
     const y0=c[gi],y1=c[gi+1],y2=c[gi+2];
     if(x0===y0||x0===y1||x0===y2||x1===y0||x1===y1||x1===y2||x2===y0||x2===y1||x2===y2)continue;
     if(++checks>count*100)return false;
     if(!loaded){for(let k=0;k<3;k++)vector(p,index[fi+k],a[k]);loaded=true}
     for(let k=0;k<3;k++)vector(p,index[gi+k],b[k]);
     m.fromArray(unit,gi);
     if(separated(a[0],a[1],a[2],b[0],b[1],b[2],n,r)||separated(a[0],a[1],a[2],b[0],b[1],b[2],m,r))continue;
     let safe=false;
     for(let k=0;k<3&&!safe;k++){
       edge.subVectors(a[(k+1)%3],a[k]);line.subVectors(b[(k+1)%3],b[k]);
       safe=separated(a[0],a[1],a[2],b[0],b[1],b[2],cross.crossVectors(edge,n),r)||
            separated(a[0],a[1],a[2],b[0],b[1],b[2],cross.crossVectors(line,m),r);
       for(let l=0;l<3&&!safe;l++){
         line.subVectors(b[(l+1)%3],b[l]);
         safe=separated(a[0],a[1],a[2],b[0],b[1],b[2],cross.crossVectors(edge,line),r);
       }
     }
     if(!safe){room[f]=0;room[g]=0}
     }
    }
   }
 }
 return true;
}

// Attribute charts are interpolated independently, including integer AO,
// measured colours and the compact coordinate frames on the animal meshes.
function chart(name:string,a:Attribute,ids:Uint32Array,indices:Uint32Array,parents:number[],points:Float64Array){
 const width=a.itemSize;
 const Ctor=a.array.constructor as T.TypedArrayConstructor;
 const copy=new Ctor((a.count+parents.length)*width);
 if("data" in a){
   for(let i=0;i<a.count;i++)for(let j=0;j<width;j++)copy[i*width+j]=a.array[i*a.data.stride+a.offset+j];
 }else copy.set(a.array);
 const result=new T.BufferAttribute(copy,width,a.normalized);
 if(!("data" in a))result.gpuType=a.gpuType;
 result.name=a.name;
 const v=new T.Vector3(),u=new T.Vector3();
 for(let j=0;j<parents.length;j++){
   const i=parents[j],a0=indices[i],a1=indices[next(i)],to=a.count+j;
   if(name==="position"){
     const k=3*ids[i];
     result.setXYZ(to,points[k],points[k+1],points[k+2]);
   }else if(name==="normal"){
     vector(a,a0,v).normalize().add(vector(a,a1,u).normalize());
     if(v.lengthSq()<1e-12)vector(a,a0,v);
     v.normalize();result.setXYZ(to,v.x,v.y,v.z);
   }else{
     for(let k=0;k<width;k++)result.setComponent(to,k,(a.getComponent(a0,k)+a.getComponent(a1,k))*.5);
   }
 }
 return result;
}

function divide(s:Shell,target:number,finish?:GeometryFinish){
 const {source,index,ids,p,n,room,mate,unit,distance,epsilon,lock}=s;
 const choices:number[]=[],score=new Float64Array(index.length);
 const a=new T.Vector3(),b=new T.Vector3(),u=new T.Vector3(),v=new T.Vector3();
 const first=new T.Vector3(),second=new T.Vector3(),axis=new T.Vector3();
 let interior=0;
 for(let i=0;i<index.length;i++){
   const j=mate[i];
   if(j>=0&&j<i)continue;
   const e=index[i],f=index[next(i)];
   if(finish&&(j<0||(distance&&distance[e]<=4*epsilon&&distance[f]<=4*epsilon)))continue;
   if(j<0&&room[faceOf(i)]===0&&lock[ids[e]]&&lock[ids[f]])continue;
   if(finish&&(!room[faceOf(i)]||!room[faceOf(j)])){
     // A protected contact patch can still be split linearly. Never add a
     // point to a numerically collapsed edge on a grazing plane.
     if(vector(p,e,a).distanceToSquared(vector(p,f,b))<=64*epsilon*epsilon)continue;
   }
   vector(n,e,u).normalize();vector(n,f,v).normalize();
   score[i]=vector(p,e,a).distanceToSquared(vector(p,f,b))*(1+2*(1-u.dot(v)));
   choices.push(i);
   interior+=j<0?1:2;
 }
 let slots=Math.floor(target)-room.length;
 if(slots<=0)return;
 if(interior>slots)choices.sort((i,j)=>score[j]-score[i]);
 const points=new Float64Array(3*index.length),shared=new Uint32Array(index.length);
 const mid=new Uint32Array(index.length),used=new Float64Array(room.length),parents:number[]=[];
 let count=0;
 for(const i of choices){
   const j=mate[i],delta=j<0?1:2;
   if(slots<delta)continue;
   const e=index[i],f=index[next(i)];
   const fi=faceOf(i),fj=faceOf(j);
   vector(p,ids[e],a);vector(p,ids[f],b).sub(a);a.addScaledVector(b,.5);
   if(j>=0&&room[fi]&&room[fj]){
     const g=index[next(j)],h=index[j];
     first.fromArray(unit,3*fi);second.fromArray(unit,3*fj);
     vector(n,e,u).normalize();vector(n,f,v).normalize();
     if(first.dot(second)>.57&&u.dot(vector(n,g,axis).normalize())>.55&&v.dot(vector(n,h,axis).normalize())>.55){
       if(e!==g)u.add(vector(n,g,axis).normalize()).normalize();
       if(f!==h)v.add(vector(n,h,axis).normalize()).normalize();
       if(u.dot(v)>.4&&u.dot(first)>.46&&v.dot(first)>.46&&u.dot(second)>.46&&v.dot(second)>.46){
         const length=b.length();
         const limit=Math.min(length*.1,.70*Math.min(room[fi],room[fj]),finish?.maxLift??Infinity,
           distance ? .22*(distance[e]+distance[f]) : Infinity);
         axis.addVectors(u,v);
         const height=clamp((v.dot(b)-u.dot(b))*.0575*axis.length(),-limit,limit);
         a.addScaledVector(axis.normalize(),height);
         used[fi]=Math.max(used[fi],Math.abs(height));
         used[fj]=Math.max(used[fj],Math.abs(height));
       }
     }
   }
   a.toArray(points,3*i);
   shared[i]=i;
   mid[i]=p.count+parents.length;parents.push(i);
   if(j>=0){
     shared[j]=i;
     if(e===index[next(j)]&&f===index[j])mid[j]=mid[i];
     else {mid[j]=p.count+parents.length;parents.push(j)}
   }
   slots-=delta;count+=delta;
 }
 if(!count)return;
 const result=new T.BufferGeometry();
 for(const [name,attr] of Object.entries(source.attributes)){
   result.setAttribute(name,chart(name,attr,shared,index,parents,points));
 }
 const pos=result.attributes.position;
 const faceCount=room.length+count;
 const out=pos.count<=65535?new Uint16Array(faceCount*3):new Uint32Array(faceCount*3);
 const remaining=new Float64Array(faceCount),offsets=source.groups.length?new Uint32Array(room.length+1):undefined;
 let t=0;
 const add=(x:number,y:number,z:number)=>{out[t++]=x;out[t++]=y;out[t++]=z};
 for(let i=0;i<index.length;i+=3){
   const f=i/3,from=t;
   if(offsets)offsets[f]=t;
   const splits=Number(!!mid[i])+Number(!!mid[i+1])+Number(!!mid[i+2]);
   if(!splits)add(index[i],index[i+1],index[i+2]);
   else if(splits===3){
     add(index[i],mid[i],mid[i+2]);
     add(mid[i],index[i+1],mid[i+1]);
     add(mid[i+2],mid[i+1],index[i+2]);
     add(mid[i],mid[i+1],mid[i+2]);
   }else{
     // Rotate into the case with the first edge split and last unsplit.
     const j=mid[i]&&!mid[i+2]?i:mid[i+1]&&!mid[i]?i+1:i+2;
     const k=next(j),l=next(k);
     const x=index[j],y=index[k],z=index[l],xy=mid[j],yz=mid[k];
     if(splits===1){
       add(x,xy,z);add(xy,y,z);
     }else{
       add(xy,y,yz);
       const xToYz=vector(pos,x,a).distanceToSquared(vector(pos,yz,b));
       if(xToYz<vector(pos,xy,a).distanceToSquared(vector(pos,z,b))){
         add(x,xy,yz);add(x,yz,z);
       }else{
         add(x,xy,z);add(xy,yz,z);
       }
     }
   }
   const slack=room[f]-used[f];
   first.fromArray(unit,i);
   for(let j=from;j<t;j+=3){
     vector(pos,out[j],a);
     vector(pos,out[j+1],u).sub(a);vector(pos,out[j+2],v).sub(a);
     if((s.area[f]||splits)&&!(u.cross(v).dot(first)>s.area[f]*.025))return;
     remaining[j/3]=slack;
   }
 }
 if(offsets){
   offsets[room.length]=t;
   for(const g of source.groups){
     const start=offsets[g.start/3],end=offsets[(g.start+g.count)/3];
     result.addGroup(start,end-start,g.materialIndex);
   }
 }
 result.setIndex(new T.BufferAttribute(out,1));result.name=source.name;
 return {result,remaining};
}

// The displayed height is in the actual vertex positions. Transfer only
// the change in geometric normal so baked normals and chart creases survive.
function emboss(s:Shell,finish:GeometryFinish,own:boolean){
 const {source,index,p,n,area,ids,unit,room,distance,lock}=s;
 const amount=new Float64Array(p.count).fill(Infinity);
 const result=own?source:source.clone();
 const field=finish.field(result),v=new T.Vector3(),a=new T.Vector3(),b=new T.Vector3(),face=new T.Vector3();
 for(let j=0;j<index.length;j+=3){
   const f=j/3;
   face.fromArray(unit,j);
   for(let i=j;i<j+3;i++){
     const e=index[i],id=ids[e];
     // Keep both sides of a crease and both charts of any seam coincident.
     const safe=vector(n,e,v).normalize().dot(face)>.45?room[f]*.40:0;
     amount[id]=Math.min(amount[id],safe);
   }
 }
 const q=result.attributes.position,normal=result.attributes.normal;
 let moved=false;
 for(let i=0;i<p.count;i++){
   const id=ids[i];
   if(lock[id]||!Number.isFinite(amount[id])||!amount[id])continue;
   if(i===id){
     const limit=Math.min(amount[id],distance ? .40*distance[id] : Infinity);
     // Soft saturation preserves shallow slopes on closely sampled mesh
     // patches. Hard clipping created plateaus on dense surfaces.
     const height=field(vector(p,id,v),id);
     const d=height*limit/Math.hypot(limit,height);
     if(!Number.isFinite(d))return;
     if(!d)continue;
     v.addScaledVector(vector(n,i,a).normalize(),d);
     q.setXYZ(i,v.x,v.y,v.z);
     moved=true;
   }else q.setXYZ(i,q.getX(id),q.getY(id),q.getZ(id));
 }
 if(!moved)return own?result:undefined;
 // The shading change from a displaced continuous point belongs to every
 // chart sharing its normal, including newly subdivided edge points.
 const smooth=finish.alignCharts?ids.slice():undefined;
 if(smooth)for(let i=0;i<p.count;i++){
   const id=ids[i];
   if(id!==i&&!vector(n,i,a).equals(vector(n,id,b)))smooth[i]=i;
 }
 const changes=new Float64Array(p.count*4);
 for(let j=0;j<index.length;j+=3){
   const f=j/3;
   vector(q,index[j],v);vector(q,index[j+1],a).sub(v);vector(q,index[j+2],b).sub(v);
   face.fromArray(unit,j);a.cross(b);
   const projection=a.dot(face);
   if(!area[f])continue;
   if(!(projection>.35*area[f]))return;
   a.addScaledVector(face,-projection);
   for(let k=j;k<j+3;k++){
     const i=4*(smooth?smooth[index[k]]:index[k]);
     changes[i]+=a.x;changes[i+1]+=a.y;changes[i+2]+=a.z;changes[i+3]+=area[f];
   }
 }
 for(let i=0;i<p.count;i++){
   const j=4*(smooth?smooth[i]:i);
   if(!changes[j+3]||lock[ids[i]])continue;
   vector(n,i,v).normalize().addScaledVector(a.fromArray(changes,j),1/changes[j+3]).normalize();
   normal.setXYZ(i,v.x,v.y,v.z);
 }
 result.boundingBox=result.boundingSphere=null;
 return result;
}

export function detailMesh(source:T.BufferGeometry,options:DetailOptions,finish:GeometryFinish){
 const original=(source.index?.count??source.getAttribute("position")?.count??0)/3;
 const full=Math.max(1,Math.floor(options.referenceFaces??original));
 const budget=Math.min(220000,Math.floor(options.budget??64000));
 if(!Number.isFinite(budget+full)||!original||original>budget)return;
 let s=shell(source,options.plane,undefined,true);
 if(!s||!protect(s))return;
 if(finish.alignCharts)alignCharts(s);
 // Keep the same tessellation density on the two halves, including a small
 // sliver which would otherwise take the entire uncut part's face budget.
 let reference=full;
 for(let level=0;level<4;level++){
   const ratio=Math.min(4,budget/reference);
   if(ratio<1.08)break;
   const target=Math.min(budget,Math.floor(s.room.length*ratio));
   const fine=divide(s,target,finish);
   if(!fine)break;
   const next=shell(fine.result,options.plane,fine.remaining,true);
   if(!next)break;
   s=next;
   if(ratio<4)break;
   reference*=4;
 }
 const display=emboss(s,finish,s.source!==source);
 if(!display)return;
 display.computeBoundingBox();display.computeBoundingSphere();
 return display;
}

/** Interpolating subdivision alone, for callers that require the input
 * samples to remain bit-exact and use the original number of subdivisions. */
export function refineSurface(source:T.BufferGeometry){
 const count=source.index?.count??source.getAttribute("position")?.count??0;
 if(count>3*45000||source.getAttribute("position")?.count>3*45000)return;
 const shape=shell(source);
 if(!shape||!protect(shape))return;
 const first=divide(shape,count*4/3);
 if(!first||count>1800*3)return first?.result;
 const next=shell(first.result,undefined,first.remaining);
 if(!next)return first.result;
 const second=divide(next,count*16/3);
 return second?.result??first.result;
}
