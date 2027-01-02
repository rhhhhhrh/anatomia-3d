import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFileSync} from "node:fs";
import test from "node:test";
import sharp from "sharp";
import * as T from "three";
import {closedSurface} from "../app/atlas/sectionGeometry";
import {Catalog,type IndexData} from "../app/atlas/catalog";
import {modelBuffers} from "../app/atlas/bundles";
import {extent} from "../app/atlas/sectionPose";
import {carpRecord,type CarpPixels} from "../app/atlas/porcine/carpRecords";
import {foreground,type FitTake} from "../app/atlas/porcine/carpContour";
import {reconstructCarp} from "../app/atlas/porcine/carpEnvelope";
import {compareTile,drawSurvey,mae,measurePixels,newStats,overlap,rmse} from "../app/atlas/porcine/carpMeter";
import {CarpSheet,mountCarpMap} from "../app/atlas/porcine/carpSurvey";
import {crop,wholePlate,pinch} from "../app/atlas/porcine/CarpViewer";
import {fieldImage} from "../app/atlas/porcine/carpCoat";
import {settings} from "../app/atlas/porcine/CarpBenchView";
import {mountPlate,regionFor,restVisibility} from "../app/atlas/porcine/carpVisibility";
import {carpCourse} from "../app/atlas/porcine/carpMuscle";
import {stationHeight,surveyRest} from "../app/atlas/porcine/carpFit";
import {fins,spans,webCount,fanCount} from "../app/atlas/porcine/carpFin";
import {clusterCap} from "../app/atlas/porcine/nativeClusters";
import {incision} from "../app/atlas/porcine/incision";
import {Tray} from "../app/atlas/porcine/Tray";
import {SpecimenDeck} from "../app/atlas/porcine/SpecimenDeck";
import {describe,validFile} from "../app/atlas/porcine/benchFiles";
import {rebuild} from "../app/atlas/porcine/rebuildBench";
import {packBench,unpackBench} from "../app/atlas/porcine/portableBench";
import {readTab,writeTab} from "../app/atlas/porcine/tabBench";

const hash=(x:Uint8Array)=>createHash("sha256").update(x).digest("hex");
const dir="public/assets/atlas/study/";
const V=T.Vector3;
async function plate(k:keyof typeof carpRecord):Promise<CarpPixels>{
 const {file,size,hash:digest,rgb,width,height}=carpRecord[k],bytes=readFileSync(dir+"optics/"+file);
 assert.equal(bytes.length,size);assert.equal(hash(bytes),digest);
 const feed=sharp(bytes);
 const out=await feed.removeAlpha().raw().toBuffer({resolveWithObject:true});
 assert.deepEqual([out.info.width,out.info.height,out.info.channels],[width,height,3]);
 assert.equal(hash(out.data),rgb);
 return {width,height,data:new Uint8Array(await feed.ensureAlpha().raw().toBuffer())};
}

test("the first mounted carp keeps a separate, byte-checked chart for old trays",async()=>{
 const previous=await plate("legacy");
 assert.equal(previous.width,carpRecord.flank.width);
 assert.equal(previous.height,carpRecord.flank.height);
 assert.notEqual(carpRecord.legacy.hash,carpRecord.flank.hash);
});

test("photographic references retain their exact sRGB samples and separate specimen masks",async()=>{
 for(const k of ["heldOut","broadside","detail","reverse"] as const){
  const image=await plate(k);
  const mask=foreground(image,k);
  assert.equal(mask.length,image.width*image.height);
  assert.equal(mask.reduce((a,b)=>a+b,0),{heldOut:356096,broadside:197676,detail:8983716,reverse:190160}[k]);
  if(k==="heldOut"||k==="reverse"){
   // Neither can become a view-specific envelope. The reverse image
   // supplies pigment to the paired mount only.
   assert.throws(()=>reconstructCarp(image,mask,k as FitTake),/capture/);
   continue;
  }
  const {geometry:g,labels,zones,width,height,lens}=reconstructCarp(image,mask,k);
  try{
   assert.equal(zones,k==="broadside"?12:11);
   assert.ok(labels.every((x,i)=>x<=12&&!!x===!!mask[i]));
   const {position:p,normal:n,sourceRay:r,sheltered:c}=g.attributes;
   assert.ok(p.count>200000&&n.count===p.count&&r.count===p.count&&c.count===p.count);
   assert.ok(n.array.every(Number.isFinite));
   // Reproject each vertex with an independent camera construction.
   const camera=new T.PerspectiveCamera(360/Math.PI*Math.atan(.5*height/lens),width/height,1,3*lens);
   camera.position.z=lens;camera.updateMatrixWorld();
   const a=new V(),b=new V(),v=new V(),front=new Set<number>(),back=new Set<number>();
   let error=0;
   for(let i=0;i<p.count;i++){
    a.fromBufferAttribute(p,i).project(camera);
    const q=r.getZ(i);
    error=Math.max(error,Math.abs(.5+.5*a.x-r.getX(i)/q)*image.width,
                          Math.abs(.5-.5*a.y-r.getY(i)/q)*image.height);
    if(p.getZ(i)>15)front.add(r.getW(i));
    if(p.getZ(i)<-15)back.add(r.getW(i));
   }
   assert.ok(error<.002&&front.has(1)&&back.has(1));
   // Every edge has exactly two opposite incidences. Euler's relation
   // holds for each closed component. Reject zero area tips and gaps.
   const index=g.index!.array,edges=new Map<number,number>(),seen=new Set<number>();
   const edge=(a:number,b:number)=>{
    const key=Math.min(a,b)*p.count+Math.max(a,b),sign=a<b?1:-1;
    const prior=edges.get(key);
    if(prior===undefined)edges.set(key,sign);
    else if(prior===-sign)edges.set(key,0);
    else assert.fail("non-manifold or equally directed edge");
   };
   let leastArea=Infinity;
   for(let i=0;i<index.length;i+=3){
    const u=index[i],w=index[i+1],t=index[i+2];
    if(r.getW(u)!==r.getW(w)||r.getW(w)!==r.getW(t))assert.fail("triangle straddles separate parts");
    seen.add(r.getW(u));edge(u,w);edge(w,t);edge(t,u);
    a.fromBufferAttribute(p,u);
    b.fromBufferAttribute(p,w).sub(a);v.fromBufferAttribute(p,t).sub(a);
    leastArea=Math.min(leastArea,b.cross(v).lengthSq());
   }
   for(const val of edges.values())if(val)assert.fail("open edge");
   assert.ok(leastArea>1e-14);
   assert.equal(seen.size,zones);
   assert.equal(p.count-edges.size+index.length/3,2*zones);
  }finally{g.dispose()}
 }
});

test("meter counts both sides of a silhouette mismatch, including a pure white pixel",async()=>{
 const image:CarpPixels={width:3,height:2,data:new Uint8Array([
  99,35,27,255, 12,25,200,255, 255,255,255,255,
  255,255,255,255, 254,254,254,255, 255,255,255,255
 ])};
 const mask=new Uint8Array([1,1,1,0,0,0]),stats=newStats();
 const regions=new Uint8Array([1,2,3,0,0,0]),heat=new Uint8ClampedArray(24);
 const pixels=new Uint8Array([
  255,250,254,255, 0,0,0,0, 0,0,0,0,
  99,35,27,255, 15,21,200,255, 0,0,0,0
 ]);
 compareTile(stats,image,mask,pixels,0,0,3,2,heat,regions);
 assert.deepEqual(stats.subject,{pixels:4,changed:3,absolute:13,peak:5,squares:51});
 assert.deepEqual(stats.frame,{pixels:6,changed:3,absolute:16,peak:5,squares:54});
 assert.deepEqual([stats.intersection,stats.missing,stats.outside,stats.x,stats.y],[2,1,1,1,0]);
 assert.equal(overlap(stats),.5);assert.equal(mae(stats.subject),13/12);assert.equal(rmse(stats.subject),Math.sqrt(51/12));
 assert.equal(stats.regions[0].absolute,6);assert.equal(stats.regions[2].absolute,7);assert.equal(stats.regions[3].changed,1);
 assert.deepEqual([...heat.slice(8,16)],[254,106,57,255,28,211,230,255]);
 assert.equal(mae(newStats().subject),null);
 const tiled=newStats();
 for(let x=0;x<3;x++){
  const column=new Uint8Array([...pixels.slice(4*x,4*x+4),...pixels.slice(12+4*x,16+4*x)]);
  compareTile(tiled,image,mask,column,x,0,1,2,undefined,regions);
 }
 assert.deepEqual(tiled.subject,stats.subject);assert.deepEqual(tiled.regions,stats.regions);
 for(const x of [NaN,Infinity,-1,.5,1])assert.throws(()=>compareTile(stats,image,mask,pixels,x,0,3,2));
 const v={camera:new T.PerspectiveCamera(),scene:new T.Scene()};
 const renderer={render(){throw Error("interrupted")}} as unknown as T.WebGLRenderer;
 assert.throws(()=>drawSurvey(renderer,v,image,0,0,1,2),/interrupted/);
 assert.equal(v.camera.view?.enabled,false);
 await assert.rejects(measurePixels(renderer,v,image,mask,AbortSignal.abort()),{name:"AbortError"});
});

test("drag and zoom share one bounded crop and preserve the point below the cursor",()=>{
 const next=crop(wholePlate,.25,-.15,4);
 assert.deepEqual(next,{x:.6875,y:.3875,zoom:4});
 assert.equal(next.x+.25/next.zoom,.75);
 assert.deepEqual(crop(next,100,-100),{x:.125,y:.875,zoom:4});
 assert.deepEqual(crop(next,0,0,.05),wholePlate);
 assert.equal(crop(next,0,0,999).zoom,32);
 const a={x:.125,y:-.125,distance:44},b={x:-.25,y:.25,distance:88};
 const enlarged=pinch(wholePlate,a,b);
 assert.deepEqual(enlarged,{zoom:2,x:.75,y:.25});
 assert.deepEqual(pinch(enlarged,b,a),wholePlate);
 assert.equal(pinch(next,a,{...b,distance:0}),next);
});

test("sharing one chart never shares a disposable texture or aborts the remaining deck",async()=>{
 const image:CarpPixels={width:4096,height:3072,data:new Uint8Array(4096*3072*4)};
 const pending:AbortSignal[]=[];
 const sheet=new CarpSheet(async signal=>{pending.push(signal);return image});
 const a=new AbortController(),b=new AbortController(),c=new AbortController();
 const first=sheet.acquire(a.signal),second=sheet.acquire(b.signal);
 a.abort();
 await assert.rejects(first,{name:"AbortError"});
 const left=await second,right=await sheet.acquire(c.signal);
 assert.equal(pending.length,1);assert.notEqual(left.texture,right.texture);
 assert.equal(left.image,right.image);assert.equal(left.texture.source,right.texture.source);
 left.texture.dispose();left.texture.dispose();b.abort();
 assert.equal(pending[0].aborted,false);
 right.texture.dispose();assert.equal(pending[0].aborted,true);
 const third=await sheet.acquire(c.signal);
 assert.equal(pending.length,2);assert.notEqual(third.texture.source,left.texture.source);
 c.abort();assert.equal(pending[1].aborted,true);third.texture.dispose();
 await assert.rejects(sheet.acquire(a.signal),{name:"AbortError"});
 assert.equal(pending.length,2);
});

// Align the same GLBs used by the tray. Do not replace them with a
// sphere or a demonstration primitive when testing a real incision.
async function localBundle(url:string,pkg:{size:number},signal:AbortSignal){
 signal.throwIfAborted();
 const path=url.split("?")[0];
 assert.match(path,/^\/assets\/atlas\/study\/models\/[\w-]+\.glb$/);
 const bytes=readFileSync("public"+path);
 assert.equal(bytes.byteLength,pkg.size);
 return bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength) as ArrayBuffer;
}

// Check actual triangle crossings. A bent return can cross a face even
// when each individual vertex clears the opposite set of vertices.
function triangles(g:T.BufferGeometry,limit=Infinity){
 const {position:p}=g.attributes,idx=g.index!.array;
 const out=[];
 for(let k=0;k<idx.length;k+=3){
  const ids=[idx[k],idx[k+1],idx[k+2]];
  if(ids.some(i=>i>=limit))continue;
  const points=ids.map(i=>new V().fromBufferAttribute(p,i));
  const box=new T.Box3().setFromPoints(points);
  out.push({box,points,ids});
 }
 return out.sort((a,b)=>a.box.min.x-b.box.min.x);
}

function outlet(body:T.BufferGeometry,gut:T.BufferGeometry){
 assert.equal(body.index!.count,73590*3);
 assert.ok(closedSurface(body));
 const faces=triangles(body);
 separated(faces,triangles(gut));
 // A clear centre line from the inner mouth to the exterior and a
 // complete ring of tissue (no photograph) inside the wall.
 const p=gut.attributes.position,chart=surveyRest(body);
 const center=(row:number)=>{
  const c=new V();
  for(let k=0;k<18;k++)c.add(new V().fromBufferAttribute(p,18*row+k));
  return c.multiplyScalar(1/18);
 };
 const a=center(220),b=center(224),ray=new T.Ray(a.clone(),b.clone().sub(a).normalize()),v=new V();
 ray.origin.addScaledVector(ray.direction,-.4);
 for(const f of faces){
  const [x,y,z]=f.points;
  if(ray.intersectTriangle(x,y,z,false,v))assert.ok(v.distanceTo(ray.origin)>a.distanceTo(b)+.8,"outlet obstructed");
 }
 let lip=0;
 for(let k=119;k<=126;k++)for(let j=42;j<=61;j++){
  const i=1+108*k+j;
  if(body.attributes.flankTissue.getX(i)<.999)continue;
  if(new V().fromBufferAttribute(body.attributes.position,i).distanceTo(center(222))>6)continue;
  const u=new V().fromBufferAttribute(chart,i);
  assert.ok(Number.isFinite(u.length())&&Math.abs(u.z)<8);
  lip++;
 }
 assert.ok(lip>=18);
}

function separated(a:ReturnType<typeof triangles>,b:ReturnType<typeof triangles>){
 const ray=new T.Ray(),v=new V();
 const hits=(p:T.Vector3[],q:T.Vector3[])=>{
  for(let i=0;i<3;i++){
   ray.origin.copy(p[i]);ray.direction.subVectors(p[(i+1)%3],p[i]);
   const length=ray.direction.length();
   ray.direction.normalize();
   if(ray.intersectTriangle(q[0],q[1],q[2],false,v)){
    const d=v.distanceTo(p[i]);
    if(d>1e-6&&d<length-1e-6)return true;
   }
  }
  return false;
 };
 let from=0;
 for(const [i,left] of a.entries()){
  while(from<b.length&&b[from].box.max.x<left.box.min.x)from++;
  for(let j=a===b?i+1:from;j<b.length;j++){
   const right=b[j];
   if(right.box.min.x>left.box.max.x)break;
   if(!left.box.intersectsBox(right.box))continue;
   if(a===b&&left.ids.some(k=>right.ids.includes(k)))continue;
   if(hits(left.points,right.points)||hits(right.points,left.points)){
    assert.fail("crossed triangles "+left.ids.join(",")+" / "+right.ids.join(","));
   }
  }
 }
}

function verifyWeb(g:T.BufferGeometry,n:number){
 const p=g.attributes.position,idx=g.index!.array;
 const a=new V(),b=new V(),c=new V(),axis=new V(),out=new V();
 const per=fanCount(n),count=p.count/per,half=webCount(n)/2;
 assert.ok(count===1||count===2);
 let alignment=1;
 for(let h=0;h<count;h++){
  let volume=0,samples=0;
  const base=per*h;
  for(let i=0;i<idx.length;i+=3){
   const u=idx[i],j=idx[i+1],k=idx[i+2];
   if(u<base||u>=base+per)continue;
   a.fromBufferAttribute(p,u);b.fromBufferAttribute(p,j);c.fromBufferAttribute(p,k);
   axis.crossVectors(b.sub(a),c.sub(a));
   assert.ok(axis.lengthSq()>1e-16);
   const lo=Math.min(u,j,k)-base,hi=Math.max(u,j,k)-base;
   assert.ok(lo>=0&&hi<per);
   if(hi>=2*half){
    // The cap at the tip of a bent fin ray can look correct on average
    // while one of the three shading normals points through the face.
    axis.normalize();
    for(const vertex of [u,j,k]){
     out.fromBufferAttribute(g.attributes.normal,vertex);
     assert.ok(out.dot(axis)>.001,"back-facing ray normal "+n+"/"+vertex);
    }
    continue;
   }
   volume+=axis.dot(a)/6;
   if(lo<half&&hi>=half){
    const normal=g.attributes.normal;
    out.fromBufferAttribute(normal,u).add(b.fromBufferAttribute(normal,j)).add(c.fromBufferAttribute(normal,k));
    assert.ok(out.normalize().dot(axis.normalize())>.24,"no inverted light at the folded membrane rim");
    continue;
   }
   out.set(0,0,0);
   for(const w of [u,j,k]){
    out.add(b.fromBufferAttribute(p,w)).sub(c.fromBufferAttribute(p,w+(hi<half?half:-half)));
   }
   alignment=Math.min(alignment,out.normalize().dot(axis.normalize()));
   samples++;
  }
  assert.ok(volume>0&&samples>100&&alignment>.7);
 }
 return count;
}

test("fitted cross sections preserve order and the original opercular seat",()=>{
 for(let x=-190;x<=190;x++)for(let y=-76;y<=83;y++){
  const h=stationHeight(x,y);
  const derivative=(stationHeight(x,y+.01)-stationHeight(x,y-.01))/.02;
  assert.ok(derivative>.5&&derivative<2.3);
  if(Math.hypot((x+124+.12*y)/23,(y+8)/32)<=1.038)assert.equal(h,y);
 }
});

test("mounted fins stay closed and the photo follows the outside of an actual local slit only",async t=>{
 t.mock.method(modelBuffers,"read",localBundle);
 const db=new Catalog(JSON.parse(readFileSync(dir+"index.json","utf8")) as IndexData);
 const tray=new Tray(),other=new Tray(),signal=new AbortController().signal;
 t.after(()=>{tray.dispose();other.dispose()});
 assert.ok(await tray.add(new SpecimenDeck("fish",db,false,3),true));
 const body=tray.current.body,id="fish-wall",surface=(k:string)=>body.surfaces.find(s=>s.id===k)!;
 const wall=surface(id),g=wall.geometry,p=g.attributes.position;
 const rest=surveyRest(g);
 assert.notEqual(rest,p);
 const trunk=triangles(g,2*133*51),gut=triangles(surface("fish-intestine").geometry);
 const ribs=triangles(surface("fish-ribs").geometry);
 separated(trunk,gut);separated(trunk,ribs);separated(gut,gut);separated(ribs,ribs);
 separated(gut,triangles(surface("fish-duct").geometry));
 outlet(surface("fish-body").geometry,surface("fish-intestine").geometry);
 const untouched=structuredClone(describe(tray.state,"profile"));
 assert.equal(untouched.sources[0].carp,3);
 const visibility=checkVisibility(body.surfaces,true);
 const side=new T.DataTexture(),close=new T.DataTexture();
 t.after(()=>{visibility.dispose();side.dispose();close.dispose()});
 const tex=mountCarpMap(body.surfaces,await plate("flank"),undefined,false,{visibility,side,near:close});
 assert.deepEqual(g.attributes.carpSeed.array,g.attributes.normal.array);
 assert.notEqual(g.attributes.carpSeed.array,g.attributes.normal.array);
 assert.ok(!surface("fish-ribs").geometry.hasAttribute("carpSeed"));
 const shafts=triangles(surface("fish-barbels").geometry);
 separated(shafts,shafts);separated(shafts,triangles(surface("fish-mouth").geometry));
 t.after(()=>tex.dispose());
 let membranes=0;
 for(const [i,key] of fins.entries()){
  const face=surface(key);
  assert.ok(face.geometry.hasAttribute("carpChart"));
  membranes+=verifyWeb(face.geometry,spans[i]);
 }
 assert.equal(membranes,7);
 const hull=surface("fish-body").geometry;
 const whiskers=surface("fish-barbels").geometry.attributes.carpChart;
 assert.equal(whiskers.count,746);
 for(const base of [0,373]){
  for(const [origin,last] of [[base,base+172],[base+173,base+372]]){
   assert.equal(whiskers.getZ(origin),0);
   assert.ok(whiskers.getZ(last)>.9);
   assert.ok(whiskers.getX(last)>whiskers.getX(origin));
  }
 }
 // Only the photographed shoulder landmarks are mirrored. Subsequent
 // stations sit on the independent rows of scales on either side.
 // The central duct and the inside of an opened wall stay unpainted.
 const canal=surface("fish-lateral").geometry;
 const near=surveyRest(canal),opposite=surveyRest(hull);
 const uv=canal.attributes.carpChart;
 const double=new T.MeshBasicMaterial({side:T.DoubleSide});
 t.after(()=>double.dispose());
 const plates=[new T.Mesh(g,double),new T.Mesh(hull,double)];
 // Both edges of the movable plate tuck just inside the trunk. Neither
 // an open fissure nor a bent return normal should be present at rest.
 for(const start of [0,50])for(let col=15;col<126;col++){
  const j=start+col*51,v=new V().fromBufferAttribute(p,j);
  const cast=new T.Raycaster(new V(v.x,v.y,60),new V(0,0,-1));
  const hit=cast.intersectObject(plates[1]).find(h=>h.face!.a<20630);
  assert.ok(hit?.normal);
  assert.ok(v.z<hit.point.z&&hit.point.z-v.z<.15);
  assert.ok(hit.normal.normalize().dot(new V().fromBufferAttribute(g.attributes.normal,j))>.95);
 }
 assert.equal(uv.getZ(498),0);
 for(let j=0;j<32;j++){
  const a=499+42*j+41,b=35840+a;
  assert.equal(uv.getW(a),7);
  assert.equal(hull.attributes.carpChart.getW(b),7);
  if(j<9){
   assert.ok(Math.abs(near.getX(a)-opposite.getX(b))<.01);
   assert.ok(Math.abs(near.getY(a)-opposite.getY(b))<.01);
  }
  for(const [side,position,index,mesh] of [
   [1,canal.attributes.position,a,plates[0]],[-1,hull.attributes.position,b,plates[1]]
  ] as const){
   const tip=new V().fromBufferAttribute(position,index);
   assert.ok(Math.abs(tip.y-carpCourse(tip.x))<1.86,"superficial band follows the lateral pores");
   const ray=new T.Raycaster(new V(tip.x,tip.y,65*side),new V(0,0,-side));
   const seat=ray.intersectObject(mesh,false).find(h=>side===1||h.face!.a<35840);
   assert.ok(seat);
   const offset=side*(tip.z-seat.point.z);
   assert.ok(offset>0&&offset<.03,"pore "+j+" should protrude just above the scale on side "+side);
  }
  assert.ok(near.getZ(a)>0&&opposite.getZ(b)<0);
  if(j)assert.ok(near.getX(a)>near.getX(a-42));
 }
 const polar=hull.attributes.carpBelt;
 const crest=1+38*108;
 assert.equal(polar.getZ(crest),1);
 assert.ok(polar.getY(crest+1)>polar.getY(crest));
 assert.equal(polar.getY(crest+1),polar.getY(crest+107));
 assert.ok(polar.getX(crest)<.22);
 assert.ok(polar.getZ(1+17*108+4)>.99);
 assert.ok(!surface("fish-ribs").geometry.hasAttribute("carpChart"));
 assert.equal(g.attributes.carpBelt.count,p.count);
 assert.equal(g.attributes.carpChart.count,p.count);
 for(let i=0;i<p.count;i++){
  if(g.attributes.flankTissue.getX(i)>0){
   assert.equal(g.attributes.carpBelt.getZ(i),0);
   assert.equal(g.attributes.carpChart.getZ(i),0);
  }
 }
 const far=new T.Plane(new V(0,0,1),-1000);
 assert.equal(clusterCap(id,g,far),null);
 const prior=p.getX(5);
 p.setX(5,prior+1);
 assert.equal(clusterCap(id,g,far),undefined);
 p.setX(5,prior);
 const hit=(x:number)=>new T.Raycaster(new V(x,31,500),new V(0,0,-1))
  .intersectObject(new T.Mesh(g,wall.material))[0].point;
 const sample=[-67,-56,-45,-34,-23].map(hit);
 const notch=incision(sample,new V(-45,31,500),n=>extent(g,n).min,28,24)!;
 assert.ok(notch);
 assert.equal(await tray.incise(notch.cell,true,undefined,signal,id),"ok");
 const open=tray.current.body;
 const cut=open.surfaces.filter(s=>s.id===id&&s.face);
 assert.ok(cut.length>=3&&cut.every(s=>!s.geometry.hasAttribute("carpChart")&&!s.geometry.hasAttribute("carpBelt")&&!s.geometry.hasAttribute("carpSeed")));
 const outside=open.surfaces.find(s=>s.id===id&&!s.face)!.geometry;
 assert.ok(outside.attributes.position.count>p.count);
 for(const name of ["carpChart","carpBelt","carpSeed"]){
  const attr=outside.attributes[name];
  assert.equal(attr.count,outside.attributes.position.count);
  assert.ok(attr.array.every(Number.isFinite));
 }
 const original=describe(tray.state,"registered slit");
 const file=await unpackBench(new Blob([packBench(original)]));
 assert.deepEqual(file,JSON.parse(JSON.stringify(original)));
 assert.ok(validFile(file));
 assert.equal(file.sources[0].carp,3);
 let raw:string|null=null;
 const access=()=>({getItem:()=>raw,setItem:(_key:string,value:string)=>{raw=value},removeItem:()=>{raw=null}});
 writeTab({raw},file,access);
 const restored=readTab(access);
 assert.deepEqual(restored?.file,file);
 await rebuild(other,db,restored!.file!,"cpu",signal,()=>{});
 assert.ok(other.current.body.deck.photoFit);
 assert.deepEqual(other.current.body.surfaces.find(s=>s.id===id&&!s.face)!.geometry.attributes.position.array,outside.attributes.position.array);
 const invalid=structuredClone(file);
 Reflect.set(invalid.sources[0],"carp",4);
 assert.ok(!validFile(invalid));
 // Restoring a v2 bench must not move the cover, fit a new gut or
 // substitute the new muscle, even when the lab now defaults to v3.
 untouched.sources[0].carp=2;
 await rebuild(other,db,await unpackBench(new Blob([packBench(untouched)])),"cpu",signal,()=>{});
 assert.equal(describe(other.state,"second fit").sources[0].carp,2);
 const second=createHash("sha256");
 for(const piece of other.current.body.surfaces){
  second.update(piece.id!);
  second.update(Buffer.from(Int32Array.from(piece.geometry.attributes.position.array,v=>Math.round(v*256)).buffer));
 }
 assert.equal(second.digest("hex"),"2edba6082a4c35573993026d7ba3913feda70b013e582084273e40ce9ad7d972");
 assert.equal(other.current.body.member("fish-muscle"),undefined);
 assert.equal(other.current.body.member("fish-intestine"),undefined);
 // The first optical fit had shorter fin roots. Changing positions
 // would move annotations and replay cuts on a different surface.
 untouched.sources[0].carp=1;
 assert.ok(validFile(untouched));
 await rebuild(other,db,await unpackBench(new Blob([packBench(untouched)])),"cpu",signal,()=>{});
 assert.equal(describe(other.state,"first fit").sources[0].carp,1);
 const first=createHash("sha256");
 for(const piece of other.current.body.surfaces){
  first.update(piece.id!);
  const positions=Int32Array.from(piece.geometry.attributes.position.array,v=>Math.round(v*256));
  first.update(Buffer.from(positions.buffer));
 }
 assert.equal(first.digest("hex"),"62e4b2050e9ef3955211774f7dac69f780f7ef7eb0182f4ffd54368284ff7dd8");
 delete untouched.sources[0].carp;
 assert.ok(validFile(untouched));
 await rebuild(other,db,await unpackBench(new Blob([packBench(untouched)])),"cpu",signal,()=>{});
 assert.equal(other.current.body.deck.photoFit,false);
 assert.deepEqual(other.current.body.surfaces.find(s=>s.id===id)!.geometry.attributes.position.array,rest.array);
 assert.equal(describe(other.state,"old").sources[0].carp,undefined);
});

test("native texel pitches survive atlas packing and paper is never opaque",async()=>{
 for(const take of ["detail","broadside"] as const){
  const source=await plate(take);
  const original=hash(source.data);
  assert.throws(()=>fieldImage("heldOut" as FitTake,source));
  const field=fieldImage(take,source);
  const {data,width,height}=field;
  const close=take==="detail";
  assert.deepEqual([width,height],close?[4096,3584]:[1024,512]);
  assert.equal(data.length,4*width*height);
  assert.equal(hash(source.data),original);
  assert.equal(data[3],0);
  let opaque=0;
  const p=(x:number,y:number)=>4*(y*width+x);
  for(let y=close?224:0;y<(close?2688:height);y+=41){
   for(let x=0;x<(close?5120:width);x+=31){
    const a=(y*source.width+x)*4;
    const b=close?x<1056?p(y-224,2496+x):p(x-1024,y-224):a;
    if(close&&x>=1024&&x<1088){
     const pad=p(y-224,x+2496),main=p(x-1024,y-224);
     assert.deepEqual(data.subarray(pad,pad+4),data.subarray(main,main+4));
    }
    if(data[b+3]){
     for(let c=0;c<3;c++)assert.equal(data[b+c],source.data[a+c]);
     if(data[b+3]===255)opaque++;
    }
   }
  }
  assert.ok(opaque>(close?4800:90));
  assert.throws(()=>fieldImage(take,{...source,height:height+100}));
 }
});

function checkVisibility(surfaces:Parameters<typeof restVisibility>[0],spread:boolean){
 const texture=restVisibility(surfaces,spread);
 const {data,width,height}=texture.image;
 assert.deepEqual([width,height],spread?[1300,1162]:[1024,512]);
 assert.equal(texture.flipY,false);
 assert.equal(texture.generateMipmaps,false);
 assert.equal(data[2],0);
 const double=new T.MeshBasicMaterial({side:T.DoubleSide});
 const meshes=surfaces.flatMap(s=>{
  if(!s.id||!regionFor(s.id)||s.face)return [];
  const m=new T.Mesh(s.geometry,double);
  m.name=s.id;
  return [m];
 });
 try{
  for(const take of ["broadside","detail"] as const){
   if(take==="detail"&&!spread)break;
   const {point,basis,uv}=mountPlate(take);
   const w=take==="detail"?1300:1024,offset=take==="detail"?512:0;
   const f=settings[take][6];
   // Independently cast from the calibrated optical centre. The closest
   // face owns the texel, even when the skin lies under the same ray.
   const pixels=take==="broadside"?[[515,195],[869,284],[935,315],[642,330],[479,325],[799,275]]:
    [[260,357],[880,353],[721,365],[1020,435],[541,539],[973,348]];
   for(const [x,y] of pixels){
    const direction=new V(x+.5-w/2,w/4-y-.5,-f).applyMatrix3(basis.clone().transpose()).normalize();
    const hit=new T.Raycaster(point,direction).intersectObjects(meshes,false)[0];
    const i=4*((offset+y)*width+x),expected=hit&&regionFor(hit.object.name);
    assert.equal(data[i+2],expected??0,take+" / "+x+","+y);
    if(!hit)continue;
    const p=hit.point.clone().applyMatrix4(uv);
    assert.ok(Math.abs(p.x*w/p.z-x-.5)<1e-5);
    assert.ok(Math.abs(p.y*w*.5/p.z-y-.5)<1e-5);
    const d=(1-p.z)*f/settings[take][2];
    assert.ok(Math.abs((data[i]*256+data[i+1]-32768)*.01-d)<.0055);
   }
  }
 }finally{
  double.dispose();
 }
 return texture;
}

test("tucked fins and four barbels are closed, seated and not twisted through the lip",async t=>{
 t.mock.method(modelBuffers,"read",localBundle);
 const db=new Catalog(JSON.parse(readFileSync(dir+"index.json","utf8")) as IndexData);
 const tray=new Tray();
 t.after(()=>tray.dispose());
 assert.ok(await tray.add(new SpecimenDeck("fish",db,false,3,true),true));
 const {surfaces}=tray.current.body;
 const get=(id:string)=>surfaces.find(q=>q.id===id)!.geometry;
 separated(triangles(get("fish-intestine")),triangles(get("fish-duct")));
 outlet(get("fish-body"),get("fish-intestine"));
 const visibility=checkVisibility(surfaces,false);
 t.after(()=>visibility.dispose());
 for(const [i,key] of fins.entries()){
  const g=get(key);
  const count=verifyWeb(g,spans[i]);
  if(count!==2)continue;
  const pts=triangles(g),stride=fanCount(spans[i]),size=webCount(spans[i]);
  const membrane=pts.filter(f=>f.ids.every(k=>k%stride<size));
  separated(membrane,membrane);
 }
 const shafts=triangles(get("fish-barbels")),mouth=triangles(get("fish-mouth"));
 const lips=mouth.filter(f=>f.ids.every(k=>k>=2248));
 separated(shafts,shafts);separated(shafts,mouth);separated(lips,lips);
});
