import * as T from "three";
import type {Part,Vec3} from "./catalog";
import {splitCavitySection} from "./cavitySection";
import {components,heartCavities,heartVessels,branchSource} from "./dissection";
import {packMesh,unpackMesh,buffers,type MeshPacket} from "./meshPacket";
import {closedSurface,splitSectionGeometry,splitShellGeometry} from "./sectionGeometry";
import {markVessels} from "./sectionVessels";
import {vesselMouths,type VesselFocus} from "./vesselMouth";
import {sectionTissue,type SectionTexture} from "./sectionTissue";
import {sectionRelief} from "./sectionRelief";
import {branchVolume,type BranchVolume} from "./branchVolume";

export type CutRequest={
 part:Part;normal:Vec3;constant:number;surfaces:Record<string,MeshPacket>;resolution:number;
 display?:Record<string,MeshPacket>;
};
export type LayerPacket={id:string;positive:MeshPacket;negative:MeshPacket};
export type SectionResult={
 layers:LayerPacket[];cap:MeshPacket;finish:Omit<SectionTexture,"uv">;
 relief?:MeshPacket;refined:boolean;
 vesselEdges?:LayerPacket[];mouths?:VesselFocus[];
 linings?:{id:string;mesh:MeshPacket}[];
};
export type CutResponse={result?:SectionResult;issue?:"boundary"|"resource"};

// A plane between two segments of a duct can separate them without
// touching any triangle. In that case there is no hole in this particular cut.
function meetsPlane(mesh:T.BufferGeometry,plane:T.Plane){
 const p=mesh.attributes.position,faces=mesh.index!.array,q=new T.Vector3();
 const dist=new Float64Array(p.count);
 for(let i=0;i<p.count;i++)dist[i]=plane.distanceToPoint(q.fromBufferAttribute(p,i));
 for(let i=0;i<faces.length;i+=3){
   const a=dist[faces[i]],b=dist[faces[i+1]],c=dist[faces[i+2]];
   if(Math.min(a,b,c)<=0&&Math.max(a,b,c)>=0)return true;
 }
 return false;
}

/** All participating surfaces remain in their shared atlas frame. A true
 * hole is removed wherever the plane intersects an interior lining. */
export type FaceQuery=Pick<CutRequest,"normal"|"constant">&{index:number;linings?:true};
export type FaceBatch={batch:FaceQuery[];source:CutRequest};
export type FaceReply=CutResponse&{index:number};

// Every side of a local sample sees the very same specimen and branch
// grid. Build the field once in the worker, never transfer the originals.
export function prepareFaces(source:CutRequest){
 const id=source.part.id,tract=branchSource(id);
 const volume=tract&&source.surfaces[tract]&&source.surfaces[id]?
  branchVolume(id,unpackMesh(source.surfaces[id]),unpackMesh(source.surfaces[tract])):undefined;
 return ({normal,constant,linings}:FaceQuery):CutResponse=>
  tract&&!volume?{issue:"resource"}:cutSpecimen({...source,normal,constant},{volume,linings});
}

export function cutSpecimen(request:CutRequest,faceOnly?:{volume?:BranchVolume;linings?:true}):CutResponse{
 const {part,surfaces,normal,constant,resolution}=request;
 const n=new T.Vector3().fromArray(normal);
 if(!(n.lengthSq()>1e-12)||!Number.isFinite(n.lengthSq()+constant))return {issue:"boundary"};
 const plane=new T.Plane(n,constant).normalize();
 const ids=components(part.id);
 if(ids.some(id=>!surfaces[id]))return {issue:"resource"};
 let meshes=new Map(ids.map(id=>[id,unpackMesh(surfaces[id])]));
 const duct=branchSource(part.id);
 const branches=faceOnly?.volume??(duct?branchVolume(part.id,meshes.get(part.id)!,meshes.get(duct)!):undefined);
 if(duct){
   if(!branches)return {issue:"resource"};
   meshes.set(duct,branches.mesh);
 }
 const cross=branches&&meetsPlane(branches.mesh,plane);
 const split=(models:Map<string,T.BufferGeometry>)=>{
   const shell=models.get(part.id)!;
   if(part.id==="heart")return splitCavitySection(shell,plane,heartCavities.map(id=>models.get(id)!));
   if(branches&&cross)return splitSectionGeometry(shell,plane,[branches.mesh])??splitCavitySection(shell,plane,[branches.mesh]);
   return splitSectionGeometry(shell,plane);
 };
 // Reject a broken source contour even when smoothing appears to close it.
 let volume=split(meshes);
 if(!volume)return {issue:"boundary"};
 let refined=false;
 if(request.display?.[part.id]){
   const visible=new Map(meshes);
   for(const [id,packet] of Object.entries(request.display))if(id!==duct)visible.set(id,unpackMesh(packet));
   const detailed=split(visible);
   if(detailed){volume=detailed;meshes=visible;refined=true}
 }
 const layers:LayerPacket[]=[],vesselEdges:LayerPacket[]=[],mouths:VesselFocus[]=[];
 const cutVessels=new Map<string,{positive:T.BufferGeometry;negative:T.BufferGeometry}>();
 const pieces=ids.map(id=>id===part.id?volume:splitShellGeometry(meshes.get(id)!,plane));
 for(const [i,id] of ids.entries()){
   const piece=pieces[i];
   if(!piece)return {issue:"boundary"};
   if(heartVessels.includes(id)&&closedSurface(meshes.get(id)!))cutVessels.set(id,piece);
 }
 if(cutVessels.size){
   const edges=vesselMouths(cutVessels,meshes.get(part.id)!,plane);
   for(const [id,walls] of edges.layers){
     vesselEdges.push({id,positive:packMesh(walls.positive),negative:packMesh(walls.negative)});
   }
   mouths.push(...edges.targets);
 }
 if(!faceOnly)for(const [i,id] of ids.entries()){
   const piece=pieces[i]!;
   layers.push({id,positive:packMesh(piece.positive),negative:packMesh(piece.negative)});
 }
 const interfaceTint=part.id==="heart"?markVessels(meshes,plane):undefined;
 const tissue=sectionTissue(volume.cap,part,resolution,interfaceTint,branches);
 if(!tissue)return {issue:"boundary"};
 const {uv,...finish}=tissue;
 volume.cap.setAttribute("uv",new T.BufferAttribute(uv,2));
 const shells=[meshes.get(part.id)!];
 if(part.id==="heart")for(const id of heartCavities)shells.push(meshes.get(id)!);
 if(branches)shells.push(branches.mesh);
 // Preserve the exact planar intersection for coverage and topology checks.
 // Only the physical layer replaces its display, never the reference data.
 const relief=sectionRelief(volume.cap,part,tissue,plane,shells,resolution<=576,branches);
 mouths.sort((a,b)=>b.radius-a.radius);
 // Window operations trim the specimen themselves. Supply a copy of the
 // hidden interior just once, on the same grid used to punch the caps.
 // packMesh copies the buffers so transferring one reply cannot detach
 // the source used by the remaining planes on this worker.
 const linings=faceOnly?.linings?(duct?[duct]:part.id==="heart"?heartCavities:[])
   .map(id=>({id,mesh:packMesh(meshes.get(id)!)})):[];
 return {result:{...(linings.length?{linings}:{}),layers,cap:packMesh(volume.cap),finish,relief:relief?packMesh(relief):undefined,refined,
   ...(vesselEdges.length?{vesselEdges,mouths}:{})}};
}
export function sectionBuffers(result:SectionResult){
 const layers=[...result.layers,...(result.vesselEdges??[])];
 return [...(result.linings??[]).flatMap(row=>buffers(row.mesh)),...buffers(result.cap),...(result.relief?buffers(result.relief):[]),result.finish.pixels.buffer,
   ...(result.finish.regions?[result.finish.regions.codes.buffer]:[]),...layers.flatMap(p=>[...buffers(p.positive),...buffers(p.negative)])];
}
