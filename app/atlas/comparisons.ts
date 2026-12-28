import type {Catalog,SceneView} from "./catalog";

export type Specimen={
  name:string;group:string;summary:string;section:string;kind:string;image?:string;
};
export const specimens:Specimen[]=[
  {name:"鲤鱼",group:"硬骨鱼类",section:"fish-overview",kind:"fish",summary:"沿鳃丝、鳔和肠管观察鱼的侧剖面。"},
  {name:"青蛙",group:"两栖类",section:"frog-overview",kind:"frog",summary:"从趾蹼看到体腔，辨认蛙心的三个腔。"},
  {name:"家鸽",group:"鸟类",section:"bird-overview",kind:"bird",summary:"展开右翼观察飞羽，再找到嗉囊和气囊。"},
  {name:"大鼠",group:"哺乳类",section:"rat-overview",kind:"rat",summary:"沿着脊柱，追踪头骨、胸廓和四肢。"},
  {name:"蝗虫",group:"昆虫",section:"locust-overview",kind:"locust",summary:"比较两对翅，在放大的头部找到口器。"},
  {name:"蚯蚓",group:"环节动物",section:"worm-overview",kind:"worm",summary:"辨认环带，再从横切面找到体壁与刚毛。"},
];
export type Example={
  name:string; section:string; key:string; note:string;
  picks?:string[]; fade?:string[];
};
export type Pair={id:string;topic:string;question:string; examples:[Example,Example]};
export const pairs:Pair[]=[
 {id:"respiration",topic:"呼吸",question:"鳃和肺怎样接触不同的呼吸介质？",examples:[
   {name:"鲤鱼",section:"fish-breath",key:"fish-filaments",note:"水流经鳃丝。鳃丝上密布的鳃小片是气体交换的主要场所。"},
   {name:"成蛙",section:"frog-heart",key:"frog-lung-r",note:"在心脏两侧找到囊状的肺。成蛙也可以通过湿润的皮肤交换气体。"},
 ]},
 {id:"locomotion",topic:"游泳",question:"尾鳍和趾蹼分别如何推动水？",examples:[
   {name:"鲤鱼",section:"fish-motion",key:"fish-tail",note:"躯干和尾部向左右摆动，尾鳍随之推水。比较尾鳍和成对的胸鳍。"},
   {name:"青蛙",section:"frog-surface",key:"frog-web",note:"后肢向后蹬水时，趾与趾之间的蹼展开，增大推水的面积。"},
 ]},
 {id:"digestion",topic:"消化",question:"顺着食管向下，接下来能找到胃吗？",examples:[
   {name:"鲤鱼",section:"fish-viscera",key:"fish-intestine",fade:["fish-bladder","fish-liver"],note:"鲤鱼没有真正的胃。沿短食管找到肠道，注意上方浅色的双室结构是鳔。"},
   {name:"青蛙",section:"frog-digest",key:"frog-stomach",fade:["frog-liver"],note:"蛙的食管连接弯曲的胃。顺着胃较细的一端，可以接着找到十二指肠。"},
 ]},
 {id:"chambers",topic:"心腔",question:"心房下方各有几个心室？",examples:[
   {name:"青蛙",section:"frog-heart",key:"frog-ventricle",picks:["frog-atrium-l","frog-atrium-r","frog-ventricle","frog-outflow"],note:"两个心房通向同一个心室。上方延伸的动脉结构不计入心腔。"},
   {name:"人体",section:"heart",key:"ventricle-l",picks:["ventricle-l","ventricle-r","atrium-l","atrium-r"],note:"人有两个心房和两个心室。这里显示两侧心房、心室腔与乳头肌。"},
 ]},
 {id:"forelimb",topic:"前肢",question:"从肩走向前肢末端，鸟翼和鼠爪有哪些相似的骨骼？",examples:[
   {name:"家鸽",section:"bird-flight",key:"bird-humerus",note:"沿肱骨找到肘部，观察并排的尺骨和桡骨，再向外找到翼的手部。次级飞羽沿尺骨排列。"},
   {name:"大鼠",section:"rat-fore",key:"rat-humerus-r",picks:["rat-shoulder-r","rat-humerus-r","rat-forearm-r","rat-paw-r"],note:"从肩胛骨往下找肱骨、前臂和前足。前臂的尺骨和桡骨在这份扫描中合为一个可选区域。"},
 ]},
 {id:"thorax",topic:"胸廓",question:"在弯曲的肋骨两端可以找到哪些骨？",examples:[
   {name:"大鼠",section:"rat-trunk",key:"rat-ribs-r",picks:["rat-ribs-r","rat-spine","rat-sternum","rat-ribs-l"],note:"从背侧的胸椎沿肋骨向腹侧看。颜色只区分教学区域，扫描融合处的边界为近似。"},
   {name:"人体",section:"bone",key:"sternum",picks:["sternum",...Array.from({length:12},(_,i)=>"t"+(i+1)),...["l","r"].flatMap(side=>[...Array.from({length:12},(_,i)=>"rib-"+side+(i+1)),...Array.from({length:7},(_,i)=>"costal-"+side+(i+1))])],note:"找出前方的胸骨和后方的胸椎。上方七对肋骨分别经肋软骨与胸骨相连。"},
 ]},
 {id:"jump",topic:"跳跃",question:"起跳时，后肢的哪一段伸展开？",examples:[
   {name:"青蛙",section:"frog-surface",key:"frog-hindlimbs",note:"观察弯折在身体两侧的长后肢，沿小腿追踪到后足。起跳时，两条后肢蹬地伸展。"},
   {name:"蝗虫",section:"locust-jump",key:"locust-tibia",note:"从粗大的后足股节向外找到细长的胫节。起跳时胫节迅速伸展，跗节蹬地。"},
 ]},
 {id:"flight",topic:"飞行",question:"家鸽和蝗虫分别靠什么结构支撑翅面？",examples:[
   {name:"家鸽",section:"bird-flight",key:"bird-primaries",note:"家鸽的翼由前肢演化而来。沿着尺骨和手部向外看，成排的飞羽组成翼面。"},
   {name:"蝗虫",section:"locust-flight",key:"locust-hindwing",note:"两对翅分别长在中胸和后胸。对比狭长的前翅和扇形的后翅，找到支撑翅面的翅脉。"},
 ]},
 {id:"grinding",topic:"研磨",question:"暂存食物的嗉囊和研磨食物的肌胃相邻吗？",examples:[
   {name:"蚯蚓",section:"worm-digest",key:"worm-crop",note:"在陆正蚓消化管前段，嗉囊后面紧接着肌胃。向后追踪，观察肌胃和肠的连接。"},
   {name:"家鸽",section:"bird-digest",key:"bird-gizzard",note:"沿着嗉囊之后的食管向后看，食物先经腺胃，再进入肌肉发达的肌胃。"},
 ]},
];
export const comparisonById=(id:string|null|undefined)=>pairs.find(item=>item.id===id);
export function compareView(db:Catalog,example:Example,selected:string,solo:boolean,nonce:number):SceneView{
  const preset=db.preset(example.section,nonce);
  const group=example.picks??preset.ids;
  const id=group.includes(selected)?selected:example.key;
  const ids=solo?[id]:group;
  const opacity:Record<string,number>={};
  for(const key of example.fade??[])if(ids.includes(key)&&id!==key)opacity[key]=.18;
  return {...preset,ids,selected:id,fitting:ids,opacity};
}
