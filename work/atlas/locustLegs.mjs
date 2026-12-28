// Static crouch: both sides reach one ground plane, with the right feet
// slightly offset for a readable side view. Joint names follow insect usage.
import {bell,interpolate,loft,oval,pair,profile,smooth,strand} from "./locustGeometry.mjs";
const {PI,cos,sin,hypot,abs}=Math;

// Tangent frame along a straight podomere. First radius is dorsoventral
// on the hind femur, second is transverse. The split lets the femur be
// deep in elevation, slender in dorsal view and a little bowed in profile.
function frame(a,b,sign){
  const [x,y,z]=b.map((v,i)=>v-a[i]),r=hypot(x,y),l=hypot(r,z);
  return (t,u=0,v=0)=>[a[0]+x*t-y/r*u-sign*x*z/r/l*v,
    a[1]+y*t+x/r*u-sign*y*z/r/l*v,a[2]+z*t+sign*r/l*v];
}

function foot(ankle,s,big,dir=-1){
  const [x,y,z]=ankle,k=big?1:.64;
  const vertex=(u,h,o)=>[x+dir*u*k,y+h,z+s*o*k];
  const knots=[ankle,vertex(14,-3,3),vertex(20,-3.25,4),vertex(30.3,-2.72,4.4)];
  const pads=[];
  for(let i=0;i<3;i++){
    pads.push(strand([knots[i],knots[i+1]],t=>k*(2.03+.41*sin(PI*t)-.38*i/2),10,10,
      t=>.89-.54*smooth((t-.64)/.26)-.19*bell(t-.11,.047)));
    const [px,,pz]=interpolate(knots[i],knots[i+1],.55);
    pads.push(oval([px,big?-80.85:-80.18,pz],[k*(i===1?2.75:4.72),1.44*k,2.36*k],0,.46,8));
  }
  const claws=pair(h=>strand([knots[3],vertex(32.1,-2.4,4.4+2.4*h),
    vertex(34.5,-3.5,4.4+3*h),vertex(35,-5.6,4.4+3.2*h)],t=>k*(1.09-.92*t),8,7,.31));
  return [...pads,...claws];
}

function walker(s,front){
  const near=s===1;
  const coxa=front?[-88,-.5,s*12]:[-51,-6,s*13];
  const hip=front?[-96,-12.8,s*21]:[-50,-18,s*21];
  const knee=front?(near?[-125,-31,33]:[-111,-43,-32]):
    (near?[-64,-45,35]:[-36,-45,-35]);
  const ankle=front?(near?[-111,-76.5,42]:[-146,-76.5,-42]):
    (near?[-42,-76.5,43]:[-18,-76.5,-44]);
  const F=frame(hip,knee,s),T=frame(knee,ankle,s);
  const parts=[
    strand([coxa,hip],t=>5.36+1.12*sin(PI*t)-1.4*t,12,14,t=>.89-.53*bell(t-.84,.068)),
    oval(hip,[4.4,4.3,4.5],0,.69,10),
    loft(26,14,(u,a)=>{
      const t=.5-.5*cos(PI*u),r=sin(PI*t)**.41*(5.32-2.26*t);
      const p=F(t,r*cos(a),r*.78*sin(a));
      return [...p,.99-.26*bell(cos(a)-.4,.2)-.41*bell(t-.84,.055)];
    }),
    oval(knee,[3.09,3.17,3.26],0,.52,12),
    strand([knee,T(.59,.84),ankle],t=>1.93-.36*sin(PI*t),20,10,t=>.93-.43*bell(t-.08,.049)-.43*bell(t-.92,.047)),
    ...foot(ankle,s,false),
  ];
  for(let n=0;n<4;n++){
    const u=.41+n*.16;
    parts.push(strand([T(u,1,1),T(u+.04,2.8,2)],t=>.62-.53*t,3,6,t=>.65-.48*t));
  }
  return parts;
}

const muscle=profile([[0,0,0],[.024,6,4.6],[.106,10.9,7.6],[.24,12.4,8.92],[.41,11.65,7.95],
  [.64,8.26,5.9],[.8,5.35,4.29],[.904,5.22,4.57],[.963,5.85,5.1],[1,0,0]]);
export function legs(add){
  const L=(key,name,en,color,shapes,anchor)=>add(key,name,en,"jump overview",color,shapes,anchor);
  L("forelegs","前足","Forelegs","#b9cd64",pair(s=>walker(s,true)),[-117,-26,32]);
  L("midlegs","中足","Middle legs","#ccca64",pair(s=>walker(s,false)),[-56,-33,33]);
  const coxa=[],trochanter=[],femur=[],spring=[],tibia=[],spines=[],tarsus=[];
  for(const s of [1,-1]){
    const near=s>0;
    const hip=[-22,-8,s*14.8],pivot=[-13.8,-18,s*22.5],base=[-5.7,-20.8,s*26.6];
    const knee=near?[79,68,42]:[95,50,-44];
    const ankle=near?[44,-76.5,55]:[76,-76.5,-59];
    coxa.push(strand([hip,[-19,-13,s*20],pivot],t=>7.48+.62*sin(PI*t)-1.4*t,14,14,
      t=>.93-.33*bell(t-.83,.042)));
    trochanter.push(strand([pivot,base],t=>5.5+.49*sin(PI*t),9,14,t=>.96-.42*bell(t-.16,.075)));

    const F=frame(base,knee,s),T=frame(knee,ankle,s);
    function femoralSurface(t,c,d,lift=0){
      const [h,w]=muscle(t);
      const rib=1+.059*bell(abs(c)-.83,.085)+.041*bell(c,.084);
      return F(t,2.1*sin(PI*t)+h*c*rib,w*d*rib+lift);
    }
    femur.push(loft(82,36,(u,a)=>{
      const t=.5-.5*cos(PI*u),c=cos(a);
      const cross=sin(PI*(8.5*t+.42*abs(c)))**12;
      const seam=bell(abs(c)-.69,.103);
      const k=.95-.41*seam-.32*bell(c,.066)-.37*cross*bell(t-.39,.37)
        -.63*bell(t-.918,.055)-.23*bell(t-.14,.042)*smooth((c-.03)/.3);
      return [...femoralSurface(t,c,sin(a)),k];
    }));
    for(const side of [-1,1]){
      // Raised central carina and opposing rows of slanted sculpture.
      femur.push(strand(t=>femoralSurface(.049+.791*t,0,side),t=>.74-.34*t,26,8,1));
      for(let i=0;i<8;i++)for(const h of [-1,1]){
        const t=.127+.081*i;
        femur.push(strand(u=>{
          const c=h*.79*u;
          return femoralSurface(t-.044*u,c,side*Math.sqrt(1-c*c),.08*side);
        },u=>.44-.14*u,7,6,.43+.27*(i%2)));
      }
      // The semilunar processes border the femur-tibia joint on each side.
      spring.push(strand(t=>{
        const a=-1.47+3.11*t;
        return F(.962-.039*cos(a),4.11*sin(a),side*4.67);
      },t=>.59+1.01*sin(PI*t),15,9,t=>.74+.22*sin(PI*t)));
    }
    femur.push(oval(knee,[4.24,4.54,4.44],.35,.36,14));
    tibia.push(strand(t=>T(t,.76*sin(PI*t)),t=>2.79+.63*bell(t,.08)-.41*bell(t-.59,.37)+.55*bell(t-1,.04),
      55,16,t=>.96-.63*bell(t-.068,.039)-.32*bell(t-.94,.022)-.12*bell(t-.53,.23)));
    for(const side of [1,-1])for(let i=0;i<10;i++){
      const t=.22+.077*i+.013*side;
      const d=5.4+1.5*t;
      spines.push(strand([T(t,2,side*1.54),T(t+.013,d*.82,side*2.74),
        T(t+.026,d,side*3.49)],u=>1.09-.98*u,7,7,u=>.87-.72*smooth((u-.36)/.35)));
    }
    spines.push(...pair(h=>strand([T(.967,1.64,h*1.1),T(.987,4.4,h*2.71),T(1.029,4.96,h*3.41)],
      u=>1.4-1.25*u,7,8,u=>.8-.61*u)));
    tarsus.push(...foot(ankle,s,true));
  }
  L("coxa","后足基节","Hind coxae","#95a747",coxa,[-19,-13,26]);
  L("trochanter","后足转节","Hind trochanters","#eab65c",trochanter,[-13,-18,30]);
  L("femur","后足股节","Hind femora","#c8d857",femur,[24,18,41]);
  L("spring","半月突","Semilunar processes","#ffcd66",spring,[73,64,46]);
  L("tibia","后足胫节","Hind tibiae","#ee8655",tibia,[61,-5,52]);
  L("spines","胫节刺与端距","Tibial spines and spurs","#efba68",spines,[58,-41,56]);
  L("tarsus","后足跗节与爪","Hind tarsi and claws","#d6ac59",tarsus,[23,-79,60]);
}
