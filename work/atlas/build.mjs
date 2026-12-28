import fs from "node:fs";
import path from "node:path";
import {createHash} from "node:crypto";
import {glb,credit} from "./mesh.mjs";
import {poster,partPoster,posterGroups} from "./posters.mjs";
import {prepare,cache} from "./prepare.mjs";
import {thorax} from "./thorax.mjs";
import {animals,attribution} from "./animals.mjs";
import {fish,fishPosterGroups,fishCredit} from "./fish.mjs";
import {frog,frogPosterGroups,frogCredit} from "./frog.mjs";
import {rat,ratPosterGroups,ratCredit} from "./rat.mjs";
import {bird,birdPosterGroups,birdCredit} from "./bird.mjs";
import {locust,locustPosterGroups,locustCredit} from "./locust.mjs";
import {worm,wormPosterGroups,wormCredit} from "./worm.mjs";
import {overviewMesh} from "./overview.mjs";
const root="public/assets/atlas/study",models=root+"/models",images=root+"/images";
for(const dir of [root,models,images])fs.mkdirSync(dir,{recursive:true});
const human=await prepare();
const nih=animals();
const parts=[...human,...thorax(human),...nih,...fish(),...frog(),...bird(),...rat(nih.find(g=>g.id==="rat-skeleton")),...locust(),...worm()];
const seen=new Set();
// In the four-chamber plate, the right ventricle is anterior to both
// left chambers. These are exposed surface vertices of the BP3D meshes.
const chamberLandmarks={
 "atrium-l":[40.19,1263.47,142.26],
 "ventricle-l":[61.68,1202.96,158.39]
};
for(const g of parts){
 if(seen.has(g.id))throw Error("Duplicate "+g.id);
 seen.add(g.id);
 if(chamberLandmarks[g.id])g.point=chamberLandmarks[g.id];
}
const packages={};
const summary=await overviewMesh(parts);
const lite=glb(summary,credit+" and ANATOMIA educational illustrations");
packages.overview={size:lite.length,hash:createHash("sha256").update(lite).digest("hex").slice(0,16)};
fs.writeFileSync(path.join(models,"overview.glb"),lite);
console.log("Overview",summary.length,"parts",summary.reduce((s,g)=>s+g.t.length/3,0),"triangles",lite.length,"bytes");
for(const [file,items] of Object.entries(Object.groupBy(parts,g=>g.file))){
 const blob=glb(items,items[0].source==="bp3d"?credit:items[0].species==="locust"?locustCredit:items[0].species==="worm"?wormCredit:file==="rat-study"?ratCredit:file==="bird"?birdCredit:file==="frog-study"?frogCredit:file==="fish"?fishCredit:attribution[items[0].species]||"ANATOMIA original teaching illustration");
 const hash=createHash("sha256").update(blob).digest("hex").slice(0,16);
 packages[file]={size:blob.length,hash};
 const target=path.join(models,file+".glb");
 fs.writeFileSync(target,blob);
}
const metadata=parts.map(part=>{
 const g={...part,triangles:part.t.length/3};
 for(const key of ["files","n","t","p","ao","lo","hi","order"])delete g[key];
 return g;
});
const index={parts:metadata,packages};
fs.writeFileSync(root+"/index.json",JSON.stringify(index));
fs.writeFileSync(root+"/sources.json",JSON.stringify({attribution:{human:credit,...attribution,fish:fishCredit,"frog-study":frogCredit,bird:birdCredit,"rat-study":ratCredit,locust:locustCredit,worm:wormCredit},mapping:Object.fromEntries(parts.filter(g=>g.files).map(g=>[g.id,g.files]))},null,2));
console.log(parts.length+" structures, "+Object.keys(packages).length+" GLB packages");
for(const [key,include] of Object.entries({...posterGroups,...fishPosterGroups,...frogPosterGroups,...birdPosterGroups,...ratPosterGroups,...locustPosterGroups,...wormPosterGroups})){
 const items=parts.filter(include);
 if(!items.length)continue;
 const dir=key==="skull"||key==="bone"?[.55,.06,1]:key==="hand"?[.2,-.04,1]:key==="eye"?[0,0,1]:[.2,.10,1];
 fs.writeFileSync(images+"/"+key+".webp",await poster(items,key.endsWith("-overview")?512:256,items[0].species==="human"?dir:[0,0,1],key==="hand"?Math.PI-.22:key==="hand-left"?Math.PI+.22:0));
}
for(const g of parts.filter(g=>g.source==="nih"&&g.file!=="rat-study"))fs.writeFileSync(images+"/"+g.id+".webp",await poster([g],320,[0,.2,1]));
fs.mkdirSync(images+"/parts",{recursive:true});
for(const g of parts){
 const out=images+"/parts/"+g.id+".webp";
 if(process.argv.includes("--skip-existing")&&fs.existsSync(out))continue;
 fs.writeFileSync(out,await partPoster(g));
}
if(process.argv.includes("--inspect")){
 for(const [id,items] of Object.entries({
  core:parts.filter(g=>["bone","heart","lung","digest","vein","artery"].includes(g.system)&&g.species==="human"&&g.center[1]>785&&!g.tags.some(t=>["rib","cartilage","pulmonary","mouth"].includes(t))&&g.id!=="sternum"&&g.id!=="diaphragm"),
  heart:parts.filter(posterGroups.heart), hand:parts.filter(posterGroups.hand),lung:parts.filter(posterGroups.lung),
  overlay:parts.filter(g=>g.tags.includes("chest")&&["bone","heart","lung"].includes(g.system)),
 })){
  fs.writeFileSync(cache+"/"+id+".webp",await poster(items,760,[.12,.02,1],0,[21,31,44]));
 }
}
console.log("Atlas model export complete");
