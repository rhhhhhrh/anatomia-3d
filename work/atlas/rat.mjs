// NIH 3DPX-000361 v2. The 100k model is one connected surface, including
// its joints. These are teaching regions on that surface, not bone masks.
// +X rostral, +Y dorsal, +Z towards the viewer in the original side view.
import {animals} from "./animals.mjs";
import {describe} from "./mesh.mjs";
import {ratSections} from "../../app/atlas/rat.ts";

export const ratCredit="Rat Skeleton by rednasnai, NIH 3D 3DPX-000361 v2, https://3d.nih.gov/entries/361?version=2, CC BY. Reoriented, lit, grouped into approximate educational regions and recolored. All original triangles retained.";
export const ratPosterGroups=Object.fromEntries(ratSections.map(s=>[s.id,s.match]));

// Approximate tag targets. Each is snapped to an actual vertex of its region.
const regions={
 skull:["head","颅骨区","Cranium and upper jaw","#f2debf",[74,9,10]],
 jaw:["head","下颌区","Mandible","#d9966e",[72,-9,7]],
 neck:["trunk","颈椎区","Cervical spine","#d5b997",[53,7,3]],
 spine:["trunk","胸椎区","Thoracic spine","#edcf9e",[3,17,4]],
 loin:["trunk","腰椎区","Lumbar spine","#e5b37e",[-29,17,5]],
 base:["trunk","骶椎与尾根","Sacral and proximal caudal spine","#cd956f",[-90,6,6]],
 ribs:["trunk","肋骨区","Ribs and costal arches","#ede1ca",[7,0,20]],
 sternum:["trunk","胸骨区","Sternum","#d29b73",[16,-16,2]],
 shoulder:["fore","肩胛骨区","Scapula","#a2cccb",[36,10,9]],
 clavicle:["fore","锁骨区","Clavicles","#d4bc91",[48,-5,6]],
 humerus:["fore","肱骨区","Upper arm","#d6e4dd",[42,-4,14]],
 forearm:["fore","前臂区","Radius and ulna","#a3c6ca",[37,-10,19]],
 paw:["fore","前足区","Wrist and forepaw","#c8ddd4",[59,-8,19]],
 pelvis:["hind","骨盆区","Pelvic girdle","#d9a985",[-58,12,9]],
 thigh:["hind","股骨区","Femur","#f1d5b0",[-59,0,17]],
 shank:["hind","小腿区","Tibia and fibula","#d6a581",[-60,-14,19]],
 ankle:["hind","踝与后足残段","Ankle and partial hindfoot","#e8c6a6",[-91,-17,15]],
};

// Interior landmarks verified in lateral and ventral views. Do not classify
// the ambiguous joint seams by boxes. Grow the regions along shared edges.
function seed(x,y,z){
 const a=Math.abs(z);
 if(x>54){
  if(a>12&&y<-4&&x>55)return "paw";
  if(x>66&&x<76&&a>4&&a<9&&y<-.2)return "jaw";
  if(a<11&&((x>60&&x<69&&y<-.8)||(x>63&&x<78&&y<-7)||(x>=77&&x<88&&y<-12)))return "jaw";
  if((x>60&&y>5)||(x>70&&y>-3.8)||(x>82&&y>-10.5)||(x>90&&y>-13))return "skull";
  return;
 }
 if(x<-43){
  const d=Math.abs(z-2);
  if(y<-7){
   if(x<-86)return "ankle";
   if(x>-81&&y<-10&&x<-52)return "shank";
   if(x>-63&&x<-54&&y<-8&&d>17)return "shank";
  }
  if((x<-87&&y>0&&d<3)||(x<-55&&y>4&&d<2.5)||(x<-73&&y>8&&d<4))return "base";
  if(x>-74&&y>-5&&y<8&&d>11)return "thigh";
  if(x<-70&&x>-85&&y>-6&&y<3&&d>4&&d<9)return "pelvis";
  if(x<-74&&x>-86&&y>3&&y<7&&d>6.8&&d<9.2)return "pelvis";
  if(x>=-70&&x<-55&&y>6&&d>6.8&&d<10)return "pelvis";
  if(x>=-55&&x<-47&&d>8.8&&y>11)return "pelvis";
  if(x>-49&&y>8&&d<4)return "loin";
  return;
 }
 if(x>24&&y<-3&&a>12){
  if(x<52.5&&(z<-17.5||z>13&&y<-8))return "forearm";
 }
 if(x>27&&x<46&&a>3&&y>Math.max(4,16-.26*x))return "shoulder";
 if(x>45&&a>2&&a<8&&y<-5)return "clavicle";
 if(x>35&&x<49&&((z>9&&z<15&&y<-.5&&y>-6)||(z<-11&&z>-17.5&&y<1.8&&y>-3.6)))return "humerus";
 if(x>40&&x<53&&a<2.8&&y>-4&&(x>44||y<4.5))return "neck";
 if(a<1.8&&((x>0&&x<37&&y<-12.5)||(x>=37&&x<44&&y<-10)))return "sternum";
 if(x<-7&&y>10&&a<4.5)return "loin";
 if(x>-3&&x<36&&a<2.7&&(x<26||y<6)&&y>Math.min(10,13-.55*x))return "spine";
 if(x>-14&&x<39&&a>5&&y<13.5&&(x<23||a<(x<32?12:10)&&y<4))return "ribs";
}

function separate({p,t}){
 const count=t.length/3,vertices=p.length/3,centers=new Float32Array(t.length);
 const owner=Array(count),near=Array.from({length:count},()=>[]);
 const edges=new Map(),cost=new Float64Array(count).fill(Infinity),queue=[];
 for(let k=0;k<count;k++){
  const i=3*k;
  for(let j=0;j<3;j++){
   const a=t[i+j],b=t[i+(j+1)%3],key=Math.min(a,b)*vertices+Math.max(a,b);
   const other=edges.get(key);
   if(other===undefined)edges.set(key,k);
   else{near[k].push(other);near[other].push(k)}
   centers[i+j]=(p[t[i]*3+j]+p[t[i+1]*3+j]+p[t[i+2]*3+j])/3;
  }
  owner[k]=seed(centers[i],centers[i+1],centers[i+2]);
  if(owner[k]){queue.push(k);cost[k]=0}
 }
 // Weighted multi-source shortest paths across the triangle surface. A rib
 // cannot jump onto an overlapping limb just because their projections meet.
 for(let q=0;q<queue.length;q++){
  const k=queue[q],i=k*3;
  for(const other of near[k]){
   if(cost[other]<=cost[k])continue;
   const j=other*3;
   const next=cost[k]+Math.hypot(centers[i]-centers[j],centers[i+1]-centers[j+1],centers[i+2]-centers[j+2]);
   if(next<cost[other]){cost[other]=next;owner[other]=owner[k];queue.push(other)}
  }
 }
 // Smooth isolated single-face assignments at seams without moving, adding or
 // deleting vertices. Reassign only a strict edge majority in passes.
 for(let pass=0;pass<4;pass++){
  const next=owner.slice();
  for(let k=0;k<count;k++){
   const edges=near[k];
   if(edges.length!==3)continue;
   const a=owner[edges[0]],b=owner[edges[1]],c=owner[edges[2]];
   if(a===b||a===c)next[k]=a;
   else if(b===c)next[k]=b;
  }
  for(let k=0;k<count;k++)owner[k]=next[k];
 }
 return owner;
}

// Paired regions lie wholly on opposite sides of z=0. Verify this for
// every triangle before naming a side. The rotated scan is right-handed.
const opposite={
 ribs:[5,0,-19],shoulder:[36,12,-9],humerus:[42,-.1,-14],
 forearm:[37,-5,-21],paw:[59,-9,-17],thigh:[-59,0,-13],
 shank:[-60,-14,-11],ankle:[-91,-17,-9],
};
export function rat(scan=animals().find(g=>g.id==="rat-skeleton")){
 if(scan?.id!=="rat-skeleton"||scan.p.length!==49645*3||scan.t.length!==300000)throw Error("Rat scan changed. Check landmarks before rebuilding.");
 const owner=separate(scan),groups=new Map();
 for(const [key,[group,name,en,color,target]] of Object.entries(regions)){
  const add=(suffix,zh,english,point)=>groups.set(key+suffix,{group,name:zh,en:english,color,target:point,faces:[]});
  if(opposite[key]){
   add("-r","右"+name,"Right "+en.toLowerCase(),target);
   add("-l","左"+name,"Left "+en.toLowerCase(),opposite[key]);
  }else add("",name,en,target);
 }
 for(let i=0;i<scan.t.length;i+=3){
  const key=owner[i/3];
  let suffix="";
  if(opposite[key]){
   const side=Math.sign(scan.p[3*scan.t[i]+2]);
   for(let j=0;j<3;j++)if(scan.p[3*scan.t[i+j]+2]*side<=0)throw Error("Ambiguous side: "+key);
   suffix=side>0?"-r":"-l";
  }
  const region=groups.get(key+suffix);
  if(!region)throw Error("Unassigned rat face: "+i/3);
  region.faces.push(i);
 }
 return [...groups].map(([key,{group,name,en,color,target,faces}])=>{
  const map=new Map(),p=[],n=[],ao=[],t=[];
  let closest=Infinity,point;
  for(const face of faces){
   for(let j=0;j<3;j++){
    const v=scan.t[face+j],i=3*v;
    if(!map.has(v)){
     const x=scan.p[i],y=scan.p[i+1],z=scan.p[i+2];
     const d=Math.hypot(x-target[0],y-target[1],z-target[2]);
     if(d<closest){closest=d;point=[x,y,z]}
     map.set(v,map.size);p.push(x,y,z);n.push(scan.n[i],scan.n[i+1],scan.n[i+2]);ao.push(scan.ao[v]);
    }
    t.push(map.get(v));
   }
  }
  const system="rat-"+group;
  const part={id:"rat-"+key,species:"rat",system,name,en,color,tags:["rat","rat-overview",system],
   source:"nih",file:"rat-study",p:new Float32Array(p),n:new Float32Array(n),ao:new Uint8Array(ao),t:new Uint16Array(t)};
  describe(part);part.point=point;
  return part;
 });
}
