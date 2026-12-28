import assert from "node:assert/strict";
import test from "node:test";
import type {Part} from "../app/atlas/catalog";
import {birdAliases,birdFacts,birdHints,birdLessons,birdRelated,birdSections,birdSources,birdSpecies} from "../app/atlas/bird";
import {bird,birdCredit,birdPosterGroups} from "../work/atlas/bird.mjs";
import {depthMap,glb,project} from "../work/atlas/mesh.mjs";

type BirdMesh=Part&{p:Float32Array;n:Float32Array;t:Uint16Array|Uint32Array;ao:Uint8Array};
const meshes:BirdMesh[]=bird().map(g=>({...g,triangles:g.t.length/3})) as BirdMesh[];
const byId=new Map(meshes.map(p=>[p.id,p]));
const group=(key:string)=>meshes.filter(birdSections.find(g=>g.id==="bird-"+key)!.match);
const get=(key:string)=>byId.get("bird-"+key)!;

test("the pigeon package has one selectable mesh per bilingual card",()=>{
  assert.equal(byId.size,meshes.length);
  const bytes=glb(meshes,birdCredit);
  assert.equal(bytes.readUInt32LE(8),bytes.length);
  const doc=JSON.parse(bytes.toString("utf8",20,20+bytes.readUInt32LE(12)));
  assert.deepEqual(doc.nodes.map((n:{extras:{partId:string}})=>n.extras.partId),meshes.map(m=>m.id));
  for(const dictionary of [birdAliases,birdFacts,birdRelated]){
    assert.deepEqual(Object.keys(dictionary).sort(),[...byId.keys()].sort());
  }
  for(const p of meshes){
    assert.equal(p.species,"bird");
    assert.equal(p.file,"bird");
    assert.equal(p.source,"illustration");
    assert.ok(birdFacts[p.id].trim()&&birdAliases[p.id].includes("家鸽"),p.id);
    assert.ok(birdSections.some(s=>s.id===p.system&&s.match(p)),p.id);
    for(const id of birdRelated[p.id])assert.ok(id!==p.id&&byId.has(id),p.id+" → "+id);
  }
});

test("folded, open, respiratory, digestive and extended-wing presets remain distinct",()=>{
  assert.equal(birdSections[0].id,"bird-overview");
  assert.equal(birdSpecies.image,birdSections[0].image);
  for(const s of birdSections){
    const ids=meshes.filter(s.match).map(p=>p.id);
    assert.ok(ids.includes(s.primary),s.id);
    assert.deepEqual(meshes.filter(birdPosterGroups[s.image]).map(p=>p.id),ids);
    for(const id of birdHints[s.id])assert.ok(ids.includes(id),s.id+" → "+id);
  }
  assert.ok(group("overview").includes(get("wing"))&&!group("inside").includes(get("wing")));
  assert.ok(group("inside").includes(get("frame"))&&!group("inside").includes(get("body")));
  for(const p of group("flight"))assert.ok(!group("overview").includes(p),p.id);
  assert.ok(get("beak").center[0]<get("tail").center[0]);
  assert.ok(get("primaries").center[0]>get("secondaries").center[0]);
  assert.ok(get("ulna").center[1]<get("radius").center[1]);
  assert.ok(get("lungs").center[1]>get("heart").center[1]);
  assert.ok(get("crop").center[1]>get("gizzard").center[1]);
  assert.ok(get("duodenum").center[0]>get("gizzard").center[0]);
  // Four paired air sac groups stay on either side of the midline.
  for(const name of ["cervical","anterior","posterior","abdominal"]){
    const p=get(name);
    assert.ok(group("breath").includes(p));
    const z=p.p.filter((_,i)=>i%3===2);
    assert.ok(z.some(v=>v>0)&&z.some(v=>v<0),name);
    for(let i=0;i<p.t.length;i+=3){
      const x=z[p.t[i]],y=z[p.t[i+1]],w=z[p.t[i+2]];
      if(!(x*y>0&&x*w>0))assert.fail(name+" crosses the midline");
    }
  }
  assert.ok(group("breath").includes(get("clavicular")));
});

test("the lessons trace the right structures and retain the correct answer after option reordering",()=>{
  const correct:Record<string,string>={"bird-air":"肺","bird-feathers":"次级飞羽","bird-grain":"肌胃"};
  assert.deepEqual(birdLessons.map(l=>l.id).sort(),Object.keys(correct).sort());
  for(const l of birdLessons){
    const s=birdSections.find(g=>g.id===l.section)!;
    assert.equal(s.image,l.image);
    for(const id of l.ids)assert.ok(s.match(byId.get(id)!),l.id+" → "+id);
    assert.equal(l.options[l.answer],correct[l.id]);
    assert.ok(birdSources.some(source=>source.url===l.ref));
  }
});

test("each part is visible at the opening angle and in its rendered group poster",()=>{
  const size=1024;
  for(const s of birdSections)for(const dir of [[0,0,1],[.12,.08,1]]){
    const members=meshes.filter(s.match);
    const {views}=project(members,dir,size);
    const spacing=Math.floor(255/(members.length+1));
    const image=Buffer.alloc(size*size*4);
    for(const [i,v] of views.entries()){
      Object.assign(v,{colors:new Float32Array(v.xyz.length).fill((i+1)*spacing)});
    }
    depthMap(views,size,image);
    const hits=new Uint32Array(members.length+1);
    for(let i=0;i<image.length;i+=4)hits[Math.round(image[i]/spacing)]++;
    for(const [i,p] of members.entries()){
      assert.ok(hits[i+1]>10,s.id+" obscures "+p.id);
      const {xyz}=views[i];
      const [x,y,z]=p.point;
      let visible=false;
      for(let j=0;j<p.p.length;j+=3){
        if(Math.abs(x-p.p[j])>.006||Math.abs(y-p.p[j+1])>.006||Math.abs(z-p.p[j+2])>.006)continue;
        // Allow for rounding of the anchor and for a near-silhouette vertex.
        const pixel=Math.round(xyz[j])+size*Math.round(xyz[j+1]);
        for(let dx=-2;dx<=2;dx++)for(let dy=-2;dy<=2;dy++){
          if(Math.round(image[(pixel+dx+size*dy)*4]/spacing)===i+1)visible=true;
        }
        break;
      }
      assert.ok(visible,s.id+" obscures the label for "+p.id);
    }
  }
});

test("pigeon meshes have real landmarks, closed surfaces and finite, nondegenerate faces",()=>{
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
