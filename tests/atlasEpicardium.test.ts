import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import * as T from "three";
import {GLTFLoader} from "three/examples/jsm/loaders/GLTFLoader.js";
import {sculptEpicardium} from "../app/atlas/epicardium";

test("an adjacent tube creates a shallow channel with two soft shoulders and no distant tint",()=>{
  const wall=new T.PlaneGeometry(24,20,48,40);
  const p=wall.getAttribute("position");
  const ao=new Uint8Array(p.count*4).fill(120);
  for(let i=0;i<p.count;i++)ao[4*i+3]=163;
  wall.setAttribute("color",new T.BufferAttribute(ao,4,true));
  const tube=new T.CylinderGeometry(1.1,1.1,20,16,12,true).translate(0,0,.72);
  const copy=wall.clone();
  sculptEpicardium(copy,[tube.toNonIndexed()]);
  const n=copy.getAttribute("normal"),c=copy.getAttribute("color");
  const mid=49*20+24;
  assert.ok(n.getX(mid-3)>.03&&n.getX(mid+3)<-.03);
  assert.ok(n.getX(mid-7)<-.01&&n.getX(mid+7)>.01);
  assert.ok(c.getY(mid-4)>c.getY(mid)&&c.getY(mid+4)>c.getY(mid));
  for(let i=0;i<p.count;i++){
    assert.ok(Math.abs(c.getW(i)-163/255)<1e-6);
    if(Math.abs(p.getX(i))<8)continue;
    for(const a of [c.getX(i),c.getY(i),c.getZ(i)])assert.ok(Math.abs(a-120/255)<1e-6);
    assert.equal(n.getZ(i),1);
  }
  const indexed=wall.clone();
  sculptEpicardium(indexed,[tube]);
  assert.deepEqual(indexed.getAttribute("normal").array,n.array);
  assert.deepEqual(indexed.getAttribute("color").array,c.array);
});

test("absent and distant surfaces are no-ops",()=>{
  const wall=new T.PlaneGeometry(10,10,10,10);
  const old=wall.getAttribute("normal");
  sculptEpicardium(wall,[]);
  sculptEpicardium(wall,[new T.BufferGeometry(),new T.SphereGeometry(3).translate(0,0,29)]);
  assert.equal(wall.getAttribute("normal"),old);
  assert.equal(wall.hasAttribute("color"),false);
});

const vessels=["coronary-r","coronary-l","coronary-sinus","marginal-vein"];
async function readMeshes(file:string){
  const url=new URL("../public/assets/atlas/study/models/"+file+".glb",import.meta.url);
  const {scene}=await new GLTFLoader().parseAsync(new Uint8Array(readFileSync(url)).buffer,"");
  const result=new Map<string,T.BufferGeometry>();
  for(const child of scene.children){
    const mesh=child as T.Mesh;
    result.set(mesh.userData.partId,mesh.geometry);
  }
  return result;
}

for(const overview of [false,true]){
  const level=overview?"overview":"detailed";
  test(level+" relief preserves wall registration, source vessels and normalized AO alpha",async()=>{
    const parts=await readMeshes(overview?"overview":"heart");
    const source=(overview?parts:await readMeshes("thorax")).get("heart")!;
    const wall=source.clone(),branches=vessels.map(id=>parts.get(id)!);
    const before=branches.map(g=>g.getAttribute("position").array.slice());
    sculptEpicardium(wall,branches);
    assert.deepEqual(wall.getAttribute("position").array,source.getAttribute("position").array);
    assert.deepEqual(wall.getIndex()!.array,source.getIndex()!.array);
    for(const [i,g] of branches.entries())assert.deepEqual(g.getAttribute("position").array,before[i]);
    const n=wall.getAttribute("normal"),c=wall.getAttribute("color");
    const old=source.getAttribute("normal"),ao=source.getAttribute("color");
    assert.equal(ao.normalized,true);
    assert.equal(c.itemSize,4);
    assert.ok(c.array instanceof Float32Array&&c.array.every(Number.isFinite));
    const a=new T.Vector3(),b=new T.Vector3();
    let warm=0,tilted=0;
    for(let i=0;i<n.count;i++){
      a.fromBufferAttribute(n,i);b.fromBufferAttribute(old,i);
      assert.ok(Math.abs(a.lengthSq()-1)<.001);
      assert.ok(a.dot(b)>.97);
      assert.ok(Math.abs(c.getW(i)-ao.getW(i))<1e-6);
      if(a.dot(b)<.999)tilted++;
      if(c.getY(i)>ao.getY(i)*2)warm++;
    }
    assert.ok(warm>0&&warm<n.count/4);
    assert.ok(tilted>0&&tilted<n.count/2);
  });
}
