import assert from "node:assert/strict";
import test from "node:test";
import type {Part} from "../app/atlas/catalog";
import {ratAliases,ratFacts,ratHints,ratLessons,ratRelated,ratSections,ratSources,ratSpecies} from "../app/atlas/rat";
import {animals} from "../work/atlas/animals.mjs";
import {glb,project,depthMap} from "../work/atlas/mesh.mjs";
import {rat,ratCredit,ratPosterGroups} from "../work/atlas/rat.mjs";

// animals() and rat() add the AO and descriptor fields in-place in JS.
type Region=ReturnType<typeof rat>[number] & Omit<Part,"triangles"> & {lo:number[];hi:number[]};
const scan=animals().find(p=>p.id==="rat-skeleton")!;
assert.ok(scan.p instanceof Float32Array&&scan.n instanceof Float32Array&&scan.t instanceof Uint32Array);
assert.ok("ao" in scan&&scan.ao instanceof Uint8Array);
const original={p:scan.p.slice(),n:scan.n.slice(),t:scan.t.slice(),ao:scan.ao.slice()};
const meshes=rat(scan) as Region[];
const parts:Part[]=meshes.map(p=>({...p,triangles:p.t.length/3}));
const byId=new Map(parts.map(p=>[p.id,p]));

test("every oriented source triangle appears exactly once, including its normals and shading",()=>{
  for(const key of ["p","n","t","ao"] as const)assert.deepEqual(scan[key],original[key]);
  assert.equal(original.t.length,300_000);
  const vertices=new Map<string,number>(),faces=new Map<number,number>();
  function tally(g:{p:Float32Array;n:Float32Array;t:Uint32Array|Uint16Array;ao:Uint8Array},delta:number){
    const local=new Uint32Array(g.p.length/3);
    for(let i=0;i<local.length;i++){
      const k=i*3;
      const key=[g.p[k],g.p[k+1],g.p[k+2],g.n[k],g.n[k+1],g.n[k+2],g.ao[i]].join(",");
      if(!vertices.has(key))vertices.set(key,vertices.size);
      local[i]=vertices.get(key)!;
    }
    for(let i=0;i<g.t.length;i+=3){
      const key=(local[g.t[i]]*65536+local[g.t[i+1]])*65536+local[g.t[i+2]];
      faces.set(key,(faces.get(key)??0)+delta);
    }
  }
  tally(original,1);
  for(const mesh of meshes)tally(mesh,-1);
  assert.ok(vertices.size<=49645);
  assert.equal([...faces.values()].filter(v=>v!==0).length,0);
  assert.equal(parts.reduce((n,p)=>n+p.triangles,0),100_000);
});

test("the complete reference stays independent of the 25 CT teaching regions",()=>{
  assert.equal(ratSpecies.image,"rat-overview");
  assert.equal(ratSections[0].id,"rat-overview");
  assert.equal(byId.size,25);
  assert.equal(byId.size,parts.length);
  assert.ok(!byId.has("rat-skeleton"));
  const legacy={...parts[0],file:"rat-skeleton",id:"rat-skeleton",system:"skeleton"};
  assert.ok(ratSections.every(s=>!s.match(legacy)));
  for(const p of parts){
    assert.equal(p.species,"rat");
    assert.equal(p.source,"nih");
    assert.equal(p.file,"rat-study");
    assert.deepEqual(ratSections.filter(s=>s.match(p)).map(s=>s.id),["rat-overview",p.system]);
    if(p.id.endsWith("-r"))assert.ok(p.center[2]>0);
    if(p.id.endsWith("-l"))assert.ok(p.center[2]<0);
  }
  const packed=glb(meshes,ratCredit);
  const doc=JSON.parse(packed.toString("utf8",20,20+packed.readUInt32LE(12)));
  assert.match(doc.asset.copyright,/rednasnai.*3DPX-000361 v2.*CC BY/);
  assert.equal(doc.asset.copyright,ratCredit);
  assert.deepEqual(doc.nodes.map((node:{extras:{partId:string}})=>node.extras.partId),parts.map(p=>p.id));
});

test("the regions stay in place, labels snap to surfaces and non-rib groups have no detached fragments",()=>{
  for(const g of meshes){
    const parent=Int32Array.from({length:g.p.length/3},(_,i)=>i);
    function root(i:number){while(i!==parent[i])i=parent[i]=parent[parent[i]];return i}
    for(let i=0;i<g.t.length;i+=3){
      const a=root(g.t[i]);parent[root(g.t[i+1])]=a;parent[root(g.t[i+2])]=a;
    }
    if(!g.id.startsWith("rat-ribs-"))assert.equal(new Set(parent.map(root)).size,1,g.id);
    const target=byId.get(g.id)!.point;
    assert.ok(parent.some((_,i)=>target.every((v,j)=>v===g.p[3*i+j])),g.id);
    if(g.id.endsWith("-r"))assert.ok(g.lo[2]>0);
    if(g.id.endsWith("-l"))assert.ok(g.hi[2]<0);
  }
  const x=(key:string)=>byId.get("rat-"+key)!.center[0];
  const y=(key:string)=>byId.get("rat-"+key)!.center[1];
  assert.ok(x("skull")>x("neck")&&x("neck")>x("spine")&&x("spine")>x("loin")&&x("loin")>x("base"));
  assert.ok(y("skull")>y("jaw")&&y("spine")>y("sternum"));
  for(const s of ["r","l"]){
    assert.ok(y("shoulder-"+s)>y("humerus-"+s)&&y("humerus-"+s)>y("forearm-"+s));
    assert.ok(y("thigh-"+s)>y("shank-"+s)&&x("thigh-"+s)>x("ankle-"+s));
  }
});

test("all five preset posters use the same meshes and expose their primary region",()=>{
  for(const s of ratSections){
    const group=meshes.filter((_,i)=>s.match(parts[i]));
    assert.deepEqual(parts.filter(ratPosterGroups[s.image]).map(p=>p.id),group.map(g=>g.id));
    for(const hint of ratHints[s.id])assert.ok(group.some(g=>g.id===hint));
    const size=640,pixels=Buffer.alloc(size*size*4);
    const {views}=project(group,[0,0,1],size);
    for(const v of views)Object.assign(v,{colors:new Float32Array(v.xyz.length).fill(v.g.id===s.primary?255:0)});
    depthMap(views,size,pixels);
    let hits=0;
    for(let i=0;i<pixels.length;i+=4)if(pixels[i]>127)hits++;
    assert.ok(hits>200,s.id+" obscures "+s.primary);
  }
});

test("Chinese cards, comparisons, lessons and URLs all resolve inside the teaching scan",()=>{
  for(const items of [ratFacts,ratAliases,ratRelated])assert.deepEqual(Object.keys(items).sort(),[...byId.keys()].sort());
  for(const [id,links] of Object.entries(ratRelated)){
    assert.match(ratFacts[id],/[\u4e00-\u9fff]/);
    assert.match(ratAliases[id],/大鼠/);
    for(const link of links)assert.ok(link!==id&&byId.has(link),id+" → "+link);
  }
  assert.match(ratFacts["rat-base"],/尾根/);
  assert.match(ratFacts["rat-ankle-r"],/截断/);
  for(const {url} of ratSources)assert.equal(new URL(url).protocol,"https:");
  assert.equal(ratLessons.length,2);
  for(const l of ratLessons){
    const section=ratSections.find(s=>s.id===l.section)!;
    assert.ok(l.ids.every(id=>section.match(byId.get(id)!)));
    assert.ok(ratSources.some(s=>s.url===l.ref));
    assert.ok(l.options[l.answer]);
  }
});
