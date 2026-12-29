import * as T from "three";
import type {Part,Vec3} from "./catalog";
import {splitCavitySection} from "./cavitySection";
import {components,heartCavities} from "./dissection";
import {packMesh,unpackMesh,buffers,type MeshPacket} from "./meshPacket";
import {splitSectionGeometry,splitShellGeometry} from "./sectionGeometry";
import {markVessels} from "./sectionVessels";
import {sectionTissue,type SectionTexture} from "./sectionTissue";
import {sectionRelief} from "./sectionRelief";

export type CutRequest={
 part:Part;normal:Vec3;constant:number;surfaces:Record<string,MeshPacket>;resolution:number;
 display?:Record<string,MeshPacket>;
};
export type LayerPacket={id:string;positive:MeshPacket;negative:MeshPacket};
export type SectionResult={
 layers:LayerPacket[];cap:MeshPacket;finish:Omit<SectionTexture,"uv">;
 relief?:MeshPacket;refined:boolean;
};
export type CutResponse={result?:SectionResult;issue?:"boundary"|"resource"};

/** No ray samples or screen pixels enter the split. All participating meshes
 * remain in their shared atlas frame, including the two endocardial linings. */
export function cutSpecimen(request:CutRequest):CutResponse{
 const {part,surfaces,normal,constant,resolution}=request;
 const n=new T.Vector3().fromArray(normal);
 if(!(n.lengthSq()>1e-12)||!Number.isFinite(n.lengthSq()+constant))return {issue:"boundary"};
 const plane=new T.Plane(n,constant).normalize();
 const ids=components(part.id);
 if(ids.some(id=>!surfaces[id]))return {issue:"resource"};
 let meshes=new Map(ids.map(id=>[id,unpackMesh(surfaces[id])]));
 const split=(models:Map<string,T.BufferGeometry>)=>part.id==="heart"?
   splitCavitySection(models.get(part.id)!,plane,heartCavities.map(id=>models.get(id)!)):
   splitSectionGeometry(models.get(part.id)!,plane);
 // Reject a broken source contour even when smoothing appears to close it.
 let volume=split(meshes);
 if(!volume)return {issue:"boundary"};
 let refined=false;
 if(request.display?.[part.id]){
   const visible=new Map(meshes);
   for(const [id,packet] of Object.entries(request.display))visible.set(id,unpackMesh(packet));
   const detailed=split(visible);
   if(detailed){volume=detailed;meshes=visible;refined=true}
 }
 const layers:LayerPacket[]=[];
 for(const id of ids){
   const piece=id===part.id?volume:splitShellGeometry(meshes.get(id)!,plane);
   if(!piece)return {issue:"boundary"};
   layers.push({id,positive:packMesh(piece.positive),negative:packMesh(piece.negative)});
 }
 const interfaceTint=part.id==="heart"?markVessels(meshes,plane):undefined;
 const tissue=sectionTissue(volume.cap,part,resolution,interfaceTint);
 if(!tissue)return {issue:"boundary"};
 const {uv,...finish}=tissue;
 volume.cap.setAttribute("uv",new T.BufferAttribute(uv,2));
 const shells=[meshes.get(part.id)!];
 if(part.id==="heart")for(const id of heartCavities)shells.push(meshes.get(id)!);
 // Preserve the exact planar intersection for coverage and topology checks.
 // Only the physical layer replaces its display, never the reference data.
 const relief=sectionRelief(volume.cap,part,tissue,plane,shells,resolution<=576);
 return {result:{layers,cap:packMesh(volume.cap),finish,relief:relief?packMesh(relief):undefined,refined}};
}
export function sectionBuffers(result:SectionResult){
 return [...buffers(result.cap),...(result.relief?buffers(result.relief):[]),result.finish.pixels.buffer,...result.layers.flatMap(p=>[...buffers(p.positive),...buffers(p.negative)])];
}
