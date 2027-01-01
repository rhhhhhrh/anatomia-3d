import * as T from "three";
import {incisionFrame} from "./cutEdge";
import type {Surface} from "./serialSection";
import type {WindowCell} from "./volumeWindow";
import type {CurvedPath} from "./curvedPath";

// Attribute on freshly generated interior faces only. An ordinary through
// section, a sampled block and an intersecting older wall keep their own
// finish. xyz give the signed distance along the cut and the depth in two
// units (half widths and total depth). w preserves the native width.
export function seatLight(surfaces:Surface[],cell:WindowCell){
 if(cell.length!==9)return;
 const f=incisionFrame(cell);
 if(!f)return;
 const p=new T.Vector3();
 for(const s of surfaces){
  const side=s.wallInward;
  if(!s.face||!side||!s.material.userData.nativeGrain)continue;
  const plane=cell.find(q=>side.dot(q.normal)<-.999999);
  if(!plane)continue;
  const g=s.geometry,a=g.attributes.position;
  if(!a?.count)continue;
  // A second, parallel incision can share the first one's normals.
  // The plane and the other half-spaces must match the actual packet.
  p.fromBufferAttribute(a,0);
  if(Math.abs(plane.distanceToPoint(p))>f.half*.19+f.eps||
     cell.some(q=>q.distanceToPoint(p)<-f.half*.21-f.eps))continue;
  const seat=new T.BufferAttribute(new Float32Array(a.count*4),4);
  for(let i=0;i<a.count;i++){
   p.fromBufferAttribute(a,i).sub(f.center);
   const h=f.depth-p.dot(f.up);
   seat.setXYZW(i,p.dot(f.along)/f.reach,h/f.half,h/f.depth,-1/f.half);
  }
  g.setAttribute("cutAperture",seat);
 }
}

// The caps are already clipped to one segment. Use that segment's two
// shared planes for arc length so a joint never casts a false tip shadow.
export function lightSweep(faces:Surface[],path:CurvedPath,index:number){
 const s=path.segments[index],p=new T.Vector3();
 for(const face of faces){
  if(!face.face||!face.material.userData.nativeGrain)continue;
  const g=face.geometry,a=g.attributes.position;
  const seat=new T.BufferAttribute(new Float32Array(a.count*4),4);
  for(let i=0;i<a.count;i++){
   p.fromBufferAttribute(a,i);
   const start=s.cell[0].distanceToPoint(p)/s.entryCos,end=s.cell[1].distanceToPoint(p)/s.exitCos;
   const fraction=T.MathUtils.clamp(start/Math.max(1e-12,start+end),0,1);
   const t=(s.start+s.length*fraction)/path.length*2-1;
   const h=-p.sub(s.a).dot(s.vertical);
   seat.setXYZW(i,t,h/path.half,h/path.depth,-1/path.half);
  }
  g.setAttribute("cutAperture",seat);
 }
}

// Approximate how much of the light above the specimen can reach each
// point through the local aperture. Vertex motion increases that aperture.
// Use the same wet film in the corners, with a broader, dimmer highlight
// in the recess. No screen-space gradients, scene captures or history.
const wall=(flank:boolean)=>/* glsl */`
 float slotZ=max(0.,slitSeat.y);
  float slotT=abs(slitSeat.x);
  float bankEntry=max(.085,min(1.-.33*slotT,1.75*(1.-slotT)))+slitSeat.w;
  float bankThroat=slotZ/(.23+bankEntry);
  float bankInner=clamp(1.-inversesqrt(1.+2.52*bankThroat*bankThroat),0.,1.);
  float bankLining=smoothstep(.006,.097,slotZ)*(1.-smoothstep(.14,.49,slotZ+.16*(fine.g-.5)));
  float seatGrain=.45*(body.g-.5)+.72*(fine.b-.5)+.3*(pore.r-.5);
  float bankWet=clamp(.67+.87*seatGrain,0.,1.);
  float bankSoftBed=smoothstep(.022,.13,slotZ)*(1.-smoothstep(.16,.74,slotZ));
  float bankBase=bankInner*(.87+.13*smoothstep(.54,.98,slitSeat.z));
  float bankLive=step(0.,slitSeat.w);
  vec3 bankFiberTint=mix(${flank?"vec3(.334,.242,.242),vec3(.63,.549,.477)":"vec3(.52,.32,.16),vec3(.71,.47,.27)"},bankWet);
  vec3 bankPigment=mix(diffuseColor.rgb,bankFiberTint,.39*bankLining*bankWet);
  bankPigment*=vec3(1.+.15*seatGrain*bankSoftBed)-vec3(.48,.61,.65)*bankBase;
  diffuseColor.rgb=mix(diffuseColor.rgb,bankPigment,bankLive);
  roughnessFactor=mix(roughnessFactor,clamp(roughnessFactor+.095*bankBase-.083*bankWet-.069*bankLining,.209,.81),bankLive);
  #include <lights_physical_fragment>
  #ifdef USE_CLEARCOAT
   material.clearcoat=clamp(material.clearcoat+bankLive*(.155*bankSoftBed*bankWet-.072*bankInner),0.,1.);
   material.clearcoatRoughness=clamp(material.clearcoatRoughness+bankLive*(.086*bankBase-.087*bankWet),.14,1.);
  #endif
`;

export function shadeRecess(m:T.MeshPhysicalMaterial,flank=false){
 const old=m.onBeforeCompile,key=m.customProgramCacheKey();
 m.customProgramCacheKey=()=>key+"-slit-aperture-2-"+Number(flank);
 m.onBeforeCompile=function(s,renderer){
  old.call(this,s,renderer);
  const varying="varying vec4 slitSeat;\n",project="#include <project_vertex>";
  s.vertexShader=varying+"attribute vec4 cutAperture;\n"+s.vertexShader.replace(project,`
   slitSeat=cutAperture.w<0.?vec4(cutAperture.xyz,length(position-labCoord)*(-cutAperture.w)):vec4(0.,0.,0.,-1.);
  `+project);
  const hook="#include <lights_physical_fragment>";
  s.fragmentShader=varying+s.fragmentShader.replace(hook,wall(flank));
 };
}
