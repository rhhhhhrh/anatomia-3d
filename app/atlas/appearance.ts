import type {Part} from "./catalog";

export type Look={realistic:boolean;exposure:number;azimuth:number;cinema?:true;aperture?:number;parallel?:true;clay?:true};
export const perspective=(look:Look)=>look.realistic&&!look.parallel;
export const standardAperture=.38;
export function mode(look:Look){return !look.realistic?"diagram":look.cinema?"cinema":"studio"}
export function setMode(look:Look,style:"diagram"|"studio"|"cinema"):Look{
 const {exposure,azimuth}=look;
 return {exposure,azimuth,realistic:style!=="diagram",...look.parallel?{parallel:true}:{},...look.clay&&style!=="diagram"?{clay:true}:{},...style==="cinema"?{cinema:true,aperture:look.aperture??standardAperture}:{}};
}
export const defaultLook:Look={realistic:true,exposure:1,azimuth:-.72};
export const lookKey="anatomia.atlas.light.v1";
export const minExposure=.65,maxExposure=1.5;
export function normaliseLook(input:unknown):Look{
 const src=input&&typeof input==="object"?input as Partial<Look>:{};
 const limit=(n:unknown,min:number,max:number,fallback:number)=>
   typeof n==="number"&&Number.isFinite(n)?Math.max(min,Math.min(max,n)):fallback;
 return {
  realistic:typeof src.realistic==="boolean"?src.realistic:true,
  azimuth:limit(src.azimuth,-Math.PI,Math.PI,defaultLook.azimuth),
  exposure:limit(src.exposure,minExposure,maxExposure,1),
  ...(src.parallel===true?{parallel:true}:{}),
  ...(src.realistic!==false&&src.clay===true?{clay:true}:{}),
  ...(src.realistic!==false&&src.cinema===true?{cinema:true,aperture:limit(src.aperture,0,1,standardAperture)}:{})
 };
}
export function writeLook(url:URL,look:Look,explicit=false){
 const q=url.searchParams;
 if(explicit||q.has("look")||look.cinema)q.set("look",mode(look));
 if(explicit||q.has("projection")||look.parallel)q.set("projection",look.parallel?"parallel":"perspective");
 if(explicit||q.has("surface")||look.clay)q.set("surface",look.clay?"clay":"tissue");
 return url;
}
export function startingLook(url:URL,stored:string|null):Look{
 let preset=defaultLook;
 try{if(stored)preset=normaliseLook(JSON.parse(stored))}catch{/* Invalid user settings are disposable. */}
 const style=url.searchParams.get("look");
 const result=style==="cinema"||style==="studio"||style==="diagram"?setMode(preset,style):{...preset};
 const projection=url.searchParams.get("projection");
 if(projection==="parallel")result.parallel=true;
 if(projection==="perspective")delete result.parallel;
 if(result.realistic&&url.searchParams.get("surface")==="clay")result.clay=true;
 if(url.searchParams.get("surface")==="tissue")delete result.clay;
 return result;
}

// Shared by the physical shader and the CPU rasterizer. Color is sRGB.
// span is the pattern period in native mesh units, not a clinical measurement.
export const surfaces={
 bone:[.57,47,.09],cartilage:[.42,33,.24],muscle:[.40,69,.42],heart:[.34,58,.49],
 vessel:[.32,34,.39],lung:[.45,66,.36],organ:[.33,59,.38],brain:[.46,55,.40],
 iris:[.19,14,.1],skin:[.41,66,.20],scale:[.27,64,.11],feather:[.52,65,.17],
 shell:[.39,43,.10],membrane:[.32,51,.24],worm:[.35,37,.36]
} as const;
export type Tissue=keyof typeof surfaces;
export const tissueTypes=Object.keys(surfaces) as Tissue[];
function tissueFor(p:Part):Tissue{
 const id=p.id,s=p.system;
 if(p.species==="rat")return "bone";
 if(p.species==="human"){
  if(s==="bone")return p.tags.includes("cartilage")||id==="discs"?"cartilage":"bone";
  if(s==="heart")return p.tags.includes("valve")?"cartilage":/^(heart|atrium-|ventricle-)/.test(id)?"heart":"vessel";
  if(s==="lung")return p.tags.includes("lobes")?"lung":id==="diaphragm"?"muscle":"cartilage";
  if(s==="artery"||s==="vein")return "vessel";
  if(s==="muscle")return /^(retinaculum|iliotibial)/.test(id)?"cartilage":"muscle";
  if(s==="neural")return "brain";
  if(s==="eye")return "iris";
  if(s==="digest"&&p.tags.includes("dental"))return "bone";
  return "organ";
 }
 if(/-(?:eyes?|ocelli)$/.test(id))return "iris";
 if(/-(?:atrium-[rl]|ventricle|heart)$/.test(id))return "heart";
 if(/-(?:lungs?|lung-[rl])$/.test(id))return "lung";
 if(/-(?:brain|nerves|cord|ganglia)$/.test(id))return "brain";
 if(/-(?:muscle|breast|circular|longitudinal)$/.test(id))return "muscle";
 if(/-(?:spine|ribs|ulna|radius|humerus)$/.test(id)||id==="bird-hand")return "bone";
 if(p.species==="bird"){
   if(/-(?:trachea|bronchi|syrinx)$/.test(id))return "cartilage";
   if(s==="bird-breath")return "membrane";
   if(/-(?:leg|shank|toes|claws|beak|cere)$/.test(id))return "shell";
   if(s==="bird-overview"||s==="bird-flight"||id==="bird-frame")return "feather";
 }
 if(p.species==="fish"){
   if(s==="fish-surface")return /-(?:mouth|barbels)$/.test(id)?"skin":"scale";
   if(s==="fish-motion"||id==="fish-bladder")return "membrane";
   if(s==="fish-breath")return "vessel";
 }
 if(p.species==="locust"){
   if(/-(?:forewing|hindwing|folded|airsacs)$/.test(id))return "membrane";
   if(s!=="locust-digest"&&s!=="locust-breath"||id==="locust-wall")return "shell";
 }
 if(p.species==="frog"){
   if(id==="frog-web"||id==="frog-bladder")return "membrane";
   if(s==="frog-surface"||s==="body")return "skin";
 }
 if(p.species==="worm"){
   if(s==="worm-overview"||id==="worm-wall"||id==="worm-epidermis")return "worm";
   if(/-(?:ventral|dorsal|arches|branches)/.test(id))return "vessel";
 }
 return "organ";
}
const pigments:Record<string,string>={
 heart:"#93392f","ventricle-l":"#b5433f","ventricle-r":"#94363f","atrium-r":"#a04049","atrium-l":"#bd4e43",
 "lung-l-upper":"#c77e76","lung-r-upper":"#cd847c","lung-r-middle":"#bf6c63","lung-l-lower":"#b96562","lung-r-lower":"#b96764",
 liver:"#823c37",stomach:"#c87e65",pancreas:"#d89c5d",gallbladder:"#8f9750",ileum:"#c98168",jejunum:"#cc8468",
 "coronary-r":"#c86248","coronary-l":"#cd6951","coronary-sinus":"#5b81a0","marginal-vein":"#54758d",
 "ascending-aorta":"#ad4941","aortic-arch":"#ae4940","pulmonary-trunk":"#465e77",
 "kidney-r":"#90453d","kidney-l":"#90453d",trachea:"#bad0c2",
 "frog-skin":"#9faf5e","frog-wall":"#babf75","frog-liver":"#823f32","frog-heart":"#b2463b",
 "bird-liver":"#844439","fish-liver":"#8e4c3e","bird-neck":"#236a62","locust-prothorax":"#85aa44"
};
export function profile(p:Part){
 const tissue=tissueFor(p),[roughness,span,scatter]=surfaces[tissue];
 const pigment=pigments[p.id]??(p.system==="artery"?"#c4493c":p.system==="vein"?"#476d8e":
   p.color==="#eedec5"?"#e0ccb0":p.color==="#cc6958"?"#ae4f3d":p.color);
 const scale=p.species==="human"||p.source==="nih"?1:p.species==="frog"?.62:1;
 return {tissue,kind:tissueTypes.indexOf(tissue),roughness,span:span*scale,scatter,pigment};
}
