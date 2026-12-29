import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import * as T from "three";
import {GLTFLoader} from "three/examples/jsm/loaders/GLTFLoader.js";
import type {IndexData} from "../app/atlas/catalog";
import {prepareWildSurface,wildProfile} from "../app/atlas/wildSurface";

const root=new URL("../public/assets/atlas/study/",import.meta.url);
const {parts}=JSON.parse(readFileSync(new URL("index.json",root),"utf8")) as IndexData;
const part=(id:string)=>parts.find(p=>p.id===id)!;
async function assets(species:string){
 const data=readFileSync(new URL("models/"+species+".glb",root));
 const {scene}=await new GLTFLoader().parseAsync(new Uint8Array(data).buffer,"");
 const result=new Map<string,T.BufferGeometry>();
 for(const child of scene.children){
  const {geometry:g,userData} = child as T.Mesh;
  const id=userData.partId,role=wildProfile(part(id));
  if(!role){
   prepareWildSurface(g,role);
   assert.equal(g.hasAttribute("atlasWild"),false,id);
   continue;
  }
  const before=g.clone();
  prepareWildSurface(g,role);
  const frame=g.getAttribute("atlasWild");
  assert.equal(frame.count,g.getAttribute("position").count,id);
  assert.equal(frame.itemSize,4);
  assert.ok(frame.array.every(Number.isFinite),id);
  prepareWildSurface(g,role);
  assert.equal(g.getAttribute("atlasWild"),frame,id);
  for(const name of ["position","normal","color"]){
   assert.deepEqual(g.getAttribute(name).array,before.getAttribute(name).array,id);
  }
  assert.deepEqual(g.getIndex()!.array,before.getIndex()!.array,id);
  result.set(id,g);
 }
 return result;
}

test("only the illustrated exterior parts opt into the wild surface shader",()=>{
 for(const p of parts){
  if(wildProfile(p))assert.ok(["bird","fish","frog","locust"].includes(p.species),p.id);
 }
 for(const id of ["bird-eye","bird-lungs","bird-toes","bird-humerus","fish-eye","fish-filaments","fish-spine",
  "frog-eye","frog-tympanum","frog-mouth","frog-nares","locust-eyes","locust-ocelli","locust-wall",
  "locust-tympanum","locust-tracheae","locust-spiracles","fish-muscle","bird-breast","frog-liver","locust-muscle"]){
  assert.equal(wildProfile(part(id)),0,id);
 }
 assert.equal(wildProfile({...part("fish-body"),source:"bp3d"}),0);
 assert.equal(wildProfile({...part("bird-wing"),species:"human"}),0);
});

test("pigeon vane frames follow the curved feather from root to tip on both wings",async()=>{
 const bird=await assets("bird");
 const vanes:Record<string,number>={neck:54,bib:54,body:104,wing:114,tail:12,primaries:10,secondaries:11,coverts:69,alula:4};
 for(const [key,expected] of Object.entries(vanes)){
  const g=bird.get("bird-"+key)!;
  const c=g.getAttribute("atlasWild"),p=g.getAttribute("position");
  let found=0,left=0,right=0,shafts=0;
  for(let i=0;i<c.count;i++){
   if(c.getW(i)===-1&&c.getY(i)===0&&(i===0||c.getY(i-1)!==0))shafts++;
   if(c.getW(i)!==1)continue;
   const start=i;
   let min=0,max=0;
   while(c.getW(i)!==2){
    assert.ok(++i<c.count,key);
    assert.ok(c.getW(i)>=c.getW(i-1)&&c.getY(i)>=c.getY(i-1),key);
    min=Math.min(min,c.getX(i));
    max=Math.max(max,c.getX(i));
   }
   const from=new T.Vector3().fromBufferAttribute(p,start);
   const to=new T.Vector3().fromBufferAttribute(p,i);
   const arc=c.getY(i)-c.getY(start);
   assert.ok(min<-.8&&max>.8,key);
   assert.ok(arc>=from.distanceTo(to)-.001&&arc<from.distanceTo(to)*1.6,key);
   if(key==="neck"||key==="bib")assert.ok(to.y<from.y);
   if(key==="wing"||key==="tail")assert.ok(to.x>from.x);
   if(from.z>0)left++;
   if(from.z<0)right++;
   found++;
  }
  assert.equal(found,expected,key);
  if(["neck","bib","body","wing"].includes(key))assert.equal(left,right,key);
  assert.equal(shafts,["primaries","secondaries","alula"].includes(key)?expected:0,key);
 }
});

test("the vane coordinates survive a rigid change of axes and reordered triangles",async()=>{
 const bird=await assets("bird");
 for(const id of ["bird-neck","bird-wing","bird-coverts"]){
  const source=bird.get(id)!,changed=source.clone();
  changed.deleteAttribute("atlasWild");
  changed.rotateX(.62).rotateZ(1.35).translate(14,-8,25);
  const ix=changed.getIndex()!.array;
  for(let i=0,j=ix.length-3;i<j;i+=3,j-=3){
   for(let k=0;k<3;k++)[ix[i+k],ix[j+k]]=[ix[j+k],ix[i+k]];
  }
  prepareWildSurface(changed,wildProfile(part(id)));
  const before=source.getAttribute("atlasWild"),after=changed.getAttribute("atlasWild");
  let error=0;
  for(let i=0;i<before.array.length;i++)error=Math.max(error,Math.abs(before.array[i]-after.array[i]));
  assert.ok(error<.001,id+" local frame error "+error);
 }
});

test("carp scale markings face the tail and stop at the plate boundaries",async()=>{
 const fish=await assets("fish");
 for(const id of ["fish-body","fish-wall","fish-operculum","fish-lateral"]){
  const g=fish.get(id)!;
  const c=g.getAttribute("atlasWild"),p=g.getAttribute("position");
  let plates=0,covers=0;
  for(let i=0;i<c.count;i++){
   if(c.getW(i)===-1&&c.getX(i)===-1)covers++;
   if(c.getW(i)<=0)continue;
   const start=i;
   assert.equal(c.getX(start),-1);
   while(c.getX(i)!==1){
    assert.ok(++i<c.count);
    assert.equal(c.getW(i),c.getW(start));
    assert.ok(Math.abs(p.getX(i)-p.getX(start)-4.6*(1+c.getX(i)))<.00004);
    assert.ok((p.getY(i)-p.getY(start))*c.getY(i)>=-.00001);
   }
   plates++;
  }
  assert.equal(plates,id==="fish-body"||id==="fish-wall"?408:0,id);
  assert.equal(covers,id==="fish-body"||id==="fish-operculum"?1:0,id);
 }
 for(const [key,intervals] of Object.entries({tail:20,dorsal:19,anal:8,pectoral:15,pelvic:9})){
  const g=fish.get("fish-"+key)!;
  const c=g.getAttribute("atlasWild"),p=g.getAttribute("position");
  const side=(5*intervals+1)*11;
  let membranes=0,rays=0;
  for(let i=0;i<c.count;i++){
   if(c.getW(i)===-1&&c.getY(i)===0&&c.getY(i-1)!==0)rays++;
   if(c.getW(i)!==1)continue;
   for(let j=0;j<=intervals;j++){
    const root=i+j*55,tip=root+10;
    assert.equal(c.getX(root),j);
    assert.equal(c.getY(root),0);
    assert.equal(c.getY(tip),1);
    assert.equal(c.getY(tip+side),1);
    assert.equal(c.getZ(tip),-c.getZ(tip+side));
    assert.equal(p.getX(tip),p.getX(tip+side));
    assert.equal(p.getY(tip),p.getY(tip+side));
    if(key==="tail")assert.ok(p.getX(tip)>p.getX(root));
    if(key==="dorsal")assert.ok(p.getY(tip)>p.getY(root));
    if(key==="pelvic")assert.ok(p.getY(tip)<p.getY(root));
   }
   membranes++;
   i+=side*2-1;
  }
  assert.equal(membranes,key==="pectoral"||key==="pelvic"?2:1,key);
  assert.equal(rays,membranes*(intervals+1),key);
 }
});

test("frog pigment stops at the recessed lining and at the inner face of the removable wall",async()=>{
 const frog=await assets("frog-study");
 for(const id of ["frog-skin","frog-wall"]){
  const g=frog.get(id)!,p=g.getAttribute("position"),n=g.getAttribute("normal");
  const c=g.getAttribute("atlasWild");
  assert.ok(c.normalized&&c.array instanceof Int16Array);
  let back=0,lining=0,front=0;
  for(let i=0;i<p.count;i++){
   assert.ok(Math.abs(c.getX(i)*256-p.getX(i))<.004);
   assert.ok(Math.abs(c.getY(i)*256-p.getY(i))<.004);
   const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
   if(Math.abs(x)>8||Math.abs(n.getZ(i))<.6)continue;
   if(Math.abs(y)<24){
    if(id==="frog-skin"&&n.getZ(i)<0){
     assert.ok(c.getZ(i)<-.8&&c.getW(i)===1&&z<0);
     back++;
    }else if(id==="frog-skin"||n.getZ(i)<0){
     assert.equal(c.getW(i),0);
     lining++;
    }else{
     assert.ok(c.getZ(i)>.8&&c.getW(i)===1&&z>0);
     front++;
    }
   }
   if(id==="frog-skin"&&y>45&&z>6){
    assert.ok(c.getZ(i)>.8&&c.getW(i)===1);
    front++;
   }
  }
  assert.ok(front>0&&lining>0&&((id==="frog-wall")||back>0),id);
 }
 for(const id of ["frog-forelimbs","frog-hindlimbs","frog-hands","frog-feet"]){
  const g=frog.get(id)!,c=g.getAttribute("atlasWild"),n=g.getAttribute("normal");
  for(let i=0;i<c.count;i++)assert.ok(Math.abs(c.getZ(i)-n.getZ(i))<.00002);
 }
 assert.ok(frog.has("frog-web"));
});

test("cuticle coordinates undo the rotation of the whole locust in the wing study",async()=>{
 const locust=await assets("locust");
 for(const [side,dorsal] of [["mesothorax","frontbase"],["metathorax","rearbase"],["prothorax","axis"]]){
  const a=locust.get("locust-"+side)!,b=locust.get("locust-"+dorsal)!;
  const body=a.getAttribute("atlasWild"),flight=b.getAttribute("atlasWild");
  const p=a.getAttribute("position");
  assert.ok(flight.normalized&&flight.array instanceof Int16Array);
  assert.ok(flight.count>=body.count);
  for(let i=0;i<body.count;i++){
   for(let j=0;j<3;j++){
    assert.ok(Math.abs(body.getComponent(i,j)*256-p.getComponent(i,j))<.004);
    assert.equal(body.getComponent(i,j),flight.getComponent(i,j));
   }
   assert.equal(body.getW(i),flight.getW(i));
  }
 }
 const axis=locust.get("locust-axis")!;
 const p=axis.getAttribute("position"),c=axis.getAttribute("atlasWild");
 let eyes=0;
 for(let i=0;i<p.count;i++){
  if(p.getY(i)>120&&Math.abs(p.getX(i))>18&&p.getZ(i)>38){
   assert.equal(c.getW(i),0);
   eyes++;
  }
 }
 assert.ok(eyes>0);
});

test("the root-to-edge frame spans both sides of each real membrane and excludes veins",async()=>{
 const locust=await assets("locust"),frog=await assets("frog-study");
 const collect=(mesh:T.BufferGeometry)=>{
  const c=mesh.getAttribute("atlasWild"),p=mesh.getAttribute("position");
  const sheets:number[][]=[];
  let veins=0;
  for(let i=0;i<c.count;i++){
   if(c.getW(i)===-1){veins++;continue;}
   const start=i;
   const grid:number[]=[];
   for(;;i++){
    assert.ok(i<c.count);
    assert.equal(c.getZ(i),1);
    assert.equal(c.getW(i),1);
    const u=c.getX(i),v=c.getY(i);
    grid.push(u,v);
    if(u===1&&v===1)break;
   }
   const length=i-start+1;
   for(let k=start;k<=i;k++){
    assert.equal(c.getX(k+length),c.getX(k));
    assert.equal(c.getY(k+length),c.getY(k));
    assert.equal(c.getZ(k+length),-1);
    assert.equal(c.getW(k+length),1);
   }
   const a=new T.Vector3().fromBufferAttribute(p,start),b=new T.Vector3().fromBufferAttribute(p,i);
   if(mesh===frog.get("frog-web"))assert.ok(b.y<a.y);
   else if(mesh===locust.get("locust-folded"))assert.ok(b.x>a.x+180);
   else assert.ok(Math.hypot(b.x,b.y-25)>Math.hypot(a.x,a.y-25)+140);
   sheets.push(grid);
   i+=length;
  }
  return {sheets,veins};
 };
 const folded=collect(locust.get("locust-folded")!),spread=collect(locust.get("locust-forewing")!);
 assert.equal(folded.sheets.length,2);
 assert.deepEqual(folded.sheets,spread.sheets);
 assert.ok(folded.veins>0&&spread.veins===0);
 assert.equal(collect(locust.get("locust-hindwing")!).sheets.length,2);
 assert.equal(collect(frog.get("frog-web")!).sheets.length,8);
 const vascular=locust.get("locust-veins")!;
 assert.equal(collect(vascular).veins,vascular.getAttribute("position").count);
});
