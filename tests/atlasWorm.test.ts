import assert from "node:assert/strict";
import test from "node:test";
import type {Part} from "../app/atlas/catalog";
import {wormAliases,wormFacts,wormHints,wormLessons,wormRelated,wormSections,wormSources,wormSpecies} from "../app/atlas/worm";
import {worm,wormCredit,wormPosterGroups} from "../work/atlas/worm.mjs";
import {wormSegments} from "../work/atlas/wormBody.mjs";
import {bounds,depthMap,glb,project} from "../work/atlas/mesh.mjs";

type WormMesh=Part&{p:Float32Array;n:Float32Array;t:Uint16Array|Uint32Array;ao:Uint8Array;lo:number[];hi:number[]};
const meshes=worm().map(g=>({...g,triangles:g.t.length/3})) as WormMesh[];
const byId=new Map(meshes.map(p=>[p.id,p]));
const get=(key:string)=>byId.get("worm-"+key)!;
function components(key:string){
  const g=get(key),parent=Int32Array.from({length:g.p.length/3},(_,i)=>i);
  const root=(i:number)=>{while(parent[i]!==i)i=parent[i]=parent[parent[i]];return i};
  for(let i=0;i<g.t.length;i+=3){
    const a=root(g.t[i]);parent[root(g.t[i+1])]=a;parent[root(g.t[i+2])]=a;
  }
  return new Set(parent.map(root)).size;
}

test("the five independent views expose every bilingual card, alias and comparison",()=>{
  assert.equal(wormSpecies.image,"worm-overview");
  assert.equal(wormSections[0].id,wormSpecies.image);
  assert.equal(wormSections.length,5);
  assert.equal(byId.size,meshes.length);
  assert.equal(byId.size,35);
  for(const dict of [wormFacts,wormAliases,wormRelated])assert.deepEqual(Object.keys(dict).sort(),[...byId.keys()].sort());
  for(const p of meshes){
    assert.equal(p.source,"illustration");
    assert.equal(p.file,"worm");
    assert.equal(p.species,"worm");
    assert.ok(wormSections.some(s=>s.id===p.system&&s.match(p)),p.id);
    assert.match(wormAliases[p.id],/陆正蚓/);
    for(const next of wormRelated[p.id])assert.ok(byId.has(next)&&next!==p.id,next);
  }
  for(const s of wormSections){
    const selected=meshes.filter(s.match).map(p=>p.id);
    assert.deepEqual(selected,meshes.filter(wormPosterGroups[s.image]).map(p=>p.id));
    for(const id of [s.primary,...wormHints[s.id]])assert.ok(selected.includes(id),s.id+" → "+id);
    if(s.id==="worm-cross"||s.id==="worm-overview")assert.ok(selected.every(id=>byId.get(id)!.tags.length===2));
  }
  const packed=glb(meshes,wormCredit);
  const doc=JSON.parse(packed.toString("utf8",20,20+packed.readUInt32LE(12)));
  assert.match(doc.asset.copyright,/Lumbricus terrestris/);
  assert.deepEqual(doc.nodes.map((n:{extras:{partId:string}})=>n.extras.partId),meshes.map(m=>m.id));
});

test("orientation, paired structures and the number of bristles agree across scales",()=>{
  assert.ok(get("mouth").center[0]<get("clitellum").center[0]&&get("clitellum").center[0]<get("trunk").center[0]);
  assert.ok(get("prostomium").center[1]>get("mouth").center[1]);
  assert.ok(get("tail").center[0]<get("anus").center[0]);
  assert.equal(components("bristles"),(wormSegments-1)*8);
  assert.equal(components("setae"),16); // Eight enlarged bristles and their follicles.
  assert.equal(components("arches"),10);
  assert.equal(components("brain"),2);
  assert.equal(components("cord"),2);
  for(const suffix of ["","-section"]){
    assert.ok(get("dorsal"+suffix).center[1]>0);
    assert.ok(get("ventral"+suffix).center[1]<0);
    assert.ok(get("cord"+suffix).center[1]<get("ventral"+suffix).center[1]);
  }
  assert.ok(get("typhlosole").center[1]>0);
  assert.ok(get("setae").hi[1]<0);
  for(const [outer,inner] of [["epidermis","circular"],["circular","longitudinal"],["longitudinal","coelom"],["coelom","gut-wall"]]){
    assert.ok(get(outer).size[0]>get(inner).size[0]);
  }
});

test("food passes from a thin-walled crop into a thick-walled gizzard along the same axis",()=>{
  const order=["buccal","pharynx","esophagus","crop","gizzard","intestine"];
  for(let i=1;i<order.length;i++)assert.ok(Math.abs(get(order[i-1]).hi[0]-get(order[i]).lo[0])<.001);
  function wall(key:string,x:number){
    const g=get(key),r=[];
    for(let i=0;i<g.p.length;i+=3)if(Math.abs(g.p[i]-x)<.8)r.push(Math.hypot(g.p[i+1],g.p[i+2]));
    assert.ok(r.length>20&&Math.min(...r)>2);
    return Math.max(...r)-Math.min(...r);
  }
  assert.ok(wall("crop",11)<3&&wall("gizzard",27)>6);
  const answers:Record<string,string>={"worm-find-head":"前端的口","worm-food":"肌胃","worm-move":"变细并伸长"};
  assert.equal(wormLessons.length,3);
  for(const l of wormLessons){
    const s=wormSections.find(v=>v.id===l.section)!;
    assert.equal(l.image,s.image);
    assert.ok(l.ids.every(id=>s.match(byId.get(id)!)));
    assert.equal(l.options[l.answer],answers[l.id]);
    assert.ok(wormSources.some(ref=>ref.url===l.ref));
  }
});

test("at the initial view every part has a visible surface by its anchor",()=>{
  const size=1024;
  for(const s of wormSections){
    const group=meshes.filter(s.match),{views}=project(group,[0,0,1],size);
    const pixels=Buffer.alloc(size*size*4),counts=new Uint32Array(group.length+1);
    const step=Math.floor(255/(group.length+1));
    for(const [i,v] of views.entries())Object.assign(v,{colors:new Float32Array(v.xyz.length).fill((i+1)*step)});
    depthMap(views,size,pixels);
    for(let i=0;i<pixels.length;i+=4)counts[Math.round(pixels[i]/step)]++;
    for(const [i,g] of group.entries()){
      assert.ok(counts[i+1]>10,s.id+" obscures "+g.id);
      const {xyz}=views[i];
      let hit=false;
      for(let k=0;k<g.p.length;k+=3){
        if(g.point.some((value,j)=>value!==g.p[k+j]))continue;
        const pixel=Math.round(xyz[k])+size*Math.round(xyz[k+1]);
        for(let dx=-2;dx<=2;dx++)for(let dy=-2;dy<=2;dy++)
          if(Math.round(pixels[(pixel+dx+size*dy)*4]/step)===i+1)hit=true;
        break;
      }
      assert.ok(hit,g.id+" label misses the visible part");
    }
  }
});

test("the primary label fits on the intended side of the desktop and phone stages",()=>{
  for(const s of wormSections){
    const {center,size}=bounds(meshes.filter(s.match)),p=byId.get(s.primary)!;
    for(const [w,h] of [[320,520],[390,610],[850,820]]){
      const top=h<530?45:w<530?66:56,bottom=h<530?55:w<530?86:126;
      const scale=Math.min((h-top-bottom)/size[1],w*(w<570?.84:.77)/size[0],h/(size[2]*.78));
      const x=w/2+(p.point[0]-center[0])*scale;
      const y=(h+top-bottom)/2-(p.point[1]-center[1])*scale;
      const inset=Math.min(w*.255,Math.max(w<550?77:109,w*.14,p.name.length*(w<800?11:12)+31));
      assert.ok(x>=inset+15&&x<=w-inset-15&&y>25&&y<h-47,p.id+" at width "+w);
    }
  }
});

test("earthworm meshes have real landmarks, closed surfaces and finite, nondegenerate faces",()=>{
  for(const {id,p,n,t,point,ao} of meshes){
    const size=p.length/3;
    assert.ok(size>3&&n.length===p.length&&ao.length===size&&t.length%3===0,id);
    assert.ok(p.every(Number.isFinite)&&n.every(Number.isFinite),id);
    let anchored=false;
    for(let i=0;i<p.length;i+=3){
      if(Math.abs(n[i]**2+n[i+1]**2+n[i+2]**2-1)>.0001)assert.fail(id+" non-unit normal");
      if(Math.abs(point[0]-p[i])<.006&&Math.abs(point[1]-p[i+1])<.006&&Math.abs(point[2]-p[i+2])<.006)anchored=true;
    }
    assert.ok(anchored,id);
    const edges=new Map<number,number>();
    for(let i=0;i<t.length;i+=3){
      const a=t[i]*3,b=t[i+1]*3,c=t[i+2]*3;
      const x=p[b]-p[a],y=p[b+1]-p[a+1],z=p[b+2]-p[a+2];
      const u=p[c]-p[a],v=p[c+1]-p[a+1],w=p[c+2]-p[a+2];
      if(!(Math.hypot(y*w-z*v,z*u-x*w,x*v-y*u)>1e-8))assert.fail(id+" invalid face "+i/3);
      for(let j=0;j<3;j++){
        const l=t[i+j],r=t[i+(j+1)%3],key=Math.min(l,r)*size+Math.max(l,r);
        const state=edges.get(key)??0,bit=l<r?1:2;
        if(state&bit)assert.fail(id+" duplicate oriented edge");
        edges.set(key,state|bit);
      }
    }
    for(const v of edges.values())if(v!==3)assert.fail(id+" open edge");
  }
});
