import type {Part,SceneView} from "./catalog";

// Pigment is confined to the original annular iris surface. The opening and
// its silhouette always come from the mesh, even in a cross section.
export const irisSize=512;
let pigment:Uint8Array<ArrayBuffer>|undefined;
const clamp=(n:number)=>Math.max(0,Math.min(n,1));
function smooth(x:number){const a=clamp(x);return a*a*(3-2*a)}
export function irisPixels(){
 if(pigment)return pigment;
 const n=irisSize,bytes=new Uint8Array(n*n*4);
 let state=479529;
 const rand=()=>{state=(Math.imul(1664525,state)+1013904223)>>>0;return state/4294967296};
 const stripe=(m:number)=>{
   const wave=Float32Array.from({length:m},()=>rand()-.5);
   return (t:number)=>{
    const f=t*m,q=Math.floor(f),a=wave[q&(m-1)],b=wave[(q+1)&(m-1)];
    return a+(b-a)*smooth(f-q);
   };
 };
 const broad=stripe(32),middle=stripe(128),detail=stripe(512),fine=stripe(1024);
 const turn=1/(2*Math.PI);
 for(let i=0,k=0;i<n;i++)for(let j=0;j<n;j++,k+=4){
   const x=(j+.5)*2/n-1,y=(i+.5)*2/n-1,r=Math.sqrt(x*x+y*y);
   const t=Math.atan2(y,x)*turn;
   const drift=.011*broad(t*2)*Math.sin(15*r)+.002*middle(t)*r;
   const noisy=t+drift;
   const core=.417+.10*broad(t)+.051*middle(t)+.025*detail(t);
   const ridge=Math.exp(-((r-core)**2)*1250);
   const amber=smooth((core+.09-r)/.185);
   const ray=.9*middle(noisy)+.76*detail(noisy+.001*Math.cos(r*21))+.32*fine(noisy);
   const fleck=Math.max(0,ray-.4)*Math.sin(22*r+broad(t)*21);
   const folds=smooth((r-.60)*3)*Math.sin(179*r+5*broad(t)+1.8*middle(t));
   const outer=1-.80*smooth((r-.78+.082*broad(t))/.19);
   const shadow=.13+.87*smooth((r-.231)/.095);
   const light=clamp(.68+.24*broad(t)+.35*ray+.19*ridge+.07*folds+.37*fleck+.14*(rand()-.5))*outer*shadow;
   bytes[k]=Math.round(7+light*(85+108*amber+52*ridge));
   bytes[k+1]=Math.round(13+light*(161-25*amber+16*ridge));
   bytes[k+2]=Math.round(17+light*(161-90*amber));
   bytes[k+3]=255;
 }
 pigment=bytes;
 return bytes;
}
export function opticalRole(p:Part,view:SceneView){
 if(p.system!=="eye")return 0;
 if(p.id.startsWith("iris-"))return 1;
 if(p.id.startsWith("cornea-"))return 3;
 if(p.id.startsWith("sclera-"))return 4;
 // A dark lens through the pupil is a viewing effect only. Inspection of
 // the lens, a faded iris or any cutaway always exposes the diagram colour.
 const iris="iris-"+p.id.slice(-1);
 if(p.id.startsWith("lens-")&&!view.clip&&view.selected!==p.id&&view.ids.includes(iris)&&(view.opacity[iris]??1)>.95)return 2;
 return 0;
}
