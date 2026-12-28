import {sectionById,type Part,type Catalog,type SceneView} from "./catalog";
import {fishLessons,fishFacts,fishRelated,fishSources} from "./fish";
import {frogLessons,frogFacts,frogRelated,frogSources} from "./frog";
import {birdLessons,birdFacts,birdRelated,birdSources} from "./bird";
import {locustLessons,locustFacts,locustRelated,locustSources} from "./locust";
import {wormLessons,wormFacts,wormRelated,wormSources} from "./worm";
import {ratLessons,ratFacts,ratRelated,ratSources} from "./rat";

export type Lesson={id:string;name:string;level:string;section:string;image:string;topic:string;title:string;ids:string[];note:string;options:string[];answer:number;why:string;ref:string};
export const lessons:Lesson[]=[
 {id:"wrist",name:"从腕骨到指尖",level:"基础",section:"hand",image:"hand",topic:"运动与支持",title:"右手有几块掌骨？",
  ids:["scaphoid-r","metacarpal-r2","finger-r2-proximal","finger-r2-middle","finger-r2-distal"],
  note:"从手腕向示指末端看，先找到腕骨，再依次辨认掌骨、近节指骨、中节指骨和远节指骨。拇指少了一节，试着找出是哪一节。",
  options:["4 块","5 块","8 块"],answer:1,why:"每只手有 8 块腕骨、5 块掌骨和 14 块指骨。拇指没有中节指骨。",ref:"8-2-bones-of-the-upper-limb"},
 {id:"skeleton",name:"胸廓如何保护内脏",level:"基础",section:"bone",image:"skeleton",topic:"运动与支持",title:"位于胸廓前方正中的骨是哪一块？",
  ids:["sternum","costal-l3","rib-l3","t3"],note:"先看胸骨前面，再沿肋软骨向两旁追踪一对肋骨。转到背面，找出它们与胸椎相接的位置。胸廓围成的空间容纳心和肺。",
  options:["肩胛骨","锁骨","胸骨"],answer:2,why:"胸骨是胸廓前方正中的扁骨，肋骨与胸椎构成胸廓的侧面和后部。",ref:"7-4-the-thoracic-cage"},
 {id:"breath",name:"追踪空气进入肺的路径",level:"基础",section:"lung",image:"lung",topic:"人体的呼吸",title:"哪一侧的肺通常有三叶？",
  ids:["trachea","bronchus-r","bronchi-r","lung-r-upper","lung-r-middle","lung-r-lower"],note:"旋转模型看气管如何分成左、右主支气管。选中右支气管树，透过肺叶观察分支，再依次辨认各肺叶。左右以人体自身为准。",
  options:["右肺","左肺","两侧都有三叶"],answer:0,why:"右肺分为上、中、下三叶，左肺通常分上、下两叶。",ref:"22-2-the-lungs"},
 {id:"blood",name:"心脏的四个腔",level:"基础",section:"heart",image:"heart",topic:"人体内物质的运输",title:"将血液泵入主动脉的是哪个心腔？",
  ids:["atrium-r","ventricle-r","atrium-l","ventricle-l","ascending-aorta"],note:"心房接收回流的血液，心室把血液泵出。在剖面工具里移动切面，比较左右侧心腔以及与大血管相连的位置。心室外壁为补绘示意。",
  options:["左心房","左心室","右心室"],answer:1,why:"左心室将血液经主动脉瓣泵入主动脉，右心室把血液泵入肺动脉干。",ref:"19-1-heart-anatomy"},
 {id:"digestion",name:"食物经过哪些器官",level:"基础",section:"digest",image:"digest",topic:"营养与消化",title:"离开胃后，食物首先进入哪里？",
  ids:["esophagus","stomach","duodenum","jejunum","ileum","ascending-colon"],note:"从食管沿消化道向下，找到胃与小肠相接的位置。观察较粗的大肠怎样围绕着小肠。肝脏和胰腺的分泌物参与消化，食物不会进入这两个器官。",
  options:["结肠","空肠","十二指肠"],answer:2,why:"十二指肠是小肠的起始部分，下接空肠和回肠。",ref:"23-1-overview-of-the-digestive-system"},
 {id:"urine",name:"尿液如何到达膀胱",level:"基础",section:"urinary",image:"urinary",topic:"人体内废物的排出",title:"连接肾与膀胱的是哪段管道？",
  ids:["kidney-l","ureter-l","bladder","ureter-r","kidney-r"],note:"分别沿两侧肾下方的细管向下追踪，观察它们汇入膀胱的位置。转到后面，看两侧肾的高低关系。",
  options:["输尿管","尿道","肾动脉"],answer:0,why:"输尿管将尿液从肾输送到膀胱。膀胱排尿时，尿液经尿道离开身体。",ref:"25-3-gross-anatomy-of-the-kidney"},
 {id:"brain",name:"脑的方位与分区",level:"进阶",section:"neural",image:"neural",topic:"神经调节",title:"从侧面观察，位于大脑后方的脑叶是？",
  ids:["frontal-l","parietal-l","temporal-l","occipital-l","cerebellum"],note:"用左侧视图观察额叶、顶叶、颞叶和枕叶。再从后方找出小脑。不同颜色用于区分区域，边界是教学表达。",
  options:["额叶","枕叶","颞叶"],answer:1,why:"枕叶位于大脑后部，包含处理视觉信息的皮层区域。",ref:"13-2-the-central-nervous-system"},
 {id:"valves",name:"辨认四组心脏瓣膜",level:"进阶",section:"heart",image:"heart",topic:"循环系统",title:"左心房与左心室之间的瓣膜是？",
  ids:["tricuspid","pulmonary-valve","mitral","aortic-valve"],note:"选中瓣膜后使用单独查看，比较房室瓣和动脉瓣的外形。回到原视图，观察瓣膜和心腔的相对位置。",
  options:["三尖瓣","主动脉瓣","二尖瓣"],answer:2,why:"二尖瓣位于左侧房室口，三尖瓣位于右侧房室口。",ref:"19-1-heart-anatomy"},
 {id:"vision",name:"眼球的屈光结构",level:"进阶",section:"eye",image:"eye",topic:"感受器",title:"位于虹膜后方、可改变形状以调焦的结构是？",
  ids:["cornea-l","iris-l","lens-l","vitreous-l","sclera-l"],note:"先用侧视图辨认眼球前后，再移动剖面找到晶状体和玻璃体。角膜、虹膜和晶状体彼此靠近，适合放大后逐层观察。",
  options:["晶状体","巩膜","脉络膜"],answer:0,why:"睫状肌通过悬韧带调节晶状体的形状，帮助眼睛看清远近物体。",ref:"14-1-sensory-perception"},
 {id:"axis",name:"颈椎与头颅",level:"进阶",section:"bone",image:"bone",topic:"轴骨与关节",title:"与颅骨直接相接的第一颈椎是？",
  ids:["occipital-bone","c1","c2","c3"],note:"在枕骨下方依次找出寰椎、枢椎。选中寰椎并单独查看，从上方观察它的环形外观，再与下方的椎骨比较。",
  options:["枢椎","寰椎","第一胸椎"],answer:1,why:"寰椎位于颅骨下方，枢椎在寰椎下方。",ref:"7-3-the-vertebral-column"},
 {id:"vertebrobasilar",name:"两侧椎动脉在哪里汇合",level:"进阶",section:"artery",image:"artery",topic:"脑的血液供应",title:"左、右椎动脉汇合后形成哪条动脉？",
  ids:["vertebral-r","vertebral-l","basilar","pca-l","pca-r"],note:"从颈部向上追踪两侧椎动脉。在汇合处找到基底动脉，再看它的末端与左右大脑后动脉的关系。转到下方，比较两侧分支。",
  options:["颈内动脉","基底动脉","大脑前动脉"],answer:1,why:"左右椎动脉在脑干前方汇合成基底动脉。基底动脉沿途发出分支，末端分为左右大脑后动脉。",ref:"13-3-circulation-and-the-central-nervous-system"},
 ...fishLessons,...frogLessons,...birdLessons,...ratLessons,...locustLessons,...wormLessons,
];
export type LessonFilter={group:string;unread:boolean};
export function matchingLessons(filter:LessonFilter,completed:string[],after?:Lesson){
 const start=after?lessons.indexOf(after)+1:0;
 return lessons.slice(start).filter(item=>
   (filter.group==="all"||(sectionById(item.section).species??"human")===filter.group)&&
   (!filter.unread||!completed.includes(item.id)));
}
/** Start, step, and restore all use the same visible context. */
export function lessonView(db:Catalog,lesson:Lesson,selected:string,cameraId:number):SceneView{
 const base=db.preset(lesson.section,cameraId);
 const id=base.ids.includes(selected)?selected:lesson.ids[0];
 const opacity={...base.opacity};
 const targets=new Set(lesson.ids);
 for(const key of base.ids){
  const part=db.byId.get(key)!;
  if(lesson.id==="breath"&&part.tags.includes("lobes"))opacity[key]=.26;
  if(lesson.id==="vision")opacity[key]=.15;
  if(lesson.id==="axis"||lesson.id==="blood"||lesson.id==="valves"||lesson.id==="vertebrobasilar"){
    if(!targets.has(key))opacity[key]=.13;
    if(lesson.id==="blood"&&targets.has(key))opacity[key]=.55;
  }
    if(lesson.id==="digestion"&&!targets.has(key))opacity[key]=.28;
 }
 delete opacity[id];
 return {...base,selected:id,fitting:lesson.ids,opacity};
}
export const animalSources=Array.from(new Map([...fishSources,...frogSources,...birdSources,...ratSources,...locustSources,...wormSources].map(s=>[s.url,s])).values());
export const sourceUrl=(slug:string)=>animalSources.find(s=>s.url===slug)?.url??"https://openstax.org/books/anatomy-and-physiology-2e/pages/"+slug;
export const sourceName=(slug:string)=>animalSources.find(s=>s.url===slug)?.name??"OpenStax";
const facts:Record<string,string>={
 ...fishFacts,...frogFacts,...birdFacts,...ratFacts,...locustFacts,...wormFacts,
 "ileocecal":"这里连接回肠末端和盲肠，可以看作小肠与大肠的交界。沿升结肠向下找一找，在附近还能看到阑尾。",
 "retinaculum-l":"腕屈肌支持带横跨腕部掌侧，形成腕管的顶。叠加骨骼后，从掌侧比较它和两排腕骨的位置。",
 "retinaculum-r":"腕屈肌支持带横跨腕部掌侧，形成腕管的顶。叠加骨骼后，从掌侧比较它和两排腕骨的位置。",
 "brain":"第四脑室是位于脑桥和上段延髓后方、小脑前方的腔隙。这里用实体着色来表示腔隙形态。可单独查看后再回到全脑定位。",
 "cord":"此段显示脊髓中央管的局部形态。中央管沿脊髓中轴延伸，这里只显示其上端一小段。",
 heart:"心脏位于两肺之间。心房接收回流的血液，心室把血液泵入动脉。跟着主动脉弓向上看，再找出它与心室相连的位置。",
 "aortic-arch":"主动脉弓连接升主动脉与降主动脉。转到侧面，观察它向后弯曲并发出分支的位置。",
 "pulmonary-trunk":"肺动脉干从右心室发出，分为左、右肺动脉。这里用蓝色标示流向肺部的低氧血。",
 "atrium-r":"右心房接收来自上、下腔静脉等处的静脉血。向下找出三尖瓣和右心室。",
 "atrium-l":"左心房接收肺静脉回流的血液。转到背面，更容易看到它与肺静脉相接的位置。",
 "ventricle-r":"右心室通过肺动脉瓣把血液泵向肺。这里显示心室腔和乳头肌，可配合心室肌壁一起观察。",
 "ventricle-l":"左心室收缩时，血液经主动脉瓣进入主动脉。这里显示心室腔和乳头肌，可配合心室肌壁一起观察。",
 trachea:"气管由多段软骨支撑，下端分成左、右主支气管。沿分叉向两侧追踪，可以看到进入肺内的分支。",
 diaphragm:"膈肌呈穹隆状，位于胸腔和腹腔之间。吸气时膈肌收缩，膈顶下降，胸腔容积随之增大。切换侧面观察膈肌与肺底的位置关系。",
 stomach:"胃连接食管和十二指肠，能暂时容纳并搅拌食物。试着转到侧面，观察胃和肝脏的相对位置。",
 liver:"肝脏主要位于右上腹，分泌胆汁。切换到下方或背面观察，找到贴近肝脏的胆囊。",
 gallbladder:"胆囊储存并浓缩胆汁。它贴近肝脏下方，隐藏肝脏后更容易看清。",
 pancreas:"胰腺位于胃的后方。它分泌含消化酶的胰液，也有分泌胰岛素等激素的内分泌功能。",
 duodenum:"十二指肠是小肠的第一段，连接胃与空肠。它与胰头相邻，可从背面观察两者的位置。",
 bladder:"膀胱是临时储存尿液的肌性囊状器官。左右两条输尿管在此汇入。",
 cerebellum:"小脑位于大脑后下方，参与协调运动和平衡。试着切换背面视图，再对照脑桥的位置。",
 basilar:"沿颈部左右两条椎动脉向上追踪，找到它们汇合成基底动脉的位置。沿主干继续向上，观察它如何分为左右大脑后动脉。模型同时显示部分较小分支。",
 "scaphoid-r":"手舟骨位于靠近拇指一侧的腕部，是近排腕骨之一。沿手舟骨向指尖方向观察，可以找到大多角骨和第一掌骨。",
 "scaphoid-l":"手舟骨靠近拇指一侧，与月骨同属近排腕骨。切换背面视图，比较左右两只手的对应位置。",
 sternum:"胸骨位于胸廓前方正中，自上而下分为胸骨柄、胸骨体和剑突。可以观察它与锁骨和肋软骨的位置关系。",
 "frog-body":"这是蛙解剖教学套件的外壳。转动模型，比较前肢和后肢的长度，再切换到独立的内脏组件。",
 "frog-organs":"原套件中的器官按打印布局排列，模型保留为一个组件。这些位置不能代表活体器官的相对位置。",
 "rat-skeleton":"这里保留原始扫描的整套骨架。选择“骨骼分区总览”可以分区观察。扫描在尾根和后足处有截断。",
};
export function observation(p:Part){
 if(facts[p.id])return facts[p.id];
 const {tags,id}=p;
 if(tags.includes("lobes"))return "右肺通常有三叶，左肺通常有两叶。肺叶外形为教学示意。调低不透明度后，观察肺内支气管分支的方向。";
 if(tags.includes("carpal"))return "每只手有两排腕骨，共八块。先找到拇指一侧，再辨认这块腕骨更靠近前臂还是掌骨。";
 if(tags.includes("palm"))return "掌骨连接腕部和手指。沿着从拇指到小指的方向，依次辨认第一至第五掌骨。";
 if(tags.includes("phalanx"))return "拇指有近、远两节指骨，其他手指各有三节。沿这根手指向掌心追踪，找到相邻的指骨和掌骨。";
 if(tags.includes("rib"))return "肋骨成对排列，后端与胸椎相连。转到侧面，沿这根肋骨向前追踪，观察它的弯曲方向。";
 if(tags.includes("spine"))return "脊柱由不同区域的椎骨等构成。用侧面视图观察脊柱的弯曲，再比较这一节和相邻节段。";
 if(tags.includes("valve"))return "心脏瓣膜随两侧压力变化而开闭，帮助维持血流单向流动。单独查看瓣叶，再对照它连接的心腔或大血管。";
 if(tags.includes("skull"))return "转到侧面观察这块骨与相邻颅骨的边界。隐藏选中的骨，可以看到它内侧的空间。";
 if(id.startsWith("kidney"))return "肾位于腹腔后方，过滤血液并参与形成尿液。找到向下延伸的输尿管，再比较两侧肾的位置。";
 if(id.startsWith("ureter"))return "输尿管把尿液从肾输送到膀胱。沿细长管道向下追踪，并与另一侧比较。";
 if(id.startsWith("adrenal"))return "肾上腺位于肾的上方。打开泌尿系统图层，可观察肾上腺与肾的位置关系。";
 const descriptions:Record<string,string>={
   bone:"从两个不同的方向观察骨的外形，比较骨端与骨干，再找到和它相邻的骨。",
   muscle:"沿长轴观察肌肉或筋膜的走向。打开骨骼图层并调低不透明度，比较软组织与骨的位置关系。",
   neural:"在正面、侧面和背面之间切换，辨认该结构在脑内的位置。可以用剖面观察被表层遮挡的部分。",
   artery:"动脉将血液从心脏输往各处。沿着可见的管道分支观察它的走向，再与相邻器官对照。",
   vein:"静脉将血液带回心脏。观察较细的属支在哪里汇合，再与动脉图层对照。",
   heart:"注意这段结构与心腔或大血管的连接位置。关闭遮挡的图层，可以更清楚地看到分支。",
   lung:"顺着较粗的气道寻找逐渐变细的分支。比较左、右主支气管的走向。",
   digest:"沿消化道观察它的位置，再从侧面辨认和它相邻的器官。可用单独查看模式观察外形。",
   eye:"从侧面观察它在眼球前后轴上的位置。移动剖面，比较它与相邻结构的层次。",
   immune:"胸腺位于胸骨后方，参与 T 淋巴细胞的发育。打开胸廓图层观察相对位置。",
   endocrine:"垂体位于脑底部，分泌多种激素。配合神经系统观察它和周围结构的位置。",
 };
 return descriptions[p.system]??"旋转或放大模型，观察结构的形状及其与周围组织的位置关系。";
}
export function related(p:Part,catalog:Catalog){
 const lesson=lessons.find(l=>l.ids.includes(p.id));
 const linked:Record<string,string[]>={...fishRelated,...frogRelated,...birdRelated,...ratRelated,...locustRelated,...wormRelated,heart:["atrium-r","atrium-l","ventricle-r","ventricle-l","aortic-arch","pulmonary-trunk"],"frog-body":["frog-organs","frog-liver"],"frog-organs":["frog-body","frog-stomach"],"rat-skeleton":["rat-skull","rat-ribs-r","rat-pelvis","rat-forearm-r"]};
 const candidates=catalog.all.filter(q=>q.system===p.system&&q.species===p.species&&q.id!==p.id);
 const distance=(q:Part)=>Math.hypot(...q.center.map((v,i)=>v-p.center[i]));
 const items=linked[p.id]??(lesson?.ids.filter(i=>i!==p.id)??[]);
 return Array.from(new Set([...items,...candidates.sort((a,b)=>distance(a)-distance(b)).map(q=>q.id)])).slice(0,5).map(id=>catalog.byId.get(id)).filter((q):q is Part=>!!q);
}
