import type { Section } from "./catalog";
import type { Lesson } from "./learning";

export const fishSpecies = { id:"fish", name:"硬骨鱼解剖", en:"Common carp", image:"fish-overview" };

const section = (key:string, name:string, en:string, primary:string):Section => ({
  id:"fish-"+key, image:"fish-"+key, species:"fish", name, en, primary:"fish-"+primary,
  match:p => p.species==="fish" && p.tags.includes("fish-"+key)
});

export const fishSections:Section[] = [
  section("overview","鲤鱼侧剖","Carp cutaway","bladder"),
  section("surface","外形与鱼鳍","External anatomy","lateral"),
  section("breath","鱼鳃与心脏","Gills and heart","filaments"),
  section("viscera","鳔与腹腔器官","Swim bladder and viscera","bladder"),
  section("motion","骨骼与运动","Skeleton and movement","spine"),
  section("senses","视觉与脑","Vision and brain","brain"),
];

const ids = (keys:string) => keys.split(" ").map(k=>"fish-"+k);
export const fishHints:Record<string,string[]> = {
  "fish-overview":ids("bladder filaments heart intestine spine kidney dorsal muscle liver tail brain eye ribs"),
  "fish-surface":ids("lateral operculum dorsal pectoral pelvic anal tail eye barbels mouth wall"),
  "fish-breath":ids("filaments gills rakers heart afferent efferent mouth"),
  "fish-viscera":ids("bladder kidney liver gallbladder duct intestine esophagus"),
  "fish-motion":ids("spine ribs muscle dorsal pelvic anal pectoral tail cord"),
  "fish-senses":ids("brain eye optic"),
};

// Keep each structure's observation, alternate search terms and comparison
// targets together. Keys below are local names, never cross-species IDs.
const cards:Record<string,[string,string,string]> = {
  body:["鱼身 体壁 体表 鳞片 鱼鳞 鱼皮","wall muscle lateral operculum",
    "从侧剖面转到另一侧，看完整的鳞片怎样从鳃盖后方一直排列到尾柄。转回来，沿开口的边缘找到背部肌肉和腹腔。"],
  wall:["鱼身 体壁 鱼鳞 鳞片 皮肤","body lateral operculum muscle",
    "这片体壁覆盖躯干的一侧。先看鳞片怎样相互叠压，再切换到“鲤鱼侧剖”，找出原先被体壁遮住的鳔和肠。"],
  operculum:["鳃盖骨 腮盖 鱼鳃 覆盖","gills filaments mouth pectoral",
    "鳃盖位于眼的后方，覆盖并保护鳃。鲤鱼呼吸时，水从口进入，流过鳃，再从鳃盖后缘的开口排出。到“鱼鳃与心脏”中看鳃盖内的结构。"],
  mouth:["鱼嘴 口腔 口裂 上颌 下颌 咽腔 pharynx","barbels operculum rakers esophagus",
    "在“鱼鳃与心脏”中，沿着口腔找到鳃弓前方的咽腔。水从口进入，流过鳃，吞下的食物则从咽进入食管。"],
  lateral:["侧线器官 侧线孔 水流 感觉 lateral line","wall eye barbels tail",
    "从鳃盖后方沿着一列小孔向尾柄追踪。侧线能感受附近水流的变化和振动。模型放大了体侧的孔，方便观察它们的排列。"],
  barbels:["触须 胡须 口须 鱼须 触觉","mouth eye lateral",
    "转到鱼头前方，找出上颌左右两侧各两根长短不同的须。鲤鱼用它们探查附近的食物。"],
  eye:["鱼眼 眼睛 眼球 瞳孔 虹膜","optic brain lateral",
    "从头顶向下看，两眼分别朝向身体的两侧。黑色圆形区域是瞳孔。在“视觉与脑”中，沿眼球内侧的视神经追踪视觉信号的去向。"],
  optic:["视觉 眼神经 脑神经","eye brain cord",
    "观察从两只眼球伸向脑的细束。视网膜接收光刺激，视神经把产生的神经信号传向脑。模型只画出主要走向。"],
  brain:["鱼脑 中枢神经 脑部","optic eye cord spine",
    "脑位于头部，靠近两眼之间的后上方。向尾部追踪，脑的后端与脊髓相连。模型简化了各脑区的外形，便于辨认连接关系。"],
  cord:["脊神经 中枢神经 spinal","brain spine muscle",
    "从脑向尾部追踪这条细长的神经组织。脊髓穿过相邻椎骨上方的神经弓，参与传递脑与身体之间的信号。"],
  gills:["鳃 鱼鳃 腮 鱼腮 弧形支架 鳃片 gill arch","filaments rakers heart afferent",
    "鲤鱼头部两侧各有四条着生鳃丝的鳃弓。稍微转动模型，看弯曲的鳃弓如何支撑外侧的鳃丝和内侧的鳃耙。"],
  filaments:["鱼鳃 鳃丝 鳃片 鳃小片 鱼腮 气体交换 呼吸","gills rakers heart afferent efferent",
    "鳃弓外侧密排着许多鳃丝。鳃丝上还有细小的鳃小片，能增大气体交换面积。水中的氧进入血液，二氧化碳从血液进入水中。这里省略了微小的鳃小片。"],
  rakers:["鳃耙 鳃弓 过滤","gills filaments mouth",
    "沿鳃弓内缘找一排排朝向咽腔的短突起。它们帮助截留食物颗粒，减少颗粒随水流进入鳃丝之间的机会。"],
  heart:["鱼心 心脏 心房 心室 静脉窦 动脉球 循环","afferent gills filaments efferent",
    "在鳃的后下方找到心脏。鲤鱼有一个心房和一个心室。心房接收回流的血液，心室收缩，把血液经动脉球和腹大动脉送向鳃。"],
  afferent:["腹大动脉 入鳃动脉 低氧血 血管","heart gills filaments efferent",
    "从心脏沿蓝色血管向前看，寻找伸向各鳃弓的分支。这里的血液含氧较少，流过鳃后含氧量升高。蓝色只表示相对含氧量。"],
  efferent:["出鳃动脉 背大动脉 富氧血 血管","filaments gills afferent heart",
    "含氧量升高的血液经出鳃动脉离开鳃，再由动脉送往身体各处。转到上方，看两侧血管的分支。本图只展示鳃附近的一段。"],
  bladder:["鱼鳔 鰾 气鳔 前室 后室 浮力 swim bladder gas bladder","kidney duct intestine spine",
    "这条鲤鱼的鳔分前后两室，位于肾的下方、肠的上方。鳔内气体的体积改变时，鱼体的平均密度也会改变，帮助鱼在水中保持一定深度。"],
  duct:["鳔管 pneumatic duct","bladder esophagus intestine",
    "在鳔的后室下方找到一条细管，沿它向鱼头方向追踪，直到食管。鲤鱼的鳔与消化道相通，其他种类的鱼未必有这条通道。"],
  kidney:["肾脏 鱼肾 排泄 泌尿 水盐平衡","bladder spine duct",
    "在脊柱下方和鳔的上方找一对深色长条。它们在鳔的前后两室之间变宽。肾参与形成尿液，也帮助鲤鱼维持体内的水盐平衡。"],
  esophagus:["食道 食管 消化道 咽","mouth duct intestine liver",
    "食管从咽的后方通向肠。鲤鱼的食管很短，食物通过食管后直接进入肠。观察鳔管汇入食管的位置。"],
  intestine:["肠道 消化道 肠管 肛门 无胃","esophagus liver gallbladder bladder",
    "鲤鱼没有独立的胃。试着从食管末端沿较粗的前肠追踪，观察长长的肠管怎样盘曲在腹腔内。肠是消化食物和吸收营养的主要场所。"],
  liver:["肝脏 肝胰腺 胰腺 肝 胆汁 liver","gallbladder intestine esophagus",
    "鲤鱼的肝组织分布在肠管周围，其中散布着胰腺组织。肝分泌胆汁。模型用几块相连的叶状结构表现肝胰腺与肠的关系。"],
  gallbladder:["胆囊 胆管 胆汁","liver intestine esophagus",
    "在肝胰腺附近找绿色的小囊。胆囊储存胆汁，胆汁可通过胆管进入肠的前部，帮助消化脂肪。"],
  spine:["脊椎 椎骨 脊柱 鱼骨 骨骼","ribs cord muscle tail",
    "沿身体长轴观察一节节椎骨。相邻椎骨之间能发生小幅运动，让脊柱在支撑身体的同时向两侧弯曲。模型简化了椎骨的数量和形状。"],
  ribs:["肋骨 鱼骨 腹肋","spine muscle bladder intestine",
    "肋骨从脊柱两旁弯向腹侧，帮助保护腹腔器官。侧剖时移去了靠近观察者一侧的大部分肋骨。切换到“骨骼与运动”，转动模型看它们的弧度。"],
  muscle:["肌肉 肌节 肌隔 躯干肌 鱼肉","spine ribs tail body",
    "从背部向尾柄观察一节节排列的肌肉。游动时，身体两侧的肌肉交替收缩，带动躯干和尾部左右摆动。模型展示部分肌节。"],
  dorsal:["背鳍 鳍条 奇鳍 单鳍 dorsal fin","anal tail spine",
    "鲤鱼的背鳍基部很长，前端较高。从侧面看支撑鳍膜的一根根鳍条，再从上方确认背鳍沿背部中线排列。"],
  tail:["尾鳍 尾柄 奇鳍 单鳍 推进 caudal fin","muscle spine dorsal anal",
    "在狭窄的尾柄后面找到分叉的尾鳍。躯干和尾部左右摆动时，尾鳍推动周围的水，产生使鱼前进的力。"],
  anal:["臀鳍 肛鳍 奇鳍 单鳍 anal fin","dorsal pelvic tail",
    "臀鳍在鱼体的腹侧中线上，位于肛门后方。它和背鳍共同帮助鱼在游动时维持身体稳定。"],
  pectoral:["胸鳍 偶鳍 成对 鳍条 pectoral fin","pelvic operculum dorsal",
    "胸鳍位于鳃盖的后方，左右各一枚。转到下方，比较胸鳍和腹鳍的位置。成对的鳍有助于转向和控制姿态。"],
  pelvic:["腹鳍 偶鳍 成对 鳍条 pelvic fin","pectoral anal dorsal",
    "从腹侧看，鲤鱼的两枚腹鳍在胸鳍之后、臀鳍之前。比较左右成对的腹鳍和中线上的单枚臀鳍。"],
};
export const fishAliases:Record<string,string> = {};
export const fishFacts:Record<string,string> = {};
export const fishRelated:Record<string,string[]> = {};
for (const [key,[terms,linked,fact]] of Object.entries(cards)) {
  const id = "fish-"+key;
  fishAliases[id] = "鲤鱼 硬骨鱼 淡水鱼 carp Cyprinus carpio "+terms;
  fishRelated[id] = ids(linked);
  fishFacts[id] = fact;
}

export const fishSources = [
  {name:"夏威夷大学马诺阿分校",url:"https://manoa.hawaii.edu/exploringourfluidearth/biological/fish/structure-and-function-fish"},
  {name:"联合国粮农组织",url:"https://www.fao.org/4/x5738e/x5738e02.htm"},
  {name:"天津师范大学",url:"https://swxsy.tjnu.edu.cn/__local/C/31/A5/36CCD6A70CB59AFB1786ACA840F_10C6BC45_1770B.pdf?e=.pdf#page=3"},
  {name:"美国马里兰州自然资源部",url:"https://dnr.maryland.gov/Fisheries/Pages/Fish-Facts.aspx?fishname=Common+Carp"},
];

export const fishLessons:Lesson[] = [
  {id:"fish-fins", name:"哪些鱼鳍成对出现", level:"基础", section:"fish-surface", image:"fish-surface", topic:"鱼的外形与运动",
    ids:ids("pectoral pelvic dorsal anal tail"), title:"从鱼腹下方向上看，哪两种鳍左右成对？",
    note:"先在鳃盖后面找到胸鳍，再沿腹部向尾鳍看。转到腹侧，辨认哪些鳍在中线上，哪些鳍分布在中线两旁。",
    options:["背鳍和臀鳍","胸鳍和腹鳍","腹鳍和尾鳍"], answer:1,
    why:"鲤鱼的胸鳍和腹鳍各有一对，背鳍、臀鳍和尾鳍沿身体中线排列。", ref:fishSources[0].url},
  {id:"fish-gas", name:"水里的氧怎样进入鱼体", level:"基础", section:"fish-breath", image:"fish-breath", topic:"鱼的呼吸与循环",
    ids:ids("gills rakers filaments heart afferent efferent"), title:"水流过鳃时，溶解在水中的氧主要在哪里进入血液？",
    note:"转动鳃弓，比较内侧梳齿状的鳃耙和外侧密排的鳃丝。再从心脏出发，沿蓝色血管找出血液到达鳃的方向。",
    options:["鳃丝上的鳃小片","鳃弓的支架内","鳃耙的尖端"], answer:0,
    why:"鳃丝上有许多薄的鳃小片，内部有毛细血管，便于气体交换。鳃耙帮助截留食物。", ref:fishSources[0].url},
  {id:"fish-depth", name:"在鲤鱼体内找鳔", level:"基础", section:"fish-overview", image:"fish-overview", topic:"浮力与器官位置",
    ids:ids("bladder kidney intestine duct esophagus"), title:"鳔内气体膨胀，鱼体质量近似不变、总体积增大时，鱼体的平均密度会怎样变化？",
    note:"在肾和肠之间找到浅色的鳔，比较前室和后室的外形。沿鳔后室下方的细管向前追踪，看看它和哪个器官相通。",
    options:["增大","不变","减小"], answer:2,
    why:"平均密度等于质量除以体积。质量近似不变时，体积越大，平均密度越小，鱼就越容易上浮。", ref:fishSources[0].url},
  {id:"fish-gut", name:"鲤鱼的食物经过哪里", level:"进阶", section:"fish-viscera", image:"fish-viscera", topic:"比较消化系统",
    ids:ids("esophagus intestine liver gallbladder"), title:"食物离开鲤鱼的食管后，接下来进入哪里？",
    note:"顺着短食管追踪食物的去向。转动腹腔器官，观察肠管怎样在有限的空间里盘曲，再找出与肠相邻的肝胰腺和胆囊。",
    options:["胃","肠","胆囊"], answer:1,
    why:"鲤鱼没有独立的胃，食管直接通向肠。有些其他硬骨鱼有胃，不能把鲤鱼的特点推广到所有鱼类。", ref:fishSources[1].url},
  {id:"fish-swim", name:"鲤鱼怎样向前游", level:"基础", section:"fish-motion", image:"fish-motion", topic:"肌肉与骨骼",
    ids:ids("spine ribs muscle tail"), title:"鲤鱼游动时，什么直接带动躯干和尾部左右摆动？",
    note:"从脊柱向背部看，找出一节节的肌肉。再沿脊柱向后观察，找出腹部肋骨结束的位置和尾鳍的基部。想象一侧肌肉缩短时，鱼体会弯向哪一侧。",
    options:["两侧肌肉交替收缩","鳔交替充气和放气","鳃盖交替开合"], answer:0,
    why:"身体一侧的肌肉收缩，使鱼体弯向这一侧。两侧肌肉交替收缩，尾部来回摆动，推动水产生前进的动力。", ref:fishSources[0].url},
  {id:"fish-sight", name:"从鱼眼追踪视觉信号", level:"进阶", section:"fish-senses", image:"fish-senses", topic:"感觉与神经调节",
    ids:ids("eye optic brain"), title:"哪种结构把视网膜产生的信号传向脑？",
    note:"从鱼头上方观察两只眼。沿眼球内侧的细束向中间追踪，观察它们与脑的连接。再转回侧面，比较眼球和脑的高度。",
    options:["视神经","脊髓","侧线"], answer:0,
    why:"光刺激视网膜，视神经将产生的神经信号传向脑。侧线感受的是水流变化和振动。", ref:fishSources[0].url},
];
