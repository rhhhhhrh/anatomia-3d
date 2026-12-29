// A stationary jittered 3D cell field. Pale struts cluster at
// cell edges, while soft air spaces are bounded by interrupted cell walls.
// The values are deliberately non-metric. Neither pattern is scan data.
const jitter=new Float32Array(32*32*32*3);
let state=0x547ec9d3;
for(let i=0;i<jitter.length;i++){
 state=(Math.imul(1664525,state)+1013904223)|0;
 jitter[i]=.5+.432*state/2147483648;
}

// Track the three nearest cell centres. The same absolutely positioned
// field is sampled from every angle, with nonlinear shear applied by the
// caller. No trigonometric lattice or 2D image determines the connectivity.
export function openCell(x:number,y:number,z:number,bone:boolean,cloud:number,grit:number){
 const u=Math.floor(x),v=Math.floor(y),w=Math.floor(z);
 let first=4,second=4,third=4;
 for(let k=w-1;k<=w+1;k++){
   const layer=(k&31)*1024;
   for(let j=v-1;j<=v+1;j++){
     const row=layer+(j&31)*32;
     for(let i=u-1;i<=u+1;i++){
       const key=3*(row+(i&31));
       const dx=x-i-jitter[key],dy=y-j-jitter[key+1],dz=z-k-jitter[key+2];
       const d=dx*dx+dy*dy+dz*dz;
       if(d<first){third=second;second=first;first=d}
       else if(d<second){third=second;second=d}
       else if(d<third)third=d;
     }
   }
 }
 const radius=Math.sqrt(first),gap=Math.sqrt(second)-radius;
 if(!bone){
   // Thin, interconnected septa. Small windows open between neighbouring
   // cavities and the cells round over at their triple junctions.
   const membrane=.092-gap+.166*(radius-.4)+.037*cloud+.098*grit;
   const junction=.045-(Math.sqrt(third)-radius)*.22+.074*grit;
   return 5.75*Math.max(membrane,junction);
 }
 // A mix of slender beams near the meeting of three cells and anisotropic
 // plates which thin out across the interior. These two populations model
 // different scales without repeating a uniform foam pattern.
 const beam=.24-Math.sqrt(third)+radius-.19*gap+.046*cloud+.092*grit;
 const plate=.018+.16*cloud+.067*grit-gap;
 return Math.max(4.6*beam,5.3*plate);
}
