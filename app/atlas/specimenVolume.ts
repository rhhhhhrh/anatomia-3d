import * as T from "three";
import {openCell} from "./porousMatter";
import {longBone} from "./longBone";
import {renalMaterial} from "./renalTissue";
import {airwayCollar,type BranchVolume} from "./branchVolume";
import {profile} from "./appearance";
import type {Part} from "./catalog";
import type {CutCells} from "./sectionCells";
import {sectionMaterial,tissueNoise as noise,bundleBoundary,type SectionTexture} from "./sectionTissue";

const sat=(x:number)=>x<0?0:x>1?1:x;
const ease=(x:number)=>{x=sat(x);return x*x*(3-2*x)};

// Keep only material connected to the solid backing, and only voids open
// to the exterior. Neither isolated dots nor fully enclosed sheets need to
// become triangles. Use face neighbours, not diagonal contacts.
function flood(field:Float32Array,stride:number,span:number,back:boolean){
 const known=new Uint8Array(field.length),queue=new Uint32Array(field.length);
 let tail=0;
 const first=back?field.length-span:0;
 for(let i=first;i<first+span;i++){known[i]=1;queue[tail++]=i}
 const add=(k:number)=>{
   if(!known[k]&&(field[k]>0)===back){known[k]=1;queue[tail++]=k}
 };
 for(let i=0;i<tail;i++){
   const k=queue[i],j=k%span,x=j%stride;
   if(x)add(k-1);
   if(x<stride-1)add(k+1);
   if(j>=stride)add(k-stride);
   if(j<span-stride)add(k+stride);
   if(k>=span)add(k-span);
   if(k<field.length-span)add(k+span);
 }
 for(let i=0;i<field.length;i++){
   if(!known[i]&&(field[i]>0)===back)field[i]=back?-.25:.25;
 }
}

// A nearly vertical chamber wall can jump from zero to ample clearance
// in one grid cell. Estimate the fraction of tissue on either side of
// the present sample. Taper relief into the contour without filtering
// a single silhouette point or increasing the space available for relief.
export function rimSupport({stride,span,clearance,pitch}:Pick<CutCells,"stride"|"span"|"clearance"|"pitch">){
 const rows=span/stride;
 const h=new Float32Array(span),weight=new Float32Array(span);
 const kernel=[1,4,7,9,7,4,1],scale=1/33;
 for(let y=0;y<rows;y++)for(let x=0;x<stride;x++){
   const j=x+y*stride;
   let sum=0;
   for(let k=Math.max(-3,-x);k<=Math.min(3,stride-1-x);k++){
     sum+=kernel[3+k]*sat(clearance[j+k]/(3*pitch));
   }
   h[j]=sum*scale;
 }
 for(let y=0;y<rows;y++)for(let x=0;x<stride;x++){
   const j=x+y*stride;
   if(!clearance[j])continue;
   let sum=0;
   for(let k=Math.max(-3,-y);k<=Math.min(3,rows-1-y);k++)sum+=kernel[3+k]*h[j+k*stride];
   weight[j]=ease(2*sum*scale-1);
 }
 return weight;
}

// The cut traverses a short three-dimensional band in material space.
// Values are sampled at different depths, not extruded from the pigment.
// The instance on B mirrors this synthetic layer for point comparisons.
// Dimensions and voids are illustrative, never inferred clinical data.
export function specimenVolume(cells:CutCells,part:Part,skin:SectionTexture,branches?:BranchVolume){
 const {stride,span,pitch,tile,origin,u,v,inward,clearance}=cells;
 const {width,height,pixels}=skin;
 const response=profile(part),frame=sectionMaterial(part);
 const bone=response.tissue==="bone",lung=response.tissue==="lung";
 const muscle=response.tissue==="muscle",heart=response.tissue==="heart";
 const kidney=part.id.startsWith("kidney");
 const canal=longBone(part,frame.span),kidneySample=renalMaterial(part,frame.span,branches,noise);
 const collar=airwayCollar(part.id,part.center,frame.span,branches);
 const steps=bone?9:lung||branches?7:muscle||heart?6:5;
 // Limit cut-face displacement by both feature scale and local geometry.
 const depth=Math.min(pitch*(bone?6.8:lung?4.7:3.65),
   frame.span*(bone?.048:lung?.033:muscle?.026:.022),bone?1.8:2.15);
 const dz=depth/(steps-.5);
 const field=new Float32Array(span*(steps+1)).fill(1);
 field.fill(-1,0,span);
 const base=frame.orient(origin.clone().sub(new T.Vector3().fromArray(part.center)));
 const a=frame.orient(u.clone()),b=frame.orient(v.clone());
 const c=frame.orient(inward.clone().multiplyScalar(dz));
 const {axis,across,depth:side,bendScale}=frame;
 const rate=Math.min(1,.29*frame.span/(pitch*(bone?36:lung?32:18)));
 const rim=heart||branches?rimSupport(cells):undefined;
 const cellSize=Math.max(pitch*(bone?5.7:5.15)/frame.span,bone?.030:.0255);
 const inv=1/cellSize;
 for(let j=0;j<span;j++){
   if(!clearance[j])continue;
   const r=j%stride,t=(j-r)/stride;
   const ox=base.x+a.x*r+b.x*t,oy=base.y+a.y*r+b.y*t,oz=base.z+a.z*r+b.z*t;
   const texel=4*(Math.min(width-1,Math.floor(r*tile))+width*Math.min(height-1,Math.floor(t*tile)));
   // A pigment cue only registers broad features to the outermost layer.
   const cue=(pixels[texel+3]-126)/40;
   const chalk=bone?ease((pixels[texel+1]-169)/42):0;
   const limit=clearance[j]*.34;
   for(let k=1;k<steps;k++){
     const zeta=k-.5,travel=dz*zeta;
     if(limit<=travel+dz*.5)break;
     const x=ox+c.x*zeta,y=oy+c.y*zeta,z=oz+c.z*zeta;
     const q=travel/depth;
     const large=noise(5.7*x+1.3,6.1*y,6.7*z-.2),mid=noise(14.1*x,13.3*y+.2,12.8*z+1.7);
     let value:number;
     if(bone||lung){
       // Warped in three dimensions, so the bridges still have sides,
       // backs and openings when seen at a grazing angle.
       const bead=noise(34*x*rate+2,39*y*rate,33*z*rate+.72);
       const direction=noise(x*12.2+2.1,y*11.7,z*13.4-1.8);
       const px=x*inv+.57*large+.18*bead+.32*mid;
       const py=y*inv*(bone?.83:1.07)+.65*direction-.36*mid+.12*large;
       const pz=z*inv*(bone?1.08:.98)+.45*large-.61*direction+.17*bead;
       const support=openCell(px,py,pz,bone,.76*large+.63*mid+.32*direction,bead);
       value=support+(bone?1.32*chalk+.16*cue:.19*cue)*(1-q)+2.26*ease((q-.56)*2.68);
       if(canal)value=canal.sample(x,y,z).density(value,q,pitch);
       if(collar){
         const ring=collar(x,y,z,mid);
         value+=(3.2*(q-.052)+.13*mid+.08*bead-value)*ring;
       }
     }else if(muscle||heart){
       let sx=x,sy=y,sz=z;
       if(heart){
         const axial=(x*axis.x+y*axis.y+z*axis.z)*bendScale,xx=x*x*bendScale;
         const bx=x+.24*axial*xx+.26*axial*z,by=y-.18*xx+.23*axial*z,bz=z+.04*xx+.29*axial*z;
         sx=bx*across.x+by*across.y+bz*across.z;
         sy=bx*axis.x+by*axis.y+bz*axis.z;
         sz=bx*side.x+by*side.y+bz*side.z;
       }
       sx+=.013*large+.006*mid;sz+=.011*mid-.008*large;
       const fq=(heart?24:16)*rate;
       const strand=noise(sx*fq*1.4,sy*(heart?5.2:2.6),sz*fq*1.4);
       const twist=noise(sx*fq*2.3+.24*mid,sy*6.2+.7,sz*fq*2.3+.21*strand);
       if(heart){
         // Interleave curved fibres instead of scoring polygon borders
         // into the myocardium. The orientation turns through the wall.
         const weave=noise((sx+.17*sy)*fq+.34*mid,sy*5.5+.41*strand,(sz-.22*sy)*fq*.89);
         const fold=noise(1.35*sx*fq+.21*weave+.13*sy,3.2*sy-.18*mid,1.41*sz*fq-.24*strand);
         value=2.38*(q-.173)+.34*strand+.14*twist+.26*weave+.25*fold+.12*large+.085*cue*(1-q);
       }else{
         const seam=bundleBoundary(sx*fq+.12*twist,sz*fq+.13*strand,4.2);
         value=2.64*(q-.063)+.51*strand+.23*twist+.18*large-.61*seam*(.79+.25*mid)+.15*cue*(1-q);
       }
     }else if(kidneySample){
       const broad=noise(x*4.6+1.4,y*4.6+.3,z*4.6-2.7);
       const patch=noise(x*11.7+.2,y*11.7-1.5,z*11.7+.6);
       const {core,lining,fat,fibre,fleck}=kidneySample(x,y,z,broad,patch,rate);
       const lobe=ease((Math.abs(fleck+.16*patch)-.09)*5);
       const cortex=1-core-fat-lining;
       value=3.2*(q-.16)+.17*broad+.13*patch+.13*cue*(1-q)+
         (.46*fleck+.21*mid)*cortex+(.64*fibre+.13*mid)*core+
         (.76*lobe-.59+.12*large)*fat+(.19+.13*mid)*lining;
     }else{
       const streak=kidney?1/(.22+Math.hypot(x,y,z)):1;
       const fleck=noise(x*22*streak+mid*.3,y*20*streak+.2,z*23*streak-.25*large);
       const pit=noise(41*x*rate,41*y*rate+3,43*z*rate);
       value=2.67*(q-.095)+.29*large+.46*fleck+.25*pit+.19*cue*(1-q);
     }
     // Smoothly recover the exact cut where two real surfaces approach.
     const edge=ease((limit-travel-.5*dz)/Math.max(1e-5,depth*.92));
     const signed=1+(rim?rim[j]:1)*edge*(Math.min(1,Math.max(-1,value))-1);
     field[j+k*span]=Math.abs(signed)<.008?(signed<0?-.008:.008):signed;
   }
 }
 flood(field,stride,span,true);
 flood(field,stride,span,false);
 return {field,steps,dz,depth};
}
