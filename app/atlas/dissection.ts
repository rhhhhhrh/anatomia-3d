import type {PlaneAxis,Vec3} from "./catalog";

export type Specimen={id:string;title?:string;alias?:string;axis:PlaneAxis;at:number;note:string;material:string};
export const specimens:readonly Specimen[]=[
 {id:"heart",axis:"y",at:50,material:"心肌",note:"横切后对照心室腔。局部深色断缘来自表面血管与切面的交线，管腔未单独重建。"},
 {id:"lung-r-upper",axis:"y",at:48,material:"肺组织",note:"放大后转动切面，观察模拟孔隙的内壁与开口。这里的孔隙不代表单个肺泡。"},
 {id:"kidney-l",axis:"z",at:50,material:"肾组织",note:"从外缘向内观察色泽和起伏的变化。内部分区为示意，未重建集合系统。"},
 {id:"minor-l",axis:"x",at:46,material:"骨骼肌",note:"沿不同方向切开胸小肌，比较肌束在斜面和横断面上的外观。"},
 {id:"psoas-l",axis:"y",at:53,material:"骨骼肌",note:"对比横切与纵切时的肌束形态。点“切面特写”，从侧面看肌束之间的沟纹。"},
 {id:"scaphoid-r",axis:"x",at:47,material:"腕骨",note:"放大后转动标本，对比外侧致密边缘与内部三维骨架。骨小梁为模拟结构。"},
 {id:"talus-l",axis:"z",at:50,material:"跗骨",note:"对照不同切面上的致密边缘和网状孔隙。用“画切线”选择斜面。"},
 {id:"femur-l",axis:"y",at:8,material:"长骨",note:"先看骨端的截面，再沿长轴画斜切线观察骨干。内部骨架为示意，未重建髓腔。"},
 {id:"humerus-l",axis:"y",at:83,material:"长骨",note:"用“切面特写”放大骨端，转动观察模拟骨架的层次。未重建髓腔。"},
 {id:"fish-muscle",title:"鲤鱼 · 背侧肌节",alias:"Carp · Dorsal muscle segment",axis:"x",at:50,material:"躯干肌",note:"从躯干肌模型中取出一个背侧肌节。比较横切和纵切时肌束的走向与间隙。"},
 {id:"bird-breast",title:"家鸽 · 胸大肌局部",alias:"Pigeon · Pectoral muscle",axis:"y",at:50,material:"胸肌",note:"这里展示家鸽胸大肌示意模型中的一块。沿长轴观察肌束，边界只表示这块模型的范围。"},
 {id:"locust-muscle",title:"蝗虫 · 飞行肌束",alias:"Locust · Flight muscle bundle",axis:"y",at:50,material:"飞行肌",note:"单独观察蝗虫胸部的一束飞行肌。比较沿肌束与横过肌束时的切面。"},
 {id:"frog-liver",title:"青蛙 · 肝脏单叶",alias:"Frog · Liver lobe",axis:"z",at:50,material:"肝组织",note:"旋转观察一个肝叶的外形，展开后对照它的轮廓和实质纹理。内部管道未重建。"},
 {id:"worm-longitudinal",title:"蚯蚓 · 纵肌",axis:"z",at:48,material:"环节动物肌层",note:"观察蚯蚓纵肌围成的轮廓。此处只展示这层肌肉，中央空隙未装入其他结构。"},
];
export const specimenFor=(id:string|null|undefined)=>specimens.find(s=>s.id===id);
export const heartCavities=["ventricle-l","ventricle-r"];
export const heartVessels=["coronary-l","coronary-r","coronary-sinus","marginal-vein"];
export function components(id:string){
 return id==="heart"?[id,...heartVessels,...heartCavities]:[id];
}
export type SectionAxis=PlaneAxis|"line";
export type CutLine={normal:Vec3;fraction:number;axis:SectionAxis};
export function alignedCut(axis:PlaneAxis,at:number):CutLine{
 return {normal:[axis==="x"?1:0,axis==="y"?1:0,axis==="z"?1:0],fraction:at/100,axis};
}
export type Viewing="pair"|"positive"|"negative";
export const planeLabels={x:"矢状",y:"横断",z:"冠状",line:"自定"};
