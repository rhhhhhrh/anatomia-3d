import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import * as T from "three";
import {GLTFLoader} from "three/addons/loaders/GLTFLoader.js";
import {type IndexData} from "../app/atlas/catalog";
import {profile} from "../app/atlas/appearance";
import {animalFinish,animalLining} from "../app/atlas/porcine/animalFinish";

const base=new URL("../public/assets/atlas/study/",import.meta.url);
const db=JSON.parse(readFileSync(new URL("index.json",base),"utf8")) as IndexData;
const catalog=new Map(db.parts.map(p=>[p.id,p]));
const models=new Map<string,Promise<T.Group>>();
async function read(id:string){
 const part=catalog.get(id)!;
 if(!models.has(part.file)){
  const bytes=readFileSync(new URL("models/"+part.file+".glb",base));
  models.set(part.file,new GLTFLoader().parseAsync(new Uint8Array(bytes).buffer,"").then(x=>x.scene));
 }
 const model=await models.get(part.file)!;
 const mesh=model.children.find(m=>m.userData.partId===id) as T.Mesh;
 const look=profile(part);
 const m=new T.MeshStandardMaterial({vertexColors:true,color:look.pigment,roughness:look.roughness});
 m.userData.tissue=look.tissue;
 return {g:mesh.geometry.clone() as T.BufferGeometry,m};
}

test("ventral wall keeps exterior pigment through its crest without moving or welding the illustrated meshes",async()=>{
 const a=await read("frog-wall"),b=await read("frog-skin");
 const v=T.Vector3;
 const pairs:[T.BufferGeometry,T.MeshStandardMaterial][]=[[a.g,a.m],[b.g,b.m]];
 const wall=new T.Mesh(a.g,a.m),trunk=new T.Mesh(b.g,b.m);
 const shades:number[]=[];
 const data=pairs.map(([g,m])=>({normal:g.attributes.normal.array.slice(),position:g.attributes.position.array.slice(),id:g===a.g?"frog-wall":"frog-skin",g,m}));
 try{
  for(const {g,m,id} of data){m.side=T.DoubleSide;animalFinish(id,g,m);animalLining(id,g)}
  const {position,atlasWild}=a.g.attributes;
  const crest=Array.from({length:position.count},(_,i)=>i).filter(i=>atlasWild.getW(i)>.1&&atlasWild.getW(i)<.2);
  function at(mesh:T.Mesh,point:T.Vector3,ratio:number){
    const ray=new T.Raycaster(new v(point.x*ratio,(point.y+6)*ratio-6,60),new v(0,0,-1));
    const hit=ray.intersectObject(mesh,false)[0];
    assert.ok(hit?.face&&hit.barycoord);
    const {a,b,c}=hit.face,colour=mesh.geometry.attributes.color;
    const w=hit.barycoord;
    const q=new v().fromBufferAttribute(colour,a).multiplyScalar(w.x)
      .addScaledVector(new v().fromBufferAttribute(colour,b),w.y)
      .addScaledVector(new v().fromBufferAttribute(colour,c),w.z);
    return q.normalize();
  }
  // The terminal crest row belongs to the outside. Look just to each
  // side of it and compare chromaticity, independent of source occlusion.
  assert.ok(crest.length>30);
  for(let j=0;j<crest.length;j+=6){
    const point=new v().fromBufferAttribute(position,crest[j]);
    const skin=at(trunk,point,1.004),fold=at(wall,point,.99985);
    shades.push(fold.distanceTo(skin));
  }
  assert.ok(shades.length>=8);
  assert.ok(Math.max(...shades)<.05,"inner pigment leaked onto the outside rim");
  for(const {g,normal,position:p} of data){
    assert.deepEqual(g.attributes.position.array,p);
    assert.deepEqual(g.attributes.normal.array,normal);
  }
 }finally{for(const [g,m] of pairs){g.dispose();m.dispose()}}
});
