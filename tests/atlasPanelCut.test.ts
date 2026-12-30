import assert from "node:assert/strict";
import test from "node:test";
import {readFileSync} from "node:fs";
import * as T from "three";
import {Catalog,type IndexData} from "../app/atlas/catalog";
import {modelBuffers} from "../app/atlas/bundles";
import {SpecimenDeck} from "../app/atlas/porcine/SpecimenDeck";
import {nativeFaces} from "../app/atlas/porcine/nativeSection";
import {panelCap} from "../app/atlas/porcine/panelFinish";

test("the mounted panel uses actual loft thickness on both sides of an arbitrary cut",async()=>{
 const db=new Catalog(JSON.parse(readFileSync("public/assets/atlas/study/index.json","utf8")) as IndexData);
 const deck=new SpecimenDeck("frog",db),saved=modelBuffers.read;
 const material=new T.MeshStandardMaterial({side:T.DoubleSide,vertexColors:true});
 const dispose:T.BufferGeometry[]=[];
 modelBuffers.read=async url=>{
   const file=url.split("?")[0];
   assert.match(file,/^\/assets\/atlas\/study\/models\/frog-[\w-]+\.glb$/);
   return new Uint8Array(readFileSync("public"+file)).buffer;
 };
 try{
   const {surfaces}=await deck.load(true);
   const shell=surfaces.find(s=>s.id==="frog-wall"&&s.primary)!;
   const g=shell.geometry,original=g.clone();dispose.push(original);
   const plane=new T.Plane(new T.Vector3(1,.04,-.115).normalize(),.192);
   const pair=nativeFaces(shell,plane,material)!;
   const a=pair.positive[0].geometry,b=pair.negative[0].geometry;
   dispose.push(a,b);
   assert.deepEqual(a.attributes.position.array,b.attributes.position.array);
   assert.deepEqual(a.attributes.color.array,b.attributes.color.array);
   assert.equal(a.attributes.position.count,a.attributes.color.count);
   assert.ok(a.attributes.color.array.every(v=>v>0&&v<=1));
   const mesh=new T.Mesh(g,material);
   const xs:number[]=[];
   for(const y of [-18.7,-9.6,2.5,8.1]){
     const ray=new T.Raycaster(new T.Vector3(.41,y,120),new T.Vector3(0,0,-1));
     const hit=ray.intersectObject(mesh);assert.ok(hit.length>=2);
     const hi=hit[0].point,lo=hit[hit.length-1].point;
     assert.ok(hi.z-lo.z>.6);
     for(const f of [0,.5,1])xs.push(...hi.clone().lerp(lo,f).toArray());
   }
   const probe=new T.BufferGeometry();dispose.push(probe);
   probe.setAttribute("position",new T.Float32BufferAttribute(xs,3));
   probe.setAttribute("color",new T.BufferAttribute(new Float32Array(xs.length),3));
   panelCap(g,probe);
   const c=probe.attributes.color;
   for(let i=0;i<c.count;i+=3){
     assert.ok(c.getY(i)>.15&&c.getY(i+2)<.13);
     assert.ok(c.getY(i)-c.getY(i+2)>.095);
   }
   const first=c.array.slice();
   panelCap(g,probe);
   assert.deepEqual(first,c.array);
   for(const k of ["position","normal","color","atlasWild"]){
     assert.deepEqual(g.attributes[k].array,original.attributes[k].array);
   }
   assert.deepEqual(g.index?.array,original.index?.array);
 }finally{
   modelBuffers.read=saved;
   for(const g of dispose)g.dispose();
   material.dispose();deck.dispose();
 }
});
