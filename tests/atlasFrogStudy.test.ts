import assert from "node:assert/strict";
import test from "node:test";
import type {Part} from "../app/atlas/catalog";
import {frogFacts,frogAliases,frogRelated,frogSections,frogSpecies,frogHints,frogLessons,frogSources} from "../app/atlas/frog";
import {frog,frogCredit,frogPosterGroups} from "../work/atlas/frog.mjs";
import {depthMap,glb,project} from "../work/atlas/mesh.mjs";

const meshes=frog();
const parts:Part[]=meshes.map(p=>({...p,triangles:p.t.length/3}));
const byId=new Map(parts.map(p=>[p.id,p]));
const members=(id:string)=>parts.filter(frogSections.find(g=>g.id==="frog-"+id)!.match);

test("the study model is separate from both NIH kit entries and exports each part by ID",()=>{
  assert.equal(frogSpecies.image,"frog-overview");
  assert.equal(frogSections[0].id,"frog-overview");
  assert.equal(byId.size,31);
  assert.equal(parts.length,byId.size);
  for(const id of ["frog-body","frog-organs"]){
    assert.ok(!byId.has(id));
    const kit={...parts[0],file:id,id,source:"nih" as const};
    assert.ok(frogSections.every(s=>!s.match(kit)));
  }
  const packed=glb(meshes,frogCredit);
  assert.equal(packed.readUInt32LE(8),packed.length);
  const doc=JSON.parse(packed.toString("utf8",20,20+packed.readUInt32LE(12)));
  assert.equal(doc.asset.copyright,frogCredit);
  assert.deepEqual(doc.nodes.map((node:{extras:{partId:string}})=>node.extras.partId),parts.map(p=>p.id));
  for(const p of parts){
    assert.match(p.id,/^frog-/);
    assert.equal(p.file,"frog-study");
    assert.equal(p.source,"illustration");
    assert.equal(p.species,"frog");
    assert.ok(frogSections.some(s=>s.id===p.system && s.match(p)));
  }
});

test("each opening view exposes its primary structure, and dorsal rotation reveals the nares",()=>{
  const n=640;
  for(const s of frogSections){
    const group=meshes.filter(p=>s.match({...p,triangles:p.t.length/3}));
    const pixelsFor=(direction:number[])=>{
      const pixels=Buffer.alloc(n*n*4), counts=new Uint32Array(group.length+1);
      const {views}=project(group,direction,n);
      for(const [i,view] of views.entries()){
        Object.assign(view,{colors:new Float32Array(view.xyz.length).fill((i+1)*8)});
      }
      depthMap(views,n,pixels);
      for(let i=0;i<pixels.length;i+=4)counts[Math.round(pixels[i]/8)]++;
      return counts;
    };
    const front=pixelsFor([0,0,1]),back=pixelsFor([0,0,-1]);
    const primary=group.findIndex(p=>p.id===s.primary);
    assert.ok(primary>=0 && front[primary+1]>200,s.id);
    for(const [i,p] of group.entries()){
      const hits=p.id==="frog-nares"?back[i+1]:front[i+1];
      assert.ok(hits>12,s.id+" hides "+p.id);
    }
    assert.deepEqual(parts.filter(frogPosterGroups[s.image]).map(p=>p.id),group.map(p=>p.id));
    for(const id of frogHints[s.id])assert.ok(group.some(p=>p.id===id),id);
  }
});

test("frog left is viewer right, kidneys are dorsal, abdominal wall closes in the surface view only",()=>{
  const centre=(key:string)=>byId.get("frog-"+key)!.center;
  for(const name of ["atrium","lung"]){
    assert.ok(centre(name+"-l")[0]>0 && centre(name+"-r")[0]<0);
  }
  assert.ok(centre("stomach")[0]>0);
  assert.ok(centre("atrium-l")[1]>centre("ventricle")[1]);
  assert.ok(centre("ventricle")[1]>centre("liver")[1] && centre("liver")[1]>centre("intestine")[1]);
  assert.ok(centre("liver")[2]>centre("gallbladder")[2]);
  assert.ok(centre("kidneys")[2]<centre("intestine")[2]);
  assert.ok(centre("bladder")[2]>centre("cloaca")[2]);
  assert.ok(members("surface").some(p=>p.id==="frog-wall"));
  assert.ok(!members("overview").some(p=>p.id==="frog-wall"));
  assert.ok(["digest","urinary"].every(key=>members(key).some(p=>p.id==="frog-cloaca")));
});

test("every frog fact, related structure, alias, lesson and reading matches a displayed part",()=>{
  for(const table of [frogFacts,frogAliases,frogRelated])assert.deepEqual(Object.keys(table).sort(),[...byId.keys()].sort());
  for(const [id,related] of Object.entries(frogRelated)){
    assert.match(frogFacts[id],/[\u4e00-\u9fff]/);
    assert.match(frogAliases[id],/青蛙/);
    for(const next of related)assert.ok(next!==id&&byId.has(next),id+" → "+next);
  }
  assert.equal(new Set(frogLessons.map(l=>l.id)).size,3);
  for(const lesson of frogLessons){
    const s=frogSections.find(g=>g.id===lesson.section)!;
    assert.equal(lesson.image,s.image);
    assert.ok(lesson.options.length===3&&lesson.options[lesson.answer]);
    assert.ok(frogSources.some(ref=>ref.url===lesson.ref));
    assert.equal(new URL(lesson.ref).protocol,"https:");
    for(const id of lesson.ids)assert.ok(s.match(byId.get(id)!),lesson.id+" → "+id);
  }
});

test("all selected meshes are closed and have valid normals, landmarks and faces",()=>{
  for(const {id,p,n,t,point,ao} of meshes){
    assert.equal(p.length,n.length,id);
    assert.equal(p.length,ao.length*3,id);
    assert.equal(t.length%3,0,id);
    assert.ok(p.every(Number.isFinite)&&n.every(Number.isFinite),id);
    let mark=false;
    for(let i=0;i<p.length;i+=3){
      const length=Math.hypot(n[i],n[i+1],n[i+2]);
      if(Math.abs(length-1)>.0001)assert.fail("Invalid normal on "+id);
      if(Math.hypot(p[i]-point[0],p[i+1]-point[1],p[i+2]-point[2])<.009)mark=true;
    }
    assert.ok(mark,"Missing surface anchor "+id);
    const edges=new Map<number,number>();
    for(let i=0;i<t.length;i+=3){
      const a=3*t[i],b=3*t[i+1],c=3*t[i+2];
      const ux=p[b]-p[a],uy=p[b+1]-p[a+1],uz=p[b+2]-p[a+2];
      const vx=p[c]-p[a],vy=p[c+1]-p[a+1],vz=p[c+2]-p[a+2];
      const area=Math.hypot(uy*vz-uz*vy,uz*vx-ux*vz,ux*vy-uy*vx);
      if(!(area>1e-7))assert.fail("Degenerate triangle on "+id);
      for(let j=0;j<3;j++){
        const u=t[i+j],v=t[i+(j+1)%3],key=Math.min(u,v)*ao.length+Math.max(u,v);
        const previous=edges.get(key)??0,orientation=u<v?1:-1;
        if(previous===orientation||previous===2)assert.fail("Non-manifold edge on "+id);
        edges.set(key,previous===0?orientation:2);
      }
    }
    for(const value of edges.values())if(value!==2)assert.fail("Open edge on "+id);
  }
});
