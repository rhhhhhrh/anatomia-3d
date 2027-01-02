import * as T from "three";
import {contactBed,fittedOperculum} from "./carpCover";
import {surveyRest} from "./carpFit";
import type {Surface} from "./serialSection";

const plate=34502,nostrils=35584,canal=35840,last=37683;
const firstFace=67368,noseFace=69528,lineFace=70032,outletFace=73586;
const prepared=new WeakSet<T.BufferGeometry>();

// The negative side already contains a whole plate and a registered
// canal. The old loft has exactly the same local indices as the near
// plate with its first two triangle corners exchanged. Keep those
// indices, the outer chart convention, both nostrils and every pore.
export function fitBackCover(surfaces:readonly Surface[]){
 const owner=surfaces.find(s=>s.id==="fish-body"),body=owner?.geometry;
 const near=surfaces.find(s=>s.id==="fish-operculum")?.geometry;
 if(!owner||!body||!near||prepared.has(body)||!fittedOperculum(near))return false;
 const p=body.attributes.position,idx=body.index,np=near.attributes.position,ni=near.index;
 const rest=surveyRest(body),inner=body.attributes.flankTissue;
 if(!(p instanceof T.BufferAttribute)||!(p.array instanceof Float32Array)||p.count!==last||
    !idx||idx.count!==3*(outletFace+4)||body.drawRange.start||body.drawRange.count<idx.count||
    np.count!==nostrils-plate||!ni||ni.count!==3*(noseFace-firstFace)||rest.count!==last||
    !inner||inner.count!==last||body.hasAttribute("carpChart"))return false;
 for(const key of ["normal","color","atlasWild"]){
  const a=body.attributes[key],b=near.attributes[key];
  if(!a||!b||a.count!==last||b.count!==np.count||a.itemSize!==b.itemSize||a.normalized!==b.normalized)return false;
 }
 for(let k=0;k<ni.count;k+=3){
  const j=firstFace*3+k;
  if(idx.getX(j)!==plate+ni.getX(k+1)||idx.getX(j+1)!==plate+ni.getX(k)||idx.getX(j+2)!==plate+ni.getX(k+2))return false;
 }

 // Reuse the same triangle-envelope sampler for both poses. Restrict
 // the rear support to the torso and its scales. Its old cap cannot
 // support its own replacement. The later vent is far from this patch.
 const bed=new T.BufferGeometry();
 const xyz=p.array.slice(0,3*plate);
 for(let i=2;i<xyz.length;i+=3)xyz[i]=-xyz[i];
 bed.setAttribute("position",new T.BufferAttribute(xyz,3));
 bed.setIndex(new T.BufferAttribute(idx.array.subarray(0,firstFace*3),1));
 const front=contactBed(surfaces),back=contactBed([{...owner,geometry:bed}]);
 bed.dispose();
 if(!front||!back)return false;

 const shape=new T.BufferGeometry(),pos=new T.Float32BufferAttribute(new Float32Array(np.count*3),3);
 for(let i=0;i<np.count;i++){
  const x=np.getX(i),y=np.getY(i),a=front(x,y),b=back(x,y),gap=np.getZ(i)-a;
  if(!(a>7&&a<36&&b>7&&b<36&&gap>0&&gap<4))return false;
  pos.setXYZ(i,x,y,-b-gap);
 }
 const faces=idx.array.slice(3*firstFace,3*noseFace);
 for(let k=0;k<faces.length;k++)faces[k]-=plate;
 shape.setAttribute("position",pos);shape.setIndex(new T.BufferAttribute(faces,1));shape.computeVertexNormals();
 const n=body.attributes.normal,norm=shape.attributes.normal;
 for(let i=0;i<np.count;i++){
  const k=plate+i,x=pos.getX(i),y=pos.getY(i),z=pos.getZ(i);
  p.setXYZ(k,x,y,z);
  // This is the private, mounted appearance chart retained by carpFit.
  // As on the near plate it now samples the fitted plate coordinates.
  if(rest!==p)rest.setXYZ(k,x,y,z);
  n.setXYZ(k,norm.getX(i),norm.getY(i),norm.getZ(i));
  for(const key of ["color","atlasWild"]){
   const a=body.attributes[key],b=near.attributes[key];
   a.setXYZW(k,b.getX(i),b.getY(i),b.getZ(i),b.getW(i));
  }
  inner.setX(k,0);
 }
 shape.dispose();
 for(const a of [p,n,body.attributes.color,body.attributes.atlasWild,inner])a.needsUpdate=true;
 body.computeBoundingBox();body.computeBoundingSphere();
 prepared.add(body);
 return true;
}

const issued=new WeakMap<T.BufferGeometry,number>();
function stamp(g:T.BufferGeometry,vertices=nostrils-plate,triangles=noseFace-firstFace){
 const p=g.attributes.position,I=g.index;
 if(!(p instanceof T.BufferAttribute)||!(p.array instanceof Float32Array)||p.itemSize!==3||
    p.count!==vertices||p.array.length!==vertices*3||p.normalized||!I||I.itemSize!==1||
    !(I.array instanceof Uint16Array||I.array instanceof Uint32Array)||
    I.count!==3*triangles||I.array.length!==I.count||I.normalized||
    g.drawRange.start!==0||!(g.drawRange.count>=I.count))return;
 const bits=new Uint32Array(p.array.buffer,p.array.byteOffset,p.count*3);
 let h=0x811c9dc5;
 for(let i=0;i<bits.length;i++)h=Math.imul(h^bits[i],16777619);
 for(let i=0;i<I.count;i++)h=Math.imul(h^I.getX(i),16777619);
 return h>>>0;
}
export function fittedBackCover(g:T.BufferGeometry){
 const expected=issued.get(g);
 return expected!==undefined&&stamp(g)===expected;
}

// Start with the unposed GLB. Seal the same instance after all shared
// deformations, before optical chart generation can yield to the UI.
const sealed=new WeakMap<T.BufferGeometry,number>();
const bodies=new WeakMap<T.BufferGeometry,number>();
const bodyPoints=plate+(canal-nostrils),bodyFaces=firstFace+(lineFace-noseFace)+4;
export function reviewCarpBody(surfaces:readonly Surface[]){
 const body=surfaces.find(s=>s.id==="fish-body")?.geometry;
 if(!body||stamp(body,last,outletFace)!==1135582526)return;
 return ()=>{
  if(!prepared.has(body)||sealed.has(body))return false;
  const key=stamp(body,last,outletFace+4);
  if(key===undefined)return false;
  sealed.set(body,key);
  body.addEventListener("dispose",()=>sealed.delete(body));
  return true;
 };
}

// Require the issued instance and its live position/index words even
// if the component decomposition has already been cached.
export function carpBodySpec(g:T.BufferGeometry){
 const key=bodies.get(g);
 if(key!==undefined&&!g.groups.length&&stamp(g,bodyPoints,bodyFaces)===key)
  return [411,bodyPoints,bodyFaces,key] as const;
}

// Only after the optical/CPU maps have been
// computed on the unseparated torso. Keep the same shader, colours,
// rest coordinates, source visibility and chart on each moved face.
// Every vertex, attribute and triangle belongs to exactly one output.
// The forward plate and near-only wall shortcut are untouched.
export function splitBackParts(surfaces:Surface[]){
 const owner=surfaces.find(s=>s.id==="fish-body"),body=owner?.geometry;
 if(!owner||!body||!prepared.has(body)||!body.index||
    surfaces.some(s=>s.id==="fish-operculum-far"||s.id==="fish-lateral-far"))return false;
 const expected=sealed.get(body);
 if(expected===undefined||stamp(body,last,outletFace+4)!==expected)return false;
 const index=body.index.array,attrs=Object.entries(body.attributes);
 if(body.groups.length||attrs.some(([,a])=>!(a instanceof T.BufferAttribute)||a.count!==last))return false;
 const remap=new Uint16Array(last);
 function extract(ranges:number[][]){
  const result=new T.BufferGeometry(),indices:number[]=[];
  let count=0;
  for(const [a,b] of ranges)for(let i=a;i<b;i++)remap[i]=count++;
  for(const [name,attr] of attrs){
   const a=attr as T.BufferAttribute,k=a.itemSize,out=a.array.slice(0,count*k);
   for(const [i,j] of ranges)out.set(a.array.subarray(k*i,k*j),k*remap[i]);
   result.setAttribute(name,new T.BufferAttribute(out,k,a.normalized));
  }
  for(const [,,f,t] of ranges)for(let j=3*f;j<3*t;j++)indices.push(remap[index[j]]);
  result.setIndex(indices);result.computeBoundingBox();result.computeBoundingSphere();
  return result;
 }
 // The last four triangles are the underside opening, not the canal.
 const core=extract([[0,plate,0,firstFace],[nostrils,canal,noseFace,lineFace],[0,0,outletFace,outletFace+4]]);
 const cover=extract([[plate,nostrils,firstFace,noseFace]]);
 const lateral=extract([[canal,last,lineFace,outletFace]]);
 const fingerprint=stamp(cover),revision=stamp(core,bodyPoints,bodyFaces);
 if(fingerprint===undefined||revision===undefined){core.dispose();cover.dispose();lateral.dispose();return false}
 bodies.set(core,revision);
 core.addEventListener("dispose",()=>bodies.delete(core));
 issued.set(cover,fingerprint);
 cover.addEventListener("dispose",()=>issued.delete(cover));
 owner.geometry=core;
 surfaces.push({...owner,id:"fish-operculum-far",label:"远侧鳃盖",geometry:cover},
               {...owner,id:"fish-lateral-far",label:"远侧侧线",geometry:lateral});
 body.dispose();
 return true;
}
