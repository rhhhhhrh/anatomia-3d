import type {Vector3} from "three";

// A thin film piles up on one side of a compressed line. The second,
// shallower lip dies out first as the line runs off a curved finger.
// d is the signed distance in the unrolled local chart (a,b).
// Add the negative spatial derivative to a scratch normal. The caller
// removes its component along the *actual* surface normal before use.
export function filmLip(slope:Vector3,a:Vector3,b:Vector3,d:number,lean:number,width:number,weight:number){
 if(!weight||Math.abs(d)>5.5*width)return 0;
 const t=d/width;
 const valley=Math.exp(-t*t);
 const lip=.46*Math.exp(-.54*(t-1.16)*(t-1.16));
 const tail=.21*Math.exp(-.44*(t+1.56)*(t+1.56));
 const pull=weight*(1.08*(t-1.16)*lip+.88*(t+1.56)*tail-2*t*valley)/width;
 slope.addScaledVector(a,pull).addScaledVector(b,pull*lean);
 return weight*(lip+tail-valley);
}

// Off-axis gathers in the original left glove frame. The width, length,
// lean and taper vary independently. A short branch can die into a longer
// fold without cutting the full circumference of the wrist.
const paths=[
 // across, along, reach, lean, curvature, width, depth
 [  6, 16.6,22,-.14,-.003,1.75,.56],
 [-12, 10.8,24, .18,-.004,2.25,.81],
 [ 15,  8.5,12,-.32,-.008,1.36,.47],
 [ -8,  3.2,26,-.07, .006,1.72,.94],
 [-23,  1.6,11, .24, .007,1.18,.52],
 [ 14, -2.1,19, .21,-.005,2.49,.81],
 [ -9, -5.9,18, .19,-.006,1.49,.65],
 [ 10,-10.8,25,-.12, .006,1.81,.89],
 [-15,-15.6,15,-.23, .009,2.16,.68],
 [ 18,-17.3,13, .17,-.003,1.43,.44]
].map(([at,offset,reach,lean,curve,width,depth])=>({
 at,offset,lean,curve,depth,limit:3.5*reach,falloff:1/(reach*reach),scale:1/width
}));

// Parameterise the actual curved wrist surface by two affine coordinates.
// The output normal is the tangent-plane gradient of the same 3D relief
// that supplies the film height. No temporary mesh or per-frame work.
export function cuffRelief(x:number,y:number,z:number,n:Vector3){
 const u=x+6-.09*(y+54)+.14*(z+1);
 const v=y+54+.13*(x+6)+.19*(z+1);
 const skew=.23*Math.sin(.22*u+.076*v)+.19*Math.sin(.12*u-.18*v);
 let height=0,du=0,dv=0;
 for(let i=0;i<paths.length;i++){
  const path=paths[i],a=u-path.at;
  if(Math.abs(a)>path.limit)continue;
  const b=(v-path.offset+skew+a*(path.lean+path.curve*a))*path.scale;
  if(Math.abs(b)>8.8)continue;
  const envelope=path.depth*Math.exp(-a*a*path.falloff);
  const shoulder=.438*Math.exp(-.214*(b+.65)*(b+.65)),valley=Math.exp(-b*b);
  const h=envelope*(shoulder-valley);
  const slope=envelope*(2*b*valley-.428*(b+.65)*shoulder)*path.scale;
  height+=h;
  du+=slope*(path.lean+2*path.curve*a)-2*a*h*path.falloff;
  dv+=slope;
 }
 const p=Math.cos(.22*u+.076*v),q=Math.cos(.12*u-.18*v);
 du+=dv*(.0506*p+.0228*q);
 dv*=1+.01748*p-.0342*q;
 const gx=du+.13*dv,gy=dv-.09*du,gz=.14*du+.19*dv;
 const scale=1+gx*n.x+gy*n.y+gz*n.z;
 n.set(scale*n.x-gx,scale*n.y-gy,scale*n.z-gz).normalize();
 return height;
}
