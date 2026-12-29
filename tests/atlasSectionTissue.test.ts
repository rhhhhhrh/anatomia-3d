import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import * as T from "three";
import {GLTFLoader} from "three/addons/loaders/GLTFLoader.js";
import {buildCavitySection} from "../app/atlas/cavitySection";
import type {IndexData} from "../app/atlas/catalog";
import {buildSectionGeometry} from "../app/atlas/sectionGeometry";
import {sectionTissue,type SectionTexture} from "../app/atlas/sectionTissue";
import {fibreDirection} from "../app/atlas/tissueFinish";

const root=new URL("../public/assets/atlas/study/",import.meta.url);
const {parts}=JSON.parse(readFileSync(new URL("index.json",root),"utf8")) as IndexData;
const part=(id:string)=>parts.find(p=>p.id===id)!;
function plane(id:string,side=36,cross=false){
 const cap=new T.PlaneGeometry(side,side);
 if(cross)cap.rotateX(Math.PI/2);
 return cap.translate(...part(id).center);
}
function inspect(tex:SectionTexture,cap:T.BufferGeometry,detail:number){
 assert.equal(Math.max(tex.width,tex.height),detail);
 assert.equal(tex.pixels.length,tex.width*tex.height*4);
 assert.equal(tex.uv.length,cap.getAttribute("position").count*2);
 for(const c of tex.uv)assert.ok(c>0&&c<1);
 assert.match(tex.label,/示意/);
 let min=255,max=0;
 for(let i=3;i<tex.pixels.length;i+=4){
  min=Math.min(min,tex.pixels[i]);
  max=Math.max(max,tex.pixels[i]);
 }
 assert.ok(min<128&&max>128&&max-min>20,tex.label);
}

test("caps share texels across winding changes, triangulation and duplicated vertices",()=>{
 const p=part("femur-r");
 const cap=new T.PlaneGeometry(42,30,1,1).translate(...p.center);
 const before=cap.clone();
 const a=sectionTissue(cap,p,191)!;
 inspect(a,cap,191);
 assert.deepEqual(cap.attributes.position.array,before.attributes.position.array);
 assert.deepEqual(cap.attributes.uv.array,before.attributes.uv.array);
 assert.deepEqual(cap.index!.array,before.index!.array);
 const flip=cap.clone();
 flip.setIndex(Array.from(flip.index!.array).reverse());
 const b=sectionTissue(flip,p,191)!;
 assert.deepEqual(a,b);
 const strips=new T.PlaneGeometry(42,30,14,10).translate(...p.center).toNonIndexed();
 assert.deepEqual(sectionTissue(strips,p,191)!.pixels,a.pixels);
 // The first position of a PlaneGeometry is the upper left. With no
 // vertical flip it maps to low U and high V, inside the guard texels.
 assert.ok(a.uv[0]<.08&&a.uv[1]>.92);
 assert.ok(a.uv[0]*a.width>=4&&(1-a.uv[1])*a.height>=4);
});

test("a bone rim follows the opening and the outline without painting internal seams",()=>{
 const p=part("femur-l");
 const ring=new T.RingGeometry(10,30,100,4).translate(...p.center);
 const t=sectionTissue(ring,p,301)!;
 const sample=(x:number)=>t.pixels[4*(150*t.width+x)+1];
 const average=(from:number,to:number)=>{
  let sum=0;
  for(let x=from;x<to;x++)sum+=sample(x);
  return sum/(to-from);
 };
 const inner=average(200,206),outer=average(288,295),middle=average(222,270);
 assert.ok(inner>middle+32&&outer>middle+32);
 assert.ok(sample(298)>155);
});

test("perpendicular cuts intersect the same 3-D field including the curved myocardium",()=>{
 for(const id of ["oblique-r","heart"]){
  const p=part(id),longitudinal=plane(id),cross=plane(id,36,true);
  const a=sectionTissue(longitudinal,p,201)!,b=sectionTissue(cross,p,201)!;
  const start=100*201*4;
  assert.deepEqual(a.pixels.slice(start,start+804),b.pixels.slice(start,start+804));
  assert.notDeepEqual(a.pixels,b.pixels);
  longitudinal.translate(0,0,7);
  assert.notDeepEqual(sectionTissue(longitudinal,p,201)!.pixels,a.pixels);
 }
});

test("a cut mouth softens the relief without altering the registered colour or inserting a visible seam",()=>{
 const p=part("heart"),full=new T.PlaneGeometry(40,40,4,4).translate(...p.center);
 const open=full.clone();
 // Same atlas bounds and grid. Remove only the four central quads.
 open.setIndex(Array.from(full.index!.array).filter((_,i)=>![5,6,9,10].includes(Math.floor(i/6))));
 const a=sectionTissue(full,p,650)!,b=sectionTissue(open,p,650)!;
 assert.deepEqual(a.uv,b.uv);
 for(const x of [485,486,490,550]){
   const k=(325*650+x)*4;
   assert.deepEqual(a.pixels.slice(k,k+3),b.pixels.slice(k,k+3));
   const d=a.pixels[k+3]-b.pixels[k+3];
   if(x<487)assert.ok(d>9,"missing bevel on the cavity rim");
   else assert.equal(d,0,"relief change escaped the narrow boundary band");
 }
});

test("both sides of oblique muscles and the heart follow the exterior shader fibre axis",()=>{
 for(const id of ["minor-l","minor-r","pectoral-l","pectoral-r","serratus-l","serratus-r","oblique-r","heart","ventricle-r"]){
  const p=part(id),size=Math.min(...p.size),g=plane(id,size*.32);
  const axis=new T.Vector3().fromArray(fibreDirection(p)).normalize();
  const across=new T.Vector3().crossVectors(axis,new T.Vector3(0,0,1)).normalize();
  // Moving a sample a fixed distance along a fibre should change it
  // less than moving it by the same amount across neighbouring bundles.
  const shift=(dir:T.Vector3)=>{
   const offset=dir.clone().multiplyScalar(.013*size);
   return sectionTissue(g.clone().translate(offset.x,offset.y,offset.z),p,123)!.pixels;
  };
  const base=shift(new T.Vector3()),axial=shift(axis),transverse=shift(across);
  let along=0,cross=0;
  for(let i=0;i<base.length;i+=4){
   along+=Math.abs(base[i]-axial[i]);
   cross+=Math.abs(base[i]-transverse[i]);
  }
  assert.ok(cross>along*1.45,id);
 }
});

test("distinct illustrated materials supply colour and height even at small texture sizes",()=>{
 const labels=new Set<string>();
 const ids=["femur-r","heart","oblique-r","lung-l-upper","liver","kidney-r","stomach"];
 for(const id of ids){
  const cap=plane(id);
  const texture=sectionTissue(cap,part(id),127)!;
  inspect(texture,cap,127);
  labels.add(texture.label);
 }
 assert.equal(labels.size,ids.length);
});

test("organ grain and the cortical blend survive at the working texture resolution",()=>{
 const size=401;
 for(const id of ["kidney-l","scaphoid-r","lung-r-upper","heart"]){
  const p=part(id),side=.86*Math.min(...p.size);
  const {pixels}=sectionTissue(plane(id,side),p,size)!;
  // Compare neighbourhoods rather than particular randomly placed
  // features. G carries the pigment contrast, A carries independent relief.
  for(const channel of [1,3]){
   const value=(x:number,y:number)=>pixels[4*(y*size+x)+channel];
   if(id==="scaphoid-r"){
    const band=(x:number)=>{
     let sum=0;
     for(let y=55;y<346;y++)for(let j=x;j<x+4;j++)sum+=value(j,y);
     return sum/(291*4);
    };
    const outer=band(10),transition=band(30),inside=band(70);
    const fraction=(outer-transition)/(outer-inside);
    assert.ok(outer>inside+25&&fraction>.33&&fraction<.88,"cortical transition "+channel);
   }else{
    let adjacent=0,local=0;
    for(let y=70;y<330;y++)for(let x=70;x<330;x++){
     const v=value(x,y);
     adjacent+=Math.abs(v-value(x-1,y))+Math.abs(v-value(x,y-1));
     local+=Math.abs(v-value(x-6,y))+Math.abs(v-value(x,y-6));
    }
    const contrast=local/(260*260*2);
    assert.ok(contrast>8&&contrast<23&&adjacent<local*.67,id+" texture channel "+channel);
   }
  }
 }
});

test("a full size cap retains padding and relief after reconstructing the interleaved samples",()=>{
 const p=part("heart"),cap=new T.PlaneGeometry(72,51).translate(...p.center);
 const t=sectionTissue(cap,p)!;
 inspect(t,cap,640);
 for(const x of [0,t.width-1])for(const y of [0,t.height-1]){
  const i=(y*t.width+x)*4;
  assert.ok(t.pixels[i]>45&&t.pixels[i+3]>35);
 }
});

test("detail is capped and empty, non-planar or malformed caps have no texture",()=>{
 const p=part("liver");
 assert.equal(sectionTissue(new T.PlaneGeometry(100,1),p)!.width,640);
 assert.equal(sectionTissue(new T.PlaneGeometry(100,1),p,2048)!.width,1024);
 assert.equal(sectionTissue(new T.BufferGeometry(),p),undefined);
 assert.equal(sectionTissue(new T.BoxGeometry(),p),undefined);
 assert.equal(sectionTissue(new T.PlaneGeometry(0,2),p),undefined);
 assert.equal(sectionTissue(new T.PlaneGeometry().setIndex([0,1,9]),p),undefined);
 const bad=new T.PlaneGeometry();
 bad.attributes.position.setX(1,NaN);
 assert.equal(sectionTissue(bad,p),undefined);
});

async function model(file:string){
 const bytes=readFileSync(new URL("models/"+file+".glb",root));
 const scene=(await new GLTFLoader().parseAsync(new Uint8Array(bytes).buffer,"")).scene;
 return (id:string)=>(scene.children.find(m=>m.userData.partId===id) as T.Mesh).geometry;
}
test("registered caps include the oblique lung, wrist and both ventricular cavity contours",async()=>{
 const chest=await model("thorax"),heart=await model("heart"),hand=await model("hands");
 const n=new T.Vector3(.72,.23,.36).normalize();
 for(const id of ["lung-l-upper","lunate-l","heart"]){
  const p=part(id);
  const plane=new T.Plane().setFromNormalAndCoplanarPoint(n,new T.Vector3(...p.center));
  const cap=id==="heart"?buildCavitySection(chest(id),plane,[heart("ventricle-l"),heart("ventricle-r")]):
    buildSectionGeometry(id==="lunate-l"?hand(id):chest(id),plane);
  assert.ok(cap,id);
  const texture=sectionTissue(cap,p,201);
  assert.ok(texture,id);
  inspect(texture,cap,201);
 }
});
