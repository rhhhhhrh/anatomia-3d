import * as T from "three";
import {mergeGeometries} from "three/addons/utils/BufferGeometryUtils.js";
import {cavityLight,eyeTissue,mottle} from "./eyeFinish";
import {finishIris} from "./eyeAnatomy";
import {EyeModel,poseOf} from "./EyeModel";
import {smooth,ry,rz,sheet,shell} from "./eyeGeometry";
import {structures,original,type Structure} from "./labState";
import {buildSectionGeometry} from "../sectionGeometry";
import {otherSide} from "../sectionPose";
import type {Surface} from "./serialSection";

const V=T.Vector3;
type Volume={id:Structure;solids:T.BufferGeometry[];material:T.MeshPhysicalMaterial};
const polarSteps=224;
type Band={geometry:T.BufferGeometry;reverse?:boolean;join?:boolean};

/** A closed companion for the visible sheets. Read the actual rings in
 * the same frame as the meshes. Reversing a strip also reverses the quad
 * diagonal so a cut follows the same triangle as the displayed surface.
 * The two end rings are closed on their own part. */
function solid(cols:number,bands:Band[],ends:"pole"|"disc"|"ribbon"|"annulus"="pole"){
 const polar=ends==="pole";
 const xyz:number[]=[],tri:number[]=[];
 const center=new V(),v=new V(),poles:T.Vector3[]=[];
 let row=0;
 for(const {geometry,reverse,join} of bands){
   const p=geometry.attributes.position,m=p.count/(cols+1)-1;
   if(!Number.isInteger(m)||m<1)throw new Error("Invalid eye profile");
   for(let j=join?1:0;j<=m;j++){
     const start=(reverse?m-j:j)*(cols+1);
     if(polar&&((bands[0].geometry===geometry&&j===0)||(bands[bands.length-1].geometry===geometry&&j===m))){
       center.set(0,0,0);
       for(let i=0;i<cols;i++)center.add(v.fromBufferAttribute(p,start+i));
       // All optical poles are on this axis. Averaging their tiny residual
       // XY offsets would leave slivers in the exact X and Y sections.
       poles.push(new V(0,0,center.z/cols));
       continue;
     }
     for(let i=0;i<cols;i++){
       xyz.push(p.getX(start+i),p.getY(start+i),p.getZ(start+i));
       if(!row)continue;
       const q=(row-1)*cols+i,r=(row-1)*cols+(i+1)%cols;
       if(reverse&&j)tri.push(q,r,r+cols,q,r+cols,q+cols);
       else tri.push(q,r,q+cols,r,r+cols,q+cols);
     }
     row++;
   }
 }
 for(const end of [0,(row-1)*cols]){
   if(ends==="annulus"){
     if(end===0)for(let i=0;i<cols;i++){
       const j=(i+1)%cols,last=(row-1)*cols;
       tri.push(last+i,last+j,i,last+j,j,i);
     }
     continue;
   }
   if(ends==="ribbon"){
     // A fan crosses a folded insertion. Connect opposing sides in pairs.
     for(let i=0;i<cols/2;i++){
       const q=end+i,r=q+1,p=end+(cols-i)%cols,t=end+cols-i-1;
       if(q!==p){if(end)tri.push(q,r,p);else tri.push(r,q,p)}
       if(r!==t){if(end)tri.push(p,r,t);else tri.push(r,p,t)}
     }
     continue;
   }
   center.set(0,0,0);
   const pole=xyz.length/3;
   for(let i=0;i<cols;i++){
     center.add(v.fromArray(xyz,(end+i)*3));
     const q=end+i,r=end+(i+1)%cols;
     if(end===0)tri.push(pole,r,q);
     else tri.push(pole,q,r);
   }
   xyz.push(...(polar?poles[end===0?0:1]:center.multiplyScalar(1/cols)).toArray());
 }
 // The nerve's tube generator walks its radial samples in the opposite
 // direction from the polar sheets.
 if(ends==="disc")for(let i=0;i<tri.length;i+=3){
   const q=tri[i];tri[i]=tri[i+1];tri[i+1]=q;
 }
 const g=new T.BufferGeometry();
 g.setAttribute("position",new T.Float32BufferAttribute(xyz,3));
 g.setIndex(tri);
 return g;
}

// Keep each original fat lobule separate during intersection. Combining
// their contours before triangulation would misread overlap as a lumen.
function lobules(source:T.BufferGeometry){
 const shapes:T.BufferGeometry[]=[];
 const p=source.attributes.position,index=source.index!;
 // Use the same indexed islands for the visible bed and its section.
 const {count,indices}=source.userData.island??{};
 if(!Number.isSafeInteger(count)||count<4||!Number.isSafeInteger(indices)||indices<12||
    p.count%count||p.count/count*indices!==index.count)throw new Error("Invalid eye lobules");
 for(let j=0;j<p.count/count;j++){
   const g=new T.BufferGeometry();
   g.setAttribute("position",new T.BufferAttribute(p.array.slice(j*count*3,(j+1)*count*3),3));
   const t=new Uint16Array(indices);
   for(let k=0;k<t.length;k++)t[k]=index.getX(j*indices+k)-j*count;
   g.setIndex(new T.BufferAttribute(t,1));
   shapes.push(g);
 }
 return shapes;
}

// The tight root bend folds two adjacent tube rings through one another.
// Fair only those rows, keeping the attachment and the distal end fixed.
function fairNerve(g:T.BufferGeometry){
 const p=g.attributes.position;
 for(let pass=0;pass<4;pass++){
   const stride=35*3,rows=p.array.slice(0,9*stride);
   for(let i=35;i<35*8;i++){
     const c=i*3;
     p.setXYZ(i,(rows[c-stride]+2*rows[c]+rows[c+stride])*.25,
       (rows[c+1-stride]+2*rows[c+1]+rows[c+1+stride])*.25,
       (rows[c+2-stride]+2*rows[c+2]+rows[c+2+stride])*.25);
   }
 }
 g.computeVertexNormals();
}

// Keep the two sides of the wavy insertion paired in depth. Their original
// thickness and footprint are retained while the free end is closed.
function muscleVolume(g:T.BufferGeometry){
 const p=g.attributes.position;
 for(let row=0;row<=7;row++){
   let center=0;
   const from=row*37;
   for(let i=from;i<from+36;i++){
     const x=p.getX(i),y=p.getY(i)/ry,z=p.getZ(i)/rz;
     center+=Math.atan2(z,Math.hypot(x,y));
   }
   center/=36;
   for(let i=from;i<=from+36;i++){
     const x=p.getX(i),y=p.getY(i)/ry,z=p.getZ(i)/rz;
     const az=Math.atan2(y,x),latitude=Math.atan2(z,Math.hypot(x,y));
     const r=Math.hypot(x,y,z),b=T.MathUtils.lerp(latitude,center,.77*(1-smooth(row/7)));
     const k=r*Math.cos(b);
     p.setXYZ(i,k*Math.cos(az),k*ry*Math.sin(az),r*rz*Math.sin(b));
   }
 }
 g.computeVertexNormals();
 const shell=solid(36,[{geometry:g}],"ribbon");
 // Close the ends of the displayed strip as well. Its UV seam duplicates
 // one vertex in each row, while the companion uses a welded meridian.
 const ix=Array.from(g.index!.array),tri=shell.index!.array;
 for(let i=tri.length-2*(36-2)*3;i<tri.length;i++){
   const j=tri[i];
   ix.push(j+Math.floor(j/36));
 }
 g.setIndex(ix);
 return shell;
}

// Use the rolled pupil margin to give the iris a return surface in the
// free-cut scene. The modest thickness is a teaching approximation. It
// follows the existing edge and tapers where the lens approaches it.
function irisVolume(front:T.BufferGeometry,edge:Surface){
 const p=front.attributes.position,lip=edge.geometry.attributes.position;
 const cols=448,end=38*(cols+1);
 const aperture=lip.getZ(0)-lip.getZ(6*257);
 const back=front.clone(),q=back.attributes.position;
 for(let i=0;i<p.count;i++){
   const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
   // Same upper ellipsoid as EyeModel. Do not push a new surface through
   // the lens when the folded pupil margin comes close to its front.
   const d=(x*x+(y/.977)**2)/.433**2;
   const floor=d<1?.435+.261*Math.sqrt(1-d)+.001:-Infinity;
   q.setZ(i,Math.max(floor,z-aperture));
 }
 const at=(a:number)=>Math.round(a*cols/(2*Math.PI));
 const rim=sheet(cols,6,(a,t)=>{
   const i=at(a),k=1-.03*Math.sin(t*Math.PI);
   return [p.getX(i)*k,p.getY(i)*k,T.MathUtils.lerp(p.getZ(i),q.getZ(i),t)];
 },()=>new T.Color(0x251c16));
 edge.geometry.dispose();edge.geometry=rim;
 const outer=sheet(cols,1,(a,t)=>{
   const i=end+at(a);
   return [p.getX(i),p.getY(i),t?q.getZ(i):p.getZ(i)];
 },()=>new T.Color(0x41241a),true);
 const returned=otherSide(back);
 back.dispose();returned.computeVertexNormals();finishIris(returned,cols);
 const core=solid(cols,[{geometry:front,reverse:true},{geometry:rim,join:true},
   {geometry:returned,join:true}],"annulus");
 return {core,returned,outer};
}

function surface(id:Structure,geometry:T.BufferGeometry,material:T.Material,order=0):Surface{
 return {id,geometry,material,order,label:structures[id].name};
}
function cutMaterial(color:number,opacity=1){
 const optical=opacity<1;
 const m=new T.MeshPhysicalMaterial({color,side:T.DoubleSide,roughness:optical?.183:.438,
   vertexColors:true,metalness:0,clearcoat:optical?.52:.43,clearcoatRoughness:.168,specularIntensity:.6,
   transparent:optical,opacity,depthWrite:!optical});
 m.userData.tissue=optical?"membrane":"organ";
 return m;
}

// The planar section has one physical texture scale for all islands. UVs
// and local pigment are copied to the opposite side and later interpolated
// on successive cuts. No screen-space noise or alpha-derived biology.
function finish(g:T.BufferGeometry,plane:T.Plane,material:T.MeshPhysicalMaterial,id:Structure){
 const n=plane.normal.clone().normalize();
 const u=Math.abs(n.x)<.9?new V(1,0,0):new V(0,1,0);
 u.addScaledVector(n,-n.dot(u)).normalize();
 const v=new V().crossVectors(n,u),q=new V();
 const p=g.attributes.position,uv=new Float32Array(2*p.count),color=new Float32Array(3*p.count);
 const sx=1.6,sy=1.6;
 for(let i=0;i<p.count;i++){
   q.fromBufferAttribute(p,i);
   uv[2*i]=sx*q.dot(u);uv[2*i+1]=sy*q.dot(v);
   const gain=1+(material.transparent?.016:.127)*mottle(q.x*11,q.y*12,q.z*13);
   // Colour the two sides of the coat differently. Resolve its depth
   // against the original, slightly uneven globe, including in software.
   let depth=0;
   if(id==="sclera"){
     const y=q.y/ry,z=q.z/rz;
     const a=Math.atan2(y,q.x),b=Math.atan2(z,Math.hypot(q.x,y));
     const [sx,sy,sz]=shell(a,b);
     const radius=q.length()/Math.hypot(sx,sy,sz);
     depth=smooth((.997-radius)/.054);
   }
   const body=material.transparent?0:mottle(q.x*4.2,q.y*5.1,q.z*7.9);
   color[3*i]=gain*(1+.048*body-.047*depth);
   color[3*i+1]=gain*(1-.047*body-.25*depth);
   color[3*i+2]=gain*(1-.063*body-.29*depth);
 }
 g.setAttribute("uv",new T.BufferAttribute(uv,2));
 g.setAttribute("color",new T.BufferAttribute(color,3));
}

export class EyeVolume{
 readonly base:Surface[]=[];
 readonly shape:T.BufferGeometry;
 readonly initialRotation=new T.Quaternion();
 private volumes:Volume[]=[];
 private model=new EyeModel();
 private opened=false;
 constructor(){
   const eye=this.model;eye.update(poseOf(original));
   const local=eye.rear.matrixWorld.clone().invert();
   this.initialRotation.copy(eye.rear.quaternion);
   const m=eye.optics;
   m.lens.userData.equatorZ=.435;
   const front=new Map<T.Material,T.BufferGeometry>(),rear=new Map<T.Material,T.BufferGeometry>();
   eye.root.traverseVisible(mesh=>{
     if(!(mesh instanceof T.Mesh)||!mesh.userData.structure)return;
     const id=mesh.userData.structure as Structure;
     // The guided demonstration already has a prepared equatorial incision.
     // Its two pairs of hidden lips must not become septa on arbitrary cuts.
     if(mesh.material===m.edge||(mesh.material===m.choroid&&
       mesh.geometry.attributes.position.count===(polarSteps+1)*6))return;
     const g=mesh.geometry.clone().applyMatrix4(new T.Matrix4().multiplyMatrices(local,mesh.matrixWorld));
     (mesh.parent===eye.front?front:rear).set(mesh.material,g);
     this.base.push({...surface(id,g,mesh.material,mesh.renderOrder),
       primary:mesh.material===m.sclera||mesh.material===m.cornea});
   });
   const a=front.get(m.sclera)!,b=rear.get(m.sclera)!;
   const u=front.get(m.choroid)!,v=rear.get(m.choroid)!;
   const cornea=front.get(m.cornea)!,retina=rear.get(m.retina)!;
   const outer:Band[]=[{geometry:b,reverse:true},{geometry:a,join:true}];
   this.shape=solid(polarSteps,[...outer,{geometry:cornea,join:true}]);
   this.shape.computeVertexNormals();
   // Each tissue has a finite edge at the limbus. A scaled copy of the
   // entire globe would create an opaque pigmented ring across the cornea.
   const sclera=solid(polarSteps,[...outer,{geometry:u,reverse:true},{geometry:v,join:true}]);
   const inside=cornea.clone().scale(.94,.94,.94);
   const dome=solid(polarSteps,[{geometry:inside,reverse:true},{geometry:cornea}]);
   const back=m.cornea.clone();back.side=T.BackSide;
   back.opacity=.095;back.depthWrite=false;
   this.base.push(surface("cornea",inside,back,8));
   // Rear termination follows the actual wavy retinal sheet. Anteriorly
   // taper the lining into its own rim instead of extending over the dome.
   const lining=u.clone(),p=lining.attributes.position,layer=retina.attributes.position;
   const steps=p.count/(polarSteps+1)-1;
   for(let i=0;i<p.count;i++){
     const col=i%(polarSteps+1),row=Math.floor(i/(polarSteps+1));
     const a=1-smooth(row/4),k=.919/.94+(1-.919/.94)*smooth((row-steps+6)/6);
     p.setXYZ(i,a*layer.getX(col)+(1-a)*k*p.getX(i),
       a*layer.getY(col)+(1-a)*k*p.getY(i),a*layer.getZ(col)+(1-a)*k*p.getZ(i));
   }
   // Grade each existing tissue towards its neighbour at the common
   // equatorial ring. Keep both sheets opaque and separately selectable.
   // Coordinates, the rolled margin and each closed companion stay put.
   const backColor=retina.attributes.color,frontColor=lining.attributes.color;
   const warm=new T.Color(),dark=new T.Color(),vertex=new T.Color();
   for(let col=0;col<=polarSteps;col++){
     const x=p.getX(col),y=p.getY(col),z=p.getZ(col);
     warm.setRGB(backColor.getX(col),backColor.getY(col),backColor.getZ(col));
     dark.setRGB(frontColor.getX(col),frontColor.getY(col),frontColor.getZ(col));
     const smear=mottle(x*7,y*8,z*19);
     for(const [pos,colors,target,weight] of [
      [p,frontColor,warm,.225],[layer,backColor,dark,.62]
     ] as const){
       for(let i=col;i<pos.count;i+=polarSteps+1){
         const d=Math.abs(pos.getZ(i)-z);
         if(d>.26)break;
         const variation=mottle(pos.getX(i)*21,pos.getY(i)*20,pos.getZ(i)*13);
         const t=1-smooth(d/(.195+.039*smear+.028*variation));
         vertex.setRGB(colors.getX(i),colors.getY(i),colors.getZ(i)).lerp(target,t*weight);
         colors.setXYZ(i,vertex.r,vertex.g,vertex.b);
       }
     }
   }
   lining.computeVertexNormals();
   this.base.push(surface("choroid",lining,m.choroid));
   const pigment=solid(polarSteps,[{geometry:v,reverse:true},{geometry:u,join:true},
     {geometry:lining,reverse:true,join:true},{geometry:retina,join:true}]);
   const lip=this.base.find(s=>s.id==="iris"&&s.material===m.ciliary)!;
   const iris=irisVolume(front.get(m.iris)!,lip);
   this.base.push(surface("iris",iris.returned,m.iris),surface("iris",iris.outer,m.ciliary));
   const lens=solid(112,[{geometry:rear.get(m.lens)!}]);
   const gel=solid(112,[{geometry:rear.get(m.gel)!}]);
   this.volumes=[
     {id:"sclera",solids:[sclera],material:cutMaterial(0xcdb49f,1)},
     {id:"cornea",solids:[dome],material:cutMaterial(0xb3c8c9,.295)},
     {id:"choroid",solids:[pigment],material:cutMaterial(0x693128,1)},
     {id:"iris",solids:[iris.core],material:cutMaterial(0x83533a,1)},
     {id:"lens",solids:[lens],material:cutMaterial(0xe1e3d1,.38)},
     {id:"gel",solids:[gel],material:cutMaterial(0xd4e3e0,.139)}
   ];
   const nerve=this.base.find(s=>s.id==="nerve"&&s.geometry.attributes.position.count===51*35);
   if(nerve)fairNerve(nerve.geometry);
   if(nerve)this.volumes.push({id:"nerve",solids:[solid(34,[nerve],"disc")],material:cutMaterial(0xe8ca96,1)});
   const muscles=this.base.filter(s=>s.id==="muscle").map(s=>muscleVolume(s.geometry));
   this.volumes.push({id:"muscle",solids:muscles,material:cutMaterial(0xa45449,1)});
   this.volumes.push({id:"fat",solids:lobules(rear.get(m.fat)!),material:cutMaterial(0xd6a370,1)});
   for(const v of this.volumes){
     const source=v.id==="gel"?rear.get(m.gel):v.id==="lens"?rear.get(m.lens):v.solids[0];
     eyeTissue(m.sclera,v.material,v.id,source);
   }
 }
 setOpen(open:boolean){
   this.opened=open;
   const media=this.model.optics;
   cavityLight(media,Number(open));
   // Software accumulates two alpha layers without reflected light from
   // the studio environment. Balance the exposed bed under those layers.
   if(open){
     if(media.lens.transmission>0)media.retina.color.setRGB(.93,.756,.703);
     else media.retina.color.setRGB(1.24,1.18,1.12);
   }
 }
 prepare(kind:"gpu"|"cpu"){
   const {cornea,lens,gel}=this.model.optics;
   for(const [mat,transmission,depth,opacity,alpha] of [
     [cornea,.94,.045,.66,.21],[lens,.86,.47,.95,.45],[gel,.91,.29,.72,.158]
   ] as const){
     mat.transmission=kind==="gpu"?transmission:0;mat.thickness=depth;mat.opacity=kind==="gpu"?opacity:alpha;
   }
   this.setOpen(this.opened);
 }
 faces(plane:T.Plane){
   const positive:Surface[]=[],negative:Surface[]=[];
   const length=plane.normal.length();
   if(!(length>0)||!Number.isFinite(length)||!Number.isFinite(plane.constant))return {positive,negative};
   for(const {solids,id,material} of this.volumes){
     const parts:T.BufferGeometry[]=[];
     for(const s of solids){
       if(!s.boundingSphere)s.computeBoundingSphere();
       if(Math.abs(plane.distanceToPoint(s.boundingSphere!.center))>s.boundingSphere!.radius*length)continue;
       const cap=buildSectionGeometry(s,plane);
       if(cap)parts.push(cap);
     }
     if(!parts.length)continue;
     const g=parts.length===1?parts[0]:mergeGeometries(parts);
     if(parts.length>1)for(const part of parts)part.dispose();
     finish(g,plane,material,id);
     const s={...surface(id,g,material,material.transparent?10:0),face:true,primary:false,
       region:()=>structures[id].name};
     positive.push(s);negative.push({...s,geometry:otherSide(g)});
   }
   return {positive,negative};
 }
 dispose(){
   const geometry=new Set<T.BufferGeometry>([this.shape]),material=new Set<T.Material>(),textures=new Set<T.Texture>();
   this.model.root.traverse(m=>{if(m instanceof T.Mesh){geometry.add(m.geometry);material.add(m.material)}});
   for(const v of this.volumes){for(const s of v.solids)geometry.add(s);material.add(v.material)}
   for(const s of this.base){geometry.add(s.geometry);material.add(s.material)}
   for(const m of material){
     for(const t of Object.values(m))if(t instanceof T.Texture)textures.add(t);
     m.dispose();
   }
   geometry.forEach(g=>g.dispose());textures.forEach(t=>t.dispose());
 }
}
