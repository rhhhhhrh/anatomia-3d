import {MeshoptSimplifier} from "meshoptimizer";
import {core} from "../../app/atlas/core.ts";
import {describe} from "./mesh.mjs";
/** A dedicated first-frame bundle retains stable part IDs. Detailed views
 * fetch the original named structures and promote the corresponding meshes. */
function simplify(g){
 const num=g.t.length/3;
 if(num<300)return g;
 const error=g.system==="artery"||g.system==="vein"?.55:g.system==="bone"?.42:.68;
 const minTriangles=g.system==="bone"?185:260;
 const target=Math.ceil(Math.max(minTriangles,num*.125))*3;
 const [t]=MeshoptSimplifier.simplify(new Uint32Array(g.t),g.p,3,target,error,["ErrorAbsolute"]);
 if(!t.length||t.length>=g.t.length)return g;
 const [remap,used]=MeshoptSimplifier.compactMesh(t);
 const p=new Float32Array(used*3),n=new Float32Array(used*3),ao=new Uint8Array(used);
 for(let i=0;i<remap.length;i++){
   const dest=remap[i];if(dest>=used)continue;
   for(let k=0;k<3;k++){p[dest*3+k]=g.p[i*3+k];n[dest*3+k]=g.n[i*3+k]}
   ao[dest]=g.ao?.[i]??255;
 }
 const result={...g,p,n,ao,t:used<65535?new Uint16Array(t):t};
 describe(result);return result;
}
export async function overviewMesh(parts){
 await MeshoptSimplifier.ready;
 return parts.filter(g=>g.species==="human"&&core(g)).map(simplify);
}
