import {bilateralGroup,otherPlate,otherCanal} from "./bilateralCatalog";
import {nativeIndividuals as individual} from "./nativeClusterInventory";

// A coordinated model is one coordinate space. Separately illustrated
// wings and cross sections have their own scale and never share a pose
// with the torso. Membership is explicit for saved specimen validation.
const set=(id:string,title:string,scope:string,thumb:string,keys:string)=>{
 const species=id.endsWith("-hand")?"human":id.split("-")[0];
 const parts=keys.split(" ").map(k=>species==="human"?k:species+"-"+k);
 return {id,title,scope,thumb,parts,species};
};
export type Assembly=ReturnType<typeof set>;
export const assemblies:readonly Assembly[]=[
 set("fish","鲤鱼","鱼体与内脏","fish-overview",
  "body wall operculum lateral mouth barbels eye tail dorsal anal pectoral pelvic spine ribs muscle brain optic cord bladder kidney duct liver esophagus intestine gallbladder gills filaments rakers heart afferent efferent"),
 set("frog","青蛙","躯体、心肺与腹腔","frog-overview",
  "skin wall mouth eye tympanum nares forelimbs hands hindlimbs feet web lung-r atrium-r lung-l atrium-l ventricle outflow liver gallbladder esophagus stomach duodenum pancreas intestine spleen rectum cloaca kidneys ureters bladder fat"),
 set("bird","家鸽","体壁与内脏","bird-overview",
  "body frame neck bib beak cere eye tail wing leg shank toes claws trachea syrinx bronchi lungs cervical clavicular anterior posterior abdominal esophagus crop proventriculus gizzard duodenum pancreas intestine rectum cloaca liver spine heart kidneys breast"),
 set("bird-wing","家鸽展翼","飞羽与翼骨","bird-flight",
  "primaries secondaries coverts alula humerus ulna radius hand"),
 set("rat","大鼠骨骼","扫描骨骼分区","rat-overview",
  "skull jaw neck spine loin base ribs-r ribs-l sternum shoulder-r shoulder-l clavicle humerus-r humerus-l forearm-r forearm-l paw-r paw-l pelvis thigh-r thigh-l shank-r shank-l ankle-r ankle-l"),
 set("locust","蝗虫","体节与内部系统","locust-overview",
  "capsule eyes ocelli antennae labrum mandibles maxillae labium palps prothorax mesothorax metathorax abdomen tympanum forelegs midlegs coxa trochanter femur spring tibia spines tarsus spiracles folded wall tracheae tracheoles airsacs muscle foregut crop proventriculus midgut caeca hindgut rectum malpighian nerves dorsal"),
 set("locust-wing","蝗虫展翅","翅基与翅脉","locust-flight",
  "frontbase rearbase axis forewing hindwing veins"),
 set("worm","蚯蚓内构","体壁与消化管","worm-inside",
  "wall septa buccal pharynx esophagus crop gizzard intestine dorsal ventral arches branches brain collar cord ganglia"),
 set("worm-body","蚯蚓外形","体节与环带","worm-overview",
  "prostomium mouth first anterior clitellum trunk bristles tail anus"),
 set("worm-section","蚯蚓横断面","体壁各层与内部结构","worm-cross",
  "epidermis circular longitudinal setae coelom gut-wall typhlosole dorsal-section ventral-section cord-section"),
 set("right-hand","右手骨骼","腕骨、掌骨与指骨","hand",
  "scaphoid-r lunate-r triquetral-r pisiform-r trapezium-r trapezoid-r capitate-r hamate-r metacarpal-r1 finger-r1-proximal finger-r1-distal metacarpal-r2 finger-r2-proximal finger-r2-middle finger-r2-distal metacarpal-r3 finger-r3-proximal finger-r3-middle finger-r3-distal metacarpal-r4 finger-r4-proximal finger-r4-middle finger-r4-distal metacarpal-r5 finger-r5-proximal finger-r5-middle finger-r5-distal"),
 set("left-hand","左手骨骼","腕骨、掌骨与指骨","hand-left",
  "scaphoid-l lunate-l triquetral-l pisiform-l trapezium-l trapezoid-l capitate-l hamate-l metacarpal-l1 finger-l1-proximal finger-l1-distal metacarpal-l2 finger-l2-proximal finger-l2-middle finger-l2-distal metacarpal-l3 finger-l3-proximal finger-l3-middle finger-l3-distal metacarpal-l4 finger-l4-proximal finger-l4-middle finger-l4-distal metacarpal-l5 finger-l5-proximal finger-l5-middle finger-l5-distal")
];
// In the intact native model the mid-Y plane misses every connected
// component of these three parts. These camera-independent alternatives
// are checked against each assembly in atlasMountedCoverage.
export function alternativePlane(id:string){
 if(id==="locust-ocelli"||id==="worm-ganglia")return {axis:"z" as const,percent:50};
 if(id==="locust-spring")return {axis:"y" as const,percent:25};
}

// These are shortcuts for selecting existing model components together.
// They leave the remainder selected and never manufacture a cut surface.
const access:Record<string,[string,string]>={
 fish:["移开近侧体壁与鳃盖","wall operculum lateral"],
 frog:["移开腹壁","wall"],
 bird:["移开覆羽与收拢的翼","body neck bib wing"],
 "bird-wing":["分离飞羽与覆羽","primaries secondaries coverts alula"],
 rat:["移开右侧肋骨与肩胛骨","ribs-r shoulder-r"],
 locust:["移开外层与折叠翅","prothorax mesothorax metathorax abdomen tympanum folded"],
 "locust-wing":["单独取出翅脉","veins"],
 worm:["分离体壁与隔膜","wall septa"],
 "worm-body":["分离环带","clitellum"],
 "worm-section":["分离体壁各层","epidermis circular longitudinal setae"],
 "right-hand":["分离八块腕骨","scaphoid-r lunate-r triquetral-r pisiform-r trapezium-r trapezoid-r capitate-r hamate-r"],
 "left-hand":["分离八块腕骨","scaphoid-l lunate-l triquetral-l pisiform-l trapezium-l trapezoid-l capitate-l hamate-l"]
};
export function opening(group:Assembly,keys:string[]){
 const action=access[group.id];
 if(!action)return;
 const [title,selection]=action;
 const ids=selection.split(" ").map(x=>group.species==="human"?x:group.species+"-"+x);
 if(ids.length<keys.length&&ids.every(k=>keys.includes(k)))return {title,ids};
}
export function oppositeAccess(group:Assembly,keys:string[]){
 if(group.id!=="fish"||keys.length<=2)return;
 const ids=[otherPlate,otherCanal];
 if(ids.every(k=>keys.includes(k)))return {title:"移开远侧鳃盖与侧线",ids};
}
export const assemblyFor=(id?:string|null,version?:CarpRevision)=>bilateralGroup(assemblies.find(g=>g.id===id),version);
export const assemblyOf=(part:string)=>assemblies.find(g=>g.parts.includes(part));
export {individual};
// A stored part name is insufficient. Only this mounting supplies a
// fitted, closed muscle bundle and hollow intestinal wall with a verified section source.
export type CarpRevision=0|1|2|3|4;
export const currentCarp=4;
export type CarpPose=boolean|"arched";
export function canSection(id:string,revision:CarpRevision=0){
 return individual.has(id)||(revision===4&&(id===otherPlate||id==="fish-body"))||((revision===3||revision===4)&&(id==="fish-muscle"||id==="fish-intestine"));
}
export const detailed=new Set(["frog-spleen","fish-operculum","bird-radius","bird-pancreas","worm-gizzard","worm-gut-wall","worm-longitudinal","scaphoid-r"]);
