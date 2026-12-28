import type {Section} from "./catalog";
import type {Lesson} from "./learning";

export const wormSpecies={id:"worm",name:"蚯蚓解剖",en:"Earthworm",image:"worm-overview"};
const section=(key:string,name:string,en:string,primary:string):Section=>({
  id:"worm-"+key,name,en,image:"worm-"+key,primary:"worm-"+primary,species:"worm",
  match:p=>p.species==="worm"&&p.tags.includes("worm-"+key),
});
export const wormSections:Section[]=[
  section("overview","成蚓体节与环带","Adult body and clitellum","clitellum"),
  section("inside","前段内部结构","Anterior cutaway","gizzard"),
  section("digest","嗉囊与肌胃","Anterior digestive tract","crop"),
  section("circulation","血管与神经","Vessels and nerves","arches"),
  section("cross","体壁与肠的横切面","Midbody cross section","setae"),
];

const ids=(keys:string)=>keys.split(" ").map(k=>"worm-"+k);
export const wormHints:Record<string,string[]>={
  "worm-overview":ids("clitellum trunk anterior tail mouth bristles first prostomium anus"),
  "worm-inside":ids("pharynx arches crop gizzard intestine brain cord septa dorsal ventral esophagus wall"),
  "worm-digest":ids("crop gizzard pharynx esophagus intestine buccal"),
  "worm-circulation":ids("arches dorsal ventral cord brain ganglia collar"),
  "worm-cross":ids("setae typhlosole circular longitudinal coelom dorsal-section cord-section gut-wall ventral-section epidermis"),
};

const cards:Record<string,[string,string,string]>={
  prostomium:["前端 头部 口前叶 嘴唇","mouth first brain",
    "在左端找出伸在口上方的小叶。口前叶能帮助感知周围环境，也参与取食。数体节时，从它后面的围口节开始。"],
  mouth:["口部 嘴 头部 取食","prostomium first buccal",
    "口在前端，开口略朝腹面。转向左端下方，在口前叶下方寻找较暗的开口。进入口腔的食物会被送到咽。"],
  first:["围口节 口围节 第一节","prostomium mouth anterior",
    "围口节环绕口部，是第一体节。与后面许多体节不同，围口节没有刚毛。口前叶向前伸出，数体节时要把它排除。"],
  anterior:["前端 头部 体环 分节","first clitellum trunk",
    "从围口节沿着一圈圈的节间沟向后看，先经过较粗圆的前段，再遇到环带。陆正蚓的背面颜色较深，腹面较淡。"],
  clitellum:["环带 生殖带 鞍带 成蚓","anterior trunk tail",
    "本图参照陆正蚓（Lumbricus terrestris）成体。靠前的浅色厚带叫环带，能分泌形成卵茧的物质。它像马鞍一样覆盖背部和两侧，转到腹面能看见未被覆盖的体节。图中以第 32～37 节为例。"],
  trunk:["躯干 环节 体环 分节 体节 节间沟","anterior clitellum tail septa",
    "沿身体找出一条环形浅沟，两条相邻的节间沟之间是一节。本模型用 132 个体节示意陆正蚓的外形。个体间节数会变化，其他种类的环带位置也可能不同。"],
  bristles:["刚毛 体毛 腹侧 运动","setae circular longitudinal",
    "放大身体中段，从侧面和腹面寻找成对的小刚毛。刚毛能抓住周围的土粒。在横切面图中，它们被进一步放大，便于看清排列。"],
  tail:["后端 尾端 尾巴 扁平","anus trunk clitellum",
    "沿环带远离前端的方向观察，尾段逐渐变细，上下也更扁。把模型转到背面，比较尾段从上方和侧面看起来的宽度。"],
  anus:["肛门 排出 后端 尾端","tail intestine mouth",
    "肛门位于身体最后端。消化管从口一直通到这里，未被消化的残渣从肛门排出。前段消化管视图只显示整条通路的起始部分。"],

  wall:["体壁 皮肤 体腔 侧视","septa epidermis circular longitudinal",
    "这幅放大图显示身体前段，左边靠近口，背侧朝上。近侧体壁省去，远侧保留作位置参照。图中主要展示消化、循环和神经结构，其他器官及细小分支从略。"],
  septa:["隔膜 体腔 体节 分隔","wall trunk coelom",
    "看肠管周围的薄片。节间隔膜分隔相邻体节的体腔，消化管、血管和神经索仍能纵向贯通。这里仅在图的右端展示几片隔膜。"],
  buccal:["口腔 嘴 取食","mouth pharynx",
    "在消化管最左端，短短的口腔通向咽。整体图与内部图采用不同的放大比例，可先在整体图找到口，再回到这里追踪食物的去向。"],
  pharynx:["咽 咽部 吞咽","buccal esophagus brain collar",
    "口腔后面的膨大部分是肌肉发达的咽，能将食物吸入口中并向后输送。转动前段模型，找找围绕咽部的黄色神经。"],
  esophagus:["食管 食道 环血管","pharynx arches crop",
    "咽通向较细的食管。沿食管向后追踪，可以到达嗉囊。切到“前段内部结构”，能看见几对环血管绕过食管。食管旁的腺体等细节已省略。"],
  crop:["嗉囊 贮存 储藏 暂存 消化管","esophagus gizzard",
    "沿食管找到这个较大的薄壁囊。嗉囊暂时储存食物，后面紧接肌胃。家鸽也有嗉囊，但在家鸽的嗉囊与肌胃之间还可以找到腺胃。"],
  gizzard:["肌胃 砂囊 研磨 消化道","crop intestine",
    "从嗉囊向后看，横褶较明显的部分是肌胃。单独显示它，转向管口，比较肌胃与嗉囊的壁厚。发达的肌肉收缩能磨碎食物。家鸽的肌胃也有研磨作用。"],
  intestine:["肠 肠道 消化 吸收","gizzard gut-wall typhlosole anus",
    "肌胃之后是肠，食物在这里进一步消化，营养物质被吸收。右侧开口表示肠管还会继续延伸。切换到横切面，观察身体中段的肠壁。"],

  dorsal:["背血管 循环 血流","arches ventral dorsal-section",
    "沿消化管背侧找到红色长管。在陆正蚓中，背血管内的血液向前端流动。纵向图中前端朝左，背血管与腹血管之间可见五对环血管。"],
  ventral:["腹血管 循环 血流","arches dorsal cord ventral-section",
    "腹血管位于消化管腹侧、腹神经索上方，接收环血管送来的血液并向后输送。图中血管采用红色，深浅只为帮助辨认结构。"],
  arches:["环血管 心脏 血管弓 环行血管 循环","dorsal ventral esophagus",
    "陆正蚓食管两侧有五对可收缩的环血管，能把血液从背血管推向腹血管。正侧面看有些会重叠，转到斜侧面就能分辨近侧和远侧。"],
  branches:["消化管 血管分支 分支 供血","dorsal crop gizzard",
    "嗉囊和肌胃的表面有许多细小血管。图上只画了几条分支，显示它们从背血管延伸到消化管表面的位置。"],
  brain:["脑 咽上神经节 神经中枢","pharynx collar cord",
    "在咽的上方寻找一对浅黄色的膨大结构。咽上神经节接收前端的感觉信息，参与协调活动。转向前端，可看清左右两侧的联系。"],
  collar:["围咽神经环 围咽神经 咽下神经节","brain pharynx cord",
    "顺着咽上神经节向下看，左右两条神经从咽的两侧绕下去，连接腹侧的咽下神经节，再接到腹神经索。"],
  cord:["神经 腹神经链 腹神经索","collar ganglia ventral cord-section",
    "沿腹侧找出一条带有小膨大的黄色长索。在横切面上，腹神经索比腹血管更靠近腹侧体壁。图中仅显示前段，它还会向后延伸。"],
  ganglia:["神经节 节段 神经链","cord collar brain",
    "腹神经索上一个个小膨大是节神经节，参与各体节感觉和运动的协调。由神经节伸向体壁的细小神经在图中省略。"],

  epidermis:["表皮 角质膜 角质层 皮肤 呼吸","wall circular coelom",
    "横切面取身体中段为例，背侧在上。最外层合并表示表皮和外面的薄角质膜。蚯蚓通过湿润的体表进行气体交换。各层厚度为便于辨认作了放大。"],
  circular:["环肌 环形肌 肌肉 蠕动","epidermis longitudinal coelom",
    "表皮内侧的环肌围绕身体一圈。环肌收缩、纵肌放松时，在体腔液的支撑下，这一段身体会变细、伸长。"],
  longitudinal:["纵肌 纵向肌 肌肉 运动","circular setae coelom",
    "环肌里面是沿身体长轴排列的纵肌，横切面上能看到一圈肌束的断面。纵肌收缩、环肌放松时，这一段身体会变短、变粗。"],
  setae:["刚毛 刚毛囊 附着 蠕动","bristles circular longitudinal",
    "在身体下半部数一数，左右各有两对刚毛。陆正蚓典型体节的四对刚毛可以抓住土粒，帮助身体向前移动。图中放大了刚毛与毛囊，其他种类的排列可能不同。"],
  coelom:["体腔 体腔液 流体静力骨骼 水压","septa longitudinal gut-wall",
    "肠管和体壁之间是充有液体的体腔。蓝绿色表示这片空间。体腔液不易被压缩，能配合肌肉支撑身体。图中略去肾管等结构。"],
  "gut-wall":["肠壁 消化道 肠腔","intestine typhlosole coelom",
    "在横切面中央找出中空的肠管，里面的空间叫肠腔。肠腔里有消化中的食物，肠壁外面的体腔里有体腔液。"],
  typhlosole:["肠背褶 盲道 肠褶 吸收面积","gut-wall intestine",
    "从肠壁背侧向肠腔内突出的褶皱叫盲道。它让肠壁有更大的表面积来吸收营养。转到斜侧面，可看到这条褶皱沿肠管延伸。"],
  "dorsal-section":["背血管 横切面 背部","dorsal gut-wall ventral-section",
    "横切面中，肠背侧的红色小管是背血管。回到“血管与神经”，看看它沿着消化管延伸的方向。"],
  "ventral-section":["腹血管 横切面 腹部","ventral cord-section dorsal-section",
    "肠管下方红色小管的断面是腹血管。继续向腹面看，靠近体壁的是黄色的腹神经索。"],
  "cord-section":["神经 腹神经链 腹神经索 横切面","cord ganglia ventral-section",
    "横切面下方并排的黄色小圆形表示腹神经索的两条纵向神经束。对照纵向图，可以看出它们怎样沿腹侧贯穿身体。"],
};

export const wormAliases:Record<string,string>={};
export const wormFacts:Record<string,string>={};
export const wormRelated:Record<string,string[]>={};
for(const [key,[terms,links,fact]] of Object.entries(cards)){
  const id="worm-"+key;
  wormAliases[id]="蚯蚓 陆正蚓 环节动物 无脊椎动物 earthworm Lumbricus terrestris "+terms;
  wormRelated[id]=ids(links);
  wormFacts[id]=fact;
}
export const wormSources=[
  {name:"加拿大政府 · 陆正蚓的体节、环带与刚毛",url:"https://publications.gc.ca/collections/collection_2023/acia-cfia/A104-252-2022-eng.pdf#page=100"},
  {name:"兰德大学 · 正蚓属的外形与内部结构",url:"https://lanwebs.lander.edu/faculty/rsfox/invertebrates/lumbricus.html"},
  {name:"佛罗里达大学 · 蚯蚓的体节与运动",url:"https://ask.ifas.ufl.edu/publication/IN946"},
  {name:"南佛罗里达大学 · 蚯蚓横切面图",url:"https://etc.usf.edu/clipart/47900/47924/47924_earthworm.htm"},
  {name:"康涅狄格大学 · 鸟类消化道",url:"https://rubegalab.uconn.edu/2016/03/07/lecture-notes-digestion-excretion-and-water-balance/"},
  {name:"中国土壤学会 · 土壤动物中拉名称对照",url:"https://www.csss.org.cn/AppUpload/File/32b5c17f0fd24c83aa4a23a8f5d91c8a.pdf#page=18"},
];
export const wormLessons:Lesson[]=[
  {id:"worm-find-head",name:"由环带辨认前端",level:"基础",section:"worm-overview",image:"worm-overview",topic:"体表观察",
   ids:ids("clitellum anterior mouth tail"),
   title:"沿陆正蚓的身体从环带向较近的一端观察，会先到达哪里？",
   note:"先找到浅色的马鞍形厚带，分别沿着体节向两端追踪。试着找到口前叶，再辨认扁平的尾段。",
   options:["尾端的肛门","前端的口","身体正中"],answer:1,
   why:"陆正蚓的环带靠近身体前端。前端有口和口前叶，尾端较扁，肛门在身体的最后端。",ref:wormSources[0].url},
  {id:"worm-food",name:"从暂存到研磨",level:"基础",section:"worm-digest",image:"worm-digest",topic:"动物的消化",
   ids:ids("pharynx esophagus crop gizzard intestine"),
   title:"陆正蚓吃下的食物离开嗉囊后，紧接着进入哪个部位？",
   note:"按从左到右的方向追踪食物。找出食管后面的薄壁囊，比较它与后面厚壁器官的形状。",
   options:["肠","咽","肌胃"],answer:2,
   why:"食物先在嗉囊中暂存，随后进入肌胃被磨碎，再进入肠。家鸽也有嗉囊和肌胃，两者之间还有腺胃。",ref:wormSources[1].url},
  {id:"worm-move",name:"体壁怎样帮助伸长",level:"进阶",section:"worm-cross",image:"worm-cross",topic:"结构与运动",
   ids:ids("circular longitudinal coelom setae"),
   title:"一段身体的环肌收缩、纵肌放松，体腔液体积基本不变。这一段会怎样变化？",
   note:"从外向内找到环肌和纵肌，观察体腔所在的空间。设想环绕体节的一圈肌肉收紧时，体节的直径会怎样变化。",
   options:["变细并伸长","变粗并缩短","变细并缩短"],answer:0,
   why:"环肌收缩使体节直径减小，体腔液不易被压缩，体节便沿长轴伸长。相邻体节的刚毛可抓住土粒，减少打滑。",ref:wormSources[2].url},
];
