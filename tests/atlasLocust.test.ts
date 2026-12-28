import assert from "node:assert/strict";
import test from "node:test";
import type {Part} from "../app/atlas/catalog";
import {locustAliases,locustFacts,locustHints,locustLessons,locustRelated,locustSections,locustSources,locustSpecies} from "../app/atlas/locust";
import {locust,locustCredit,locustPosterGroups} from "../work/atlas/locust.mjs";
import {depthMap,glb,project} from "../work/atlas/mesh.mjs";

type LocustMesh=Part&{p:Float32Array;n:Float32Array;t:Uint16Array|Uint32Array;ao:Uint8Array};
const meshes:LocustMesh[]=locust().map(g=>({...g,triangles:g.t.length/3})) as LocustMesh[];
const byId=new Map(meshes.map(p=>[p.id,p]));
const group=(key:string)=>meshes.filter(locustSections.find(g=>g.id==="locust-"+key)!.match);
const get=(key:string)=>byId.get("locust-"+key)!;

test("the locust package has one selectable mesh per bilingual card",()=>{
  assert.equal(byId.size,meshes.length);
  const bytes=glb(meshes,locustCredit);
  assert.equal(bytes.readUInt32LE(8),bytes.length);
  const doc=JSON.parse(bytes.toString("utf8",20,20+bytes.readUInt32LE(12)));
  assert.deepEqual(doc.nodes.map((n:{extras:{partId:string}})=>n.extras.partId),meshes.map(m=>m.id));
  for(const dictionary of [locustAliases,locustFacts,locustRelated]){
    assert.deepEqual(Object.keys(dictionary).sort(),[...byId.keys()].sort());
  }
  for(const p of meshes){
    assert.equal(p.species,"locust");
    assert.equal(p.file,"locust");
    assert.equal(p.source,"illustration");
    assert.ok(locustFacts[p.id].trim()&&locustAliases[p.id].includes("蝗虫"),p.id);
    assert.ok(locustSections.some(s=>s.id===p.system&&s.match(p)),p.id);
    for(const id of locustRelated[p.id])assert.ok(id!==p.id&&byId.has(id),p.id+" → "+id);
  }
});

test("the locust poses keep paired limbs, wings and internal systems separate",()=>{
  assert.equal(locustSections[0].id,"locust-overview");
  assert.equal(locustSpecies.image,locustSections[0].image);
  for(const s of locustSections){
    const ids=meshes.filter(s.match).map(p=>p.id);
    assert.ok(ids.includes(s.primary),s.id);
    assert.deepEqual(meshes.filter(locustPosterGroups[s.image]).map(p=>p.id),ids);
    for(const id of locustHints[s.id])assert.ok(ids.includes(id),s.id+" → "+id);
  }
  for(const p of group("flight"))assert.ok(!group("overview").includes(p),p.id);
  for(const p of [...group("head"),...group("jump")])assert.ok(group("overview").includes(p),p.id);
  for(const sys of ["breath","digest"]){
    assert.ok(group(sys).includes(get("wall")));
    for(const p of group(sys))assert.equal(group("overview").includes(p),p.id==="locust-spiracles",p.id);
  }
  assert.ok(get("eyes").center[0]<get("prothorax").center[0]);
  assert.ok(get("femur").center[1]>get("tibia").center[1]);
  assert.ok(get("tibia").center[1]>get("tarsus").center[1]);
  assert.ok(get("frontbase").center[1]>get("rearbase").center[1]);
  assert.ok(get("forewing").center[1]>get("hindwing").center[1]);
  // The nerve mesh includes the brain above the oesophagus. Compare at the
  // same cross-sections of the abdomen, away from that elevation change.
  for(const x of [4,18,34]){
    function slice(key:string){
      const {p}=get(key);
      const y=p.filter((_,i)=>i%3===1&&Math.abs(p[i-1]-x)<2.1);
      assert.ok(y.length,key);
      return {top:Math.max(...y),bottom:Math.min(...y)};
    }
    const gut=slice("midgut");
    assert.ok(slice("dorsal").bottom>gut.top,"dorsal vessel at "+x);
    assert.ok(slice("nerves").top<gut.bottom,"nerve cord at "+x);
  }
  for(const list of [
    ["prothorax","mesothorax","metathorax","abdomen"],
    ["forelegs","midlegs","coxa","trochanter","femur"],
    ["foregut","crop","proventriculus","caeca","midgut","malpighian","hindgut","rectum"],
  ]){
    list.slice(1).forEach((id,i)=>assert.ok(get(id).center[0]>get(list[i]).center[0],id));
  }
});

test("paired structures remain on their own side and ten respiratory openings are present on each side",()=>{
  for(const key of ["antennae","eyes","forelegs","midlegs","coxa","trochanter","femur","spring","tibia",
    "spines","tarsus","tympanum","spiracles","folded","forewing","hindwing","veins"]){
    const m=get(key);
    const axis=group("flight").includes(m)?0:2;
    const v=m.p.filter((_,i)=>i%3===axis);
    assert.ok(v.some(z=>z>0)&&v.some(z=>z<0),key);
    for(let i=0;i<m.t.length;i+=3){
      const a=v[m.t[i]],b=v[m.t[i+1]],c=v[m.t[i+2]];
      if(!(a*b>0&&a*c>0))assert.fail(key+" crosses the midline");
    }
  }
  const pores=get("spiracles").p;
  for(const sign of [-1,1]){
    const stations:number[]=[];
    for(let j=0;j<pores.length;j+=3){
      if(sign*pores[j+2]<0)continue;
      const x=pores[j];
      if(!stations.some(c=>Math.abs(x-c)<6))stations.push(x);
    }
    assert.equal(stations.filter(x=>x< -7).length,2);
    assert.equal(stations.filter(x=>x> -7).length,8);
  }
});

test("the lessons trace the right structures and retain the correct answer after option reordering",()=>{
  const correct:Record<string,string>={"locust-air":"气门","locust-legs":"股节","locust-gut":"马氏管"};
  assert.deepEqual(locustLessons.map(l=>l.id).sort(),Object.keys(correct).sort());
  for(const l of locustLessons){
    const s=locustSections.find(g=>g.id===l.section)!;
    assert.equal(s.image,l.image);
    for(const id of l.ids)assert.ok(s.match(byId.get(id)!),l.id+" → "+id);
    assert.equal(l.options[l.answer],correct[l.id]);
    assert.ok(locustSources.some(source=>source.url===l.ref));
  }
});

test("each part is visible at the opening angle and in its rendered group poster",()=>{
  const size=1024;
  for(const s of locustSections)for(const dir of [[0,0,1],[.12,.08,1]]){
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

test("locust meshes have real landmarks, closed surfaces and finite, nondegenerate faces",()=>{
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
