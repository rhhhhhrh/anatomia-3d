import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import * as T from "three";
import {Catalog,type IndexData} from "../app/atlas/catalog";
import {modelBuffers} from "../app/atlas/bundles";
import {extent} from "../app/atlas/sectionPose";
import {Tray,Fragment} from "../app/atlas/porcine/Tray";
import {SpecimenDeck} from "../app/atlas/porcine/SpecimenDeck";
import {curvedPath,type CurvedPath} from "../app/atlas/porcine/curvedPath";
import {latestIncision,SlitStretch} from "../app/atlas/porcine/SlitStretch";
import {validFile,describe} from "../app/atlas/porcine/benchFiles";
import {packBench,unpackBench} from "../app/atlas/porcine/portableBench";
import {rebuild} from "../app/atlas/porcine/rebuildBench";

const V=T.Vector3,wall="fish-wall";
async function localBundle(url:string,pkg:{size:number},signal:AbortSignal){
 signal.throwIfAborted();
 const path=url.split("?")[0];
 assert.match(path,/^\/assets\/atlas\/study\/models\/[\w-]+\.glb$/);
 const bytes=readFileSync("public"+path);
 assert.equal(bytes.byteLength,pkg.size);
 return bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength) as ArrayBuffer;
}
const db=new Catalog(JSON.parse(readFileSync("public/assets/atlas/study/index.json","utf8")) as IndexData);
const direction=new V(0,0,-1);
function shooter(body:Fragment,id:string){
 const surfaces=body.surfaces.filter(s=>s.id===id);
 const objects=surfaces.map(s=>new T.Mesh(s.geometry,s.material));
 const ray=new T.Raycaster();
 return (p:T.Vector3,axis=direction)=>{
  ray.set(p.clone().addScaledVector(axis,-600),axis);
  const hit=ray.intersectObjects(objects,false)[0];
  return hit&&{p:hit.point,face:surfaces[objects.findIndex(object=>object===hit.object)].face};
 };
}
function arc(body:Fragment,spread=8,depth=4){
 const sample=shooter(body,wall);
 const points=Array.from({length:13},(_,i)=>{
  const a=-Math.PI/2+i*Math.PI/12;
  return sample(new V(-43+28*Math.sin(a),-8+29*Math.cos(a),0)).p;
 });
 const g=body.surfaces.find(s=>s.id===wall)!.geometry;
 const path=curvedPath(points,new V(-43,8,610),n=>extent(g,n).min,depth,spread);
 assert.ok(path);return path;
}

function signature(body:Fragment) {
 const hash=createHash("sha256");
 for(const {geometry:g,id} of body.surfaces)if(id===wall){
  for(const name of ["position","cutAperture","normal"]){
   const a=g.getAttribute(name);
   if(a)hash.update(Buffer.from(a.array.buffer,a.array.byteOffset,a.array.byteLength));
  }
 }
 return hash.digest("hex");
}
function sampleFloor(body:Fragment,path:CurvedPath){
 const shoot=shooter(body,wall),direction=path.normal.clone().negate();
 for(const {a,b} of path.segments){
  for(const t of [.03,.5,.97]){
   const p=a.clone().lerp(b,t),hit=shoot(p,direction);
   assert.ok(hit?.face,"uncut station on curve");
   assert.ok(Math.abs(p.distanceTo(hit.p)-path.depth)<.0001,"unexpected barrier across the incision");
  }
 }
}

test("a single mounted U incision preserves the chord and survives spreading, undo and portable replay",async t=>{
 t.mock.method(modelBuffers,"read",localBundle);
 const tray=new Tray(),other=new Tray(),signal=new AbortController().signal;
 t.after(()=>{tray.dispose();other.dispose()});
 assert.ok(await tray.add(new SpecimenDeck("fish",db),true));
 const original=tray.current.body;
 const path=arc(original);
 assert.ok(path.segments.length>=8);
 const hit=shooter(original,wall);
 const middle=hit(new V(-43,-8,0));
 const caption="中央体壁",uid=tray.mark(path.nodes[2],"切缘",wall);
 assert.equal(await tray.incise(path,true,undefined,signal,wall),"mark");
 tray.erase(uid);tray.mark(middle.p,caption,wall);
 const before=tray.state;
 const stop=new AbortController();
 await assert.rejects(tray.incise(path,true,(i)=>{if(i===2)stop.abort()},stop.signal,wall),{name:"AbortError"});
 assert.equal(tray.state,before);assert.equal(tray.cuts,0);
 assert.equal(await tray.incise(path,true,undefined,signal,wall),"ok");
 assert.equal(tray.cuts,1);assert.equal(tray.state.items.length,1);
 const body=tray.current.body;
 assert.equal(body.uid,original.uid);
 assert.equal(body.records.get(wall)!.holes.length,path.segments.length);
 assert.equal(body.records.get(wall)!.route.length,1);
 assert.deepEqual(body.parts,original.parts);
 const walls=body.surfaces.filter(s=>s.id===wall&&s.face);
 assert.ok(walls.length>=path.segments.length&&walls.every(s=>s.geometry.hasAttribute("cutAperture")));
 const edge=body.group.children.find(m=>m.name==="incision-edge");
 assert.ok(edge instanceof T.Mesh);
 const rest=edge.geometry,hash=signature(body);
 const check=shooter(body,wall)(middle.p);
 assert.ok(!check.face&&check.p.distanceTo(middle.p)<1e-5);
 sampleFloor(body,path);
 const f=latestIncision(body,wall);assert.ok(f);
 const stretch=new SlitStretch();
 assert.ok(stretch.begin(body,f,true));stretch.move(1);
 assert.notEqual(edge.geometry,rest);
 assert.ok(Array.from(edge.geometry.attributes.position.array).every(Number.isFinite));
 stretch.clear();assert.equal(edge.geometry,rest);assert.equal(signature(body),hash);
 tray.undo();assert.equal(tray.current.body,original);assert.equal(tray.cuts,0);
 tray.redo();assert.equal(tray.cuts,1);assert.equal(tray.current.body,body);
 const file=describe(tray.state,"鲤鱼");
 assert.ok(validFile(file));
 const record=file.sources.find(s=>s.parts?.includes(wall))!.root;
 assert.ok(typeof record==="object"&&record.positive===null&&record.curve);
 assert.equal(record.curve[4].length,path.nodes.length);
 const invalid=structuredClone(file);
 const branch=invalid.sources.find(s=>s.parts?.includes(wall))!.root;
 assert.ok(typeof branch==="object"&&branch.curve);
 branch.curve[2]*=-1;
 assert.equal(validFile(invalid),false);
 const packed=packBench(file);
 assert.ok(packed.length<4096);
 await rebuild(other,db,await unpackBench(new Blob([packed])),"cpu",signal,()=>{});
 assert.equal(other.cuts,1);
 assert.equal(other.state.marks[0].caption,caption);
 assert.equal(signature(other.current.body),hash);
 sampleFloor(other.current.body,path);
});

test("a multi-cell stroke cannot silently make the mounted experiment unsaveable",async t=>{
 t.mock.method(modelBuffers,"read",localBundle);
 const tray=new Tray();t.after(()=>tray.dispose());
 assert.ok(await tray.add(new SpecimenDeck("fish",db),true));
 const row=tray.current,body=row.body,path=arc(body);
 assert.equal(path.segments.length,12);
 const route=Array.from({length:25},()=>({planes:[],inside:false,curve:path}));
 const mock=(n:number)=>{
  const records=new Map([[wall,{constraints:[],holes:[],route:route.slice(0,n)}]]);
  const holder=Fragment.assemble(body.deck,body.uid,body.scale,body.surfaces,records);
  tray.state={...tray.state,items:[{...row,body:holder}]};
  return holder;
 };
 assert.equal(tray.fitsEdit(mock(24),wall,12),true);
 const last=mock(25),before=tray.state;
 assert.equal(tray.cuts,25);
 assert.ok(validFile(describe(before,"上限")));
 assert.equal(tray.fitsEdit(last,wall,1,1),false);
 assert.equal(await tray.incise(path,true,undefined,undefined,wall),"limit");
 assert.equal(tray.state,before);
 assert.ok(validFile(describe(tray.state,"仍可保存")));
});

test("duplicate input does nothing and a wider coincident sweep keeps a closed floor",async t=>{
 t.mock.method(modelBuffers,"read",localBundle);
 const tray=new Tray(),restored=new Tray();t.after(()=>{tray.dispose();restored.dispose()});
 assert.ok(await tray.add(new SpecimenDeck("fish",db),true));
 const body=tray.current.body,path=arc(body),wide=arc(body,11);
 assert.ok(wide.half>path.half&&wide.depth===path.depth);
 assert.equal(await tray.incise(path,true,undefined,undefined,wall),"ok");
 const before=tray.state;
 assert.equal(await tray.incise(path,true,undefined,undefined,wall),"miss");
 assert.equal(tray.state,before);
 assert.equal(await tray.incise(wide,true,undefined,undefined,wall),"ok");
 sampleFloor(tray.current.body,wide);
 const file=describe(tray.state,"加宽");
 await rebuild(restored,db,file,"cpu",new AbortController().signal,()=>{});
 assert.equal(restored.cuts,2);
 sampleFloor(restored.current.body,wide);
 assert.equal(signature(restored.current.body),signature(tray.current.body));
});
