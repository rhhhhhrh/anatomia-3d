import * as T from "three";
import type {Part,Vec3} from "./catalog";
import {splitCavitySection} from "./cavitySection";
import {components,heartCavities} from "./dissection";
import {packMesh,unpackMesh,buffers,type MeshPacket} from "./meshPacket";
import {splitSectionGeometry,splitShellGeometry} from "./sectionGeometry";
import {markVessels} from "./sectionVessels";
import {sectionTissue,type SectionTexture} from "./sectionTissue";

export type CutRequest={
 part:Part;normal:Vec3;constant:number;surfaces:Record<string,MeshPacket>;resolution:number;
};
export type LayerPacket={id:string;positive:MeshPacket;negative:MeshPacket};
export type SectionResult={
 layers:LayerPacket[];cap:MeshPacket;finish:Omit<SectionTexture,"uv">;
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
 const meshes=new Map(ids.map(id=>[id,unpackMesh(surfaces[id])]));
 const body=meshes.get(part.id)!;
 const volume=part.id==="heart"?
   splitCavitySection(body,plane,heartCavities.map(id=>meshes.get(id)!)):
   splitSectionGeometry(body,plane);
 if(!volume)return {issue:"boundary"};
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
 return {result:{layers,cap:packMesh(volume.cap),finish}};
}
export function sectionBuffers(result:SectionResult){
 return [...buffers(result.cap),result.finish.pixels.buffer,...result.layers.flatMap(p=>[...buffers(p.positive),...buffers(p.negative)])];
}
