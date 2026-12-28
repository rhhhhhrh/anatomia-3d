import type {Section} from "./catalog";
import type {Lesson} from "./learning";

export const birdSpecies={id:"bird",name:"家鸽解剖",en:"Domestic pigeon",image:"bird-overview"};
const section=(key:string,name:string,en:string,primary:string):Section=>({
  id:"bird-"+key,name,en,primary:"bird-"+primary,image:"bird-"+key,species:"bird",
  match:p=>p.species==="bird"&&p.tags.includes("bird-"+key),
});
export const birdSections:Section[]=[
  section("overview","家鸽外形","External anatomy","wing"),
  section("inside","家鸽侧剖","Left cutaway","heart"),
  section("flight","右翼与飞羽","Spread right wing","primaries"),
  section("breath","肺与气囊","Lungs and air sacs","lungs"),
  section("digest","嗉囊与消化道","Crop and digestive tract","crop"),
];
const ids=(keys:string)=>keys.split(" ").map(k=>"bird-"+k);
export const birdHints:Record<string,string[]>={
  "bird-overview":ids("wing beak eye cere neck body tail shank toes"),
  "bird-inside":ids("heart crop trachea esophagus spine lungs liver gizzard intestine kidneys breast"),
  "bird-flight":ids("primaries secondaries coverts alula hand radius ulna humerus"),
  "bird-breath":ids("lungs trachea syrinx bronchi cervical clavicular anterior posterior abdominal"),
  "bird-digest":ids("crop esophagus proventriculus gizzard liver duodenum pancreas intestine cloaca"),
};

// Search terms, nearby structures and the observation shown in the inspector.
const cards:Record<string,[string,string,string]>={
  body:["轮廓羽 体羽 体表 羽毛 胸羽","neck bib wing tail",
    "家鸽的身体覆有羽毛。这只家鸽采用常见的蓝灰色羽衣，其他家鸽的羽色可能很不一样。从侧面看胸部的弧线，再转到背面看尾羽从哪里伸出。"],
  frame:["侧面 剖面 体腔 头部 躯干","heart lungs crop spine",
    "从家鸽的左侧看，头在左上方，尾在右下方。这里省去了双翼、左侧部分体壁和气囊，方便观察器官。转到对侧，可辨认背部和胸腹部的轮廓。"],
  wing:["翅膀 鸽翼 双翅 收翼 黑斑 翼斑","body tail primaries secondaries",
    "家鸽休息时两翼贴在体侧。找出蓝灰色羽毛上的两道深色翼斑，再切换到“右翼与飞羽”，观察展开后飞羽的排列。"],
  tail:["尾巴 舵羽 转向 平衡 rectrices","wing body primaries",
    "从上方看，一排尾羽彼此搭接。飞行中家鸽可以改变尾羽展开的程度和角度，帮助转向、维持平衡和减速。"],
  beak:["嘴 上喙 下喙 鸟喙 啄食 beak","cere eye esophagus gizzard",
    "侧面能看见上、下喙的交界线。家鸽用喙啄取食物，没有牙齿。到“嗉囊与消化道”中找找，整粒谷物会在哪里被磨碎？"],
  cere:["蜡膜 鼻孔 外鼻孔 鼻部 眼圈","beak eye neck",
    "看上喙基部浅色隆起的鼻瘤，左右各有一个外鼻孔。模型也用浅色标出眼周的一圈裸皮。转向正前方，比较两侧的对应位置。"],
  eye:["眼睛 眼球 虹膜 瞳孔 视觉","cere beak neck",
    "两眼位于头部两侧。瞳孔在虹膜中央，图中用黑色表示。转到头顶视角，可看清两眼朝向与喙尖方向的差别。"],
  neck:["颈羽 颈部 绿色 金属光泽","bib body eye",
    "许多蓝灰色家鸽的颈羽在光下呈绿色或紫色。模型用固定色块标出羽区，旋转时可以看到羽片怎样层层覆盖。"],
  bib:["胸部 胸羽 紫色 喉部 颈羽","neck body wing",
    "从颈部绿色羽区向下可见一排紫色的饰羽。转向胸前，观察这些羽片的末端怎样盖住下方的浅灰色体羽。"],
  leg:["腿 大腿 腿羽","shank toes claws",
    "腿部上段有羽毛遮盖，腿骨的位置不能单靠外形判断。向下看，找到覆羽和裸露的跗跖部相接的位置。"],
  shank:["后肢 跗跖骨 腿部 鳞片","leg toes claws",
    "家鸽脚趾上方有一段外覆鳞片的跗跖部。它上方显眼的向后弯曲处相当于踝部，真正的膝关节更靠近躯干。"],
  toes:["足部 脚趾 后趾 足趾 三前一后","shank claws leg",
    "转到脚底看，每只脚有三趾朝前、一趾朝后。比较最长的前趾和后趾的方向，想想它们如何配合抓住支撑物。"],
  claws:["趾甲 足爪 指甲","toes shank",
    "放大脚趾末端，可以找到向下弯曲的趾爪。趾爪由角质构成，与足趾配合，增加抓握时的稳定性。"],

  humerus:["上臂骨 翼骨 肩关节 前肢","ulna radius breast",
    "展开的是家鸽的右翼，左端靠近肩部。肱骨从肩部延伸到肘部。试着与人体上臂的肱骨比较，找出相邻的两根前臂骨。"],
  ulna:["前臂 尺骨 翼骨 前肢","radius humerus secondaries hand",
    "在前臂两根长骨中，尺骨较粗，靠近翼的后缘。观察次级飞羽的根部如何沿尺骨排列。图中省去部分软组织以露出骨骼。"],
  radius:["前臂 桡骨 翼骨 前肢","ulna humerus hand",
    "靠近翼前缘、较细的一根是桡骨。它与尺骨并排，从肘部延伸到腕部。沿两骨之间的空隙追踪它们的走向。"],
  hand:["腕骨 掌骨 手骨 指骨 腕掌骨 翼尖 前肢","primaries alula ulna radius",
    "鸟类部分腕骨与掌骨融合成腕掌骨，远端接指骨。这里把腕掌部和指骨合并显示。向翼尖追踪，观察初级飞羽的根部集中在哪里。"],
  primaries:["翼尖 翅膀 外侧 手部 长飞羽 羽轴 primary remiges","hand secondaries coverts alula",
    "初级飞羽由翼的手部支撑，向外伸出，组成翼尖。观察细长的羽轴和两侧宽度不同的羽片，再与靠近身体的次级飞羽比较。"],
  secondaries:["内侧 翅膀 次级飞羽 前臂 secondary remiges","ulna primaries coverts",
    "次级飞羽沿尺骨排列，形成靠近身体的一段翼面。比较内、外两组飞羽的末端轮廓，注意邻近的羽片怎样相互搭接。"],
  coverts:["覆羽 翅膀 羽区 大覆羽 中覆羽 翼斑","primaries secondaries alula",
    "覆羽一层盖住一层，覆盖飞羽基部，使翼面较平滑。这里保留了两道深色翼斑，并简化了覆羽的层数，方便对照收翼时的外形。"],
  alula:["小翼 拇指羽 翼前缘","hand primaries coverts",
    "腕部附近有一小组沿翼前缘伸出的羽毛，附着在第一指上。低速飞行时家鸽能张开小翼羽，帮助控制经过翼面的气流。"],

  trachea:["呼吸道 软骨环 鸣管上方","syrinx bronchi esophagus",
    "沿颈部带环纹的气管向下看，找到接近分叉处的鸣管。切换到“家鸽侧剖”，比较气管与相邻食管的走向。"],
  syrinx:["发声器 发声 鸟鸣","trachea bronchi lungs",
    "在气管下端分成左右主支气管的位置找出黄色的小段。鸣管是鸟类的发声器官，气流可使其中的组织振动而发声。"],
  bronchi:["支气管 气道 分叉","trachea syrinx lungs",
    "从鸣管向左、右各伸出一条主支气管。转到斜上方看它们怎样分别进入两肺。图中省略了肺内细密的分支。"],
  lungs:["呼吸器官 双肺 肺脏 气体交换 双重呼吸","bronchi posterior anterior heart",
    "肺紧贴背侧，位于脊柱两旁。空气中的氧与血液中的二氧化碳主要在肺内交换。气囊配合通气，使吸气和呼气时都有空气流过肺的主要交换区域。"],
  cervical:["颈部气囊 前气囊 前组气囊","clavicular anterior lungs",
    "找到靠近颈根部、向颈椎两侧延伸的一对颈气囊。转到上方可看到两侧。颈气囊、锁骨间气囊和前胸气囊合称前组气囊。"],
  clavicular:["锁骨气囊 前气囊 前组气囊","cervical anterior lungs",
    "在气管分叉的下方寻找这个有侧支的气囊。模型把它画成一个跨越中线的囊，其余四组气囊成对。各气囊的细小延伸只作简化示意。"],
  anterior:["前胸腔气囊 前气囊 前组气囊","cervical clavicular posterior lungs",
    "前胸气囊位于肺的腹侧。图中绿色表示前组气囊，蓝色表示后组气囊。前组气囊可接收流经肺的空气，呼气时帮助将空气排出。"],
  posterior:["后胸腔气囊 后气囊 后组气囊","abdominal anterior lungs",
    "在前胸气囊和腹气囊之间找一对深蓝色气囊。吸气时，进入呼吸道的部分新鲜空气到达后组气囊。呼气时，这些空气被送向肺。"],
  abdominal:["腹部气囊 腹腔气囊 后气囊 后组气囊","posterior lungs clavicular",
    "浅蓝色的一对腹气囊向后伸入腹部，属于后组气囊。它们容纳空气并随呼吸改变容积。图中的实体表示气囊所占的空间，囊壁很薄。"],

  esophagus:["食道 消化管 食物通道","beak crop proventriculus trachea",
    "顺着喙后方的管道向下追踪。食管在颈根部膨大成嗉囊，接着进入胸腔，通向腺胃。切换到侧剖视图，比较食管与气管的外形。"],
  crop:["嗉子 食物暂存 鸽乳 消化道","esophagus proventriculus gizzard",
    "转到正前方看嗉囊向两侧膨出的部分。嗉囊能暂时储存食物。育雏期雌鸽和雄鸽的嗉囊都能产生鸽乳，供幼鸽取食。"],
  proventriculus:["胃 前胃 腺体 消化液","esophagus crop gizzard",
    "食管后方较细长的一段胃是腺胃。腺胃分泌胃酸和消化酶，帮助分解食物。沿着它向后找，可以看到更圆厚的肌胃。"],
  gizzard:["胃 砂囊 鸽胗 胃部 研磨 肌肉","proventriculus duodenum crop",
    "肌胃也叫砂囊，肌肉发达，收缩时能研磨食物。转向侧面，比较肌胃和腺胃的形状，再找出肌胃通往十二指肠的位置。"],
  duodenum:["小肠 肠袢 消化道","gizzard pancreas intestine liver",
    "十二指肠是小肠的起始部分。沿肌胃出口找到弯成环的肠管，观察它怎样围住细长的胰腺。胆汁和胰液在这里参与消化。"],
  pancreas:["胰脏 胰液 消化酶","duodenum liver intestine",
    "在十二指肠弯曲形成的环内，找到细长的黄色胰腺。它分泌含有多种消化酶的胰液。图中省略了细小的胰管。"],
  intestine:["小肠 肠道 回肠 空肠 肠管 营养吸收","duodenum rectum pancreas",
    "十二指肠之后的小肠盘曲排列，是消化和吸收营养物质的重要场所。这里合并显示空肠与回肠，并简化了肠管的长度和弯曲次数。"],
  rectum:["大肠 短肠 消化道","intestine cloaca",
    "在盘曲小肠的末端找到较短的一段直肠。向尾部追踪，它通入泄殖腔。家鸽的盲肠很小，图中省略。"],
  cloaca:["泄殖孔 排泄 消化道末端","rectum kidneys intestine",
    "直肠和输尿管都通向泄殖腔，它是消化、泌尿和生殖系统共同的出口区域。到“家鸽侧剖”中观察它与两肾的相对位置。"],
  liver:["肝 肝叶 胆汁","duodenum gizzard heart",
    "肝脏在心脏后方，分为左右两叶，能分泌胆汁。与许多鸟类不同，家鸽没有胆囊。胆汁经胆管进入十二指肠，胆管未在图中显示。"],
  heart:["循环系统 两心房 两心室 四腔心","lungs liver breast",
    "心脏位于胸腔前部，在两肺的腹侧。家鸽和人都有两个心房、两个心室。这里显示简化外形，不单独展示四个心腔。"],
  kidneys:["肾脏 泌尿 排泄 输尿管","spine cloaca lungs",
    "在肺后方、靠近背部的位置找到一对分叶的肾。输尿管从肾向后延伸，通入泄殖腔。可与蛙的泌尿系统比较。"],
  spine:["脊椎 椎骨 颈椎 背部","lungs kidneys trachea",
    "沿弯曲的颈部向背部看，脊柱为身体提供支撑。鸟的颈椎活动灵活，躯干部分椎骨相互愈合。图中椎骨只表示走向和相对位置。"],
  breast:["胸肌 肌肉 振翅 飞行","humerus heart wing",
    "在胸部前下方找出胸大肌。家鸽的胸大肌发达，收缩时带动翼向下扇动。切到“右翼与飞羽”，寻找它牵动的肱骨。"],
};

export const birdAliases:Record<string,string>={};
export const birdFacts:Record<string,string>={};
export const birdRelated:Record<string,string[]>={};
for(const [key,[terms,links,fact]] of Object.entries(cards)){
  const id="bird-"+key;
  birdAliases[id]="家鸽 鸽子 鸟类 岩鸽 domestic pigeon Columba livia "+terms;
  birdRelated[id]=ids(links);
  birdFacts[id]=fact;
}
export const birdSources=[
  {name:"康奈尔大学鸟类学实验室 · 羽毛",url:"https://academy.allaboutbirds.org/feathers-article/"},
  {name:"康涅狄格大学 · 呼吸与循环",url:"https://rubegalab.uconn.edu/2016/03/07/lecture-notes-respiration-and-circulation/"},
  {name:"康涅狄格大学 · 消化与排泄",url:"https://rubegalab.uconn.edu/2016/03/07/lecture-notes-digestion-excretion-and-water-balance/"},
  {name:"《解剖学杂志》· 岩鸽的飞羽附着",url:"https://pmc.ncbi.nlm.nih.gov/articles/PMC5055087/"},
  {name:"肯塔基大学 · 鸟类呼吸系统",url:"https://publications.mgcafe.uky.edu/sites/publications.ca.uky.edu/files/ASC200.pdf"},
  {name:"家鸽食管与嗉囊形态研究",url:"https://pubmed.ncbi.nlm.nih.gov/39313796/"},
  {name:"鹌鹑与鸽的肝胆系统比较",url:"https://pmc.ncbi.nlm.nih.gov/articles/PMC8182306/"},
  {name:"加州州立大学圣贝纳迪诺分校 · 岩鸽",url:"https://www.csusb.edu/biology/birds/view/535576"},
  {name:"鸟类气囊与肺的结构和功能",url:"https://pmc.ncbi.nlm.nih.gov/articles/PMC11864834/"},
  {name:"康奈尔大学鸟类学实验室 · 鸟类术语",url:"https://academy.allaboutbirds.org/bird-academys-a-to-z-glossary-of-bird-terms/"},
];
export const birdLessons:Lesson[]=[
  {id:"bird-feathers",name:"翼尖和翼根的飞羽",level:"基础",section:"bird-flight",image:"bird-flight",topic:"飞行与支持",
    ids:ids("humerus ulna secondaries hand primaries coverts"),title:"沿着尺骨后缘排列的是哪组飞羽？",
    note:"从展开的右翼背面看，肩部在左，翼尖在右。沿着肱骨找到尺骨，比较翼内侧和外侧的两组飞羽。隐藏翼覆羽后，再看羽轴伸向哪里。",
    options:["初级飞羽","次级飞羽","尾羽"],answer:1,
    why:"次级飞羽沿前臂的尺骨排列。初级飞羽由翼的手部支撑，伸向翼尖。",ref:birdSources[3].url},
  {id:"bird-air",name:"肺和气囊怎样分工",level:"基础",section:"bird-breath",image:"bird-breath",topic:"鸟类的呼吸",
    ids:ids("trachea syrinx bronchi lungs posterior abdominal anterior"),title:"家鸽吸入的氧主要在哪里进入血液？",
    note:"先从气管追到左右主支气管，再转到斜上方，分清一对肺与周围的气囊。蓝色表示后组气囊，绿色表示前组气囊。颜色代表分组，不代表含氧量。",
    options:["腹气囊","前胸气囊","肺"],answer:2,
    why:"气体交换主要发生在肺。气囊随呼吸改变容积，帮助空气在吸气和呼气时都流过肺内的主要交换区域。",ref:birdSources[1].url},
  {id:"bird-grain",name:"家鸽怎样磨碎谷物",level:"进阶",section:"bird-digest",image:"bird-digest",topic:"比较消化系统",
    ids:ids("beak esophagus crop proventriculus gizzard duodenum intestine"),title:"哪一部分主要靠肌肉收缩来磨碎谷物？",
    note:"家鸽没有牙齿。先找到食管膨大的嗉囊，再比较腺胃和肌胃。回想鲤鱼的食管后面连接什么结构，两种动物处理食物的方式有什么不同？",
    options:["肌胃","腺胃","嗉囊"],answer:0,
    why:"肌胃能研磨食物，腺胃分泌胃酸和消化酶，嗉囊可暂存食物。鲤鱼没有独立的胃。",ref:birdSources[2].url},
];
