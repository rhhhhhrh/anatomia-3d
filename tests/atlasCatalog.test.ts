import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFileSync} from "node:fs";
import test from "node:test";
import sharp from "sharp";
import {Mesh,MeshStandardMaterial} from "three";
import {GLTFLoader} from "three/addons/loaders/GLTFLoader.js";
import {
  Catalog,assetRoot,english,imageUrl,isolate,labelFor,layerState,removePart,
  sectionById,sections,sectionsFor,speciesOptions,toggleLayer,
  type IndexData,type Part,type SceneView,
} from "../app/atlas/catalog";
import {fishAliases,fishHints} from "../app/atlas/fish";
import {birdAliases,birdHints} from "../app/atlas/bird";
import {locustAliases,locustHints} from "../app/atlas/locust";
import {wormAliases,wormHints} from "../app/atlas/worm";
import {ratAliases,ratHints} from "../app/atlas/rat";
import {frogAliases,frogHints} from "../app/atlas/frog";
import {animalSources,lessons,lessonView,observation,related,sourceName,sourceUrl} from "../app/atlas/learning";

// Exercise the files shipped to the browser independently of the offline build and its caches.
const root="public"+assetRoot;
const index:IndexData=JSON.parse(readFileSync(root+"/index.json","utf8"));
const catalog=new Catalog(index);
const {all,byId,groups,packages}=catalog;
const ids=(parts:Part[])=>parts.map(p=>p.id);
const unique=(values:string[],context:string)=>{
  assert.equal(new Set(values).size,values.length,context);
};
function members(actual:string[],expected:string[],context:string){
  unique(actual,context);
  assert.deepEqual(new Set(actual),new Set(expected),context);
}
function part(id:string){
  const p=byId.get(id);
  assert.ok(p,"Missing part "+id);
  return p;
}

test("published catalog has stable IDs, finite landmarks and traceable sources",()=>{
  const sources:{mapping:Record<string,string[]>;attribution:Record<string,string>}=
    JSON.parse(readFileSync(root+"/sources.json","utf8"));
  unique(ids(all),"part IDs");
  unique(sections.map(g=>g.id),"section IDs");
  unique(speciesOptions.map(s=>s.id),"species IDs");
  members(Object.keys(sources.mapping),ids(all.filter(p=>p.source==="bp3d")),"BodyParts3D provenance");
  unique(Object.values(sources.mapping).flat(),"A source mesh cannot be assigned to two structures");
  // This T12–L1 source is indexed simply as "intervertebral disk" with no level in its name.
  assert.ok(sources.mapping.discs.includes("FJ3211"),"Missing thoracolumbar disc");
  for(const species of speciesOptions){
    assert.ok(sectionsFor(species.id).length,species.id);
    assert.ok(sources.attribution[species.id]?.trim(),species.id);
  }
  for(const p of all){
    assert.match(p.id,/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
    assert.match(p.name,/\p{Script=Han}/u,p.id);
    assert.match(p.en,/[a-z]/i,p.id);
    assert.match(p.color,/^#[0-9a-f]{6}$/i,p.id);
    assert.ok(speciesOptions.some(s=>s.id===p.species),p.id);
    assert.ok(["bp3d","nih","illustration"].includes(p.source),p.id);
    if(p.source==="bp3d"){
      assert.equal(p.species,"human",p.id);
      assert.ok(sources.mapping[p.id].length>0,p.id);
    }else assert.equal(p.fma,undefined,p.id);
    unique(p.tags,p.id);
    assert.ok(Number.isSafeInteger(p.triangles)&&p.triangles>0,p.id);
    for(const xyz of [p.center,p.size,p.point]){
      assert.ok(xyz.length===3&&xyz.every(Number.isFinite),p.id);
    }
    assert.ok(p.size.every(v=>v>0),p.id);
    assert.ok(groups[catalog.section(p)]?.includes(p),"Unreachable "+p.id);
    assert.match(observation(p),/\p{Script=Han}/u,p.id);
    const linked=related(p,catalog);
    unique(ids(linked),p.id);
    assert.ok(linked.every(q=>q.species===p.species&&q.id!==p.id),p.id);
  }
});

function checkMesh(mesh:Mesh,p:Part,overview:boolean){
  const {geometry:g,material:m,userData}=mesh;
  assert.equal(mesh.name,p.id);
  assert.equal(userData.zh,p.name,p.id);
  assert.equal(userData.en,p.en,p.id);
  assert.equal(userData.source,p.source,p.id);
  assert.ok(m instanceof MeshStandardMaterial,p.id);
  assert.equal("#"+m.color.getHexString(),p.color.toLowerCase(),p.id);
  const positions=g.getAttribute("position");
  assert.ok(positions.count>=3&&positions.itemSize===3,p.id);
  for(const name of ["position","normal","color"]){
    const attr=g.getAttribute(name);
    assert.equal(attr.count,positions.count,p.id+" "+name);
    const a=attr.array;
    for(let i=0;i<a.length;i++)if(!Number.isFinite(a[i]))assert.fail(p.id+" invalid "+name);
  }
  const faces=g.getIndex();
  assert.ok(faces&&faces.count>0&&faces.count%3===0,p.id);
  for(const v of faces.array)if(v<0||v>=positions.count)assert.fail(p.id+" invalid vertex index");
  if(overview){
    assert.ok(faces.count<=p.triangles*3,p.id);
  }else{
    assert.equal(faces.count,p.triangles*3,p.id);
    // Catalog coordinates are rounded to 0.01. A label must anchor to a real surface vertex.
    const tolerance=.00501;
    g.computeBoundingBox();
    const lo=g.boundingBox!.min.toArray(),hi=g.boundingBox!.max.toArray();
    for(let i=0;i<3;i++){
      assert.ok(Math.abs(p.center[i]-(lo[i]+hi[i])/2)<tolerance,p.id+" center");
      assert.ok(Math.abs(p.size[i]-(hi[i]-lo[i]))<tolerance,p.id+" size");
    }
    const [x,y,z]=p.point;
    let anchored=false;
    for(let i=0;i<positions.count&&!anchored;i++){
      anchored=Math.abs(x-positions.getX(i))<tolerance&&Math.abs(y-positions.getY(i))<tolerance
        &&Math.abs(z-positions.getZ(i))<tolerance;
    }
    assert.ok(anchored,p.id+" label");
  }
  g.dispose();
  m.dispose();
}

test("every GLB loads with the published size, hash, mesh identities and actual geometry",async()=>{
  const loader=new GLTFLoader();
  members(Object.keys(packages),["overview",...all.map(p=>p.file)],"package manifest");
  for(const [file,{size,hash}] of Object.entries(packages)){
    assert.match(file,/^[a-z0-9-]+$/);
    const bytes=readFileSync(root+"/models/"+file+".glb");
    assert.equal(bytes.length,size,file);
    assert.equal(createHash("sha256").update(bytes).digest("hex").slice(0,16),hash,file);
    assert.equal(bytes.toString("ascii",0,4),"glTF",file);
    assert.equal(bytes.readUInt32LE(4),2,file);
    assert.equal(bytes.readUInt32LE(8),size,file);
    const {scene}=await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+size),"");
    const actual:string[]=[];
    scene.traverse(obj=>{
      if(!(obj instanceof Mesh))return;
      const id=obj.userData.partId;
      actual.push(id);
      checkMesh(obj,part(id),file==="overview");
    });
    const expected=file==="overview"?groups.overview:all.filter(p=>p.file===file);
    members(actual,ids(expected),file);
  }
});

test("every section, species, lesson and individual part has a decodable, nonblank WebP poster",async()=>{
  const images=new Set([
    ...[...sections,...speciesOptions,...lessons].map(s=>s.image),
    ...all.map(p=>"parts/"+p.id),
  ]);
  for(const key of images){
    const file="public"+imageUrl(key);
    const bytes=readFileSync(file);
    assert.equal(bytes.toString("ascii",8,12),"WEBP",key);
    assert.equal(bytes.readUInt32LE(4)+8,bytes.length,key);
    const {data,info}=await sharp(bytes).extractChannel("alpha").raw().toBuffer({resolveWithObject:true});
    assert.ok(info.width===info.height&&data.includes(0)&&data.includes(255),key);
  }
});

test("Chinese, English, FMA and common student queries find the intended structure",()=>{
  unique(all.flatMap(p=>p.fma?[p.fma]:[]),"FMA codes");
  for(const p of all){
    const queries=new Set([p.name,p.en,labelFor(p),english(p)]);
    if(p.fma){
      assert.match(p.fma,/^FMA[0-9]+$/,p.id);
      queries.add(p.fma.toLowerCase().replace("fma","Fma-"));
    }
    for(const query of queries){
      const results=catalog.search(query,p.species);
      assert.equal(results[0]?.id,p.id,query+" in "+p.species);
      assert.ok(results.every(q=>q.species===p.species),query);
    }
  }
  for(const [id,terms] of Object.entries({...fishAliases,...frogAliases,...birdAliases,...ratAliases,...locustAliases,...wormAliases})){
    const p=part(id);
    for(const term of terms.split(/\s+/)){
      assert.ok(catalog.search(term,p.species).includes(p),term+" → "+id);
    }
  }
  const queries:Record<string,string[]>={
    舟状骨:["scaphoid-l","scaphoid-r"],手掌:["metacarpal-l1","metacarpal-r5"],
    左食指:["finger-l2-proximal"],右无名指:["finger-r4-middle"],
    头骨:["frontal-bone"],颈椎:["c1","c2"],下巴:["jaw"],肺叶:["lung-l-upper","lung-r-middle"],
    小肠:["duodenum","jejunum","ileum"],胃部:["stomach"],心肌:["heart"],
    大肠:["ascending-colon","transverse-colon","descending-colon","rectum"],肾脏:["kidney-l","kidney-r"],
    骨盆:["hip-l","hip-r","sacrum"],膝盖:["patella-l","patella-r"],
    眼球:["lens-l","cornea-r","iris-r","sclera-l"],脑干:["midbrain","pons","medulla"],
    脑叶:["frontal-l","parietal-r","occipital-l","temporal-r"],
    椎基底动脉:["basilar"],大脑动脉环:["acom","pcom-r","pca-l","aca-r"],
    左房室瓣:["mitral"],右房室瓣:["tricuspid"],脑室:["brain","lateral-ventricle-r"],
    " ＬＥＦＴ＿ＩＲＩＳ ":["iris-l"],"RIGHT.main-bronchus":["bronchus-r"],
    鱼鳔:["fish-bladder"],鱼腮:["fish-filaments"],偶鳍:["fish-pectoral","fish-pelvic"],
    脚蹼:["frog-web"],三腔心:["frog-ventricle"],耳膜:["frog-tympanum"],大鼠:["rat-skeleton","rat-skull"],
    嗉囊:["bird-crop"],翼尖:["bird-primaries"],门齿:["rat-jaw"],
    刚毛:["worm-setae"],肌胃:["worm-gizzard","bird-gizzard"],后翅:["locust-hindwing"],
  };
  for(const [query,expected] of Object.entries(queries)){
    const found=catalog.search(query);
    for(const id of expected)assert.ok(found.includes(part(id)),query+" → "+id);
  }
  const unrelated:Record<string,string[]>={
    大脑:["cerebellum","pons","medulla"],手腕:["finger-r3-middle","finger-l5-distal"],
    脚趾:["calcaneus-l","talus-r"],眼球:["lacrimal-l","eye-r"],
  };
  for(const [query,excluded] of Object.entries(unrelated)){
    const found=catalog.search(query,"human");
    for(const id of excluded)assert.ok(!found.includes(part(id)),query+" → "+id);
  }
  assert.deepEqual(catalog.search(" － . _ "),[]);
});

test("paired structures agree on anatomical side, eye tissue identity and the midsagittal plane",()=>{
  for(const p of all){
    const side=p.id.match(/-([lr])(?=$|-|\d)/)?.[1];
    const en=p.en.toLowerCase().match(/\b(left|right)\b/)?.[1];
    if(en)assert.ok(p.name.startsWith(en==="left"?"左":"右"),p.id);
    for(const tag of ["left","right"]){
      if(p.tags.includes(tag))assert.ok(p.name.startsWith(tag==="left"?"左":"右"),p.id);
    }
    if(!side)continue;
    const sign=side==="l"?1:-1;
    assert.ok(p.name.startsWith(sign===1?"左":"右"),p.id);
    // Restrict the half-space check to tissues that do not cross the midline.
    if(p.system==="eye"||p.tags.includes("hand")||/^costal-/.test(p.id)){
      assert.ok(sign*p.center[0]>p.size[0]/2,p.id+" spans both sides");
    }
    if(side!=="l")continue;
    const other=byId.get(p.id.replace(/-l(?=$|-|\d)/,"-r"));
    if(!other)continue; // Some source structures are unilateral.
    assert.equal(p.name.slice(1),other.name.slice(1),p.id);
    assert.equal(p.en.toLowerCase().replace(/\bleft\b/,"right"),other.en.toLowerCase(),p.id);
    // A right-facing quadruped has its right flank toward the viewer (+Z).
    // Human and ventral frog specimens use +X for anatomical left.
    if(p.species==="rat")assert.ok(p.center[2]<0&&other.center[2]>0,p.id);
    else assert.ok(p.center[0]>other.center[0],p.id);
  }
  // Numeric identifiers independently pin down the otherwise ambiguous parent IDs in BodyParts3D.
  for(const [base,zh,left,right] of [
    ["cornea","角膜",58240,58239],["iris","虹膜",58237,58236],["lens","晶状体",58243,58242],
    ["sclera","巩膜",58272,58271],["choroid","脉络膜",58300,58299],
    ["vitreous","玻璃体",58829,58828],["eyeball","晶状体悬韧带",58840,58839],
    ["lacrimal","泪腺",59103,59102],
  ] as const){
    for(const [side,prefix,fma] of [["l","左",left],["r","右",right]] as const){
      const p=part(base+"-"+side);
      assert.equal(p.name,prefix+zh);
      assert.equal(p.fma,"FMA"+fma,p.id);
    }
  }
  assert.equal(part("anterior-chamber-l").fma,"FMA58082");
  for(const side of ["l","r"]){
    const depths=["cornea","iris","lens","vitreous"].map(base=>part(base+"-"+side).center[2]);
    assert.ok(depths.every((z,i)=>i===0||z<depths[i-1]),"Optical order "+side);
  }
});

function checkView(view:SceneView){
  unique(view.ids,view.preset);
  assert.ok(view.ids.includes(view.selected),view.selected);
  assert.ok(view.ids.every(id=>part(id).species===view.species),view.preset);
}

test("each preset selects its primary part, fits visible content and uses valid opacity and label IDs",()=>{
  const animalHints:Record<string,string[]>={...fishHints,...frogHints,...birdHints,...ratHints,...locustHints,...wormHints};
  for(const section of sections){
    const view=catalog.preset(section.id,7);
    checkView(view);
    assert.equal(view.preset,section.id);
    assert.equal(view.species,section.species??"human",section.id);
    assert.equal(view.cameraId,7);
    assert.equal(view.selected,section.primary,section.id);
    members(view.ids,ids(groups[section.id]),section.id);
    assert.equal(layerState(section,view,catalog),"visible",section.id);
    assert.ok(view.fitting.includes(section.primary),section.id);
    for(const id of [...view.fitting,...(animalHints[section.id]??[])]){
      assert.ok(view.ids.includes(id),section.id+" → "+id);
    }
    for(const [id,value] of Object.entries(view.opacity)){
      assert.ok(view.ids.includes(id)&&value>0&&value<=1,section.id+" → "+id);
    }
  }
});

test("left and right hand presets carry the correct eight carpals, five metacarpals and fourteen phalanges",()=>{
  for(const [name,side,tag] of [["hand","r","right"],["hand-left","l","left"]]){
    const hand=catalog.preset(name);
    assert.ok(hand.hand);
    const expected=["scaphoid","lunate","triquetral","pisiform","trapezium","trapezoid","capitate","hamate"]
      .map(base=>base+"-"+side);
    for(let i=1;i<=5;i++){
      expected.push("metacarpal-"+side+i,"finger-"+side+i+"-proximal","finger-"+side+i+"-distal");
      if(i!==1)expected.push("finger-"+side+i+"-middle");
    }
    members(hand.ids,expected,name);
    const search=catalog.search(side==="l"?"左手":"右手","human");
    members(ids(search.filter(p=>p.tags.includes("hand"))),expected,name+" search");
    assert.ok(search.every(p=>!p.tags.includes(side==="l"?"right":"left")),name);
    for(const p of groups[name]){
      assert.ok(p.tags.includes(tag)&&p.tags.includes("hand"),p.id);
      assert.equal(catalog.section(p),name,p.id);
      assert.ok(groups.bone.includes(p),p.id);
    }
  }
});

test("layer toggles preserve selection, handle partial groups and switch animals without mixed species",()=>{
  const lung=catalog.preset("lung");
  const bone=sectionById("bone");
  assert.equal(layerState(bone,lung,catalog),"hidden");
  const composite=toggleLayer(lung,bone,catalog);
  members(composite.ids,[...lung.ids,...ids(groups.bone)],"overlay");
  assert.equal(composite.selected,lung.selected);
  const partial=removePart(composite,"sternum");
  assert.equal(layerState(bone,partial,catalog),"partial");
  const restored=toggleLayer(partial,bone,catalog);
  members(restored.ids,composite.ids,"complete missing members");
  const bones=toggleLayer(restored,sectionById("lung"),catalog);
  checkView(bones);
  members(bones.ids,ids(groups.bone),"hide lung");
  assert.deepEqual(toggleLayer(bones,bone,catalog),bones,"keep the last group visible");
  const both=toggleLayer(catalog.preset("hand"),sectionById("hand-left"),catalog);
  members(both.ids,[...ids(groups.hand),...ids(groups["hand-left"])],"both hands");
  assert.equal(both.hand,false);
  for(const species of speciesOptions.filter(s=>s.id!=="human")){
    let current=composite;
    for(const group of sectionsFor(species.id)){
      current=toggleLayer(current,group,catalog);
      checkView(current);
      members(current.ids,ids(groups[group.id]),group.id);
    }
    assert.equal(toggleLayer(current,bone,catalog).species,"human");
  }
});

test("jump, hide and isolate work for every human and animal part, including the composite heart",()=>{
  const heart=ids(groups.heart.filter(p=>p.tags.includes("cardiac")));
  assert.ok(["heart","atrium-r","atrium-l","ventricle-r","ventricle-l"].every(id=>heart.includes(id)));
  for(const p of all){
    const other=catalog.preset(p.species==="human"?"fish-overview":"overview");
    const view=catalog.jump(p.id,other);
    checkView(view);
    assert.equal(view.selected,p.id);
    assert.equal(view.opacity[p.id],undefined,p.id);
    for(const [id,value] of Object.entries(view.opacity)){
      assert.ok(view.ids.includes(id)&&value>0&&value<=1,p.id+" → "+id);
    }
    assert.equal(view.preset,catalog.section(p),p.id);
    const solo=isolate({...view,clip:{axis:"x",reverse:false,value:.5}},catalog);
    checkView(solo);
    assert.equal(solo.clip,null);
    assert.deepEqual(solo.opacity,{});
    members(solo.ids,p.id==="heart"?heart:[p.id],p.id);
    members(solo.fitting,solo.ids,p.id);
    const hidden=removePart(view,p.id);
    checkView(hidden);
    if(view.ids.length===1)assert.deepEqual(hidden,view);
    else assert.ok(!hidden.ids.includes(p.id),p.id);
  }
});

test("focusing internal organs reveals the selection through overlapping tissue",()=>{
  for(const [target,occluder] of [
    ["mitral","heart"],["ventricle-r","heart"],["bronchi-r","lung-r-upper"],
    ["lens-l","cornea-l"],["lateral-ventricle-r","frontal-r"],
  ]){
    const next=catalog.jump(target,catalog.preset("bone"));
    assert.equal(next.selected,target);
    assert.ok(next.opacity[occluder]>0&&next.opacity[occluder]<1,target+" behind "+occluder);
    assert.equal(next.opacity[target],undefined,target);
  }
});

test("lesson presets contain each step and quiz indices resolve to the intended answers",()=>{
  // Pin the original questions by meaning, allowing reordered options and additional lessons.
  const answers:Record<string,string>={
    wrist:"5 块",skeleton:"胸骨",breath:"右肺",blood:"左心室",digestion:"十二指肠",
    urine:"输尿管",brain:"枕叶",valves:"二尖瓣",vision:"晶状体",axis:"寰椎",vertebrobasilar:"基底动脉",
    "fish-fins":"胸鳍和腹鳍","fish-gas":"鳃丝上的鳃小片","fish-depth":"减小",
    "fish-gut":"肠","fish-swim":"两侧肌肉交替收缩","fish-sight":"视神经",
    "frog-swim":"后足趾间的蹼","frog-chambers":"两个心房、一个心室","frog-route":"胃",
    "bird-feathers":"次级飞羽","bird-air":"肺","bird-grain":"肌胃","rat-incisors":"门齿","rat-rib-path":"胸椎",
    "worm-find-head":"前端的口","worm-food":"肌胃","worm-move":"变细并伸长",
    "locust-legs":"股节","locust-air":"气门","locust-gut":"马氏管",
  };
  unique(lessons.map(l=>l.id),"lesson IDs");
  for(const [id,correct] of Object.entries(answers)){
    const lesson=lessons.find(l=>l.id===id);
    assert.ok(lesson,id);
    assert.equal(lesson.options[lesson.answer],correct,id);
  }
  for(const l of lessons){
    const view=catalog.preset(l.section);
    assert.equal(view.preset,l.section,l.id);
    assert.ok(l.ids.length>0,l.id);
    unique(l.ids,l.id);
    assert.equal(lessonView(catalog,l,"",0).selected,l.ids[0],l.id);
    for(const id of l.ids){
      assert.ok(view.ids.includes(id),l.id+" → "+id);
      const step=lessonView(catalog,l,id,12);
      checkView(step);
      assert.equal(step.cameraId,12,l.id);
      assert.equal(step.selected,id,l.id);
      assert.deepEqual(step.fitting,l.ids,l.id);
      assert.equal(step.opacity[id],undefined,l.id);
      members(step.ids,view.ids,l.id);
      for(const [key,value] of Object.entries(step.opacity)){
        assert.ok(step.ids.includes(key)&&value>0&&value<=1,l.id+" → "+key);
      }
    }
    for(const text of [l.name,l.level,l.topic,l.title,l.note,l.why,...l.options]){
      assert.ok(text.trim(),l.id);
    }
    assert.equal(l.options.length,3,l.id);
    unique(l.options,l.id);
    assert.ok(Number.isInteger(l.answer)&&l.answer>=0&&l.answer<l.options.length,l.id);
    const ref=new URL(sourceUrl(l.ref));
    assert.equal(ref.protocol,"https:",l.id);
    assert.ok(sourceName(l.ref).trim(),l.id);
    if(view.species!=="human")assert.ok(animalSources.some(s=>s.url===l.ref),l.id);
    else assert.ok(ref.hostname==="openstax.org"&&ref.pathname.endsWith("/"+l.ref),l.id);
  }
});
