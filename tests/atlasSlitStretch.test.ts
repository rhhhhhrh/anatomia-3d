import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import * as T from "three";
import {modelBuffers} from "../app/atlas/bundles";
import {Catalog,type IndexData} from "../app/atlas/catalog";
import {extent} from "../app/atlas/sectionPose";
import {describe,validFile} from "../app/atlas/porcine/benchFiles";
import {incisionFrame} from "../app/atlas/porcine/cutEdge";
import {incision} from "../app/atlas/porcine/incision";
import {rebuild} from "../app/atlas/porcine/rebuildBench";
import {SlitField} from "../app/atlas/porcine/slitField";
import {stretchPatch} from "../app/atlas/porcine/slitPatch";
import {latestIncision,MarginGrip,SlitStretch} from "../app/atlas/porcine/SlitStretch";
import {SpecimenDeck} from "../app/atlas/porcine/SpecimenDeck";
import {Tray} from "../app/atlas/porcine/Tray";

const V=T.Vector3,signal=()=>new AbortController().signal;
const db=new Catalog(JSON.parse(readFileSync("public/assets/atlas/study/index.json","utf8")) as IndexData);
const chord=[new V(-22,0,0),new V(22,0,0)];
const eye=new V(0,0,500);
const slit=(depth=11,width=5)=>incision(chord,eye,()=>-27,depth,width)!;
const equal=(a:T.Vector3,b:T.Vector3)=>assert.ok(a.distanceTo(b)<1e-8,a.toArray()+" vs "+b.toArray());

test("finite opening is independent of stroke direction, and both ends and the underside stay fixed",()=>{
 const f=slit(),a=incisionFrame(f.cell)!,b=incisionFrame(incision([...chord].reverse(),eye,()=>-27,11,5)!.cell.slice().reverse())!;
 equal(a.center,b.center);equal(a.along,b.along);equal(a.across,b.across);
 assert.ok(Math.abs(a.depth-f.depth)<1e-6);
 assert.ok(Math.abs(a.reach-f.length/2)<1e-6);
 const field=new SlitField(a),reverse=new SlitField(b);
 for(const end of [...chord,new V(2.1,2.2,-5),new V(0,20,0),a.center]){
  equal(field.point(end,1),end);
 }
 for(const dir of [-1,1]){
  const p=new V(0,dir*f.half,0);
  equal(field.point(p,0),p);equal(field.point(p,1),reverse.point(p,1));
  assert.ok(field.point(p,1).y*dir>f.half*2);
 }
});

test("carp flank tension stays in rest coordinates through reversal, release and re-opening",()=>{
 const a=incisionFrame(slit().cell)!,b=incisionFrame(incision([...chord].reverse(),eye,()=>-27,11,5)!.cell)!;
 const one=new SlitField(a,undefined,true),two=new SlitField(b,undefined,true),plain=new SlitField(a);
 let varied=0;
 for(const side of [-1,1])for(let i=-10;i<=10;i++){
  const p=a.center.clone().addScaledVector(a.across,side*a.half).addScaledVector(a.along,a.reach*i/10).addScaledVector(a.up,a.depth);
  const open=one.point(p,1);
  equal(two.point(p,1),open);
  equal(one.point(p,0),p);equal(one.point(p,1),open);
  if(Math.abs(i)===10)equal(open,p);
  if(plain.point(p,1).distanceTo(open)>.02)varied++;
 }
 assert.ok(varied>12);
});

test("surface normals follow the full deformation and margins do not invert across the available slider range",()=>{
 const n=new V(.23,-.13,.97).normalize(),tangent=new V().crossVectors(n,new V(0,0,1)).normalize();
 for(const [depth,width] of [[2,3],[11,5],[39,20],[100,24]]){
  const frame=incisionFrame(slit(depth,width).cell)!;
  for(const field of [new SlitField(frame),new SlitField(frame,{side:-1,t:.49}),
    new SlitField(frame,undefined,true),new SlitField(frame,{side:1,t:-.41},true)]){
   for(const x of [-.7,-.31,-.024,.002,.057,.208,.38,.92])for(const t of [-.8,-.047,.46,.8])for(const z of [.07,.5,.75,1.04,1.89,2.46]){
    const p=frame.center.clone().addScaledVector(frame.up,z*frame.depth)
     .addScaledVector(frame.across,field.radius*x).addScaledVector(frame.along,t*frame.reach);
    assert.ok(field.sample(x,t,z,n));
    for(const alpha of [.35,1]){
     const normal=n.clone().addScaledVector(field.linear,alpha).addScaledVector(field.quadratic,alpha*alpha).normalize();
     const diff=(axis:T.Vector3)=>{
      const h=1e-6;
      return field.point(p.clone().addScaledVector(axis,h),alpha)
       .sub(field.point(p.clone().addScaledVector(axis,-h),alpha)).multiplyScalar(.5/h);
     };
     assert.ok(diff(frame.across).dot(diff(frame.along).cross(diff(frame.up)))>.08);
     assert.ok(Math.abs(diff(tangent).normalize().dot(normal))<1e-5);
    }
   }
  }
 }
});

test("a coarse indexed skin bends inside a triangle, moves its material coordinates and restores exactly",()=>{
 const g=new T.PlaneGeometry(60,30),m=new T.MeshStandardMaterial();
 m.userData.nativeGrain=true;
 const mesh=new T.Mesh(g,m),field=new SlitField(incisionFrame(slit().cell)!);
 const patch=stretchPatch(mesh,field,33000,false)!;
 assert.ok(patch?.added>10&&patch.added<=33000);
 patch.move(.9);
 const displayed=mesh.geometry.attributes;
 assert.notEqual(mesh.geometry,g);
 assert.equal(displayed.benchRest.count,displayed.position.count);
 const v=new V(),rest=new V(),normal=new V();
 let n=0;
 for(let i=0;i<displayed.position.count;i++){
  v.fromBufferAttribute(displayed.position,i);normal.fromBufferAttribute(displayed.normal,i);
  assert.ok(Math.abs(normal.length()-1)<1e-5);
  if(displayed.benchRest.getW(i)!==-1)continue;
  rest.fromBufferAttribute(displayed.benchRest,i);
  assert.ok(v.distanceTo(field.point(rest,.9))<.00001);
  if(rest.distanceTo(v)>.1)n++;
 }
 assert.ok(n>40);
 patch.move(0);assert.equal(mesh.geometry,g);
 patch.move(1);patch.free();assert.equal(mesh.geometry,g);assert.equal(g.attributes.benchRest,undefined);
 g.dispose();m.dispose();
});

test("a mounted slit, its real section walls and its rolled margin spread without creating history, even after reload",async t=>{
 t.mock.method(modelBuffers,"read",async(url:string,pkg:{size:number},abort:AbortSignal)=>{
  abort.throwIfAborted();
  const path=url.split("?")[0];
  assert.match(path,/^\/assets\/atlas\/study\/models\/[\w-]+\.glb$/);
  const bytes=readFileSync("public"+path);assert.equal(bytes.byteLength,pkg.size);
  return Uint8Array.from(bytes).buffer;
 });
 const tray=new Tray(),copy=new Tray(),pull=new SlitStretch(),pinch=new MarginGrip();
 t.after(()=>{pull.clear();pinch.clear();tray.dispose();copy.dispose()});
 assert.ok(await tray.add(new SpecimenDeck("fish",db),true));
 const id="fish-wall",base=tray.current.body;
 assert.equal(latestIncision(base,id),undefined);
 const face=base.surfaces.find(s=>s.id===id)!;
 const mesh=new T.Mesh(face.geometry,face.material);
 const points=[-67,-56,-45,-34,-23].map(x=>new T.Raycaster(new V(x,31,500),new V(0,0,-1)).intersectObject(mesh)[0].point);
 const cut=incision(points,new V(-45,31,500),n=>extent(face.geometry,n).min,11,5)!;
 assert.equal(await tray.incise(cut.cell,true,undefined,signal(),id),"ok");
 const {body}=tray.current,slit=latestIncision(body,id)!;
 assert.equal(slit.key,id);assert.equal(latestIncision(body)?.key,id);
 assert.equal(latestIncision(body,"fish-eye",true),undefined);
 const meshes=body.group.children.filter((p):p is T.Mesh=>p instanceof T.Mesh);
 const before=new Map(meshes.map(mesh=>[mesh,mesh.geometry]));
 const mark=cut.top.clone().addScaledVector(cut.side,cut.half*1.45);
 tray.mark(mark,"rim",id);
 const snapshot=describe(tray.state,"flank");
 assert.ok(pull.begin(body,slit,true));pull.move(1);
 assert.equal(tray.cuts,1);assert.equal(tray.state.items.length,1);
 assert.ok(pull.adjust(body,id,mark).distanceTo(mark)>cut.half);
 assert.equal(pull.adjust(body,"fish-ribs",mark),mark);
 assert.ok(meshes.some(p=>p.name==="incision-edge"&&p.geometry!==before.get(p)));
 assert.ok(meshes.some(p=>p.userData.surface.face&&p.geometry!==before.get(p)&&p.geometry.attributes.cutAperture));
 for(const m of meshes)if(![id,"fish-lateral"].includes(m.userData.surface.id))assert.equal(m.geometry,before.get(m));
 assert.deepEqual({...describe(tray.state,"flank"),date:snapshot.date},snapshot);
 pull.clear();
 assert.ok(!pinch.engage(body,"fish-ribs",mark,false,false));
 assert.ok(!pinch.engage(body,id,cut.top,true,false));
 assert.ok(pinch.engage(body,id,mark,true,false));
 pinch.pull(cut.side.clone().negate());assert.equal(pinch.amount,0);
 pinch.pull(cut.side.clone().multiplyScalar(5));assert.equal(pinch.amount,1);
 const other=cut.top.clone().addScaledVector(cut.side,-cut.half*1.45);
 assert.ok(pinch.adjust(body,id,mark).distanceTo(mark)>pinch.adjust(body,id,other).distanceTo(other)*1.8);
 pinch.release(20);pinch.relax(120);assert.ok(pinch.amount>0&&pinch.amount<1);
 pinch.relax(450);assert.ok(!pinch.active);
 for(const [m,g] of before)assert.equal(m.geometry,g);
 const file=JSON.parse(JSON.stringify(snapshot));assert.ok(validFile(file));
 await rebuild(copy,db,file,"cpu",signal(),()=>{});
 const restored=copy.current.body;
 assert.ok(pull.begin(restored,latestIncision(restored)!,true));pull.move(.7);pull.clear();
 assert.equal(copy.cuts,1);assert.equal(copy.state.items.length,1);
 tray.undo();tray.undo();assert.equal(tray.current.body,base);
 tray.redo();assert.equal(tray.current.body,body);
});
