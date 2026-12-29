import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import * as T from "three";
import {GLTFLoader} from "three/addons/loaders/GLTFLoader.js";
import type {IndexData} from "../app/atlas/catalog";
import {localSpecimen} from "../app/atlas/localSpecimen";
import {alignedCut,components,heartCavities,specimens,specimenFor} from "../app/atlas/dissection";
import {buffers,packMesh,unpackMesh} from "../app/atlas/meshPacket";
import {reflectedSurface} from "../app/atlas/opposingFace";
import {sectionTissue} from "../app/atlas/sectionTissue";
import {rimSupport} from "../app/atlas/specimenVolume";
import {cutSpecimen,sectionBuffers,type CutRequest,type SectionResult} from "../app/atlas/sectionJob";

test("steep cavity walls taper into the exact rim without bridging a hole",()=>{
  const stride=19,span=stride*stride;
  const clearance=new Float32Array(span).fill(Infinity);
  const at=(x:number,y:number)=>x+y*stride;
  for(let y=0;y<stride;y++)for(let x=0;x<5;x++)clearance[at(x,y)]=0;
  clearance[at(12,9)]=0;
  const input={stride,span,clearance,pitch:.3};
  const w=rimSupport(input);
  assert.equal(w[at(4,9)],0);
  assert.equal(w[at(12,9)],0);
  assert.ok(w[at(5,9)]>0&&w[at(5,9)]<.25);
  for(let x=5;x<8;x++)assert.ok(w[at(x,9)]<w[at(x+1,9)]);
  assert.equal(w[at(8,9)],1);
  assert.equal(w[at(5,9)],w[at(18,9)]);
  assert.equal(w[at(12,8)],w[at(13,9)]);
  assert.ok(w.every(v=>Number.isFinite(v)&&v>=0&&v<=1));
  assert.equal(clearance[at(5,9)],Infinity);
});

const root=new URL("../public/assets/atlas/study/",import.meta.url);
const {parts}=JSON.parse(readFileSync(new URL("index.json",root),"utf8")) as IndexData;
const part=(id:string)=>parts.find(p=>p.id===id)!;
const files=new Map<string,T.Group>();
async function source(id:string){
  const file=part(id).file;
  if(!files.has(file)){
    const data=readFileSync(new URL("models/"+file+".glb",root));
    const gltf=await new GLTFLoader().parseAsync(data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength) as ArrayBuffer,"");
    files.set(file,gltf.scene);
  }
  const input=files.get(file)!.getObjectByProperty("name",id) as T.Mesh;
  const g=localSpecimen(id,input.geometry);
  assert.ok(g);
  return g;
}

async function request(id:string){
  const s=specimenFor(id)!;
  const {normal,fraction}=alignedCut(s.axis,s.at);
  const n=new T.Vector3(...normal),p=(await source(id)).attributes.position;
  const vertex=new T.Vector3();
  let min=Infinity,max=-Infinity;
  for(let i=0;i<p.count;i++){
    const x=vertex.fromBufferAttribute(p,i).dot(n);
    min=Math.min(min,x);max=Math.max(max,x);
  }
  const surfaces:CutRequest["surfaces"]={};
  for(const key of components(id))surfaces[key]=packMesh(await source(key));
  return {part:part(id),normal,constant:-T.MathUtils.lerp(min,max,fraction),surfaces,resolution:192};
}

// Use real transfer semantics on both boundaries, including sender detachment.
function transfer<T>(message:T,list:ArrayBuffer[]){
  assert.equal(new Set(list).size,list.length);
  const result=structuredClone(message,{transfer:list});
  assert.ok(list.every(b=>b.byteLength===0));
  return result;
}

function inspectTexture(result:SectionResult,plane:T.Plane){
  const cap=unpackMesh(result.cap),{position,normal,uv}=cap.attributes,t=cap.index!.array;
  const {width,height,pixels,label}=result.finish;
  assert.ok(t.length>0&&t.length%3===0);
  assert.equal(uv.itemSize,2);assert.equal(uv.count,position.count);
  assert.equal(normal.count,position.count);
  assert.equal(Math.max(width,height),192);
  assert.equal(pixels.length,width*height*4);
  assert.match(label,/示意/);
  const point=new T.Vector3();
  for(let i=0;i<uv.count;i++){
    assert.ok(uv.getX(i)>0&&uv.getX(i)<1&&uv.getY(i)>0&&uv.getY(i)<1);
    assert.ok(Math.abs(plane.distanceToPoint(point.fromBufferAttribute(position,i)))<.0002);
    assert.ok(plane.normal.dot(point.fromBufferAttribute(normal,i))<-.9999);
  }
  // The fourth channel is relief. Neither alpha nor the padded RGB margin
  // can establish that a single texel lies inside an actual triangle.
  const samples=new Set<number>(),rgb=new Set<number>(),relief=new Set<number>();
  for(let i=0;i<t.length;i+=3){
    const a=t[i],b=t[i+1],c=t[i+2];
    const ax=uv.getX(a)*width,ay=uv.getY(a)*height,bx=uv.getX(b)*width,by=uv.getY(b)*height;
    const cx=uv.getX(c)*width,cy=uv.getY(c)*height;
    const det=(bx-ax)*(cy-ay)-(by-ay)*(cx-ax);
    if(!det)continue;
    for(let y=Math.floor(Math.min(ay,by,cy));y<Math.max(ay,by,cy);y++){
      for(let x=Math.floor(Math.min(ax,bx,cx));x<Math.max(ax,bx,cx);x++){
        const dx=x+.5-ax,dy=y+.5-ay;
        const u=(dx*(cy-ay)-dy*(cx-ax))/det,v=((bx-ax)*dy-(by-ay)*dx)/det;
        if(u<0||v<0||u+v>1)continue;
        const k=(y*width+x)*4;
        samples.add(k);rgb.add((pixels[k]<<16)|(pixels[k+1]<<8)|pixels[k+2]);relief.add(pixels[k+3]);
      }
    }
  }
  assert.ok(samples.size>16&&rgb.size>4&&relief.size>1,"visible colour and relief on the cap");
  return cap;
}

// Compare the physical mesh to a separate triangulation of the exact
// intersection. A height-coloured plane cannot pass the depth, undercut,
// or nonzero surface-area checks below.
function checkRelief(result:SectionResult,plane:T.Plane,cap:T.BufferGeometry,porous:boolean){
  assert.ok(result.relief,"the default cut must have a physical surface");
  const g=unpackMesh(result.relief),other=reflectedSurface(g,plane);
  const p=g.attributes.position,n=g.attributes.normal,uv=g.attributes.uv;
  assert.ok(p.count>100&&n.count===p.count&&uv.count===p.count);
  const a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3();
  let raised=0,deepest=0;
  for(let i=0;i<p.count;i++){
    const z=plane.distanceToPoint(a.fromBufferAttribute(p,i));
    const z2=plane.distanceToPoint(b.fromBufferAttribute(other.attributes.position,i));
    assert.ok(z>=-.0002&&Math.abs(z+z2)<.0002);
    assert.ok(a.addScaledVector(plane.normal,-2*z).distanceTo(b)<.0002);
    if(z>.0002)raised++;
    deepest=Math.max(deepest,z);
    assert.ok(uv.getX(i)>0&&uv.getX(i)<1&&uv.getY(i)>0&&uv.getY(i)<1);
    assert.ok(Math.abs(a.fromBufferAttribute(n,i).length()-1)<.001);
    assert.ok(a.reflect(plane.normal).distanceTo(b.fromBufferAttribute(other.attributes.normal,i))<.0001);
  }
  assert.ok(raised>p.count*.05&&deepest>.01);
  function area(mesh:T.BufferGeometry){
    const t=mesh.index!.array,pos=mesh.attributes.position;
    let total=0,signed=0,undercut=0;
    for(let i=0;i<t.length;i+=3){
      a.fromBufferAttribute(pos,t[i]);
      b.fromBufferAttribute(pos,t[i+1]).sub(a);
      c.fromBufferAttribute(pos,t[i+2]).sub(a);
      b.cross(c);
      const d=b.dot(plane.normal);
      if(mesh===g)assert.ok(b.lengthSq()>=1e-24,"zero-area face at display precision");
      signed+=d;total+=b.length();
      if(d>1e-8)undercut++;
    }
    return {signed,total,undercut};
  }
  const exact=area(cap),display=area(g),opposite=area(other);
  assert.ok(Math.abs(display.signed/exact.signed-1)<.00008);
  assert.ok(Math.abs(opposite.signed/exact.signed+1)<.00008);
  assert.ok(display.total>exact.total*1.0001);
  if(porous)assert.ok(display.total>exact.total*1.1&&display.undercut>100,"expected real overhanging struts");
  return g;
}

async function checkCavities(cap:T.BufferGeometry,plane:T.Plane){
  const patch=new T.Mesh(cap,new T.MeshBasicMaterial({side:T.DoubleSide}));
  for(const id of heartCavities){
    const chamber=new T.Mesh(await source(id),patch.material);
    const sample=plane.projectPoint(new T.Vector3(...part(id).center),new T.Vector3());
    const ray=new T.Raycaster(sample,new T.Vector3(.325,.413,.973).normalize());
    const winding=ray.intersectObject(chamber).reduce((sum,h)=>sum+Math.sign(h.face!.normal.dot(ray.ray.direction)),0);
    assert.notEqual(winding,0,id+" must be sampled inside its source shell");
    ray.set(sample.addScaledVector(plane.normal,-1),plane.normal);
    assert.equal(ray.intersectObject(patch).length,0,id+" must stay open");
  }
}

for(const spec of specimens)test("atlas worker round trip at default section of "+spec.id,async()=>{
  const input=await request(spec.id),ids=components(spec.id);
  const originals=await Promise.all(ids.map(source));
  const arrays=originals.flatMap(g=>[g.index!.array,...Object.values(g.attributes).map(a=>a.array)]);
  const sizes=arrays.map(a=>a.byteLength);
  const worker=transfer(input,Object.values(input.surfaces).flatMap(buffers));
  const reply=cutSpecimen(worker);
  assert.ok(reply.result,reply.issue);
  const result=transfer(reply.result,sectionBuffers(reply.result));
  const sent=[reply.result.cap,...reply.result.relief?[reply.result.relief]:[],...[...reply.result.layers,...reply.result.vesselEdges??[]].flatMap(l=>[l.positive,l.negative])];
  assert.ok(sent.every(p=>p.index?.byteLength===0&&p.attributes.every(a=>!a.data.byteLength)));
  assert.equal(reply.result.finish.pixels.byteLength,0);
  assert.deepEqual(result.layers.map(l=>l.id),ids);
  assert.deepEqual(arrays.map(a=>a.byteLength),sizes,"loader buffers still attached");
  const plane=new T.Plane(new T.Vector3(...input.normal),input.constant);
  for(const layer of [...result.layers,...result.vesselEdges??[]]){
    for(const [sign,packet] of [[1,layer.positive],[-1,layer.negative]] as const){
      const half=unpackMesh(packet),{position,normal,color}=half.attributes;
      if(layer.id===spec.id||heartCavities.includes(layer.id))assert.ok(half.index!.count>0,layer.id);
      assert.equal(normal.count,position.count);assert.equal(color.count,position.count);
      assert.equal(half.index!.count%3,0);
      assert.ok(half.index!.array.every(i=>i<position.count));
      const p=new T.Vector3();
      for(let i=0;i<position.count;i++){
        assert.ok(plane.distanceToPoint(p.fromBufferAttribute(position,i))*sign>=-.0002,layer.id);
      }
    }
  }
  const cap=inspectTexture(result,plane);
  const system=part(spec.id).system;
  const relief=checkRelief(result,plane,cap,system==="bone"||system==="lung");
  if(spec.id==="heart"){
    assert.equal(result.mouths?.length,6);
    for(const target of result.mouths!){
      assert.ok(target.radius>0&&Number.isFinite(target.radius));
      assert.ok(Math.abs(plane.distanceToPoint(new T.Vector3(...target.center)))<.0002);
      const edges=result.vesselEdges?.find(v=>v.id===target.id);
      assert.ok(edges?.positive.index?.length&&edges.negative.index?.length);
    }
    await checkCavities(cap,plane);
    await checkCavities(relief,plane);
    const raw=sectionTissue(cap,part("heart"),192)!;
    assert.deepEqual(raw.uv,cap.attributes.uv.array);
    const touched=raw.pixels.reduce((count,c,i)=>count+Number(c!==result.finish.pixels[i]),0);
    assert.ok(touched>0&&touched<raw.pixels.length*.05,"localised vessel pigment on the delivered section");
  }
});

test("invalid planes and missing chamber or vessel data never produce a solid substitute",async()=>{
  assert.equal(specimens.length,14);
  assert.equal(new Set(specimens.map(p=>p.id)).size,specimens.length);
  assert.equal(specimenFor("unknown"),undefined);
  const heart=await request("heart");
  assert.deepEqual(cutSpecimen({...heart,normal:[0,0,0]}),{issue:"boundary"});
  assert.deepEqual(cutSpecimen({...heart,constant:NaN}),{issue:"boundary"});
  assert.deepEqual(cutSpecimen({...heart,constant:1e6}),{issue:"boundary"});
  for(const key of ["ventricle-r","coronary-l"]){
    const surfaces={...heart.surfaces};
    delete surfaces[key];
    assert.deepEqual(cutSpecimen({...heart,surfaces}),{issue:"resource"});
  }
  const open=packMesh(new T.PlaneGeometry(5,5).translate(...heart.part.center));
  const surfaces={...heart.surfaces,"ventricle-l":open};
  assert.deepEqual(cutSpecimen({...heart,surfaces}),{issue:"boundary"});
});

test("interleaved normalized channels transfer independently of their shared input",()=>{
  const raw=new T.InterleavedBuffer(new Uint8Array([3,5,7,9,11,13,15,17]),4);
  const g=new T.BufferGeometry();
  g.setAttribute("color",new T.InterleavedBufferAttribute(raw,3,0,true));
  g.setAttribute("scalar",new T.InterleavedBufferAttribute(raw,1,3,false));
  const packet=packMesh(g),copy=unpackMesh(transfer(packet,buffers(packet)));
  assert.deepEqual([...copy.attributes.color.array],[3,5,7,11,13,15]);
  assert.equal(copy.attributes.color.normalized,true);
  assert.deepEqual([...copy.attributes.scalar.array],[9,17]);
  assert.equal(raw.array.byteLength,8);
});
