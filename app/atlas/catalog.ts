import {core} from "./core";
import {fishAliases,fishSections,fishSpecies} from "./fish";
import {frogAliases,frogSections,frogSpecies} from "./frog";
import {birdAliases,birdSections,birdSpecies} from "./bird";
import {locustAliases,locustSections,locustSpecies} from "./locust";
import {wormAliases,wormSections,wormSpecies} from "./worm";
import {ratAliases,ratSections,ratSpecies} from "./rat";
export {core} from "./core";
import {assetRoot} from "./resources";
export {assetRoot};
export type Vec3 = [number, number, number];
export interface Part {
  id:string; name:string; en:string; system:string; file:string; color:string; species:string;
  tags:string[]; center:Vec3; size:Vec3; point:Vec3; triangles:number;
  source:"bp3d"|"illustration"|"nih"; fma?:string;
}
export interface IndexData {parts:Part[];packages:Record<string,{hash:string;size:number}>}
export type PlaneAxis = "x"|"y"|"z";
export type SceneView = {
  species:string; preset:string; ids:string[]; selected:string;topic?:string;
  opacity:Record<string,number>; clip:{axis:PlaneAxis;value:number;reverse:boolean}|null;
  fitting:string[]; cameraId:number; hand:boolean;
};
export interface Section {id:string;name:string;en:string;image:string;primary:string;match:(p:Part)=>boolean;species?:string;hiding?:string[]}
const system=(id:string,name:string,en:string,primary:string,image=id):Section=>({id,name,en,image,primary,match:p=>p.system===id});
export const speciesOptions=[
  {id:"human",name:"人体解剖",en:"Human",image:"bone"},
  fishSpecies,frogSpecies,birdSpecies,ratSpecies,locustSpecies,wormSpecies
];
const has=(part:Part,tag:string)=>part.tags.includes(tag);
export const handPart=(p:Part)=>p.system==="bone"&&has(p,"hand")&&has(p,"right");
const leftHandPart=(p:Part)=>p.system==="bone"&&has(p,"hand")&&has(p,"left");
export const sections:Section[]=[
 {id:"overview",name:"人体总览",en:"Overview",primary:"heart",image:"body",match:core},
 {id:"hand",name:"手部骨骼",en:"Hand & wrist",primary:"scaphoid-r",image:"hand",match:handPart},
 {id:"hand-left",name:"左手骨骼",en:"Left hand & wrist",primary:"scaphoid-l",image:"hand-left",match:leftHandPart},
 system("bone","骨骼系统","Skeleton","sternum"),
 system("muscle","肌肉与筋膜","Muscles","pectoral-r"),
 system("heart","心脏与肺血管","Heart","heart"),
 system("lung","呼吸系统","Respiratory","lung-r-upper"),
 system("digest","消化系统","Digestive","stomach"),
 system("neural","神经系统","Nervous","frontal-l"),
 system("artery","动脉","Arteries","abdominal-aorta"),
 system("vein","静脉","Veins","ivc"),
 system("urinary","泌尿系统","Urinary","kidney-r"),
 system("eye","眼及附属结构","Eye","iris-l"),
 system("endocrine","内分泌腺","Endocrine","adrenal-l"),
 system("immune","免疫器官","Immune","thymus"),
 ...fishSections,...frogSections,
 {id:"frog-body",name:"身体外壳",en:"Body shell",image:"frog-body",species:"frog",primary:"frog-body",match:p=>p.id==="frog-body"},
 {id:"frog-organs",name:"内脏组合",en:"Organ assembly",image:"frog-organs",species:"frog",primary:"frog-organs",match:p=>p.id==="frog-organs"},
 ...birdSections,...ratSections,
 {id:"rat-skeleton",name:"完整扫描原件",en:"Original scan",image:"rat-skeleton",species:"rat",primary:"rat-skeleton",match:p=>p.id==="rat-skeleton"},
 ...locustSections,...wormSections,
];
export const sectionsFor=(species:string)=>sections.filter(g=>(g.species??"human")===species);
export const sectionById=(id:string)=>sections.find(s=>s.id===id)??sections[0];
export const imageUrl=(id:string)=>assetRoot+"/images/"+id+".webp";
export const atlasTitle=(id:string)=>sections.find(g=>g.id===id)?.name??"自由组合";
export function labelFor(p:Part){
  if(p.id==="heart")return "心脏";
  if(p.id.startsWith("ventricle-"))return p.name.slice(0,3);
  return p.name;
}
export function english(p:Part){
 const name=p.id==="heart"?"Heart":p.en;
 return name.charAt(0).toUpperCase()+name.slice(1);
}
const compact=(s:string)=>s.normalize("NFKC").toLowerCase().replace(/[\s._－-]+/g,"");
const extra:Record<string,string>={
 ...fishAliases,...frogAliases,...birdAliases,...ratAliases,...locustAliases,...wormAliases,
 "c1":"寰椎 颈椎","c2":"枢椎 颈椎","ivc":"下腔静脉","svc":"上腔静脉",
 "duodenum":"小肠 十二指肠","jejunum":"小肠 空肠","ileum":"小肠 回肠","ileocecal":"回盲部 盲肠 回盲交界",
 "scaphoid-l":"舟状骨 手部 左手 手腕",
 heart:"心肌 心脏 心室肌壁 heart myocardium","mitral":"左房室瓣","tricuspid":"右房室瓣","scaphoid-r":"舟状骨 手部 手腕",
 "brain":"脑室","jaw":"下巴 颌骨","frontal-bone":"头骨 头颅 颅骨","stomach":"胃部",
 "basilar":"基底动脉 椎基底动脉 basilar artery","acom":"前交通动脉 大脑动脉环 Willis 环",
 "patella-r":"右膝盖 膝盖骨","patella-l":"左膝盖 膝盖骨","appendix":"阑尾 大肠",
 "kidney-r":"肾脏 右肾脏","kidney-l":"肾脏 左肾脏","rectum":"大肠 直肠",
};
const synonyms=(p:Part)=>[
  extra[p.id]??"",p.name.replace("示指","食指").replace("环指","无名指"),p.fma??"",
  has(p,"hand")?(has(p,"left")?"左手 左手骨 left hand":"右手 右手骨 right hand")+" 手部 手骨 hand":"",
  has(p,"palm")?"手掌 掌心":"",has(p,"foot")?"足骨 足部 foot":"",has(p,"toe")?"脚趾 趾骨 toe":"",
  has(p,"carpal")?"手腕 腕骨 wrist carpus":"",has(p,"phalanx")?"手指 指骨 phalanx":"",
  has(p,"skull")?"颅骨 头骨 头部 skull":"",has(p,"spine")?"脊椎 脊柱 spine":"",has(p,"brain")?"脑部 brain":"",
  /^(frontal|temporal|parietal|occipital|insula)-[lr]$/.test(p.id)?"大脑 脑叶 大脑皮层 大脑皮质 大脑半球 cerebrum":"",
  ["pons","medulla","midbrain"].includes(p.id)?"脑干 brainstem":"",
  p.system==="eye"&&!/^(lacrimal|eye)-/.test(p.id)?"眼球 眼睛 eyeball":"",
  p.system==="bone"&&has(p,"pelvis")?"骨盆 pelvis":"",
  p.id.endsWith("-colon")||p.id==="ileocecal"?"大肠 large intestine":"",
  /^(pcom|pca|aca)-/.test(p.id)?"大脑动脉环 Willis 环":"",
  has(p,"rib")?"胸廓 rib":"",has(p,"knee")?"膝关节 knee":"",has(p,"lobes")?"肺脏 lungs 肺叶":"",
  sections.find(g=>g.id===p.system)?.name??"",speciesOptions.find(s=>s.id===p.species)?.name??""
].join("|");
export class Catalog{
 readonly all:Part[]; readonly byId:Map<string,Part>;readonly groups:Record<string,Part[]>;readonly packages:IndexData["packages"];
 private searchKeys:{part:Part;zh:string;en:string;aliases:string}[];
 constructor(index:IndexData){
  this.all=index.parts;this.packages=index.packages;this.byId=new Map(this.all.map(p=>[p.id,p]));
  this.groups=Object.fromEntries(sections.map(s=>[s.id,this.all.filter(p=>p.species===(s.species??"human")&&s.match(p))]));
  this.searchKeys=this.all.map(part=>({part,zh:compact(part.name),en:compact(part.en),aliases:compact(synonyms(part))}));
 }
 section(p:Part){
  if(handPart(p))return "hand";
  if(leftHandPart(p))return "hand-left";
  return p.source==="nih"&&p.file!=="rat-study"?p.id:p.system;
 }
 search(query:string,species?:string){
  const q=compact(query);
  if(!q)return [];
  return this.searchKeys.filter(item=>!species||item.part.species===species).map(({part,zh,en,aliases})=>({
   part,rank:zh===q||en===q||labelFor(part)===q?0:zh.startsWith(q)||en.startsWith(q)?1:zh.includes(q)||en.includes(q)?2:aliases.includes(q)?3:9,
  })).filter(a=>a.rank<9).sort((a,b)=>a.rank-b.rank).map(a=>a.part);
 }
 preset(id:string,nonce=0):SceneView{
  const group=sectionById(id),items=this.groups[group.id],ids=items.map(p=>p.id);
  const special:Record<string,Record<string,number>>={
    lung:{diaphragm:.48},heart:{"pa-l":.4,"pa-r":.4,"pv-upper-l":.35,"pv-upper-r":.35,"pv-lower-l":.35,"pv-lower-r":.35},
    eye:{"cornea-l":.25,"cornea-r":.25,"eye-l":.4,"eye-r":.4,"anterior-chamber-l":.2},
  };
  const fit=group.id==="overview"?items.filter(p=>p.center[1]>830&&Math.abs(p.center[0])<230&&p.size[1]<450&&!has(p,"forearm")):
    group.id==="heart"?items.filter(p=>has(p,"cardiac")):group.id==="neural"?items.filter(p=>has(p,"brain")):
    group.id==="eye"?items.filter(p=>has(p,"left")):items;
  return {species:group.species??"human",ids,preset:group.id,selected:ids.includes(group.primary)?group.primary:ids[0],opacity:special[id]??{},clip:null,fitting:(fit.length?fit:items).map(p=>p.id),cameraId:nonce,hand:group.id==="hand"||group.id==="hand-left"};
 }
 jump(id:string,current:SceneView,focus=true):SceneView{
  const p=this.byId.get(id);if(!p)return current;
  const next=current.ids.includes(id)?current:this.preset(this.section(p),current.cameraId+1);
  const opacity={...next.opacity}; delete opacity[id];
  // Keep internal targets visible when coming from a search, link or note.
  if(focus){
    if(p.system==="heart"&&(has(p,"valve")||/^(ventricle|atrium)-/.test(id))){
      for(const q of this.groups.heart)if(q.id!==id&&next.ids.includes(q.id))opacity[q.id]=.15;
    }
    if(p.system==="eye"||p.system==="neural"||p.system==="lung"&&!has(p,"lobes")){
      for(const q of this.groups[p.system])if(q.id!==id&&next.ids.includes(q.id))opacity[q.id]=.18;
    }
  }
  const fitKeys=id==="heart"?this.groups.heart.filter(p=>has(p,"cardiac")).map(p=>p.id):[id];
  const ids=next.ids.includes(id)?next.ids:[...next.ids,id];
  return {...next,ids,opacity,selected:id,clip:focus?null:next.clip,...(focus?{cameraId:current.cameraId+1,fitting:fitKeys}:null)};
 }
}
export function layerState(section:Section,view:SceneView,catalog:Catalog){
 const ids=catalog.groups[section.id],active=new Set(view.ids);
 const count=ids.filter(g=>active.has(g.id)).length;
 return count===0?"hidden":count===ids.length?"visible":"partial";
}
// Keep the current close-up when the subject is still present. If all
// landmarks framing the view disappear, fit the remaining visible anatomy.
function reframeIfNeeded(view:SceneView,visible:string[]){
 const active=new Set(visible);
 return view.fitting.some(id=>active.has(id))?{}:{fitting:visible,clip:null,cameraId:view.cameraId+1};
}
export function toggleLayer(view:SceneView,section:Section,catalog:Catalog):SceneView{
 if(section.id==="overview"||view.species!==(section.species??"human")||view.species!=="human")return catalog.preset(section.id,view.cameraId+1);
 const ids=new Set(view.ids),group=catalog.groups[section.id];
 const show=!group.every(g=>ids.has(g.id));
 group.forEach(g=>show?ids.add(g.id):ids.delete(g.id));
 if(ids.size===0)return view;
 const selected=ids.has(view.selected)?view.selected:ids.values().next().value!;
 const hand=view.hand&&[...ids].every(id=>catalog.byId.get(id)?.tags.includes("hand"));
 if(view.hand&&show&&section.id!==view.preset)return {...view,preset:"custom",ids:[...ids],selected,hand:false,fitting:[...ids],cameraId:view.cameraId+1};
 const visible=[...ids];
 return {...view,preset:"custom",ids:visible,selected,hand,...reframeIfNeeded(view,visible)};
}
export function isolate(view:SceneView,catalog:Catalog){
 const target=catalog.byId.get(view.selected);
 if(!target)return view;
 const ids=target.id==="heart"?catalog.groups.heart.filter(p=>p.tags.includes("cardiac")).map(p=>p.id):[target.id];
 return {...view,preset:"custom",clip:null,ids,opacity:{},fitting:ids,cameraId:view.cameraId+1};
}
export function removePart(view:SceneView,id:string){
 if(view.ids.length<2||!view.ids.includes(id))return view;
 const ids=view.ids.filter(i=>i!==id);
 return {...view,preset:"custom",ids,selected:view.selected===id?ids[0]:view.selected,...reframeIfNeeded(view,ids)};
}
