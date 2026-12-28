import * as THREE from "three";
import {CoordinateTable,type Point2} from "./CoordinateTable";
import type {RegisteredStructure} from "../../types";
export interface DepthKnot {t:number;depth:number}
export interface BlindCut {points:readonly Point2[];width:number;depthStart:number;depthEnd:number;depthProfile?:readonly DepthKnot[]}
export interface SubcellBudget {maxVertices:number;maxTriangles:number;maxAffectedCells:number;maxEdgeChecks?:number}
export interface SubcellResult {ok:boolean;reason:string;affectedCells:number;rimSegments:number;triangles:number;edgeChecks?:number}
type Polygon=Point2[];
const EPS=1e-10;
/** Single straight rectangular candidate footprint. No polyline/union/through-cut backend. */
export class SingleLayerBlindIncision {
 readonly group=new THREE.Group();readonly mesh:THREE.Mesh<THREE.BufferGeometry,THREE.MeshPhysicalMaterial>;
 readonly contactProxy:THREE.Mesh<THREE.PlaneGeometry,THREE.MeshBasicMaterial>;
 readonly metadata={assetLevel:"candidate",reviewStatus:"review-required",source:"ANATOMIA procedural single-layer fixture",license:"Project-created candidate",units:"metres",medicalParameters:false,supports:"one straight blind segment only"};
 readonly originalPositions:Float32Array;readonly originalIndices:Uint32Array;
 private committed=false;private disposed=false;private last:SubcellResult={ok:true,reason:"intact",affectedCells:0,rimSegments:0,triangles:192};
 constructor(readonly budget:SubcellBudget={maxVertices:4000,maxTriangles:8000,maxAffectedCells:96}){
  const edgeLimit=budget.maxEdgeChecks??2000000;
  if(![budget.maxVertices,budget.maxTriangles,budget.maxAffectedCells,edgeLimit].every(n=>Number.isInteger(n)&&n>0)||budget.maxVertices>10000||budget.maxTriangles>20000||budget.maxAffectedCells>96||edgeLimit>2000000)throw new Error("invalid-capacity-budget");
  this.budget=Object.freeze({...budget,maxEdgeChecks:edgeLimit});
  this.contactProxy=new THREE.Mesh(new THREE.PlaneGeometry(.12,.08),new THREE.MeshBasicMaterial({visible:false}));
  const base=new THREE.PlaneGeometry(.12,.08,12,8);
  this.originalPositions=new Float32Array(base.getAttribute("position").array);
  this.originalIndices=new Uint32Array(base.index!.array);base.dispose();
  this.mesh=new THREE.Mesh(this.originalGeometry(),new THREE.MeshPhysicalMaterial({color:0xc98c72,vertexColors:true,roughness:.55,side:THREE.DoubleSide}));
  this.mesh.name="EXPERIMENTAL_SINGLE_LAYER_SUBCELL_B0A";this.group.add(this.mesh);
  this.contactProxy.name="SUBCELL_ORIGINAL_CONTACT_REFERENCE";this.contactProxy.userData.tissueType="skin";this.group.add(this.contactProxy);
  const material=new THREE.MeshStandardMaterial({color:0x986553,roughness:.7,side:THREE.DoubleSide});
  const bottom=new THREE.Mesh(new THREE.PlaneGeometry(.12,.08),material);bottom.position.z=-.006;bottom.rotation.y=Math.PI;this.group.add(bottom);
  for(const side of[-1,1]){const x=new THREE.Mesh(new THREE.PlaneGeometry(.006,.08),material);x.rotation.y=side*Math.PI/2;x.position.set(side*.06,0,-.003);this.group.add(x);const y=new THREE.Mesh(new THREE.PlaneGeometry(.12,.006),material);y.rotation.x=-side*Math.PI/2;y.position.set(0,side*.04,-.003);this.group.add(y);}
 }
 private originalGeometry(){const geometry=new THREE.BufferGeometry();geometry.setAttribute("position",new THREE.BufferAttribute(new Float32Array(this.originalPositions),3));geometry.setAttribute("color",new THREE.BufferAttribute(new Float32Array(this.originalPositions.length).fill(1),3));geometry.setIndex(new THREE.BufferAttribute(new Uint32Array(this.originalIndices),1));geometry.computeVertexNormals();return geometry;}
 apply(cut:BlindCut):SubcellResult{
  const reject=(reason:string)=>({ok:false,reason,affectedCells:0,rimSegments:0,triangles:this.mesh.geometry.index!.count/3});
  if(this.disposed)return reject("disposed");
  if(this.committed)return reject("single-segment-only-reset-or-undo-first");
  if(!cut||!Array.isArray(cut.points)||cut.points.some(p=>!p||typeof p!=="object"))return reject("invalid-input-shape");
  if(cut.points.length!==2)return reject("polyline-and-crossing-not-supported");
  if(![cut.width,cut.depthStart,cut.depthEnd,...cut.points.flatMap(p=>[p.x,p.y])].every(Number.isFinite))return reject("non-finite-input");
  if(cut.width<.001||cut.width>.012||Math.min(cut.depthStart,cut.depthEnd)<=0||Math.max(cut.depthStart,cut.depthEnd)>.005)return reject("blind-depth-or-width-limit");
  const [a,b]=cut.points,dx=b.x-a.x,dy=b.y-a.y,length=Math.hypot(dx,dy);if(length<.005||length>.1)return reject("segment-length-limit");
  const profile=cut.depthProfile??[{t:0,depth:cut.depthStart},{t:1,depth:cut.depthEnd}];
  if(profile.length<2||profile.length>64)return reject("depth-knot-capacity");
  if(profile.some((k,i)=>!Number.isFinite(k.t)||!Number.isFinite(k.depth)||k.depth<=0||k.depth>.005||k.t<0||k.t>1||i>0&&k.t<=profile[i-1].t))return reject("invalid-depth-profile");
  if(profile[0].t!==0||profile.at(-1)!.t!==1||Math.abs(profile[0].depth-cut.depthStart)>1e-10||Math.abs(profile.at(-1)!.depth-cut.depthEnd)>1e-10)return reject("depth-profile-endpoints");
  const ux=dx/length,uy=dy/length,nx=-uy,ny=ux,half=cut.width/2;
  const rectangle=[{x:a.x+nx*half,y:a.y+ny*half},{x:b.x+nx*half,y:b.y+ny*half},{x:b.x-nx*half,y:b.y-ny*half},{x:a.x-nx*half,y:a.y-ny*half}].reverse();
  // Float32 grid coordinates can differ from decimal input by sub-nanometres.
  // Snap coincident footprint coordinates before partitioning, avoiding sliver
  // polygons that collapse to one canonical rim edge with duplicate winding.
  for(const p of rectangle)for(let i=0;i<this.originalPositions.length;i+=3){
   if(Math.abs(p.x-this.originalPositions[i])<1e-9)p.x=this.originalPositions[i];
   if(Math.abs(p.y-this.originalPositions[i+1])<1e-9)p.y=this.originalPositions[i+1];
  }
  if(rectangle.some(p=>Math.abs(p.x)>=.059||Math.abs(p.y)>=.039))return reject("outer-boundary-not-supported");
  const distance=(p:Point2,k:number)=>{const c=rectangle[k],d=rectangle[(k+1)%4];return(d.x-c.x)*(p.y-c.y)-(d.y-c.y)*(p.x-c.x);};
  const clip=(polygon:Polygon,k:number,inside:boolean)=>{const out:Polygon=[];for(let i=0;i<polygon.length;i++){const p=polygon[i],q=polygon[(i+1)%polygon.length],dp=distance(p,k),dq=distance(q,k),ip=inside?dp>=-EPS:dp<=EPS,iq=inside?dq>=-EPS:dq<=EPS;if(ip)out.push(p);if(ip!==iq){const t=dp/(dp-dq);out.push({x:p.x+(q.x-p.x)*t,y:p.y+(q.y-p.y)*t});}}return out;};
  if(this.originalPositions.length/3>this.budget.maxVertices)return reject("vertex-capacity");
  const table=new CoordinateTable(this.originalPositions,this.budget.maxVertices),indices:number[]=[],triangleOwners:number[]=[],rim=new Set<string>(),cells=new Set<number>();let affected=0,rimSegments=0,emittingCell=0;
  const progress=(p:Point2)=>((p.x-a.x)*dx+(p.y-a.y)*dy)/(length*length);
  const depth=(p:Point2)=>{const t=THREE.MathUtils.clamp(progress(p),0,1);let i=1;while(i<profile.length-1&&t>profile[i].t)i++;return THREE.MathUtils.lerp(profile[i-1].depth,profile[i].depth,(t-profile[i-1].t)/(profile[i].t-profile[i-1].t));};
  const clipAt=(polygon:Polygon,t:number,lower:boolean)=>{const out:Polygon=[];for(let i=0;i<polygon.length;i++){const p=polygon[i],q=polygon[(i+1)%polygon.length],dp=progress(p)-t,dq=progress(q)-t,ip=lower?dp<=EPS:dp>=-EPS,iq=lower?dq<=EPS:dq>=-EPS;if(ip)out.push(p);if(ip!==iq){const u=dp/(dp-dq);out.push({x:p.x+(q.x-p.x)*u,y:p.y+(q.y-p.y)*u});}}return out;};
  const emit=(i:number,j:number,k:number)=>{if(i===j||j===k||i===k)return;const p=table.positions,ax=p[j*3]-p[i*3],ay=p[j*3+1]-p[i*3+1],az=p[j*3+2]-p[i*3+2],bx=p[k*3]-p[i*3],by=p[k*3+1]-p[i*3+1],bz=p[k*3+2]-p[i*3+2],area=Math.hypot(ay*bz-az*by,az*bx-ax*bz,ax*by-ay*bx);if(area<1e-14)return;if(indices.length/3>=this.budget.maxTriangles)throw new Error("triangle-capacity");indices.push(i,j,k);triangleOwners.push(emittingCell);};
  const triangulate=(polygon:Polygon,floor:boolean)=>{if(polygon.length<3)return;const ids=polygon.map(p=>{p=table.canonical(p);return table.vertex(p,floor?-depth(p):0);});for(let j=1;j<ids.length-1;j++)emit(ids[0],ids[j],ids[j+1]);};
  let scratch:THREE.BufferGeometry|null=null;
  try{
   for(let i=0;i<this.originalIndices.length;i+=3){
    emittingCell=Math.floor(i/6);
    const ids=Array.from(this.originalIndices.slice(i,i+3)),triangle=ids.map(id=>table.point(id));let inner=triangle;const outside:Polygon[]=[];
    for(let k=0;k<4&&inner.length;k++){outside.push(clip(inner,k,false));inner=clip(inner,k,true);}
    if(inner.length<3){if(indices.length/3>=this.budget.maxTriangles)throw new Error("triangle-capacity");indices.push(...ids);triangleOwners.push(emittingCell);continue;}
    const signed=inner.reduce((sum,p,j)=>{const q=inner[(j+1)%inner.length];return sum+p.x*q.y-p.y*q.x;},0);
    if(Math.abs(signed)<1e-14){if(indices.length/3>=this.budget.maxTriangles)throw new Error("triangle-capacity");indices.push(...ids);triangleOwners.push(emittingCell);continue;}
    affected++;cells.add(Math.floor(i/6));if(cells.size>this.budget.maxAffectedCells)throw new Error("affected-cell-capacity");
    for(const polygon of outside)triangulate(polygon,false);
    let remainder=inner;
    for(let k=1;k<profile.length-1&&remainder.length;k++){triangulate(clipAt(remainder,profile[k].t,true),true);remainder=clipAt(remainder,profile[k].t,false);}
    triangulate(remainder,true);
    for(let j=0;j<inner.length;j++){
     const p=inner[j],q=inner[(j+1)%inner.length];if(!rectangle.some((_,k)=>Math.abs(distance(p,k))<1e-9&&Math.abs(distance(q,k))<1e-9))continue;
     const tp=progress(p),tq=progress(q),cuts=[0,1];if(Math.abs(tp-tq)>1e-12)for(const knot of profile){const u=(knot.t-tp)/(tq-tp);if(u>1e-8&&u<1-1e-8)cuts.push(u);}cuts.sort((a,b)=>a-b);
     for(let k=1;k<cuts.length;k++){const point=(u:number)=>table.canonical({x:THREE.MathUtils.lerp(p.x,q.x,u),y:THREE.MathUtils.lerp(p.y,q.y,u)}),pc=point(cuts[k-1]),qc=point(cuts[k]),u=table.vertex(pc,0),v=table.vertex(qc,0),key=u<v?u+":"+v:v+":"+u;if(u===v||rim.has(key))continue;rim.add(key);rimSegments++;const lowU=table.vertex(pc,-depth(pc)),lowV=table.vertex(qc,-depth(qc));emit(u,v,lowU);emit(v,lowV,lowU);}
    }
   }
   if(!affected||!rimSegments)throw new Error("empty-or-ambiguous-patch");
   if(indices.length/3>this.budget.maxTriangles)throw new Error("triangle-capacity");
   // Node every shared edge before final triangulation: clipping partitions can
   // otherwise leave a short edge meeting an unsplit neighbouring polygon.
   const rebuilt:number[]=[],pointCount=table.positions.length/3,buckets=new Map<number,number[]>();let edgeChecks=0;
   for(let id=0;id<pointCount;id++){const p=table.positions,x=Math.floor((p[id*3]+.06)/.005),y=Math.floor((p[id*3+1]+.04)/.005),key=x+y*32,list=buckets.get(key)??[];list.push(id);buckets.set(key,list);}
   for(let i=0;i<indices.length;i+=3){
    const boundary:number[]=[];
    for(let j=0;j<3;j++){
     const a=indices[i+j],b=indices[i+(j+1)%3],p=table.positions,ax=p[a*3],ay=p[a*3+1],az=p[a*3+2],dx=p[b*3]-ax,dy=p[b*3+1]-ay,dz=p[b*3+2]-az,length=dx*dx+dy*dy+dz*dz,middle:{id:number;t:number}[]=[];
     boundary.push(a);
     const x0=Math.floor((Math.min(ax,ax+dx)+.06-2e-9)/.005),x1=Math.floor((Math.max(ax,ax+dx)+.06+2e-9)/.005),y0=Math.floor((Math.min(ay,ay+dy)+.04-2e-9)/.005),y1=Math.floor((Math.max(ay,ay+dy)+.04+2e-9)/.005);
     for(let bx=x0;bx<=x1;bx++)for(let by=y0;by<=y1;by++)for(const id of buckets.get(bx+by*32)??[]){if(++edgeChecks>(this.budget.maxEdgeChecks??2000000))throw new Error("edge-check-capacity");if(id===a||id===b)continue;const x=p[id*3]-ax,y=p[id*3+1]-ay,z=p[id*3+2]-az,t=(x*dx+y*dy+z*dz)/length;if(t<=1e-8||t>=1-1e-8)continue;if(Math.hypot(x-t*dx,y-t*dy,z-t*dz)<2e-9)middle.push({id,t});}
     middle.sort((a,b)=>a.t-b.t);for(const entry of middle)boundary.push(entry.id);
    }
    if(boundary.length===3){if(rebuilt.length/3>=this.budget.maxTriangles)throw new Error("triangle-capacity");rebuilt.push(...boundary);continue;}
    cells.add(triangleOwners[i/3]);if(cells.size>this.budget.maxAffectedCells)throw new Error("affected-cell-capacity");
    const p=table.positions,ids=indices.slice(i,i+3),center={x:ids.reduce((sum,id)=>sum+p[id*3],0)/3,y:ids.reduce((sum,id)=>sum+p[id*3+1],0)/3},z=ids.reduce((sum,id)=>sum+p[id*3+2],0)/3,centerId=table.vertex(center,z);
    for(let j=0;j<boundary.length;j++){if(rebuilt.length/3>=this.budget.maxTriangles)throw new Error("triangle-capacity");rebuilt.push(centerId,boundary[j],boundary[(j+1)%boundary.length]);}
   }
   if(rebuilt.length/3>this.budget.maxTriangles)throw new Error("triangle-capacity");
   indices.length=0;indices.push(...rebuilt);
   // Noding can increase triangle count even on the unchanged-triangle branch.
   // Enforce the final, authoritative count before allocating/committing geometry.
   if(indices.length/3>this.budget.maxTriangles)throw new Error("triangle-capacity");
   const edges=new Map<string,{a:number;b:number;count:number}>(),faces=new Set<string>();
   for(let i=0;i<indices.length;i+=3){const ids=indices.slice(i,i+3),face=[...ids].sort((a,b)=>a-b).join(":");if(faces.has(face))throw new Error("duplicate-face");faces.add(face);for(let j=0;j<3;j++){const a=ids[j],b=ids[(j+1)%3],key=a<b?a+":"+b:b+":"+a,edge=edges.get(key);if(edge){edge.count++;if(edge.a===a&&edge.b===b)throw new Error("inconsistent-face-winding");}else edges.set(key,{a,b,count:1});}}
   for(const edge of edges.values()){if(edge.count===2)continue;const p=table.point(edge.a),q=table.point(edge.b),outer=Math.abs(p.x-q.x)<1e-8&&Math.abs(Math.abs(p.x)-.06)<1e-8||Math.abs(p.y-q.y)<1e-8&&Math.abs(Math.abs(p.y)-.04)<1e-8;if(edge.count!==1||!outer)throw new Error("unsupported-topology-or-cell-seam");}
   scratch=new THREE.BufferGeometry();scratch.setAttribute("position",new THREE.Float32BufferAttribute(table.positions,3));// Depth-based teaching contrast belongs to actual floor/wall geometry, not an overlay.
   const colors=new Float32Array(table.positions.length);for(let i=0;i<table.positions.length;i+=3){const shade=table.positions[i+2]<-1e-7?.22:1;colors[i]=shade;colors[i+1]=shade;colors[i+2]=shade;}
   scratch.setAttribute("color",new THREE.BufferAttribute(colors,3));scratch.setIndex(indices);scratch.computeVertexNormals();
   const p=scratch.getAttribute("position");for(let i=0;i<p.count;i++)if(![p.getX(i),p.getY(i),p.getZ(i)].every(Number.isFinite)||p.getZ(i)<-.005001)throw new Error("scratch-validation");
   const normal=scratch.getAttribute("normal");for(let i=0;i<normal.count;i++)if(![normal.getX(i),normal.getY(i),normal.getZ(i)].every(Number.isFinite))throw new Error("normal-validation");
   for(let i=0;i<indices.length;i+=3){const a=indices[i],b=indices[i+1],c=indices[i+2],ux=p.getX(b)-p.getX(a),uy=p.getY(b)-p.getY(a),uz=p.getZ(b)-p.getZ(a),vx=p.getX(c)-p.getX(a),vy=p.getY(c)-p.getY(a),vz=p.getZ(c)-p.getZ(a);if(Math.hypot(uy*vz-uz*vy,uz*vx-ux*vz,ux*vy-uy*vx)<1e-14)throw new Error("float32-degenerate-face");}
   const old=this.mesh.geometry;this.mesh.geometry=scratch;scratch=null;old.dispose();this.committed=true;
   this.last={ok:true,reason:"single-layer-rectangular-blind-prototype",affectedCells:cells.size,rimSegments,triangles:indices.length/3,edgeChecks};return this.last;
  }catch(error){scratch?.dispose();return reject(error instanceof Error?error.message:"scratch-rejected");}
 }
 undo(){if(this.disposed||!this.committed)return false;const old=this.mesh.geometry;this.mesh.geometry=this.originalGeometry();old.dispose();this.committed=false;this.last={ok:true,reason:"intact-after-undo",affectedCells:0,rimSegments:0,triangles:this.originalIndices.length/3};return true;}
 reset(){return this.undo();}
 snapshot(){return{...this.last,committed:this.committed,disposed:this.disposed};}
 structure():RegisteredStructure{const mesh=this.contactProxy;return{id:"experimental:subcell-b0a",nameZh:"单层直段盲切合成组织",nameEn:"Single-layer straight blind fixture",system:"skin",layer:1,side:"unknown",description:"仅单直段盲切，非医学组织",location:"独立原型",relations:[],nodeName:mesh.name,meshes:[mesh],object3D:mesh,originalMaterial:mesh.material,originalPosition:mesh.position.clone(),originalScale:mesh.scale.clone(),originalQuaternion:mesh.quaternion.clone(),initialVisible:true,modelSource:this.metadata.source,modelId:"experimental-subcell-b0a",isPlaceholder:true,assetLevel:"candidate",license:this.metadata.license,capabilities:{selectable:true,hideable:false,isolatable:false,opacityAdjustable:false,peelable:false,standardClipping:false,freeClipping:false},loadingState:"loaded",visibilityState:{systemEnabled:true,layerVisible:true,manuallyHidden:false,sideVisible:true,isolated:false,isolationAffected:false,loaded:true,selected:false,hiddenReason:null}};}
 dispose(){if(this.disposed)return;this.disposed=true;const materials=new Set<THREE.Material>();this.group.traverse(object=>{if(object instanceof THREE.Mesh){object.geometry.dispose();for(const m of Array.isArray(object.material)?object.material:[object.material])materials.add(m);}});materials.forEach(m=>m.dispose());this.group.removeFromParent();}
}
