// The model is a detached teaching specimen. No camera, serial input,
// hardware driver or real-world cutting path is involved in these actions.
export const reviewKey="anatomia.pigEye.review.v1";
export function eyeReviewDone(){
 try{return localStorage.getItem(reviewKey)==="done"}catch{return false}
}
export function subscribeReview(listener:()=>void){
 window.addEventListener("storage",listener);
 window.addEventListener(reviewKey,listener);
 return ()=>{
  window.removeEventListener("storage",listener);
  window.removeEventListener(reviewKey,listener);
 };
}

export const tools={
 observe:"观察",scalpel:"手术刀",scissors:"解剖剪",forceps:"镊子",pin:"标记"
} as const;
export type Instrument=keyof typeof tools;
export type BladeMode="slit"|"split"|"sample";
// The toolbar, keyboard shortcuts and the tool picked off the desk all
// enter the same bounded stroke. Only an explicit mode can detach tissue.
export const bladeDefault:BladeMode="slit";
export const initialSlit={depth:11,spread:5};
export type PhysicalTool=Exclude<Instrument,"observe"|"pin">;
export const structures={
 cornea:{name:"角膜",en:"Cornea",note:"眼球前方略微隆起的透明部分。转动标本，看角膜和巩膜交界处的反光变化。"},
 sclera:{name:"巩膜",en:"Sclera",note:"眼球外层的致密膜。切缘上的浅色层属于巩膜，内侧紧邻颜色较深的脉络膜。"},
 iris:{name:"虹膜",en:"Iris",note:"透过角膜看到的有色环状结构。中央的开口是瞳孔。"},
 nerve:{name:"视神经",en:"Optic nerve",note:"眼球后方保留的一小段神经。它与眼内视盘的位置相对应。"},
 muscle:{name:"眼外肌残段",en:"Extraocular muscle",note:"眼球外侧附着的带状组织。标本上的附着组织与修整程度有关。"},
 fat:{name:"眶脂肪",en:"Orbital fat",note:"分布在眼球周围的淡黄色小叶，位于巩膜外。"},
 lens:{name:"晶状体",en:"Lens",note:"虹膜后方的双凸透明结构。取出后可从侧面比较它的厚度和弧度。"},
 ciliary:{name:"睫状体",en:"Ciliary body",note:"虹膜后方的一圈深色褶皱。表面的小突起是睫状突。"},
 gel:{name:"玻璃体",en:"Vitreous body",note:"晶状体之后的透明凝胶，取出后会摊开。模型简化了它的黏弹性和附着。"},
 retina:{name:"视网膜",en:"Retina",note:"后壁内面的薄层。观察薄层上的血管分支，再对照下方深色组织。"},
 disc:{name:"视盘",en:"Optic disc",note:"视神经与眼球相连的区域。这里用偏心的浅色椭圆表现。"},
 choroid:{name:"脉络膜",en:"Choroid",note:"位于视网膜和巩膜之间，含有丰富的血管和色素。"}
} as const;
export type Structure=keyof typeof structures;
export type Action="incise"|"open"|"lens"|"gel"|"lift";
export type State={incised:boolean;open:boolean;lens:boolean;gel:boolean;lift:boolean};
export const original:State={incised:false,open:false,lens:false,gel:false,lift:false};
export type Focus="desk"|"specimen"|"anterior"|"posterior"|"lens"|"gel"|"group"|"related"|"hand";
export const actions:Record<Action,{tool:PhysicalTool;title:string;result:string}> = {
 incise:{tool:"scalpel",title:"打开模拟切口",result:"外壁切缘微微分开，切口处出现湿润的反光。"},
 open:{tool:"scissors",title:"分开展示两半",result:"前半球翻开，后半球内仍有透明凝胶。可分别观察两侧。"},
 lens:{tool:"forceps",title:"移出晶状体",result:"晶状体已放进上方的皿中，前半球内露出睫状体。"},
 gel:{tool:"forceps",title:"移出玻璃体",result:"玻璃体在下方的皿中摊开，后半球眼底更清楚了。"},
 lift:{tool:"forceps",title:"掀起部分视网膜",result:"薄膜向内卷起，局部露出较深的脉络膜。"}
};
export function available(s:State):Action[]{
 if(!s.incised)return ["incise"];
 if(!s.open)return ["open"];
 return (["lens","gel","lift"] as const).filter(a=>!s[a]&&(a!=="lift"||s.gel));
}
export function transition(s:State,tool:Instrument,a:Action):State{
 if(actions[a].tool!==tool||!available(s).includes(a))return s;
 return {...s,[a==="incise"?"incised":a]:true};
}
export function pickAction(s:State,tool:Instrument,id:Structure):Action|undefined{
 if(tool==="scalpel"&&!s.incised&&id==="sclera")return "incise";
 if(tool==="scissors"&&s.incised&&!s.open&&id==="sclera")return "open";
 if(tool!=="forceps"||!s.open)return;
 if(id==="lens"&&!s.lens)return "lens";
 if(id==="gel"&&!s.gel)return "gel";
 if(id==="retina"&&s.gel&&!s.lift)return "lift";
}
export function visibleParts(s:State):Structure[]{
 if(!s.open)return ["cornea","sclera","iris","nerve","muscle","fat"];
 const ids:Structure[]=["sclera","iris","ciliary","lens","gel","retina","choroid"];
 if(s.gel)ids.push("disc");
 return ids;
}
export function destination(s:State,id:Structure):Focus{
 if(!s.open)return "specimen";
 if((id==="lens"||id==="gel")&&s[id])return id;
 return ["cornea","iris","ciliary","lens"].includes(id)?"anterior":"posterior";
}
