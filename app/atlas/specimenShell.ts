import type {Part} from "./catalog";
import {heartCavities,heartValves,heartVessels} from "./dissection";
import {packMesh,unpackMesh,type MeshPacket} from "./meshPacket";
import {epicardialDrape} from "./epicardialDrape";
import {detailSurface} from "./surfaceDetail";
import {ventricularLining} from "./ventricularLining";

export type ShellRequest={
 prepare:true;compact:boolean;parts:Record<string,Part>;surfaces:Record<string,MeshPacket>;
};
export type ShellResponse={display:Record<string,MeshPacket>};

export function surfaceBudget(id:string,count:number,compact=false){
 if(id==="heart")return compact?42000:128000;
 if(heartVessels.includes(id)&&!compact)return Math.max(count,12000,Math.min(60000,count*4));
 // Unlike the rest of the organ these small shells become the entire
 // field of view when inspecting a chamber through an oblique cut.
 if(heartCavities.includes(id))return Math.max(compact?8500:34000,count);
 if(heartVessels.includes(id))return Math.max(5500,count,Math.min(27400,count*2));
 return Math.max(count,compact?19000:56000);
}

// Subdivide once per specimen. The guide and the next cut operate on
// the same display coordinates even after zooming or turning the camera.
export function prepareShells({surfaces,parts,compact}:ShellRequest):ShellResponse{
 const display:ShellResponse["display"]={};
 const meshes=Object.fromEntries(Object.entries(surfaces).map(([id,packet])=>[id,unpackMesh(packet)]));
 const branches=heartVessels.map(id=>meshes[id]).filter(Boolean);
 for(const [id,source] of Object.entries(meshes)){
   if(meshes.heart&&heartValves.includes(id))continue;
   const referenceFaces=(source.index?.count??source.attributes.position.count)/3;
   // Keep the original ID and input packet, but generate one continuous
   // cavity boundary around the registered solid papillary muscles.
   const lining=meshes.heart&&heartCavities.includes(id)?ventricularLining(id,source,compact,meshes):undefined;
   const refined=lining??detailSurface(source,parts[id],{referenceFaces,budget:surfaceBudget(id,referenceFaces,compact),
     vessels:id==="heart"?branches:undefined});
   if(refined&&id==="heart")epicardialDrape(refined,branches);
   if(refined)display[id]=packMesh(refined);
 }
 return {display};
}
