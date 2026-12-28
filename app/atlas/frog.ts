import type { Section } from "./catalog";
import type { Lesson } from "./learning";

export const frogSpecies = {id:"frog", name:"青蛙解剖", en:"Frog", image:"frog-overview"};
const ids = (keys:string) => keys.split(" ").map(key=>"frog-"+key);

function section(key:string, name:string, en:string, primary:string):Section {
  const id = "frog-"+key;
  return {
    id, name, en, image:id, primary:"frog-"+primary, species:"frog",
    match:p=>p.species==="frog" && p.file==="frog-study" && p.tags.includes(id),
  };
}

// The two NIH printable kit entries remain separate from the study model.
export const frogSections:Section[] = [
  section("overview","成蛙腹侧示意","Ventral view","liver"),
  section("surface","体表与四肢","External anatomy","hindlimbs"),
  section("heart","心脏与肺","Heart and lungs","ventricle"),
  section("digest","消化道及邻近器官","Digestive organs and surroundings","stomach"),
  section("urinary","肾与排泄通路","Urinary system","kidneys"),
];

export const frogHints:Record<string,string[]> = {
  "frog-overview":ids("liver ventricle stomach intestine lung-r hindlimbs forelimbs web mouth bladder eye"),
  "frog-surface":ids("hindlimbs hands feet web forelimbs skin wall mouth eye tympanum nares"),
  "frog-heart":ids("ventricle atrium-r atrium-l lung-r lung-l outflow"),
  "frog-digest":ids("stomach liver intestine esophagus duodenum rectum cloaca gallbladder pancreas spleen"),
  "frog-urinary":ids("kidneys ureters bladder cloaca fat"),
};

// Keys, search aliases, comparison targets and observation prompts.
const cards:Record<string,[string,string,string]> = {
  skin:["体表 皮肤 蛙皮 背部 躯干 躯体 呼吸","wall lung-l lung-r eye",
    "从腹侧转到背侧，比较浅色的腹面和带斑纹的背面。成蛙用肺呼吸，湿润的皮肤里还有丰富的毛细血管，也能进行气体交换。"],
  wall:["腹壁 体壁 腹面 腹部 肚皮 皮肤","skin liver ventricle intestine",
    "腹壁覆盖着体腔。切换到“成蛙腹侧示意”，看看它下面的肝脏和肠管原来在什么位置。这里将皮肤和腹壁肌肉合并为一层。"],
  mouth:["嘴 口裂 上颌 下颌 口腔","nares esophagus eye",
    "沿头部前缘找一条弧线，这是上下颌之间的口裂。蛙的口很宽，食物经口腔和咽进入短短的食管。"],
  eye:["眼睛 眼球 瞳孔 视力","tympanum nares mouth",
    "转到背面，找出头部两侧隆起的眼。眼和鼻孔的位置较高，青蛙身体大部分潜在水中时，仍可观察水面上方。"],
  tympanum:["鼓膜 耳膜 听觉 声音","eye nares",
    "从侧面看，眼睛后方各有一块圆形的鼓膜。声波使鼓膜振动，振动再经中耳传到内耳。"],
  nares:["外鼻孔 鼻子 鼻腔 呼吸","eye mouth lung-r",
    "把头部转向背面，在两眼前方寻找一对小孔。青蛙的鼻孔与口腔相通，是空气进出的通道。"],
  forelimbs:["前肢 上臂 前臂 支撑","hands hindlimbs feet",
    "从肩部沿前肢看到腕部，比较它和后肢的粗细、长短。青蛙的前肢较短，能支撑身体，也能在落地时缓冲。"],
  hands:["手 前足 前掌 指 前肢 四指","forelimbs feet web",
    "分别数一数左右前掌的指。图中每只前掌有四指，指间没有后足那样宽的蹼。"],
  hindlimbs:["后腿 后肢 大腿 小腿 蛙腿 跳跃 运动","forelimbs feet web",
    "从髋部沿粗壮的大腿找到膝，再沿小腿回到踝部。后肢弯曲时能折叠在体侧，伸展时能推动身体跳跃或游泳。"],
  feet:["后足 脚掌 趾 脚趾 五趾","hindlimbs web hands",
    "从踝部向外看，每只后足有五趾。转到腹侧，比较后足各趾的长短，再找出趾间薄薄的蹼。"],
  web:["蹼 趾蹼 脚蹼 游泳 划水","feet hands hindlimbs",
    "两趾间相连的薄膜就是蹼。后足展开时，蹼增大了划水面积。不同种类的蛙，蹼的发达程度也不同。"],

  "atrium-r":["心脏 右心房 心房 静脉窦 心脏三腔","atrium-l ventricle outflow",
    "头朝上、腹面朝向你时，画面左边是蛙的右侧。右心房接收经静脉窦回流的血液，再把血液送入心室。图中省略了静脉窦。"],
  "atrium-l":["心脏 左心房 心房 肺静脉","atrium-r ventricle lung-l",
    "在画面右侧找到蛙的左心房。来自肺的血液经肺静脉回到这里，随后进入心室。图中只画出了主要心腔的外形。"],
  ventricle:["心 心脏 蛙心 心室 两心房一心室 三腔心 循环","atrium-r atrium-l outflow lung-r",
    "两个心房下方有一个尖端朝向后肢的心室。两个心房都通向这一个心室。比较人体心脏，看看心室的数量有什么不同。"],
  outflow:["心脏 动脉圆锥 动脉干 动脉弓 血管 循环","ventricle atrium-l atrium-r",
    "从心室表面沿粗管向头部追踪，可以看到向两侧分出的动脉。这里只示意心室的流出通路，省略了瓣膜和远端分支。"],
  "lung-r":["肺 右肺 气囊 呼吸 气体交换","lung-l ventricle skin",
    "从腹侧观察，在画面左边找心脏外侧的右肺。成蛙的肺呈囊状，气体可在肺壁和血液之间交换。表面的细纹放大了，便于识别。"],
  "lung-l":["肺 左肺 呼吸 气体交换","lung-r atrium-l skin",
    "在心脏旁边找到左肺，再转到背面看左右两肺如何分布。在腹侧总览中，肝脏会遮住肺的一部分。"],

  liver:["肝 肝脏 肝叶 胆汁","gallbladder stomach ventricle intestine",
    "头朝上、腹面朝向你时，蛙的左侧在画面右边。心脏下方的褐色大器官是肝脏，可见几个肝叶。肝脏分泌胆汁，隐藏它后再找胆囊。"],
  gallbladder:["胆 胆囊 胆汁","liver duodenum stomach",
    "在肝叶下面找绿色的小囊。胆囊储存肝脏产生的胆汁。胆汁经胆管进入小肠，帮助消化脂肪。模型省略了胆管。"],
  esophagus:["食管 食道 吞咽 咽","mouth stomach duodenum",
    "转到消化道背面，从胃靠近头部的一端向上追踪。这段短管是食管，连接咽和胃。"],
  stomach:["胃 胃部 胃囊 幽门 消化道","esophagus duodenum pancreas liver",
    "头朝上、腹面朝向你时，蛙的胃在画面右侧，也就是蛙自身的左侧。沿弯曲的胃从食管走向十二指肠，看胃的末端怎样逐渐变细。"],
  duodenum:["十二指肠 小肠 前段 幽门","stomach pancreas intestine gallbladder",
    "胃的末端转入十二指肠，这是小肠的起始段。观察它和胃之间的弯折，在两者之间找一条浅黄色的胰腺。"],
  pancreas:["胰 胰脏 胰腺 胰液 消化腺","stomach duodenum intestine",
    "在胃和十二指肠之间找一条浅黄色的腺体。胰腺能分泌含消化酶的胰液，胰液经导管进入小肠。"],
  intestine:["肠道 小肠 回肠 肠管 吸收","duodenum rectum spleen",
    "从十二指肠末端往下追踪，看看小肠如何盘曲在有限的体腔内。小肠是食物消化和营养物质吸收的重要场所。这里简化了肠袢的数量。"],
  spleen:["脾 脾脏 淋巴 免疫","intestine gallbladder liver",
    "在小肠的弯曲处寻找一个暗红色的小圆体。脾脏位于肠系膜中，参与免疫。尽管它紧邻肠管，食物并不经过脾脏。"],
  rectum:["大肠 直肠 肠道 消化道","intestine cloaca bladder",
    "小肠末端通向一段较短、较粗的直肠。沿它向后肢之间追踪，可以找到消化道通入泄殖腔的位置。"],
  cloaca:["泄殖腔 泄殖孔 排泄 消化道","rectum ureters bladder",
    "在两条后肢之间找直肠末端相连的短腔。直肠和输尿管都通入泄殖腔，膀胱也和它相通。转到侧面，比较这些连接的位置。"],

  kidneys:["肾 肾脏 泌尿 排泄","ureters fat bladder",
    "把视角转到背侧，在身体中线两旁找一对扁长的肾。肾形成尿液，参与调节体内的水和盐。"],
  ureters:["输尿管 尿液 排泄 泌尿","kidneys cloaca bladder",
    "从两侧肾脏沿细管追踪到泄殖腔。蛙的输尿管通入泄殖腔，膀胱也与泄殖腔相通。观察侧面更容易分清它们的走向。"],
  bladder:["膀胱 尿囊 储尿 泌尿","cloaca ureters kidneys",
    "在泄殖腔的腹侧找薄壁的双叶状囊。膀胱可以暂时储存尿液，外形和大小会随充盈程度改变。"],
  fat:["脂肪体 脂肪 储能","kidneys liver intestine",
    "肾附近有几束黄色的指状结构，这些脂肪体能储备能量。它们靠近肾，和输尿管的形状、颜色都不同。"],
};

export const frogAliases:Record<string,string> = {};
export const frogRelated:Record<string,string[]> = {};
export const frogFacts:Record<string,string> = {};
for (const [key,[terms,links,fact]] of Object.entries(cards)) {
  const id = "frog-"+key;
  frogAliases[id] = "青蛙 成蛙 两栖动物 frog amphibian "+terms;
  frogRelated[id] = ids(links);
  frogFacts[id] = fact;
}


export const frogSources = [
  { name:"旧金山探索馆 · 蛙的四肢与皮肤", url:"https://annex.exploratorium.edu/frogs/mainstory/frogstory2.html" },
  { name:"威斯康星东北技术学院 · 蛙的器官图解", url:"https://bio.libretexts.org/Courses/Northeast_Wisconsin_Technical_College/General_Biology_Laboratory_Manual/Laboratory_14:_Vertebrates/14.02:_Amphibian_(Frog)_Dissection" },
  { name:"印度国家教育研究与培训委员会 · 成蛙内部结构图", url:"https://ncert.nic.in/textbook/pdf/kebo107.pdf#page=3" },
  { name:"南佛罗里达大学 · 蛙心与血管图", url:"https://etc.usf.edu/clipart/48200/48276/48276_frog_heart.html" },
  { name:"Journal of Morphology · 爪蟾的膀胱", url:"https://onlinelibrary.wiley.com/doi/full/10.1002/jmor.21310" },
];

export const frogLessons:Lesson[] = [
  {
    id:"frog-swim", name:"后足怎样帮助游泳", level:"基础", section:"frog-surface", image:"frog-surface",
    topic:"运动与环境", ids:ids("hands feet web hindlimbs"),
    title:"青蛙伸展后肢时，哪种结构能直接增大后足的划水面积？",
    note:"从腹面数一数每只前掌和后足有几根指或趾。放大后足，找出相邻两趾间的薄膜。",
    options:["前掌的四指","后足趾间的蹼","鼓膜"], answer:1,
    why:"图中青蛙的前掌有四指，后足有五趾。趾间的蹼随足趾展开，后足向后划水时就能推动更多的水。",
    ref:frogSources[0].url,
  },
  {
    id:"frog-chambers", name:"分辨蛙心的三个腔", level:"基础", section:"frog-heart", image:"frog-heart",
    topic:"脊椎动物的循环", ids:ids("atrium-r atrium-l ventricle outflow"),
    title:"成蛙的心脏有几个心房、几个心室？",
    note:"先找到靠近头部、分列两旁的心房，再找到尖端朝后的心室。辨认心室表面向前延伸的动脉，不把血管算成一个心腔。",
    options:["一个心房、一个心室","两个心房、两个心室","两个心房、一个心室"], answer:2,
    why:"蛙心有左、右两个心房，两者都通向同一个心室。人的心脏也有两个心房，但有左、右两个心室。",
    ref:frogSources[3].url,
  },
  {
    id:"frog-route", name:"从食管追踪到小肠", level:"进阶", section:"frog-digest", image:"frog-digest",
    topic:"消化道的连接", ids:ids("esophagus stomach duodenum intestine rectum"),
    title:"食物从成蛙的食管进入小肠前，会先经过哪里？",
    note:"让蛙的头部朝上，从腹侧看，画面右边是蛙的左侧。转到背面，沿食管追踪到弯曲的囊状器官，再寻找它通向十二指肠的一端。",
    options:["胃","胆囊","胰腺"], answer:0,
    why:"食管连接胃，胃的出口通向十二指肠。胆囊储存胆汁，胰腺分泌胰液，食物不经过这两个器官。",
    ref:frogSources[2].url,
  },
];
