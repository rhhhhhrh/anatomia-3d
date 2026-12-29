import type {Part} from "./catalog";

// Native horizontal sections of the left long bones in skeleton.glb,
// at y fractions .10, .15, ... .90. Each row is centroid X,Z and the
// three entries A,B,C of 100 * inverse(4 * area covariance) in XZ.
// Compute moments from the directed intersections of the shell triangles,
// not a point cloud (which would overweight heavily tessellated areas).
// Only the outer profile is measured. The medullary contents are illustrative.
const humerus=new Float64Array([
 213.0670, 63.4524,  0.1736,  0.2962,  1.5115,
 211.5584, 61.0355,  0.4083,  0.4942,  1.8373,
 208.6346, 60.6607,  0.5748,  0.4277,  1.7389,
 205.7328, 61.0881,  0.7783,  0.3947,  1.4693,
 203.3487, 62.3012,  0.9563,  0.3234,  1.2172,
 201.1497, 64.0782,  1.0790,  0.2346,  1.0845,
 199.3291, 66.0879,  1.1155,  0.0758,  0.9956,
 198.2282, 67.9822,  1.0509, -0.0939,  0.9752,
 196.9793, 69.4688,  0.9842, -0.1546,  0.9703,
 195.3235, 70.8471,  0.9087, -0.1002,  0.8575,
 192.9747, 72.2026,  0.8563, -0.0505,  0.7980,
 190.0525, 73.8445,  0.8384, -0.0319,  0.7836,
 186.6322, 75.0846,  0.7879, -0.0450,  0.7889,
 182.8133, 76.1501,  0.6873, -0.0406,  0.8289,
 178.6138, 76.4694,  0.5608, -0.0810,  0.8222,
 173.6284, 76.5421,  0.3856, -0.0739,  0.7109,
 164.6456, 76.0878,  0.1819, -0.0355,  0.3257
]);
const femur=new Float64Array([
  75.5260, 88.7577,  0.0803, -0.0152,  0.2913,
  79.6536, 92.7805,  0.1723, -0.0064,  0.3774,
  82.5319, 94.7191,  0.2469,  0.0155,  0.4127,
  85.1045, 95.8479,  0.3140,  0.0180,  0.4480,
  87.9079, 96.4664,  0.3716,  0.0177,  0.4727,
  90.8783, 96.6588,  0.4039,  0.0180,  0.4891,
  93.6935, 96.5152,  0.4338,  0.0159,  0.4832,
  96.5222, 95.9740,  0.4792,  0.0050,  0.4736,
  99.2324, 95.2759,  0.5404, -0.0062,  0.5021,
 102.0107, 94.1696,  0.5487, -0.0059,  0.5401,
 104.8122, 92.5452,  0.5372, -0.0005,  0.5542,
 107.9598, 90.1220,  0.5037,  0.0349,  0.5682,
 110.7536, 86.3445,  0.4650,  0.0473,  0.5771,
 113.4153, 81.6775,  0.4239,  0.0638,  0.5607,
 113.1617, 74.2065,  0.2564, -0.0653,  0.3684,
 118.2619, 72.1391,  0.1830,  0.0257,  0.3147,
 119.3469, 74.0829,  0.0951,  0.0412,  0.2892
]);

const smooth=(x:number)=>x<=0?0:x>=1?1:x*x*(3-2*x);

// Cubic interpolation keeps the centre and the changing cross-sectional
// eccentricity continuous between stations, including through the bow.
function cubic(row:Float64Array,i:number,u:number){
 const b=row[i],c=row[i+5];
 const a=i<5?2*b-c:row[i-5],d=i+10>=row.length?2*c-b:row[i+10];
 return b+.5*u*(c-a+u*(2*a-5*b+4*c-d+u*(3*(b-c)+d-a)));
}

// Small, deterministic hash table for coherent variations in native XYZ.
// The lobules and narrow septa have the same phase at every cutting angle.
const values=new Float32Array(4096);
for(let i=0,s=36971;i<values.length;i++){
 s=(Math.imul(1664525,s)+1013904223)|0;values[i]=s/2147483648;
}
function grain(x:number,y:number,z:number){
 const a=Math.floor(x),b=Math.floor(y),c=Math.floor(z);
 const i=a+173*b+967*c,dx=smooth(x-a),dy=smooth(y-b),dz=smooth(z-c);
 const l=values[i&4095]*(1-dx)+values[(i+1)&4095]*dx;
 const r=values[(i+173)&4095]*(1-dx)+values[(i+174)&4095]*dx;
 const s=values[(i+967)&4095]*(1-dx)+values[(i+968)&4095]*dx;
 const t=values[(i+1140)&4095]*(1-dx)+values[(i+1141)&4095]*dx;
 return (l+(r-l)*dy)*(1-dz)+(s+(t-s)*dy)*dz;
}

class Canal {
 shaft=0;marrow=0;cortex=0;lobule=0;
 r=0;g=0;b=0;h=0;
 private lip=0;
 private cloud=0;
 private fine=0;
 private streak=0;
 private row:Float64Array;
 private span:number;
 private origin:Part["center"];
 private invLength:number;
 constructor(part:Part,span:number){
   this.row=part.id==="humerus-l"?humerus:femur;
   this.span=span;
   this.origin=part.center;
   this.invLength=1/part.size[1];
 }
 // Inputs are sectionMaterial(part).orient(nativePoint - part.center).
 // Undo the bone rotation and scale. No cap UVs or view-dependent axes.
 sample(x:number,y:number,z:number){
   this.shaft=this.marrow=this.cortex=this.lobule=this.lip=this.cloud=this.fine=this.streak=0;
   const dy=this.span*(.6*x+.64*y-.48*z),t=.5+dy*this.invLength;
   if(!(t>.12&&t<.82))return this;
   const arm=this.row===humerus;
   const along=smooth((t-(arm?.14:.12))/.15)*smooth(((arm?.82:.812)-t)/.145);
   if(!along)return this;
   const station=(t-.10)*20,i=Math.floor(station),u=station-i,k=i*5,row=this.row;
   const dx=this.origin[0]+this.span*(.8*x-.48*y+.36*z)-cubic(row,k,u);
   const dz=this.origin[2]+this.span*(.6*y+.8*z)-cubic(row,k+1,u);
   const radius=.1*Math.sqrt(dx*dx*cubic(row,k+2,u)+2*dx*dz*cubic(row,k+3,u)+dz*dz*cubic(row,k+4,u));
   if(!(radius<1.32))return this;
   this.shaft=along*smooth((1.32-radius)/.18);
   // Use the native longitudinal position, including the dataset offset:
   // two different bones should not repeat the same internal pattern.
   const sy=this.origin[1]+dy;
   const cloud=this.cloud=grain(.18*dx+.093*dz,sy*.093,.21*dz-.12*dx);
   const fine=this.fine=grain(dx*1.83+.28*cloud,sy*.93,dz*1.77+.24*cloud);
   // A thick compact shaft flares and gradually gives way to the original
   // porous bone at either end. The annular transition also bends in depth.
   const width=(arm?.528:.454)+.071*(1-along)+.038*cloud+.013*fine;
   const inside=smooth(.5+(width-radius)*8);
   this.marrow=this.shaft*inside;
   this.cortex=this.shaft-this.marrow;
   this.lip=4*this.marrow*(1-inside);
   if(inside){
     const grainlet=grain(.77*dx+.32*dz+.44*cloud,.69*sy-.18*dx,.73*dz-.34*cloud);
     const edge=grainlet+.17*fine+.17*cloud;
     this.lobule=1-2/(1+12.1*edge*edge);
   }
   if(inside<1){
     const fleck=grain(1.62*dx+.53*dz+.24*cloud,.23*sy+.17*cloud,1.69*dz-.61*dx);
     this.streak=smooth((Math.abs(fleck)-.49)*3.65);
   }
   return this;
 }
 paint(r:number,g:number,b:number,h:number){
   const {shaft,marrow,cortex,lobule,lip,cloud,fine}=this;
   const rest=1-shaft;
   const fat=16*cloud+15*lobule+13*fine,wall=8*cloud+9*fine-19*this.streak;
   this.r=rest*r+marrow*(224+.77*fat)+cortex*(233+.75*wall)-lip*21;
   this.g=rest*g+marrow*(167+fat)+cortex*(213+wall)-lip*27;
   this.b=rest*b+marrow*(86+1.06*fat)+cortex*(177+1.11*wall)-lip*25;
   this.h=rest*h+marrow*(113+19*lobule+12*cloud+12*fine)+cortex*(156+1.14*wall)-lip*25;
 }
 // Signed MC density at the actual sample depth, positive into solid.
 // Recess the soft filling and the narrow endosteal junction relative to
 // compact bone. Both the lobules and the wall are sampled through depth.
 density(value:number,q:number,pitch=0){
   const {shaft,marrow,cortex,lobule,lip,cloud,fine}=this;
   // A longitudinal slice can span nearly the entire limb. Filter only
   // sub-cell relief, never move the canal with LOD or viewing direction.
   const mid=smooth((1.16-pitch)/.88),small=smooth((.46-pitch)/.34);
   const fat=3.7*(q-.33)+.23*cloud+.29*mid*lobule+.098*small*fine;
   const wall=3.1*(q-.055)+.065*cloud+small*(.069*fine-.085*this.streak);
   return value*(1-shaft)+marrow*fat+cortex*wall-.46*lip;
 }
}

/** One reusable mutable sampler per texture or volume pass. Read its
 * channels before the next sample. Other specimens keep their own fields. */
export function longBone(part:Part,span:number){
 const arm=part.id==="humerus-l";
 if((!arm&&part.id!=="femur-l")||part.source!=="bp3d"||part.file!=="skeleton"||
   !(span>0&&Number.isFinite(span)))return;
 // Reject a different asset or a re-centred copy with the same ID.
 const registration=arm?[190.42,1182.86,75.64,100.69,307.31,49.17]:[91.1,601.15,80.88,118.27,466.18,62.79];
 for(let i=0;i<3;i++){
   if(!(Math.abs(part.center[i]-registration[i])<.08&&Math.abs(part.size[i]-registration[3+i])<.08))return;
 }
 return new Canal(part,span);
}
