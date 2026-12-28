import type {Section} from "./catalog";
import type {Lesson} from "./learning";

export const locustSpecies={id:"locust",name:"蝗虫解剖",en:"Adult locust",image:"locust-overview"};
const section=(key:string,name:string,en:string,primary:string):Section=>({
  id:"locust-"+key,name,en,primary:"locust-"+primary,image:"locust-"+key,species:"locust",
  match:p=>p.species==="locust"&&p.tags.includes("locust-"+key),
});
export const locustSections:Section[]=[
  section("overview","蝗虫外形","External anatomy","prothorax"),
  section("head","头部与口器","Head and mouthparts","mandibles"),
  section("jump","三对足与跳跃","Legs and jumping","femur"),
  section("flight","胸部与两对翅","Wings and thorax","hindwing"),
  section("breath","气门与气管","Tracheal system","spiracles"),
  section("digest","消化道与马氏管","Gut and Malpighian tubules","midgut"),
];
const ids=(keys:string)=>keys.split(" ").map(k=>"locust-"+k);
export const locustHints:Record<string,string[]>={
  "locust-overview":ids("antennae eyes prothorax forelegs midlegs folded femur tibia spiracles abdomen"),
  "locust-head":ids("antennae eyes ocelli capsule labrum mandibles maxillae labium palps"),
  "locust-jump":ids("forelegs midlegs metathorax coxa trochanter femur spring tibia spines tarsus"),
  "locust-flight":ids("forewing hindwing veins frontbase rearbase axis"),
  "locust-breath":ids("spiracles tracheae tracheoles muscle airsacs wall"),
  "locust-digest":ids("foregut crop proventriculus midgut caeca malpighian hindgut rectum dorsal nerves"),
};

// Search aliases, related structures and the observation in the inspector.
const cards:Record<string,[string,string,string]>={
  capsule:["头部 头壳 头 节肢动物 外骨骼","eyes antennae mandibles prothorax",
    "蝗虫的身体分头、胸、腹三部分。头壳支撑触角、眼和口器。把模型转向正面，看看口器朝哪个方向，触角长在复眼的哪一侧。"],
  eyes:["眼睛 复眼 小眼 视觉 compound eye","ocelli antennae capsule",
    "头的两侧各有一只复眼，每只复眼由许多小眼组成。模型用明暗花纹表现复眼的曲面，放大后看到的深色斑纹也属于复眼。"],
  ocelli:["单眼 感光 ocellus simple eyes","eyes antennae capsule",
    "转到头的正前方，找出三个浅色小点。中间一个较低，另两个分列在触角基部附近。单眼可以感知光照变化。"],
  antennae:["触须 触角 鞭节 触觉 嗅觉 antenna","capsule eyes palps",
    "头上有一对分节的触角，能感知气味和接触等刺激。比较触角和口器旁边的短须，看看它们分别从哪里伸出。图中只示意触角的分节。"],
  labrum:["口器 咀嚼式口器 上唇 前唇","mandibles labium maxillae",
    "上唇在口器的前方。转到面向蝗虫的位置，可以看到上唇像一块小盖板，遮住了两片上颚的基部。"],
  mandibles:["上颚 大颚 大顎 咀嚼式口器 取食 mandible","labrum maxillae labium foregut",
    "两片上颚从身体左右两侧向中间合拢，切断或嚼碎植物。隐藏上唇，再从下方观察两片上颚相对的边缘。"],
  maxillae:["下颚 小颚 小顎 咀嚼式口器 maxilla","mandibles palps labium",
    "下颚成对，位于上颚后方，帮助抓住和调整食物的位置。沿着较长的一对口须向根部找，就能找到下颚。"],
  labium:["下唇 口器 咀嚼式口器","maxillae palps labrum",
    "下唇位于口器后方，能帮助托住食物。转向腹面，在下唇两侧找一找较短的一对下唇须。"],
  palps:["口须 下颚须 下唇须 须 触觉 味觉 palpi","maxillae labium antennae",
    "口器旁有两对分节的短须。较长的是下颚须，较短的是下唇须。它们能帮助蝗虫感知食物的接触和化学刺激。"],

  prothorax:["前胸 胸部 前胸背板 胸节 背板 外骨骼","capsule mesothorax metathorax forelegs",
    "紧接头部的是前胸。前胸背板像鞍一样盖在背面和两侧，下方连着一对前足。依次向后数，前胸、中胸、后胸各有一对足。"],
  mesothorax:["中胸 第二胸节 胸部 翅基","prothorax metathorax midlegs frontbase",
    "中胸夹在前胸和后胸之间。向下找中足，向上找前翅的基部。切到展翅视图，可以从背面再看一次前翅的着生位置。"],
  metathorax:["后胸 第三胸节 胸部 跳跃足","mesothorax coxa femur rearbase",
    "胸部最后一节是后胸，连接一对后足和一对后翅。虽然较大的后足盖住了部分腹部，沿后足追到根部就会发现它连在胸部。"],
  abdomen:["腹部 腹节 分节 尾须 尾部 cerci","metathorax tympanum spiracles",
    "腹部由一连串腹节组成，越接近末端越细。找出体侧的小孔，再看腹部末端的一对短尾须。图中简化了末端几节的形状。"],
  tympanum:["鼓膜 鼓膜器 听器 听觉 听觉器官 腹部","abdomen spiracles metathorax",
    "在第一腹节的两侧，各有一处能响应声音振动的鼓膜。隐藏收拢的前翅和后足股节，比较鼓膜与成排气门的大小和位置。"],
  folded:["翅膀 收翅 覆翅 前翅 革质 翅脉 tegmina","forewing hindwing mesothorax abdomen",
    "静止时，狭长而较硬的前翅盖在腹部两侧。后翅折在前翅下方，这一视图将它省略。转到展翅视图，比较两对翅的形状。"],

  forelegs:["前足 前腿 步行足 胸足","prothorax midlegs femur",
    "位于头部后下方的一对足连在前胸上。它们参与支撑和步行。转到腹面数一数，前胸下面有几只足？"],
  midlegs:["中足 中腿 步行足 胸足","mesothorax forelegs femur",
    "中足从中胸向下伸出，和前足一样主要参与步行。对照最后一对足，找找哪一对足的股节最粗大。"],
  coxa:["基节 后腿 后足 胸足 跳跃足 coxa","metathorax trochanter femur",
    "基节是后足连接后胸的一节。试着从身体一侧开始，按基节、转节、股节、胫节、跗节的顺序追踪到足尖。"],
  trochanter:["转节 后足 后腿 跳跃足 trochanter","coxa femur",
    "基节和粗大的股节之间还有一个较短的转节。转到斜下方，观察这三节在后胸附近怎样连接。"],
  femur:["后腿 后肢 后足 跳跃足 股节 大腿 伸肌 弹跳 femur","trochanter spring tibia tarsus",
    "蝗虫的后足股节粗大，里面有发达的肌肉。起跳时，储存的弹性能帮助胫节迅速伸展。股节是昆虫足的一段，蛙的股骨则是身体内部的一根骨。"],
  spring:["半月形突 半月突 弹性 储能 关节 跳跃 resilin","femur tibia",
    "放大股节与胫节的连接处，找出浅黄色的弯曲结构。起跳前，股节末端的半月突等结构发生形变，储存部分能量。图中放大了半月突，方便观察。"],
  tibia:["后腿 后足 跳跃足 胫节 小腿 蹬地 tibia","femur spring spines tarsus",
    "从后足最高的弯折处往下找，细长的橙红色部分是胫节。起跳时，胫节相对股节迅速伸展，后足蹬地。颜色用于区分足节。"],
  spines:["棘刺 刺 胫节刺 端距 胫距","tibia tarsus",
    "沿胫节可以看到两列刺，末端还有较长的距。转动模型，看看两列刺的指向。刺的数量和大小只作示意。"],
  tarsus:["跗节 后足 足尖 跗爪 爪 跗垫 足垫 tarsus","tibia spines femur",
    "胫节末端连接分成小节的跗节。把视角移到脚底，看看跗节下的垫和末端的爪，它们能帮助蝗虫站稳和抓附。"],

  axis:["外形 展翅 背面 头 胸 腹","frontbase rearbase forewing hindwing",
    "这是从背面看的展翅示意。头朝屏幕上方，蝗虫的左侧也在屏幕左边。为看清翅的基部，图中省去了足，简化了头部。"],
  frontbase:["中胸 前翅 翅根 翅基 着生位置","mesothorax forewing rearbase",
    "前翅基部连接中胸。沿前翅向身体中央找，比较它和前胸背板的位置。前胸连着前足，前翅却连在中胸。"],
  rearbase:["后胸 后翅 翅根 翅基 着生位置","metathorax hindwing frontbase",
    "后翅从后胸两侧伸出。切到“三对足与跳跃”，找出和后翅连接在同一胸节上的那一对足。"],
  forewing:["覆翅 前翅 革质 翅膀 飞行 tegmen","frontbase hindwing veins folded",
    "前翅较狭长，质地比后翅硬。蝗虫静止时，前翅能保护折叠在下面的后翅。把两对翅同时显示，比较它们的宽度。"],
  hindwing:["后翅 膜质 扇形 飞行 翅膀","rearbase forewing veins",
    "扇形的后翅宽大而薄，展开后有较大的翼面。浅黄色表示膜质区域。顺着从翅根向外放射的褶皱，观察后翅可以沿哪些方向收折。"],
  veins:["翅脉 纵脉 横脉 翅室 翅膀","forewing hindwing",
    "翅上的脉支撑翅面。比较狭长前翅和扇形后翅上长脉的走向，再找出连接相邻纵脉的横脉。图中的脉序经过简化。"],

  wall:["外骨骼 体壁 体腔 侧面 侧剖","spiracles tracheae crop nerves",
    "头在左边，腹部末端在右边。这里省略左侧部分体壁、足和翅，保留背面和腹面的轮廓。呼吸和消化视图分别显示不同的内部结构。"],
  spiracles:["气孔 气门 呼吸 开口 体侧 spiracle","tracheae tracheoles abdomen tympanum",
    "蝗虫的气门是体表与气管相通的开口。每侧胸部有两个，腹部有八个。切到“气门与气管”，从一侧数出十个，再转到对侧比较。"],
  tracheae:["呼吸 气管系统 气管网 气管干 纵气管 trachea","spiracles tracheoles airsacs muscle",
    "空气经气门进入气管，沿着气管的分支到达身体各处。转动模型，找出两侧沿身体长轴延伸的管道和横向连接。图中只画出部分分支。"],
  tracheoles:["微气管 微细气管 气管末梢 气体交换 氧气 tracheole","tracheae muscle spiracles",
    "气管越分越细，末端的微气管接近组织细胞。氧可从这里扩散到细胞。模型把微气管放大并画成浅色，便于和较粗的气管区分。"],
  airsacs:["呼吸 气囊 气管膨大 通气 air sac","tracheae muscle spiracles",
    "蝗虫的部分气管膨大形成气囊，容积变化能帮助通气。模型用蓝色标出其中几处。和家鸽比较，蝗虫的气囊连接气管网，家鸽的气囊与肺相通。"],
  muscle:["飞行肌 胸肌 肌肉 组织 细胞","tracheoles tracheae frontbase",
    "胸部有牵动翅的肌肉，飞行时需要大量氧气。这里用一小束肌肉标出供氧目标，沿它旁边的浅色细管往回找，能追到哪一处气门？"],

  foregut:["口 口腔 咽 食管 食道 前肠 消化道 esophagus","mandibles crop proventriculus",
    "被口器嚼碎的食物由口进入咽，再沿食道向后移动。图中把入口、咽和食道合并显示。沿管道向后看，在哪里开始变宽？"],
  crop:["嗉囊 食道膨大 前肠 暂存 食物","foregut proventriculus caeca",
    "食道后面膨大的嗉囊能暂时储存食物。在家鸽的消化道中也能找到嗉囊。试着比较两种动物的嗉囊与口之间的距离。"],
  proventriculus:["前胃 前肠","crop midgut caeca",
    "前胃位于嗉囊之后，属于前肠的末段。隐藏周围的胃盲囊，沿食物移动的方向找出前胃与中肠连接的位置。"],
  midgut:["胃 中肠 消化 吸收 消化道 ventriculus","proventriculus caeca hindgut malpighian",
    "中肠是消化食物和吸收营养物质的重要场所。前端连接胃盲囊，后端接后肠。试着用这两处标志找出中肠的范围。"],
  caeca:["盲囊 胃盲囊 盲管 消化液 吸收 gastric ceca","midgut proventriculus malpighian",
    "六条胃盲囊围绕中肠前端，每条都从靠近中部的位置与中肠相通，两端封闭。胃盲囊能增大分泌和吸收的面积。单独显示后，转到端面数一数。"],
  malpighian:["马氏管 马尔皮基管 排泄 排泄器官 尿酸","midgut hindgut rectum caeca",
    "马氏管从中肠与后肠交界处伸出，参与排泄和水盐调节。它们和胃盲囊都连到消化道，但位置和作用不同。图中只显示部分马氏管。"],
  hindgut:["后肠 回肠 结肠 消化道","midgut malpighian rectum",
    "后肠从马氏管汇入处开始。依次找到回肠、结肠和直肠。后肠能回收一部分水和盐，图中把回肠和结肠合并显示。"],
  rectum:["直肠 肛门 后肠 排遗","hindgut malpighian",
    "在腹部末端找到稍膨大的直肠。直肠能回收水和盐，剩下的残渣由肛门排出。"],
  nerves:["神经系统 神经节 腹神经索 脑 食道下神经节 腹神经链","dorsal foregut midgut",
    "脑在头部食道的上方，神经从食道两侧绕到下方。腹神经索沿消化道的腹侧向后延伸。图中的一串膨大代表神经节，数量和细支经过简化。"],
  dorsal:["心脏 背血管 主动脉 循环系统 血淋巴 开放式循环","nerves midgut tracheae",
    "沿背面延伸的背血管推动血淋巴流动。观察消化道上下两侧，哪一侧是背血管，哪一侧是腹神经索？蝗虫给组织输送氧主要靠气管系统。"],
};

export const locustAliases:Record<string,string>={};
export const locustFacts:Record<string,string>={};
export const locustRelated:Record<string,string[]>={};
for(const [key,[terms,links,fact]] of Object.entries(cards)){
  const id="locust-"+key;
  locustAliases[id]="蝗虫 蚂蚱 昆虫 成虫 直翅目 节肢动物 无脊椎动物 locust grasshopper Acrididae "+terms;
  locustRelated[id]=ids(links);
  locustFacts[id]=fact;
}
export const locustSources=[
  {name:"亚利桑那州立大学 · 蝗虫外部结构",url:"https://askabiologist.asu.edu/locust-anatomy"},
  {name:"怀俄明大学 · 蝗虫的头、胸、腹与附肢",url:"https://www.uwyo.edu/entomology/grasshoppers/field-guide/ghparts.html"},
  {name:"《实验生物学杂志》· 蝗虫跳跃时的弹性储能",url:"https://pubmed.ncbi.nlm.nih.gov/22693029/"},
  {name:"北卡罗来纳州立大学 · 昆虫的气管系统",url:"https://genent.cals.ncsu.edu/bug-bytes/respiratory-system/"},
  {name:"美国生理学会 · 蝗虫怎样呼吸",url:"https://journals.physiology.org/doi/full/10.1152/physiol.00043.2012"},
  {name:"北卡罗来纳州立大学 · 昆虫的消化系统",url:"https://genent.cals.ncsu.edu/bug-bytes/digestive-system/"},
  {name:"联合国粮农组织 · 沙漠蝗术语表",url:"https://www.fao.org/fileadmin/user_upload/faoterm/PDF/pdfglossary.pdf"},
  {name:"北卡罗来纳州立大学 · 昆虫的神经系统",url:"https://genent.cals.ncsu.edu/bug-bytes/nervous-system/"},
  {name:"蒙纳士大学 · 飞蝗前肠的形态",url:"https://research.monash.edu/en/publications/foregut-morphology-of-locusta-migratoria-l-orthoptera-acrididae/"},
];
export const locustLessons:Lesson[]=[
  {id:"locust-legs",name:"哪一对足负责起跳",level:"基础",section:"locust-jump",image:"locust-jump",topic:"运动与支持",
    ids:ids("forelegs midlegs metathorax coxa trochanter femur spring tibia tarsus"),title:"蝗虫后足中，哪一节粗大，内部有发达的肌肉？",
    note:"先数清胸部下方的三对足，再比较各对足的粗细。沿后足从基节追到跗节，找出股节和胫节之间的弯折处。把视角转到斜上方，看看左右两条后足。",
    options:["跗节","股节","转节"],answer:1,
    why:"后足股节内有发达的肌肉。起跳前，股节末端的半月突等结构能储存弹性能，帮助胫节迅速伸展。",ref:locustSources[2].url},
  {id:"locust-air",name:"氧气怎样到达肌肉",level:"基础",section:"locust-breath",image:"locust-breath",topic:"昆虫的呼吸",
    ids:ids("spiracles tracheae airsacs tracheoles muscle"),title:"身体外侧哪种开口直接与气管系统相通？",
    note:"从一侧数气门，沿青绿色气管找到分支，再找胸部肌肉附近的浅色微气管。把模型转向另一侧，看看相同的开口是否也在那里。",
    options:["气门","口","肛门"],answer:0,
    why:"空气经气门进出气管系统。氧沿气管到达微气管，再扩散到周围组织。",ref:locustSources[3].url},
  {id:"locust-gut",name:"两种盲管怎样区分",level:"进阶",section:"locust-digest",image:"locust-digest",topic:"消化与排泄",
    ids:ids("crop proventriculus caeca midgut malpighian hindgut rectum"),title:"在中肠和后肠的交界处，哪种结构参与排泄？",
    note:"先找到膨大的嗉囊，沿消化道向后追踪。分别单独显示胃盲囊和马氏管，再恢复全组，比较这两种结构接入消化道的位置。",
    options:["胃盲囊","食道","马氏管"],answer:2,
    why:"马氏管接在中肠与后肠的交界处，参与排泄。胃盲囊连在中肠前端，能增大分泌和吸收的面积。",ref:locustSources[5].url},
];
