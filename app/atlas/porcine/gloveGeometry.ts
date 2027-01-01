import * as T from "three";
import {Envelope,type Joint} from "./Envelope";
import type {Grip} from "./heldScale";
import {cuffRelief,filmLip} from "./glovePleats";
import {glovePads} from "./glovePads";

const S=Math.sin,exp=Math.exp;
const onCuff=(y:number)=>y< -33&&y> -90;
const clamp=(x:number)=>Math.max(0,Math.min(1,x));
const ease=(x:number)=>{const t=clamp(x);return t*t*(3-2*t)};
const lobe=(d:number,w:number)=>exp(-(d*d)/(w*w));
// A crease has two raised edges and a narrow valley between them.
function ridge(d:number,w=1){
 return lobe(d,3.2*w)*.48-lobe(d,1.45*w);
}
type Digit={j:Joint[];folds:number[];band:number};
const across=new T.Vector3(1,0,0),along=new T.Vector3(0,1,0);

// The pulled face of the film is broad; the transverse seam turns into
// the pad and fades before it can make a complete ring. Lengths here are
// fractions of the individual fingertip radius, including on the thumb.
function padFilm(slope:T.Vector3,n:T.Vector3,t:T.Vector3,side:T.Vector3,back:T.Vector3,
 h:number,u:number,d:number,mask:number){
 const fold=(a:T.Vector3,w:number)=>{
  const c=n.dot(a);
  slope.addScaledVector(a,-w*c*(1-Math.abs(c)));
 };
 const end=ease((h+.04)*1.22),flat=ease((d+.06)*1.51);
 const face=ease((.5-d)*1.07);
 fold(side,mask*(.81+.52*face+.31*end));
 fold(t,mask*(.74+.27*flat+.21*face-.81*end));
 fold(back,mask*(.33+.63*end-.25*face));
 // Short return of the film near the pad shoulder. A slightly skewed
 // boundary on the opposite face follows the flattened distal plate.
 const a=mask*face*lobe(u+.25,.65);
 const b=mask*flat*lobe(u-.06,.67);
 let relief=filmLip(slope,t,side,h+.77-.21*u+.25*u*u,.5*u-.21,.19,.022*a);
 relief+=filmLip(slope,t,side,h+.95-.12*u-.56*u*u,-.12-1.12*u,.17,.021*b);
 relief+=filmLip(slope,t,side,h-.49+.13*u+.52*u*u,.13+1.04*u,.2,.014*b);
 return relief*9;
}

// Follow the inside of each bend with two offset, unequal arcs. Their
// outer ends taper towards the stretched side rather than crossing it.
function flexFilm(slope:T.Vector3,axis:T.Vector3,side:T.Vector3,d:number,u:number,
 lean:number,seed:number,pressure:number,facing:number){
 const flank=S(seed);
 const load=pressure*(.24+.76*ease((facing+.79)*.72));
 const centre=load*lobe(u-1.85*flank,9.4);
 const branch=load*lobe(u+4.9*flank,6.8);
 const reverse=load*lobe(u-5.4*flank,5.5);
 return filmLip(slope,axis,side,d,lean,1.28,.28*centre)
  +filmLip(slope,axis,side,d-3.18-.24*u*flank,lean-.24*flank,1.09,.255*branch)
  +filmLip(slope,axis,side,d+3.59+.19*u*flank,lean+.19*flank,1.16,.175*reverse);
}

// Treat coarse voxel occlusion separately from the fine film. A one-ring
// filter never visits a different finger across a narrow gap.
function shadeFilm(mesh:T.BufferGeometry,folds:number[],stride:number,offset:number){
 const c=mesh.attributes.color,idx=mesh.index!.array;
 const value=new Float32Array(c.count),sum=new Float32Array(c.count),degree=new Uint8Array(c.count);
 for(let i=0;i<c.count;i++)value[i]=c.getY(i)+.15*clamp(-folds[stride*i+offset]*1.2);
 for(let i=0;i<idx.length;i+=3){
  const a=idx[i],b=idx[i+1],d=idx[i+2];
  sum[a]+=value[b]+value[d];sum[b]+=value[a]+value[d];sum[d]+=value[b]+value[a];
  degree[a]+=2;degree[b]+=2;degree[d]+=2;
 }
 for(let i=0;i<c.count;i++)if(degree[i])value[i]+=.72*(sum[i]/degree[i]-value[i]);
 return value;
}
function buildPalm(compact:boolean,pose:Grip){
 const open=pose==="open";
 const palm=new Envelope([-74,-138,-64],[69,118,83],compact?2.25:1.22);
 palm.stroke([-10,-97,-30,29],[-4,-35,-18,30],6,[1.10,1,.81]);
 palm.oval([-2,-15,-16],[38.7,41,15.6],8);
 palm.oval([.5,15,-15],[41.2,30,14.3],7);
 palm.oval([22,-11,-11],[15.3,36.2,12.4],7.3);
 palm.oval([-20,-14,-9],[19.6,30.3,13.6],8);
 palm.oval([-1,24,-8],[37,13,9],4);
 // Spread fingers support a flat shell along the palm instead of lifting
 // it by a single fin or digit. The cupped thumb remains outside the
 // turning volume. These are glove-space rest poses, independent of size.
 const digits:Digit[]=[
  {j:open?[[-23,-32,-12,13.3],[-34,-19,-6,14.2],[-44,-12,-5.9,12.2],[-51,-6,-4.25,11.45],[-56.3,.7,-3.5,11.35],[-59.7,7,-2.3,10],[-61,14,.9,9.5]]:
   [[-23,-32,-12,13.3],[-34,-21,-6,14.4],[-43,-15,6,12.3],[-49,-11,19,11.6],[-52,-9,30,11.75],[-52,-7,40,10.2],[-48,-3,49,9.5]],folds:[2,4],band:13},
  {j:open?[[-27,15,-13,11],[-29,30,-7,10.7],[-33,45,-2,9.4],[-36,61,-1.5,9.9],[-37,76,2.5,8.55],[-37,84,5,8.3],[-36,96,12,7.8]]:
   [[-27,15,-13,11],[-29,30,-7,10.7],[-33,43,1,9.4],[-34,49,14,9.9],[-33,48,29,8.55],[-32,44,40,8.55],[-28,34,53,7.85]],folds:[1,3,5],band:11},
  {j:open?[[-8,16,-13,11.8],[-7,34,-8,11.5],[-7.4,53,-6,10.1],[-9,68,-3,10],[-10,82,0,9],[-11,88,2,8.85],[-11.7,100,10,7.9]]:
   [[-8,16,-13,11.8],[-7,34,-8,11.5],[-7,48,3,10.1],[-8,55,19,10.25],[-10,55,35,9.05],[-11,51,46,9],[-10,42,59,8]],folds:[1,3,5],band:11.3},
  {j:open?[[12,14,-14,10.5],[15,31,-7,10.2],[16,50,-5,9.15],[16,65,-4.5,9.2],[15,78,-1,8.3],[14,85,2.4,8],[12,95,12,7.3]]:
   [[12,14,-14,10.5],[15,31,-7,10.2],[17,45,1,9.25],[17,52,16,9.3],[16,53,30,8.45],[14,51,40,8.1],[12,44,53,7.4]],folds:[1,3,5],band:10.3},
  {j:open?[[29,10,-15,9.4],[34,23,-10,9.4],[37,38,-6,8.3],[40,51,-3.5,8.5],[40,62,.8,7.45],[39,68,4,7.35],[36,77,12,6.85]]:
   [[29,10,-15,9.4],[34,23,-10,9.5],[37,37,-1,8.35],[38,44,10,8.5],[37,45,22,7.5],[35,43,31,7.35],[30,36,42,6.95]],folds:[1,3,5],band:9.2}
 ];
 // The thumb opposes the curled index and middle fingers. Leave the
 // central pad free for a small specimen and a clear view from above.
 if(pose==="nest"){
  digits[0].j=[[-23,-32,-12,13.3],[-36,-20,-4,14],[-41,-12,7,12.4],[-39,-6,16,11.5],[-35,0,21,11],[-30,4,23.5,10],[-23.7,6,23.5,9.5]];
  digits[1].j=[[-27,15,-13,11],[-29,30,-7,10.7],[-30,43,3,9.4],[-29,48,18,9.8],[-28,42,31,8.6],[-26,33,36,8.4],[-22,24.5,34,7.9]];
  digits[2].j=[[-8,16,-13,11.8],[-7,34,-8,11.5],[-7,48,3,10.1],[-7,53,19,10],[-6,48.6,34,9.1],[-5,39,39,8.7],[-4,29,37,7.92]];
  // Relax the ulnar fingers away from the opening. Their roots and
  // the supporting pad stay fixed, even in the compact mesh.
  digits[3].j=[[12,14,-14,10.5],[15,31,-7,10.2],[16.8,45,1,9.2],[18,51.8,15,9.1],[19.4,50.4,29.4,8.1],[19.5,45.8,37.8,7.95],[17.6,36.3,39.7,7.12]];
  digits[4].j=[[29,10,-15,9.4],[34,23,-10,9.4],[37.5,37,-1,8.2],[40.5,45.5,8,8.3],[42.5,49.5,20,7.1],[42,47.5,28.2,7.1],[37.2,40.6,33.4,6.65]];
 }
 // The spread pose has its own articulated paths. Flattening the curled
 // surface instead would also flatten every fingertip and its nail bed.

 for(const [i,{j}] of digits.entries()){
  // Distal pads are wider than deep. Blend the last two segments
  // separately, so that the skin follows the bend without a ball joint.
  palm.chain(j.slice(0,5),2.7);
  const thumb=i===0;
  palm.stroke(j[4],j[5],2.04,thumb?[1,.97,.96]:[1,.975,.944]);
  palm.stroke(j[5],j[6],2.18,thumb?[1,.92,.89]:[.956,.932,.827]);
 }
 palm.oval([-31,3,-6],[11,17,8.1]);
 palm.oval([-18.5,30,-9],[7.4,13.3,6.8]);
 palm.oval([4,30,-10],[7.9,14.1,6.7]);
 palm.oval([22.8,25,-11.5],[7.7,13.4,6.7]);
 const surface=leftSurface(palm,digits);
 if(pose==="nest")surface.userData.axes=digits.map(d=>d.j);
 if(pose==="cup")surface.userData.cupAxes=digits.map(d=>d.j);
 return surface;
}

// Wrinkles follow the bent axes of individual fingers. The compressed
// side bunches, while the stretched side retains only a short oblique lip.
// Store the wrinkle field in rest coordinates for the fine shader pass.
function leftSurface(body:Envelope,digits:Digit[]){
 const bends=digits.flatMap(({j,band,folds},finger)=>folds.map(k=>{
  const [x,y,z]=j[k];
  const ray=(i:number)=>new T.Vector3(j[i][0]-x,j[i][1]-y,j[i][2]-z).normalize();
  const p=ray(k-1),q=ray(k+1);
  const axis=q.clone().sub(p).normalize();
  const inwards=p.add(q);
  const bend=Math.min(1,inwards.length());
  inwards.normalize();
  const side=new T.Vector3().crossVectors(inwards,axis).normalize();
  const seed=finger*2.73+k*1.47;
  return {x,y,z,axis,side,inwards,bend,seed,r:band,inv:1/band};
 }));
 // A taut glove follows the flat dorsal pad. Pressure fades into
 // the sides, with a soft lip under the film, not a separate nail.
 const tips=digits.map(({j},i)=>{
  const [x,y,z,r]=j[6];
  const t=new T.Vector3(x-j[5][0],y-j[5][1],z-j[5][2]).normalize();
  const d=new T.Vector3().crossVectors(t,i?new T.Vector3(1,0,0):new T.Vector3(0,1,0)).normalize();
  return {x,y,z,r,t,d,u:new T.Vector3().crossVectors(t,d),inv:1/r};
 });
 const strain:number[]=[];
 // Film follows the glove's bent local axes. Defer changes to the
 // lighting normals until after the physical support map is sampled.
 const band:number[]=[],tilt:number[]=[];
 const slope=new T.Vector3();
 const gradient=(d:number,width:number)=>{
  const s=d/width;
  return (2*s/width)*(lobe(s,1.45)/(1.45*1.45)-.48*lobe(s,3.2)/(3.2*3.2));
 };
 const flatten=(axis:T.Vector3,n:T.Vector3,w:number)=>{
  const c=n.dot(axis);
  slope.addScaledVector(axis,-w*c*(1-Math.abs(c)));
 };
 const mesh=body.mesh((x,y,z,n)=>{
  slope.set(0,0,0);
  let extra=0,tip=0,zone=0,runner=0,arc=0,relax=0,bridge=0;
  const w=y+53;
  const t=w+.17*x+1.7*S(.16*x+.3)+.22*z+.65*S(.32*x+w*.2);
  let v=(.68*S(t*1.03)+.27*S(t*1.63+.8)+.46*S(.48*t+.3*x))*lobe(w,23);
  const pad=n.z>0?clamp((y+45)/8)*clamp((37-y)/9)*clamp((14-z)/6)*n.z:0;
  if(pad){
   // Keep the native supporting surface in the centre of the palm.
   v+=pad*(ridge(y-.28*x-10+.004*x*x)*lobe(x,32)
    +1.25*ridge(y+.28*x-17+.008*x*x)*lobe(x-14,18)
    +ridge(x+.012*(y-10)*(y-10)+8)*lobe(y+5,18)
    +.77*ridge(y-2+.08*x)*lobe(x+8,22));
   const rim=clamp((x*x+y*y-442)/546);
   const arch=y+14+.023*(x+4)*(x+4)+.38*S(.53*x);
   v+=pad*rim*(.58*ridge(arch,.91)*lobe(x+20,12)
    +.36*ridge(arch-3-.11*x,.88)*lobe(x+19,11)
    +.68*ridge(x+.012*(y-6)*(y-6)-32+.44*S(y*.31))*lobe(y+2,21)
    +.48*ridge(y+27-.095*x-.009*x*x)*lobe(x-9,23));
   // Short oblique tension branches fade into the heel of the hand.
   const root=x+15+.015*(y+4)*(y+4)-.18*y+.55*S(.27*y);
   const flank=y+20-.20*x-.01*x*x+.58*S(.27*x);
   const a=.78*pad*lobe(y+8,16),b=.73*pad*lobe(x-11,16);
   extra=a*ridge(root,.92)+b*ridge(flank,.96)
    +pad*(.45*ridge(root-4-.14*y,.74)*lobe(y+11,13)
    +.38*ridge(flank+4.8-.114*x,.88)*lobe(x-6,15));
   // Tip the lighting normal along the two main branches, keeping
   // the softer secondary wrinkles in the filtered material layer.
   const dr=.37*a*gradient(root,.92),df=.37*b*gradient(flank,.96);
   slope.x-=dr+df*(-.20-.02*x+.157*Math.cos(.27*x));
   slope.y-=df+dr*(.03*(y+4)-.18+.149*Math.cos(.27*y));
   // Gather the slack on the thumb side and let the heel stay smoother.
   const fan=x+22+.43*(y+9)+.021*(y+9)*(y+9);
   const seam=pad*lobe(y+11,16);
   extra+=filmLip(slope,across,along,fan,.43+.042*(y+9),1.84,.235*seam)
    +filmLip(slope,across,along,fan-3.66-.21*y,.22+.042*(y+9),1.33,.18*seam*lobe(y+14,11));
  }
  let stress=0;
  for(const k of tips){
   const a=x-k.x,b=y-k.y,c=z-k.z;
   if(a*a+b*b+c*c>4*k.r*k.r)continue;
   const h=(a*k.t.x+b*k.t.y+c*k.t.z)*k.inv;
   if(h< -1.66)continue;
   const u=(a*k.u.x+b*k.u.y+c*k.u.z)*k.inv;
   const d=(a*k.d.x+b*k.d.y+c*k.d.z)*k.inv;
   // A nearby digit can enter the same bounding sphere. Fade out
   // before crossing onto the far side of its neighbouring pad.
   const owner=clamp((1.43-u*u-d*d)*2.4)*clamp((1.24-h)*3.4)*clamp((1.64+h)*2.4);
   if(!owner)continue;
   const f=clamp((d-.23)*2.18);
   const edge=Math.sqrt(1.21*(h+.146)*(h+.146)+2.21*u*u)-1;
   const taut=clamp((h+1.65)*.89);
   const flat=clamp((d-.41)*2.33)*lobe(h+.1,.91);
   v-=k.r*owner*(.094*flat+.043*taut*u*u);
   v+=owner*f*(.16*lobe(edge+.26,.31)-.24*lobe(edge,.243));
   // A snug fingertip has a flatter bearing face and a soft shoulder.
   // Resolve the local oval in the tip frame even for the opposed thumb.
   const mask=ease(owner)*ease((h+1.61)*1.23);
   tip=Math.max(tip,mask);
   extra+=padFilm(slope,n,k.t,k.u,k.d,h,u,d,mask);
   extra+=mask*(f*.27*ridge(edge,.19)-.09*lobe(h+.94-.15*u,.25)*lobe(u,.75));
   bridge=Math.max(bridge,.38*mask);
  }
  for(const k of bends){
   const a=x-k.x,b=y-k.y,c=z-k.z;
   const r=(a*a+b*b+c*c)*k.inv*k.inv;
   if(r>=3.36)continue;
   const f=k.inwards.x*n.x+k.inwards.y*n.y+k.inwards.z*n.z;
   const u=a*k.side.x+b*k.side.y+c*k.side.z;
   const h=a*k.axis.x+b*k.axis.y+c*k.axis.z;
   const m=clamp((3.36-r)*.57);
   const load=m*m*(3-2*m)*(.86+.23*k.bend)*(.97+.21*f);
   const d=h+.025*u*u+k.r*.11*f+.15*S(k.seed)*u+.37*S(.48*u+k.seed);
   const wing=.5+.5*S(.18*u+k.seed);
   const ridgeHeight=load*(.92*ridge(d,.96)
    +(.29+.53*wing)*ridge(d-3.04-.156*u,.77)
    +(.62-.39*wing)*ridge(d+3.92-.08*u,.84)
    +.21*wing*ridge(d-5.71-.22*u,.88));
   v+=ridgeHeight;
   const release=ease((.77-f)*.68);
   relax-=.81*ridgeHeight*(.18+.65*release);
   bridge=Math.max(bridge,load*(.27+.59*release));
   const lean=.05*u+.15*S(k.seed)+.1776*Math.cos(.48*u+k.seed);
   extra+=flexFilm(slope,k.axis,k.side,d,u,lean,k.seed,load,f);
   stress=Math.max(stress,load);
   const force=load*(.89-.46*release);
   if(force>zone){
    runner=zone;zone=force;
    arc=d+.075*u*S(k.seed)-.33*wing;
   }else runner=Math.max(runner,force);
   // Keep the transverse roll, ease the flat sides of each flexing pad.
   flatten(k.side,n,(1-tip)*.39*load);
   flatten(k.inwards,n,(1-tip)*.245*load);
  }
  const weight=clamp(zone)*ease((zone-runner)*2.45)*ease((10-Math.abs(arc))*.23);
  band.push(arc*weight,weight,tip,extra);

  const wrinkle=.81*v+.06*S(.31*x+.67*y+.48*z)*S(.83*x-.18*y+.12*z);
  // Keep every contact point exactly on the existing envelope. Reuse the
  // lighting scratch space for the unwrinkled cuff normal below the heel.
  if(onCuff(Math.fround(y+n.y*wrinkle)))tilt.push(n.x,n.y,n.z,0);
  else{
   slope.addScaledVector(n,bridge);
   tilt.push(slope.x,slope.y,slope.z,relax);
  }
  strain.push(wrinkle,stress);
  return wrinkle;
 });
 glovePads(mesh,digits,tips,false);
 // Both render paths read these baked half-tones. Palm contact shades
 // start from the same array on every motion; no cumulative darkening.
 const {color:c,normal,position}=mesh.attributes;
 const form=normal.clone(),basis=new T.Vector3(),cavity=shadeFilm(mesh,strain,2,0);
 for(let i=0;i<c.count;i++){
  const s=strain[2*i+1],k=4*i;
  let d=strain[2*i];
  const w=band[k+1],a=band[k]/Math.max(w,.002);
  const line=w*(ridge(a,.73)+.58*ridge(a-3.15,.76)+.46*ridge(a+3.68,.76));
  slope.fromArray(tilt,k);
  basis.fromBufferAttribute(normal,i);
  const y=position.getY(i);
  if(onCuff(y)){
   const mix=ease((-33-y)/10)*ease((90+y)/13);
   const height=cuffRelief(position.getX(i)-d*slope.x,y-d*slope.y,position.getZ(i)-d*slope.z,slope);
   d=strain[2*i]=d+(height-d)*mix;
   slope.addScaledVector(basis,-basis.dot(slope)).multiplyScalar(mix).clampLength(0,.317);
  }else{
   d=strain[2*i]=d+tilt[k+3];
   slope.addScaledVector(basis,-basis.dot(slope)).clampLength(0,.303);
  }
  // Reduce voxel-to-voxel AO variation on taut, exposed film while
  // retaining the broad darkening at joints and in the finger webs.
  const ao=cavity[i],taut=band[k+2];
  const light=ao+.54*taut*ease((ao-.74)*4.4)*(.953-ao);
  const gain=Math.max(.33,light-.15*clamp(-d*1.2))*(1+.17*Math.min(.28,d)+.022*s+.24*band[k+3]+.107*line);
  const pull=taut-.52*w;
  c.setXYZ(i,gain*(.98+.082*pull),gain*(1+.064*pull),gain*(1.01+.012*pull));
  if(slope.lengthSq()>0){
   slope.x+=normal.getX(i);slope.y+=normal.getY(i);slope.z+=normal.getZ(i);
   slope.normalize();form.setXYZ(i,slope.x,slope.y,slope.z);
  }
 }
 mesh.setAttribute("gloveForm",form);
 mesh.setAttribute("gloveRest",position.clone());
 // A single normalized byte carries the current film mask. Its contents
 // change with the grip, never the underlying rest or picking geometry.
 mesh.setAttribute("gloveContact",new T.Uint8BufferAttribute(c.count,1,true).setUsage(T.DynamicDrawUsage));
 mesh.setAttribute("gloveBand",new T.Float32BufferAttribute(band,4));
 mesh.setAttribute("gloveFold",new T.Float32BufferAttribute(strain,2));
 return mesh;
}

function grip(compact:boolean){
 const glove=new Envelope([-53,-159,-52],[92,61,87],compact?2.25:1.22);
 glove.stroke([37,-117,11,28.6],[31,-67,23,29.6],6,[1.13,1,.79]);
 glove.oval([28,-52,24],[38,39,19.8],6);
 glove.oval([32,-33,23],[38.2,28,16.7],5);
 glove.oval([5,-40,20.5],[18.6,31.7,15.4],5.5);
 glove.stroke([1,-48,20.1,15],[-6,-26,17.65,12.5],4.6);
 const digits:Digit[]=[
  {j:[[-1,-43,19.6,13.8],[-13.2,-27,15.25,13.8],[-19.6,-13,10.6,12.4],[-19.5,1,4.5,11.9],[-17.7,13,1.3,10.7],[-15.90,22.6,.5,10.25]],folds:[1,3],band:12.4},
  {j:[[9,-40,29,13],[10,-19,32,11.9],[8,0,32,10.65],[6,13.5,27.9,10.5],[5.2,21.8,21.3,9.5],[3.6,24.6,15.5,8.9],[1.95,24.2,10.8,8.55]],folds:[1,3,5],band:11.1},
  {j:[[32,-37,28,12.5],[33,-16,27,11.9],[33,5,19,10.1],[29,16,9,10.1],[21,20,-2.7,9.25],[13,20,-9.48,8.85],[5.1,17,-11.58,8.6]],folds:[1,3,5],band:10.9},
  {j:[[47,-40,21,11.5],[50,-21,17,10.85],[48,-3,9,9.7],[43,3,-4,9.55],[34,1,-14,8.7],[24,-3,-17,8.05],[15,-8,-15,7.6]],folds:[1,3,5],band:10.5},
  {j:[[57,-53,16,10],[62,-37,11,9.8],[63,-22,1.7,8.3],[60,-15,-10,8.6],[51,-16,-19,7.6],[42,-20,-21,7.4],[33,-26,-19.5,6.9]],folds:[1,3,5],band:10}
 ];
 for(const d of digits)glove.chain(d.j,2.6);
 return finish(glove,digits);
}

// Keep the grip's lighting correction on the CPU. The pinch already
// recomputes face normals for the moved pads. Reapply the same rest
// gradient in their new tangent plane, never to last frame's normal.
const gripBias=new WeakMap<T.BufferGeometry,Int8Array>();
function carryFilm(n:T.TypedArray,k:number,bias:Int8Array){
 const x=bias[k],y=bias[k+1],z=bias[k+2];
 if(!(x||y||z))return;
 const dot=400-x*n[k]-y*n[k+1]-z*n[k+2];
 const a=x+dot*n[k],b=y+dot*n[k+1],c=z+dot*n[k+2];
 const inv=1/Math.sqrt(a*a+b*b+c*c);
 n[k]=a*inv;n[k+1]=b*inv;n[k+2]=c*inv;
}

// Only the pads move. Sum the area-weighted faces touching those pads,
// without clearing or recomputing the wrist and sleeve on a jaw change.
function padNormals(mesh:T.BufferGeometry,pads:number[],stride=6,includeBorder=false){
 const {position,normal}=mesh.attributes;
 const bias=gripBias.get(mesh);
 const p=position.array,n=normal.array,index=mesh.index!.array;
 const moves=new Uint8Array(position.count);
 for(let i=0;i<pads.length;i+=stride)moves[pads[i]]=1;
 // At the ring boundary a fixed vertex can still share a moved face.
 // Mark this one-ring border without propagating through the whole hand.
 if(includeBorder)for(let i=0;i<index.length;i+=3){
  const a=index[i],b=index[i+1],c=index[i+2];
  if(moves[a]===1||moves[b]===1||moves[c]===1){
   moves[a]||=2;moves[b]||=2;moves[c]||=2;
  }
 }
 const vertices:number[]=[],faces:number[]=[];
 for(let i=0;i<moves.length;i++)if(moves[i])vertices.push(3*i);
 for(let i=0;i<index.length;i+=3){
  const a=index[i],b=index[i+1],c=index[i+2];
  const corners=(moves[a]?1:0)|(moves[b]?2:0)|(moves[c]?4:0);
  if(corners)faces.push((i<<3)|corners);
 }
 const local=Uint32Array.from(faces),points=Uint32Array.from(vertices);
 return ()=>{
  for(let i=0;i<points.length;i++){
   const k=points[i];
   n[k]=n[k+1]=n[k+2]=0;
  }
  for(let j=0;j<local.length;j++){
   const face=local[j],i=face>>>3;
   const a=3*index[i],b=3*index[i+1],c=3*index[i+2];
   const x=p[c]-p[b],y=p[c+1]-p[b+1],z=p[c+2]-p[b+2];
   const u=p[a]-p[b],v=p[a+1]-p[b+1],w=p[a+2]-p[b+2];
   const nx=y*w-z*v,ny=z*u-x*w,nz=x*v-y*u;
   if(face&1){n[a]+=nx;n[a+1]+=ny;n[a+2]+=nz}
   if(face&2){n[b]+=nx;n[b+1]+=ny;n[b+2]+=nz}
   if(face&4){n[c]+=nx;n[c+1]+=ny;n[c+2]+=nz}
  }
  for(let i=0;i<points.length;i++){
   const k=points[i];
   const len=Math.sqrt(n[k]**2+n[k+1]**2+n[k+2]**2)||1;
   n[k]/=len;n[k+1]/=len;n[k+2]/=len;
   if(bias)carryFilm(n,k,bias);
  }
  normal.needsUpdate=true;
 };
}

// A single rest mesh supports the flat handle and the wider paired arms.
// Displace only the three contact pads and their web. The angle comes from
// the actual arm transform, so parking the tool and closing it stay in sync.
export function pinchGrip(mesh:T.BufferGeometry){
 const p=mesh.attributes.position;
 const pads:number[]=[];
 const smooth=(t:number)=>{const k=clamp(t);return k*k*(3-2*k)};
 for(let i=0;i<p.count;i++){
  const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
  const near=smooth((y+34)/29);
  const thumb=smooth((-x-1)/5)*near*smooth((27-z)/14);
  const finger=smooth((x+3)/5)*smooth((y-5)/14)*smooth((26-x)/15);
  const index=finger*smooth((z+1)/4)*smooth((37-z)/17);
  const middle=smooth((y+8)/18)*smooth((2-z)/6)*smooth((26-x)/16)*smooth((x+6)/6);
  const web=smooth((5-y)/26)*smooth((y+97)/30)*smooth((28-Math.abs(x))/18)*smooth((22-z)/12);
  if(thumb+index+middle+web<.001)continue;
  const dx=-1.52*thumb+3.65*index+.72*middle;
  const dy=(thumb-index-middle*.85)*(3.255/.0335+y);
  const dz=1.16*index-2.55*middle+2.04*web;
  pads.push(i,x,z,dx,dy,dz);
 }
 const update=padNormals(mesh,pads);
 let last:number|undefined;
 return (angle?:number)=>{
  if(angle===last)return;
  last=angle;
  const swing=Math.sin(angle??0);
  for(let j=0;j<pads.length;j+=6){
   const k=pads[j];
   p.setX(k,pads[j+1]+(angle===undefined?0:pads[j+3]+swing*pads[j+4]));
   p.setZ(k,pads[j+2]+(angle===undefined?0:pads[j+5]));
  }
  p.needsUpdate=true;update();
 };
}

// Both rings pivot about the joint. This pose leaves the two shanks
// visible. The two distal pads follow the moving holes, not the blade.
export function ringGrip(compact:boolean){
 const body=new Envelope([-63,-159,-48],[94,85,91],compact?2.25:1.22);
 body.stroke([37,-116,11,29],[32,-67,28,31],6,[1.16,1,.8]);
 body.oval([28,-52,31],[41,40,20.4],6);
 body.oval([33,-30,30],[38,28,15.5],5);
 body.oval([4,-42,23],[20.6,35,16],7.25);
 const digits:Digit[]=[
  {j:[[-1,-48,24,14.4],[-16,-36,20,13.6],[-22.5,-23,19,12.2],[-23.3,-12,13.7,8.1],[-22.76,-5,4,6.26],[-21.9,1,-6,7.12],[-21,6,-12,7.1]],folds:[2,4],band:11.4},
  {j:[[10,-34,32,13.1],[12,-16,36,11.7],[14,1,35,10.3],[15,19,30,10],[16,36,23,9.4],[16,48,15.7,8.7],[14,56,9.1,8.1]],folds:[1,3,5],band:11.2},
  {j:[[30,-28,32,12.4],[32,-9,33,11.8],[36,6,27,10.5],[35,17,19,10],[32.6,25,11,9.1],[29.3,30,5,8.7],[25.8,32,-3.6,8.4]],folds:[1,3,5],band:10.6},
  {j:[[45,-33,26,11.8],[48,-15,24,10.9],[45,-3,18,9.9],[37,1,15,9.1],[25.25,1,10.8,7.8],[21.85,0,3,6.57],[21.9,-1,-8,6.72],[22,-5,-13,6.8]],folds:[1,3,5],band:10.4},
  {j:[[57,-45,22,10.9],[64,-28,18,9.7],[62,-16,8,8.9],[57,-10,-3,8.8],[51,-11,-11,7.9],[42,-15,-14,7.1],[33,-21,-15,6.9]],folds:[1,3,5],band:9.7}
 ];
 for(const d of digits)body.chain(d.j,2.6);
 const mesh=finish(body,digits,true);
 const p=mesh.attributes.position,pads:number[]=[];
 for(let i=0;i<p.count;i++){
  const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
  const w=clamp((26-z)/20)*clamp((24-Math.abs(y))/13)*clamp((49-Math.abs(x))/22);
  if(w>0)pads.push(i,x,w);
 }
 const update=padNormals(mesh,pads,3,true);
 let last=.7;
 function move(jaw:number){
  if(Math.abs(jaw-last)<.001)return;
  const ang=jaw*.115;
  const offset=(.441*Math.cos(ang)+3.696*Math.sin(ang))/.0335-22;
  for(let i=0;i<pads.length;i+=3){
   const x=pads[i+1],w=pads[i+2];
   p.setX(pads[i],x+Math.sign(x)*offset*w*w*(3-2*w));
  }
  p.needsUpdate=true;update();
  last=jaw;
 }
 return {mesh,move};
}

function finish(body:Envelope,digits:Digit[],rings=false){
 const tips=digits.map(({j},i)=>{
  const end=j.length-1,[x,y,z,r]=j[end];
  const prev=j[end-1],base=j[end-2];
  const t=new T.Vector3(x-prev[0],y-prev[1],z-prev[2]).normalize();
  const d=new T.Vector3(prev[0]-base[0],prev[1]-base[1],prev[2]-base[2]).normalize();
  d.addScaledVector(t,-d.dot(t));
  if(d.lengthSq()<.025)d.set(i?1:-1,0,0).addScaledVector(t,-t.x*(i?1:-1));
  d.normalize();
  return {x,y,z,r,t,d,u:new T.Vector3().crossVectors(t,d),inv:1/r};
 });
 const folds=digits.flatMap(({j,band,folds},finger)=>folds.map(k=>{
  const [x,y,z]=j[k];
  const dir=new T.Vector3(j[k+1][0]-j[k-1][0],j[k+1][1]-j[k-1][1],j[k+1][2]-j[k-1][2]).normalize();
  const ray=(i:number)=>new T.Vector3(j[i][0]-x,j[i][1]-y,j[i][2]-z).normalize();
  const inward=ray(k+1).add(ray(k-1));
  const flex=clamp(inward.length());
  inward.normalize();
  const side=new T.Vector3().crossVectors(dir,inward).normalize();
  const seed=finger*2.73+k*1.27;
  return {x,y,z,dir,b:band,inward,side,flex,seed,skew:.145*S(seed)};
 }));
 const film:number[]=[],form:number[]=[];
 const slope=new T.Vector3();
 const mesh=body.mesh((x,y,z,n)=>{
  slope.set(0,0,0);
  const w=y+84;
  const t=w+.17*x+1.7*S(.115*x+.3)+.22*z+.65*S(.173*x+w*.13);
  let v=(.58*S(.69*t+.51*S(.19*t))+.21*S(t*1.13+.8)+.34*S(.36*t+.17*x))*lobe(w,23);
  let relief=0,relax=0,bridge=0;
  if(n.z>0){
   const old=n.z*(.45*S(.41*x+.071*y)+.11*S(.78*x+.35*y))*lobe(y+48,29);
   v+=old;
   const h=y+24;
   const web=ease((z-9)/14)*n.z*lobe(h,21);
   const arch=x+4.1-.34*h+.012*h*h+.25*(z-28);
   relief+=filmLip(slope,across,along,arch,.024*h-.34,1.48,.45*web)
    +filmLip(slope,across,along,arch-4-.15*h,.024*h-.49,1.17,.32*web*lobe(h-4,14))
    +filmLip(slope,across,along,arch+3.6+.09*h+.004*h*h,.032*h-.25,1.53,.29*web*lobe(h+5,12));
   const back=ease((z-25)/14)*n.z*lobe(y+39,29);
   const l=y+46,curve=.0021*l*l;
   relief+=filmLip(slope,across,along,x-19+.2*l+curve,.2+.0042*l,2.52,.42*back)
    +filmLip(slope,across,along,x-29.7-.09*l+curve,-.09+.0042*l,2.15,.34*back*lobe(l-9,23))
    +filmLip(slope,across,along,x-38-.31*l+curve,-.31+.0042*l,1.78,.31*back*lobe(l+3,18));
   bridge=.48*back;
   relax-=.55*old*back;
  }
  let fold=0,load=0,next=0,stretch=0;
  for(const k of tips){
   const a=x-k.x,b=y-k.y,c=z-k.z;
   if(a*a+b*b+c*c>4*k.r*k.r)continue;
   const h=(a*k.t.x+b*k.t.y+c*k.t.z)*k.inv;
   const u=(a*k.u.x+b*k.u.y+c*k.u.z)*k.inv;
   const d=(a*k.d.x+b*k.d.y+c*k.d.z)*k.inv;
   const owner=ease((1.51-u*u-d*d)*2.5)*ease((1.35-h)*3.5)*ease((1.63+h)*1.55);
   if(!owner)continue;
   relief+=padFilm(slope,n,k.t,k.u,k.d,h,u,d,owner);
   bridge=Math.max(bridge,.52*owner);
   stretch=Math.max(stretch,.76*owner);
  }
  for(const k of folds){
   const a=x-k.x,b=y-k.y,c=z-k.z;
   const r=a*a+b*b+c*c;
   if(r>3.35*k.b*k.b)continue;
   const d=a*k.dir.x+b*k.dir.y+c*k.dir.z+.29*S(a*.5+.4*c)+.11*a;
   const rings=clamp(1.82-r/(2.06*k.b*k.b))*(.72*ridge(d,.82)+.46*ridge(d-3.2,.77)+.27*ridge(d+3.8,.76));
   v+=rings;
   const side=a*k.side.x+b*k.side.y+c*k.side.z;
   const facing=n.dot(k.inward);
   const weight=clamp((3.35-r/(k.b*k.b))*.61)*clamp((10-Math.abs(d))*.26);
   const release=ease((.8-facing)*.67);
   const pressure=weight*(.71+.29*k.flex)*(.93-.48*release);
   const arc=d+k.skew*side+.013*side*side+.64*facing;
   relief+=flexFilm(slope,k.dir,k.side,arc,side,k.skew+.026*side,k.seed,weight,facing);
   bridge=Math.max(bridge,weight*(.21+.52*release));
   relax-=rings*(.16+.49*release);
   stretch=Math.max(stretch,-facing*k.flex*weight);
   if(pressure>load){
    next=load;load=pressure;
    fold=arc;
   }else next=Math.max(next,pressure);
  }
  // Suppress competing projections at a finger seam. Premultiplication
  // prevents the distance field bleeding towards zero in inactive areas.
  const weight=load*clamp((load-next)*3.1);
  const h=.81*v+.06*S(.31*x+.67*y+.48*z)*S(.83*x-.18*y+.12*z);
  slope.addScaledVector(n,bridge);
  form.push(slope.x,slope.y,slope.z,relax+.68*relief);
  film.push(fold*weight,weight,h,stretch);
  return h;
 });
 if(!rings)glovePads(mesh,digits,tips,true);
 const {position:p,color,normal}=mesh.attributes;
 const basis=new T.Vector3(),bias=new Int8Array(3*p.count),cavity=shadeFilm(mesh,film,4,2);
 const rest=new Float32Array(2*p.count);
 for(let i=0;i<p.count;i++){
  // The pinch and ring transforms keep the axial coordinate unchanged.
  const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
  rest[i*2]=x;rest[i*2+1]=z;
  const w=film[4*i+1],d=film[4*i]/Math.max(w,.001);
  const crease=w*(ridge(d)+.63*ridge(d-3.24,.84)+.45*ridge(d+3.83,.88));
  const web=x+4.1-.34*(y+24)+.012*(y+24)*(y+24)+.25*(z-28);
  const fan=lobe(y+25,18)*clamp((z-8)/14)*(ridge(web,1.1)+.5*ridge(web-4-.15*(y+24)));
  const h=film[4*i+2]+=form[4*i+3],pull=film[4*i+3]-.46*w;
  const gain=Math.max(.33,cavity[i]-.15*clamp(-h*1.2))*(1+.14*crease+.1*fan+.137*Math.min(.42,h));
  color.setXYZ(i,gain*(.98+.079*pull),gain*(1+.058*pull),gain*(1.01+.014*pull));
  slope.fromArray(form,4*i);
  if(slope.lengthSq()>0){
   basis.fromBufferAttribute(normal,i);
   slope.addScaledVector(basis,-basis.dot(slope)).clampLength(0,.298);
   const k=i*3;
   bias[k]=Math.round(slope.x*400);bias[k+1]=Math.round(slope.y*400);bias[k+2]=Math.round(slope.z*400);
   carryFilm(normal.array,k,bias);
  }
 }
 gripBias.set(mesh,bias);
 mesh.setAttribute("gripFold",new T.Float32BufferAttribute(film,4));
 mesh.setAttribute("gripRest",new T.BufferAttribute(rest,2));
 return mesh;
}

export type HandSide="left"|"right";
export function gloveGeometry(side:HandSide,compact:boolean,pose:Grip="cup"){
 return side==="left"?buildPalm(compact,pose):grip(compact);
}
