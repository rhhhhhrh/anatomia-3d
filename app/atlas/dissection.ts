import type {PlaneAxis,Vec3} from "./catalog";

export type Specimen={id:string;title?:string;alias?:string;axis:PlaneAxis;at:number;note:string;material:string};
export const specimens:readonly Specimen[]=[
 {id:"heart",axis:"y",at:50,material:"心肌",note:"横切后观察心室腔和表面血管。轮廓清楚的断口带有模拟管壁，埋在心肌里的部分用颜色标出。"},
 {id:"lung-r-upper",axis:"y",at:48,material:"肺组织",note:"对比浅色支气管分支和肺组织中的小孔。管壁厚度为模拟，小孔不代表单个肺泡。点「查看内腔」可旋转观察肺叶内的分支。"},
 {id:"kidney-l",axis:"z",at:50,material:"肾组织",note:"从红褐色的外层向内看放射状条纹，再转动标本看浅色的分支内壁。仅显示肾内段，壁厚和组织分区为教学模拟。"},
 {id:"minor-l",axis:"x",at:46,material:"骨骼肌",note:"沿不同方向切开胸小肌，比较肌束在斜面和横断面上的外观。"},
 {id:"psoas-l",axis:"y",at:53,material:"骨骼肌",note:"对比横切与纵切时的肌束形态。点“切面特写”，从侧面看肌束之间的沟纹。"},
 {id:"scaphoid-r",axis:"x",at:47,material:"腕骨",note:"放大后转动标本，对比外侧致密边缘与内部三维骨架。骨小梁为模拟结构。"},
 {id:"talus-l",axis:"z",at:50,material:"跗骨",note:"对照不同切面上的致密边缘和网状孔隙。用“画切线”选择斜面。"},
 {id:"femur-l",axis:"y",at:8,material:"长骨",note:"先看骨端的网状结构。复原后点「骨干中段」，对比外圈骨皮质和中央的黄骨髓。髓腔为教学模拟。"},
 {id:"humerus-l",axis:"y",at:83,material:"长骨",note:"转动骨端看网状结构，复原后可选择「骨干中段」或沿长轴画线，观察模拟髓腔的走向。"},
 {id:"fish-muscle",title:"鲤鱼 · 背侧肌节",alias:"Carp · Dorsal muscle segment",axis:"x",at:50,material:"躯干肌",note:"从躯干肌模型中取出一个背侧肌节。比较横切和纵切时肌束的走向与间隙。"},
 {id:"bird-breast",title:"家鸽 · 胸大肌局部",alias:"Pigeon · Pectoral muscle",axis:"y",at:50,material:"胸肌",note:"这里展示家鸽胸大肌示意模型中的一块。沿长轴观察肌束，边界只表示这块模型的范围。"},
 {id:"locust-muscle",title:"蝗虫 · 飞行肌束",alias:"Locust · Flight muscle bundle",axis:"y",at:50,material:"飞行肌",note:"单独观察蝗虫胸部的一束飞行肌。比较沿肌束与横过肌束时的切面。"},
 {id:"frog-liver",title:"青蛙 · 肝脏单叶",alias:"Frog · Liver lobe",axis:"z",at:50,material:"肝组织",note:"旋转观察一个肝叶的外形，展开后对照它的轮廓和实质纹理。内部管道未重建。"},
 {id:"worm-longitudinal",title:"蚯蚓 · 纵肌",axis:"z",at:48,material:"环节动物肌层",note:"观察蚯蚓纵肌围成的轮廓。此处只展示这层肌肉，中央空隙未装入其他结构。"},
 {id:"frog-spleen",title:"青蛙 · 脾",alias:"Frog · Spleen",axis:"y",at:50,material:"脾组织",note:"标本沿用青蛙组合中的脾。模型表示整体外形，切面纹理为示意，未区分微细组织。"},
 {id:"frog-kidneys",title:"青蛙 · 单侧肾",alias:"Frog · One kidney",axis:"y",at:50,material:"肾组织",note:"从成对的肾中单独取出一侧。横切与纵切可以看到不同的轮廓，内部管道未重建。"},
 {id:"fish-operculum",title:"鲤鱼 · 鳃盖",alias:"Carp · Operculum",axis:"z",at:50,material:"鳃盖",note:"从侧面观察鳃盖的弧度。这里保留教学模型的外形，内部结构和比例经过简化。"},
 {id:"fish-liver",title:"鲤鱼 · 肝脏局部",alias:"Carp · Liver segment",axis:"y",at:50,material:"肝组织",note:"只显示图谱肝脏模型中的一块。切面为实质示意，未单独重建内部管道。"},
 {id:"bird-radius",title:"家鸽 · 桡骨",alias:"Pigeon · Radius",axis:"z",at:50,material:"翼骨",note:"转到侧面看这段翼骨的弧度。这里使用展翅示意模型，未重建髓腔。"},
 {id:"bird-pancreas",title:"家鸽 · 胰腺",alias:"Pigeon · Pancreas",axis:"z",at:50,material:"胰组织",note:"比较不同方向上的薄片。该标本取自消化系统示意模型，未重建导管。"},
 {id:"bird-liver",title:"家鸽 · 肝脏单叶",alias:"Pigeon · Liver lobe",axis:"y",at:50,material:"肝组织",note:"只显示家鸽模型中的一片肝叶。实质纹理为示意，内部血管未重建。"},
 {id:"worm-gizzard",title:"蚯蚓 · 肌胃（砂囊）",alias:"Earthworm · Gizzard",axis:"x",at:50,material:"砂囊壁",note:"沿长轴观察中央通道，转动切下的薄片对照两侧开口。壁的厚度来自教学示意模型。"},
 {id:"worm-gut-wall",title:"蚯蚓 · 肠壁",alias:"Earthworm · Intestinal wall",axis:"z",at:50,material:"肠壁",note:"此处沿用横断面模型中的肠壁。肠腔贯通，盲道等单独结构可在组合标本中观察。"},
];
export const specimenFor=(id:string|null|undefined)=>specimens.find(s=>s.id===id);
// Shared attenuation where a simulated lining rejoins an atlas vessel.
export const vesselBackTint=.235;
export const heartCavities=["ventricle-l","ventricle-r"];
// Extra source solids used only when constructing the cavity boundaries.
// These share the existing heart package. They are not additional cut layers.
export const heartValves=["mitral","tricuspid","aortic-valve","pulmonary-valve"];
export const heartVessels=["coronary-l","coronary-r","coronary-sinus","marginal-vein"];
export const renalTract="ureter-l";
export const airway="bronchi-r";
export function branchSource(id:string){
 return id==="kidney-l"?renalTract:id==="lung-r-upper"?airway:undefined;
}
export function components(id:string){
 const duct=branchSource(id);
 if(duct)return [id,duct];
 return id==="heart"?[id,...heartVessels,...heartCavities]:[id];
}
export type SectionAxis=PlaneAxis|"line";
export type CutLine={normal:Vec3;fraction:number;axis:SectionAxis};
export function alignedCut(axis:PlaneAxis,at:number):CutLine{
 return {normal:[axis==="x"?1:0,axis==="y"?1:0,axis==="z"?1:0],fraction:at/100,axis};
}
export function initialCut(specimen:Specimen):CutLine{
 // Oblique planes chosen in the original atlas coordinates. Both reveal
 // several branches that the central transverse plane would miss.
 if(specimen.id==="kidney-l")return {axis:"line",normal:[.2,.2,1],fraction:.475};
 if(specimen.id==="lung-r-upper")return {axis:"line",normal:[.2,1,.13],fraction:.37};
 return alignedCut(specimen.axis,specimen.at);
}
export type Viewing="pair"|"positive"|"negative";
export const planeLabels={x:"矢状",y:"横断",z:"冠状",line:"自定"};
