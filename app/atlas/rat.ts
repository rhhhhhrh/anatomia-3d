import type {Section} from "./catalog";
import type {Lesson} from "./learning";

export const ratSpecies={id:"rat",name:"大鼠骨骼",en:"Rat",image:"rat-overview"};
const ids=(keys:string)=>keys.split(" ").map(k=>"rat-"+k);

function section(key:string,name:string,en:string,primary:string):Section{
  const id="rat-"+key;
  return {id,name,en,image:id,species:"rat",primary:"rat-"+primary,
    match:p=>p.species==="rat"&&p.file==="rat-study"&&(key==="overview"||p.system===id)};
}

// The original rat-skeleton remains a separate, undivided reference.
export const ratSections:Section[]=[
  section("overview","骨骼分区总览","Skeletal regions","skull"),
  section("head","颅骨与下颌","Skull and mandible","jaw"),
  section("trunk","脊柱与胸廓","Spine and rib cage","ribs-r"),
  section("fore","肩带与前肢","Shoulder girdle and forelimbs","shoulder-r"),
  section("hind","骨盆与后肢","Pelvis and hindlimbs","thigh-r"),
];

export const ratHints:Record<string,string[]>={
  "rat-overview":ids("skull ribs-r loin thigh-r jaw shoulder-r shank-r forearm-r pelvis neck sternum"),
  "rat-head":ids("skull jaw"),
  "rat-trunk":ids("ribs-r spine sternum neck loin base ribs-l"),
  "rat-fore":ids("shoulder-r humerus-r forearm-r paw-r clavicle shoulder-l humerus-l forearm-l paw-l"),
  "rat-hind":ids("pelvis thigh-r shank-r ankle-r thigh-l shank-l ankle-l"),
};

export const ratAliases:Record<string,string>={};
export const ratRelated:Record<string,string[]>={};
export const ratFacts:Record<string,string>={};
function card(key:string,terms:string,links:string,description:string){
  const id="rat-"+key;
  ratAliases[id]="大鼠 啮齿动物 哺乳动物 骨骼 rat rodent "+terms;
  ratRelated[id]=ids(links);
  ratFacts[id]=description;
}

card("skull","头骨 颅骨 头颅 颅腔 上颌 门齿 切牙 眼眶","jaw neck",
  "从侧面看，圆隆的后部包围脑，细长的前端伸向鼻部。找找眼眶下方弯曲的颧弓。各色区域来自同一次 CT 扫描，分界只帮助辨认位置，不能当作逐块骨头的真实接缝。");
card("jaw","下巴 下颌骨 颌骨 牙齿 切牙 门齿 啃咬","skull neck",
  "沿下颌的下缘向前看，末端可见弯曲的下门齿。大鼠用上下门齿啃咬，门齿与后方臼齿之间有一段没有牙齿的间隙。扫描中两颌靠得很近，个别牙齿的边界不清楚。");
card("neck","颈部 颈椎 脊椎 脊柱","skull spine shoulder-r",
  "从颅骨后方向胸廓追踪，经过的是颈椎区。换到“脊柱与胸廓”，观察颈段如何接到长有肋骨的胸段。扫描中相邻椎骨有粘连，适合辨认分段。");
card("spine","脊柱 脊椎 椎骨 胸椎 背部 中轴骨","neck ribs-r ribs-l loin",
  "沿一根肋骨向背部找，它靠近脊柱的一端与胸椎相接。把视角转向背面，观察两侧肋骨怎样排列在胸椎两旁。");
card("loin","脊柱 脊椎 腰椎 腰部 腰段","spine base pelvis",
  "从胸廓向尾部移动，越过最后一对长肋骨，到骨盆前方就是腰椎区。腰椎两侧也有骨突，比较一下它们与向腹侧弯曲的肋骨。");
card("base","脊柱 骶骨 骶椎 尾骨 尾椎 尾巴 尾根","loin pelvis",
  "从背面看，两侧骨盆之间的脊柱包含骶椎，向后延续到尾椎。原始扫描只到尾根，图中末端的截面不代表大鼠的尾尖。");
card("sternum","胸廓 胸腔 胸骨 腹侧 中轴骨","ribs-r ribs-l spine clavicle",
  "把胸廓转到腹面，沿正中线找胸骨。部分肋骨经肋软骨连向这里。胸骨、肋骨与胸椎共同围成胸廓，保护心脏和肺等器官。");
card("clavicle","锁骨 肩带 胸骨 肩部 前肢","sternum shoulder-r shoulder-l",
  "从腹面看，胸骨靠头的一端有两条较细的弧形结构伸向左右肩部。两侧锁骨在这里合并展示。可转动模型，看看它们与肩胛骨的相对位置。");
card("pelvis","骨盆 骨盆带 髋骨 髋关节 后肢","base thigh-r thigh-l",
  "从侧面寻找后肢根部带有大孔的骨片。转到背面，可见左右髋骨分列在骶椎两侧，股骨上端与髋骨相接。扫描中髋部接触面的边界只能近似划分。");

for(const side of ["r","l"]){
  const which=side==="r"?"右":"左",other=side==="r"?"l":"r";
  const paired=(part:string,words:string,links:string,description:string)=>
    card(part+"-"+side,which+"侧 "+words,links.replaceAll("@",side)+" "+part+"-"+other,description);
  paired("ribs","胸廓 肋骨 肋弓 胸腔 肋软骨","spine sternum",
    "沿"+which+"侧一根肋骨从背部向腹侧追踪，再与对侧比较。两侧肋骨呈弓形，围出胸腔。这里按侧合并展示，扫描里有些肋骨彼此相连，不能按色块数肋骨。");
  paired("shoulder","肩胛骨 肩带 肩部 前肢","clavicle humerus-@",
    "找出"+which+"肩上方扁平的三角形骨片。肩胛骨宽的一端靠近背部，较窄的一端朝向肱骨。转到外侧，还能看到骨面上突起的骨嵴。");
  paired("humerus","肱骨 上臂 肩关节 前肢 肘关节","shoulder-@ forearm-@",
    "从"+which+"侧肩胛骨较窄的一端追踪到肘部，这段长骨就是肱骨。模型中的前肢弯曲，肱骨与前臂在侧面有部分重叠，可转到斜下方观察。");
  paired("forearm","桡骨 尺骨 前臂 前肢 肘关节 腕关节","humerus-@ paw-@",
    "沿"+which+"前肢从肘部找到腕部。前臂包含桡骨和尺骨，可与人的前臂比较。这两块骨在原扫描中贴得很近，图中作为同一区域显示。");
  paired("paw","前肢 前足 前爪 腕骨 掌骨 指骨","forearm-@ humerus-@",
    "从"+which+"前臂向前看，腕部以外有短小的掌部和指部。放大后能看到指端轮廓，但部分细骨在扫描中相连，不能据此判断完整指骨数。");
  paired("thigh","股骨 大腿 后肢 髋关节 膝关节","pelvis shank-@",
    "从骨盆旁的"+which+"髋部追踪到膝部，斜向前下方的长骨就是股骨。比较同侧前肢，股骨和肱骨都位于靠近躯干的那一段。");
  paired("shank","小腿 胫骨 腓骨 膝关节 踝关节 后肢","thigh-@ ankle-@",
    "从"+which+"膝部沿小腿向后追踪到踝部。较粗的是胫骨，旁边较细的是腓骨。两者在这里作为一组，侧面可看到它们之间狭长的空隙。");
  paired("ankle","踝部 踝关节 后肢 后足 脚掌 跗骨","shank-@ thigh-@",
    "在"+which+"小腿远端找出向下转折的踝部。原始扫描在这里截断了后足，只呈现靠近踝部的一段，完整足趾没有显示。");
}

export const ratSources=[
  {name:"NIH 3D · 大鼠骨骼 CT 原模型，rednasnai，CC BY",url:"https://3d.nih.gov/entries/361?version=2"},
  {name:"查理大学 · 大鼠骨骼侧视图",url:"https://web.natur.cuni.cz/zoologie/vertebrata/staff/Cerny/prednasky/Morfologie-2017-05.pdf#page=56"},
  {name:"密歇根大学动物多样性网 · 啮齿动物的牙齿",url:"https://animaldiversity.org/accounts/Rodentia/"},
  {name:"密歇根大学动物多样性网 · 大鼠头骨侧面标本",url:"https://animaldiversity.org/collections/contributors/skulls/rattus/r._norvegicus/82914.lateral/"},
  {name:"OpenStax 生物学 · 中轴骨与附肢骨",url:"https://openstax.org/books/biology-2e/pages/38-1-types-of-skeletal-systems"},
];

export const ratLessons:Lesson[]=[
  {id:"rat-rib-path",name:"沿肋骨找到脊柱",level:"基础",section:"rat-trunk",image:"rat-trunk",topic:"骨骼与保护",
    ids:ids("ribs-r spine ribs-l sternum"),
    note:"从侧面选一根弯曲的肋骨，顺着它找到背部。再把模型转到腹面，找出胸廓正中的长条状骨。",
    title:"大鼠肋骨靠近背部的一端与哪段脊柱相接？",
    options:["颈椎","胸椎","腰椎"],answer:1,
    why:"肋骨的背侧端与胸椎相接。胸廓的腹侧有胸骨，部分肋骨经肋软骨与它相连。人的胸廓也有这样的基本结构。",
    ref:ratSources[1].url},
  {id:"rat-incisors",name:"大鼠用什么啃咬",level:"基础",section:"rat-head",image:"rat-head",topic:"牙齿与取食",
    ids:ids("skull jaw"),
    note:"沿下颌向前找到细长弯曲的门齿。对照上颌，看看上下门齿在哪里相对。",
    title:"大鼠啃咬坚硬食物时，首先接触食物、像凿子一样工作的主要是哪种牙？",
    options:["门齿","犬齿","臼齿"],answer:0,
    why:"大鼠上下颌各有一对门齿，适合啃咬。门齿后方是一段没有牙齿的间隙，再往后才是研磨食物的臼齿。",
    ref:ratSources[2].url},
];
