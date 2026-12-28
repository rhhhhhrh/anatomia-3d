import assert from "node:assert/strict";
import test from "node:test";
import type {Part} from "../app/atlas/catalog";
import {fishAliases,fishFacts,fishHints,fishLessons,fishRelated,fishSections,fishSources} from "../app/atlas/fish";
import {fish,fishCredit,fishPosterGroups} from "../work/atlas/fish.mjs";
import {depthMap,glb,project} from "../work/atlas/mesh.mjs";

type GeometryPart = Omit<Part,"triangles"> & {
  p:Float32Array;n:Float32Array;ao:Uint8Array;t:Uint16Array|Uint32Array;
};
const raw = fish() as GeometryPart[];
const parts:Part[] = raw.map(p=>({...p,triangles:p.t.length/3}));
const byId = new Map(parts.map(p=>[p.id,p]));

test("every visible structure has a pickable surface at its preset's opening angle",()=>{
  const size=768;
  for(const group of fishSections){
    const members=parts.filter(group.match);
    const {views}=project(members,[.12,.08,1],size);
    const step=Math.floor(255/(members.length+1));
    const pixels=Buffer.alloc(size*size*4);
    // Encode part IDs with spacing for interpolation and 8-bit rounding.
    for(const [i,v] of views.entries()){
      Object.assign(v,{colors:new Float32Array(v.xyz.length).fill((i+1)*step)});
    }
    depthMap(views,size,pixels);
    const hits=new Uint32Array(members.length+1);
    for(let i=0;i<pixels.length;i+=4)hits[Math.round(pixels[i]/step)]++;
    for(const [i,p] of members.entries()){
      assert.ok(hits[i+1]>10,group.id+" obscures "+p.id);
    }
  }
});

test("the carp package keeps individual mesh IDs, card content and referenced parts in sync",()=>{
  assert.equal(byId.size,parts.length);
  assert.deepEqual(Object.keys(fishFacts).sort(),[...byId.keys()].sort());
  const data=glb(raw,fishCredit);
  assert.equal(data.readUInt32LE(8),data.length);
  const json=JSON.parse(data.toString("utf8",20,20+data.readUInt32LE(12)));
  assert.deepEqual(json.nodes.map((n:{extras:{partId:string}})=>n.extras.partId),parts.map(p=>p.id));
  for(const p of parts){
    assert.equal(p.species,"fish");
    assert.equal(p.file,"fish");
    assert.equal(p.source,"illustration");
    assert.ok(fishSections.some(g=>g.id===p.system&&g.match(p)),p.id);
    assert.ok(fishFacts[p.id]&&fishAliases[p.id],p.id);
    for(const id of fishRelated[p.id])assert.ok(id!==p.id && byId.has(id),p.id+" → "+id);
  }
});

test("each carp view contains its lead structure, labels and learning steps",()=>{
  const groups = new Map(fishSections.map(g=>[g.id,parts.filter(g.match).map(p=>p.id)]));
  for(const g of fishSections){
    const ids=groups.get(g.id)!;
    assert.ok(ids.includes(g.primary),g.primary);
    assert.deepEqual(parts.filter(fishPosterGroups[g.image]).map(p=>p.id),ids);
    for(const id of fishHints[g.id])assert.ok(ids.includes(id),g.id+" → "+id);
  }
  for(const id of ["fish-operculum","fish-wall","fish-lateral"]){
    assert.equal(groups.get("fish-overview")!.includes(id),false);
    assert.ok(groups.get("fish-surface")!.includes(id));
  }
  assert.equal(new Set(fishLessons.map(l=>l.id)).size,fishLessons.length);
  for(const l of fishLessons){
    assert.ok(groups.has(l.image),l.image);
    assert.ok(fishSources.some(s=>s.url===l.ref));
    assert.ok(l.options[l.answer] && l.options.length===3);
    for(const id of l.ids)assert.ok(groups.get(l.section)!.includes(id),l.id+" → "+id);
  }
  const y=(id:string)=>byId.get("fish-"+id)!.center[1];
  assert.ok(y("kidney")>y("bladder")&&y("bladder")>y("intestine"));
  assert.ok(y("heart")<y("gills"));
});

test("carp components have finite geometry, surface landmarks, nonzero faces and closed oriented edges",()=>{
  for(const {id,p,n,t,ao,point} of raw){
    const size=p.length/3;
    assert.ok(size>3&&p.length===n.length&&size===ao.length&&t.length%3===0,id);
    assert.ok(p.every(Number.isFinite)&&n.every(Number.isFinite),id);
    let landmark=false;
    for(let i=0;i<p.length;i+=3){
      const norm=n[i]**2+n[i+1]**2+n[i+2]**2;
      if(Math.abs(norm-1)>.0001)assert.fail(id+" has a non-unit normal");
      if(Math.abs(p[i]-point[0])<.006&&Math.abs(p[i+1]-point[1])<.006&&Math.abs(p[i+2]-point[2])<.006)landmark=true;
    }
    assert.ok(landmark,id);
    const edges=new Map<number,number>();
    for(let i=0;i<t.length;i+=3){
      const a=3*t[i],b=3*t[i+1],c=3*t[i+2];
      const x=p[b]-p[a],y=p[b+1]-p[a+1],z=p[b+2]-p[a+2];
      const u=p[c]-p[a],v=p[c+1]-p[a+1],w=p[c+2]-p[a+2];
      if(!(Math.hypot(y*w-z*v,z*u-x*w,x*v-y*u)>1e-7))assert.fail(id+" has an invalid triangle");
      for(let j=0;j<3;j++){
        const l=t[i+j],r=t[i+(j+1)%3],key=Math.min(l,r)*size+Math.max(l,r);
        // A closed surface contributes one edge in each direction.
        const state=edges.get(key)??0,bit=l<r?1:2;
        if(state&bit)assert.fail(id+" has a duplicate oriented edge");
        edges.set(key,state|bit);
      }
    }
    for(const v of edges.values())if(v!==3)assert.fail(id+" has an open or inconsistent edge");
  }
});
