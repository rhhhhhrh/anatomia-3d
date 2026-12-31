import * as T from "three";
import type {Part,Vec3} from "./catalog";
import {buildCavitySection,splitCavitySection} from "./cavitySection";
import {components,heartCavities,heartVessels,branchSource} from "./dissection";
import {packMesh,unpackMesh,buffers,type MeshPacket} from "./meshPacket";
import {buildSectionGeometry,closedSurface,splitSectionGeometry,splitShellGeometry,validShellCut} from "./sectionGeometry";
import {markVessels} from "./sectionVessels";
import {vesselMouths,mouthDepth,type VesselFocus} from "./vesselMouth";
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
export type FaceQuery=Pick<CutRequest,"normal"|"constant">&{index:number;linings?:true;guards?:Pick<CutRequest,"normal"|"constant">[]};
export type FaceBatch={batch:FaceQuery[];source:CutRequest};
export type FaceReply=CutResponse&{index:number};

// Every side of a local sample sees the very same specimen and branch
// grid. Build the field once in the worker, never transfer the originals.
export function prepareFaces(source:CutRequest){
 const id=source.part.id,tract=branchSource(id);
 // Keep one geometry per immutable packet for this batch only. Reusing
 // it lets the closed-surface weld and topology caches work across planes.
 const geometry=new Map<MeshPacket,T.BufferGeometry>();
 const read=(packet:MeshPacket)=>{
   let mesh=geometry.get(packet);
   if(!mesh){mesh=unpackMesh(packet);geometry.set(packet,mesh)}
   return mesh;
 };
 const volume=tract&&source.surfaces[tract]&&source.surfaces[id]?
  branchVolume(id,read(source.surfaces[id]),read(source.surfaces[tract])):undefined;
 return ({normal,constant,linings,guards}:FaceQuery):CutResponse=>
  tract&&!volume?{issue:"resource"}:cutSpecimen({...source,normal,constant},{
    volume,linings,read,guards:guards?.map(g=>new T.Plane(new T.Vector3().fromArray(g.normal),g.constant))
  });
}

export function cutSpecimen(request:CutRequest,faceOnly?:{volume?:BranchVolume;linings?:true;read?:typeof unpackMesh;guards?:T.Plane[]}):CutResponse{
 const {part,surfaces,normal,constant,resolution}=request;
 const n=new T.Vector3().fromArray(normal);
 if(!(n.lengthSq()>1e-12)||!Number.isFinite(n.lengthSq()+constant))return {issue:"boundary"};
 const plane=new T.Plane(n,constant).normalize();
 const ids=components(part.id);
 if(ids.some(id=>!surfaces[id]))return {issue:"resource"};
 const read=faceOnly?.read??unpackMesh;
 let meshes=new Map(ids.map(id=>[id,read(surfaces[id])]));
 const duct=branchSource(part.id);
 const branches=faceOnly?.volume??(duct?branchVolume(part.id,meshes.get(part.id)!,meshes.get(duct)!):undefined);
 if(duct){
   if(!branches)return {issue:"resource"};
   meshes.set(duct,branches.mesh);
 }
 const cross=branches&&meetsPlane(branches.mesh,plane);
 const split=(models:Map<string,T.BufferGeometry>)=>{
   const shell=models.get(part.id)!;
   const cardiac=part.id==="heart";
   const holes=cardiac?heartCavities.map(id=>models.get(id)!):branches&&cross?[branches.mesh]:[];
   if(!faceOnly){
     if(cardiac)return splitCavitySection(shell,plane,holes);
     return splitSectionGeometry(shell,plane,holes)??(holes.length?splitCavitySection(shell,plane,holes):undefined);
   }
   // Only the cap survives a local edit. Use the exact same contour
   // builders, including the second wall check in splitCavitySection.
   let cap=cardiac?undefined:buildSectionGeometry(shell,plane,holes);
   if(!cap&&holes.length){
     cap=buildCavitySection(shell,plane,holes);
     if(cap&&!buildSectionGeometry(shell,plane))return;
   }
   return cap&&{cap};
 };
 // Reject a broken source contour even when smoothing appears to close it.
 let volume=split(meshes);
 if(!volume)return {issue:"boundary"};
 let refined=false;
 if(request.display?.[part.id]){
   const visible=new Map(meshes);
   for(const [id,packet] of Object.entries(request.display))if(id!==duct)visible.set(id,read(packet));
   const detailed=split(visible);
   if(detailed){volume=detailed;meshes=visible;refined=true}
 }
 const layers:LayerPacket[]=[],vesselEdges:LayerPacket[]=[],mouths:VesselFocus[]=[];
 const cutVessels=new Map<string,{positive:T.BufferGeometry;negative:T.BufferGeometry}>();
 const exteriors:{id:string;positive:T.BufferGeometry;negative:T.BufferGeometry}[]=[];
 for(const id of ids){
   const mesh=meshes.get(id)!;
   if(faceOnly&&id===part.id)continue;
   const vessel=heartVessels.includes(id)&&closedSurface(mesh);
   if(faceOnly&&!vessel){
     if(!validShellCut(mesh,plane))return {issue:"boundary"};
     continue;
   }
   // A local window clips its exterior separately. Vessel mouths only
   // inspect faces touching their neighbourhood. Keep crossing triangles,
   // a margin for roundoff, and the complete exterior on ordinary cuts.
   const band=faceOnly?.guards&&mesh.attributes.position.array instanceof Float32Array?mouthDepth+1:Infinity;
   const piece=id===part.id&&"positive" in volume?volume:splitShellGeometry(mesh,plane,band);
   if(!piece)return {issue:"boundary"};
   if(vessel)cutVessels.set(id,piece);
   if(!faceOnly)exteriors.push({id,positive:piece.positive,negative:piece.negative});
 }
 if(cutVessels.size){
   const edges=vesselMouths(cutVessels,meshes.get(part.id)!,plane);
   for(const [id,walls] of edges.layers){
     vesselEdges.push({id,positive:packMesh(walls.positive),negative:packMesh(walls.negative)});
   }
   mouths.push(...edges.targets);
 }
 // Vessel lips update their adjacent exterior positions in place. Only
 // copy the transfer buffers after the two halves share the final rim.
 for(const {id,positive,negative} of exteriors){
   layers.push({id,positive:packMesh(positive),negative:packMesh(negative)});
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
 const relief=sectionRelief(volume.cap,part,tissue,plane,shells,resolution<=576,branches,faceOnly?.guards);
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
