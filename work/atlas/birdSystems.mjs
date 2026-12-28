// A schematic positional atlas. +Z is the near (left) side. The sacs
// form their own view, leaving the digestive organs visible in the cutaway.
import {bell,loft,oval,profile,smooth,strand} from "./birdGeometry.mjs";
const {PI,cos,sin}=Math;
const pair=fn=>[-1,1].flatMap(fn);
function shape(center,radii,angle,warp,rows=24,sides=28){
  return loft(rows,sides,(t,a)=>{
    const dx=-cos(PI*t),dy=sin(PI*t)*cos(a),dz=sin(PI*t)*sin(a);
    const [u,v,w,tone=1]=warp(dx,dy,dz,t,a);
    const x=u*radii[0],y=v*radii[1];
    return [center[0]+x*cos(angle)-y*sin(angle),center[1]+y*cos(angle)+x*sin(angle),
      center[2]+w*radii[2],tone];
  });
}
function airway(add){
  const trachea=[strand([[-67,79,-2],[-64,68,-3],[-62,53,-4],[-60,39,-4],
    [-51,28,-2],[-39,24,0]],t=>2.33+.12*cos(70*PI*t),143,13,t=>.94+.063*cos(70*PI*t))];
  const syrinx=[oval([-37,23.5,0],[4.52,3.54,4.51],-.25,(t)=>.93+.065*cos(t*PI*14),17)];
  const bronchi=pair(s=>[
    strand([[-36,23,1.2*s],[-31,22,6.4*s],[-25,21,10*s],[-18,20,11*s],[-8,18,11*s]],
      t=>2.25-.93*t,34,12,t=>.89+.1*cos(29*PI*t))
  ]);
  const lungs=pair(s=>[
    shape([-8.6,20.8,s*11.2],[22.8,11.45,8.73],-.425,(x,y,z)=>{
      const ribs=.5+.5*cos((x*5.3+.24*y)*PI);
      const groove=(.1+.82*smooth(y+.16))*(ribs**4);
      return [x,y*(.91+.16*x)-.124*groove,z*(1-.09*groove),.96-.16*groove];
    },58,40)
  ]);
  add("trachea","气管","Trachea","breath inside","#addcdb",trachea,[-62,55,0]);
  add("syrinx","鸣管","Syrinx","breath inside","#edc36d",syrinx,[-37,24,4]);
  add("bronchi","主支气管","Primary bronchi","breath inside","#78c3c9",bronchi,[-30,22,8]);
  add("lungs","肺","Lungs","breath inside","#e37574",lungs,[-7,21,20]);

  // Each paired group has one member on either side, while the clavicular
  // group is a single central sac with lateral extensions. The thin necks
  // indicate attachment regions, not a reconstruction of individual ostia.
  const cervical=pair(s=>[
    shape([-31.7,34.3,9.1*s],[11.55,5.03,5.61],-.69,(x,y,z)=>
      [x,y*(1+.21*x)-.14*x*x,z*(1+.23*x),.93+.055*x]),
    strand([[-38,39,9*s],[-42,44,8*s],[-45,54,6*s],[-51,62,5*s]],t=>2.16-1.35*t,23,10),
    strand([[-27,31,10*s],[-24,29,10*s],[-21,27,11*s]],1.95,10,10),
  ]);
  const clavicular=[
    shape([-40.3,13.25,0],[8.9,7.36,12.7],.48,(x,y,z)=>[x+.27*z*z,y*(1-.12*x),z]),
    ...pair(s=>[
      shape([-36.1,15.9,11*s],[7.52,5.22,6.3],.19,(x,y,z)=>[x,y+.22*x*x,z,.9]),
      strand([[-38,15,13*s],[-36,16,18*s],[-33,19,21*s],[-30,19,22*s]],t=>3-1.69*t,17,10),
      strand([[-31,17,12*s],[-28,17,13*s],[-22,19.7,13*s]],1.7,12,10),
    ])
  ];
  const cranial=pair(s=>[
    shape([-18,4.35,14.1*s],[12.65,11.2,7.2],-.54,(x,y,z)=>
      [x+.085*(1-x*x)*y,y*(1+.18*x)-.08*x*x,z*(1-.11*y),.91+.06*x]),
    strand([[-15,10,13*s],[-14,15,13*s],[-15,21,13*s]],1.64,15,10)
  ]);
  const caudal=pair(s=>[
    shape([3.1,-4.65,14*s],[11.85,13.23,8.6],-.42,(x,y,z)=>
      [x+.16*y*(1-x*x),y*(1-.21*x)+.16*x*x,z*(1-.14*y),.94-.06*x]),
    strand([[2,3,12*s],[1,9,12*s],[-1,15,12*s]],2.1,12,10)
  ]);
  const abdominal=pair(s=>[
    shape([31.45,-6.08,12.5*s],[22.2,14.25,10.6],.16,(x,y,z)=>
      [x-.06*y,y*(1-.25*x)+.14*x*x,z*(1-.11*y),.94-.06*x]),
    strand([[6,15,10*s],[11,12,10*s],[15,8,10*s],[20,3,10*s]],t=>1.76+1.3*t,17,10)
  ]);
  add("cervical","颈气囊","Cervical air sacs","breath","#9fdbc3",cervical,[-33,36,12]);
  add("clavicular","锁骨间气囊","Interclavicular air sac","breath","#51b4a5",clavicular,[-40,12,14]);
  add("anterior","前胸气囊","Cranial thoracic air sacs","breath","#7cd5bc",cranial,[-18,4,21]);
  add("posterior","后胸气囊","Caudal thoracic air sacs","breath","#639fd6",caudal,[4,-5,22]);
  add("abdominal","腹气囊","Abdominal air sacs","breath","#93c8ed",abdominal,[34,-6,22]);
}

function digestion(add){
  const esophagus=[
    strand([[-87,81,0],[-74,82,0],[-61,76,1],[-56,65,1],[-54,53,3],
      [-53,41,4],[-56,30,4],[-55,22,3]],t=>2.39+.53*t,57,14,t=>.94+.04*cos(15*PI*t)),
    strand([[-54,22,2],[-47,27,-2],[-39,30.6,-2],[-30,26,-1],[-23,16,6],[-20,12,8]],
      t=>2.67+.27*t,37,14)
  ];
  const crop=[
    oval([-56,19,0],[9.38,11.4,10],.35,.95),
    ...pair(s=>[
      shape([-58.9,14.2,10.9*s],[12.3,14.4,9.75],-.28,(x,y,z)=>{
        const crease=.036*cos(20*x-1.3*y);
        return [x*(1-.12*y),y+.1*x*x,z*(1+crease),.94+crease];
      },32,25)
    ])
  ];
  const gland=[
    shape([-14.9,6.67,10],[11.86,5.53,5.87],-.76,(x,y,z)=>[x,y*(1-.13*x),z,.94+.04*cos(29*x)])
  ];
  const gizzard=[
    shape([-1.25,-7.54,11.9],[14.09,13.03,11.02],-.49,(x,y,z)=>{
      const hollow=bell(x+.08,.48)*bell(y,.56);
      return [x+.1*y,y*(1-.08*x),z*(1-.085*hollow),.91+.08*hollow+.055*sin(27*x+8*y)];
    },38,34),
    oval([-3.6,-7,21.6],[7.04,4.55,1.25],.53,.78,18)
  ];
  const duodenum=[
    strand([[7,-9,12],[13,-12,14],[23,-13,16],[34,-12,14],[40,-10,12],
      [42,-13,11],[38,-17,12],[29,-20,13],[20,-21,12],[14,-18,10],[12,-14,8]],
    t=>2.07+.26*sin(PI*t),64,13)
  ];
  const pancreas=[
    shape([26,-16.53,14.67],[11.72,1.7,2.21],.14,(x,y,z)=>[x,y+.64*x*x,z,.93+.06*cos(x*33)],28,13)
  ];
  const intestine=[
    strand([[12,-14,8],[16,-10,4],[26,-7,4],[34,-4,6],[35,0,7],[31,3,8],
      [21,1,10],[14,1,11],[14,5,12],[21,7,11],[30,6,9],[40,3,8],
      [45,-2,7],[43,-6,7],[34,-8,7],[24,-5,10],[17,-5,13],[18,-9,14],
      [29,-8,16],[38,-7,14],[44,-9,9]],t=>2.25+.22*cos(PI*12*t),128,12,
    t=>.97-.046*cos(t*74*PI))
  ];
  const rectum=[
    strand([[44,-9,9],[48,-7,6],[51,-7,4],[56,-9,2],[59,-10,0]],t=>2.05+.96*t,24,13)
  ];
  const cloaca=[
    oval([59.6,-11,0],[5.22,4.25,4.5],-.24),
    strand([[59,-11,0],[63,-14,0],[67,-17.6,0]],t=>2.8-.67*t,12,11)
  ];
  const liver=pair(s=>[
    shape([s>0?-26.4:-22.5,s>0?-16.2:-14.3,s*9.8],[s>0?15.4:20.4,11.88,9.48],-.51,
      (x,y,z)=>[x,y*(1-.2*x)-.16*x*x,z*(1-.06*y),.96+.036*cos(7*x)])
  ]);
  add("esophagus","食管","Esophagus","digest inside","#e5a38a",esophagus,[-54,54,5]);
  add("crop","嗉囊","Crop","digest inside","#efbb72",crop,[-59,15,19]);
  add("proventriculus","腺胃","Proventriculus","digest inside","#ec937c",gland,[-15,6,16]);
  add("gizzard","肌胃","Gizzard","digest inside","#ba5a65",gizzard,[-2,-8,23]);
  add("duodenum","十二指肠","Duodenum","digest inside","#eeaa75",duodenum,[36,-17,14]);
  add("pancreas","胰腺","Pancreas","digest inside","#f9d671",pancreas,[28,-16,17]);
  add("intestine","空肠与回肠","Jejunum and ileum","digest inside","#e38c79",intestine,[25,2,12]);
  add("rectum","直肠","Rectum","digest inside","#d57c76",rectum,[50,-7,6]);
  add("cloaca","泄殖腔","Cloaca","digest inside","#ad646c",cloaca,[60,-11,4]);
  add("liver","肝脏","Liver","digest inside","#a5574b",liver,[-27,-18,18]);
}

function bodyCavity(add){
  const heart=[
    shape([-36,4.9,6],[12.52,10.68,10.73],-1.27,(x,y,z)=>[x,y*(1-.50*x),z*(1-.50*x)]),
    ...pair(s=>[oval([-37,13,6+6*s],[6.1,5.45,4.45],.2,s>0?.93:.72,14)]),
    strand([[-39,13,3],[-37,19,-3],[-30,20,-7],[-25,22,-7]],t=>2.33-.89*t,21,10),
    strand([[-35,10,14],[-34,5,16.58],[-33,2,16.48],[-32,-2,12]],t=>.6-.26*t,18,8,.74)
  ];
  const kidneys=pair(s=>[
    oval([17.9,14.3,9*s],[7.58,4.48,5.04],-.31,.97,17),
    oval([27.5,11.23,9*s],[6.81,3.68,4.32],-.25,.87,17),
    oval([38.3,7.52,8*s],[8.41,3.93,4.47],-.34,.93,17),
    strand([[18,11,6*s],[27,8,5*s],[36,3,4*s],[45,-1,4*s],[53,-5,2*s],[59,-9,2*s]],.67,30,8)
  ]);
  const dorsal=profile([[0,-53,79],[.09,-48,64],[.16,-44,51],[.25,-31,40],
    [.44,-7,32],[.67,20,21],[.9,48,9],[1,65,-4]]);
  const spine=[strand(t=>[...dorsal(t),-3],t=>2.38+.23*cos(52*t*PI),87,10,.78)];
  for(let i=0;i<26;i++){
    const u=(i+.5)/26,[x,y]=dorsal(u),[a,b]=dorsal(u+.01);
    spine.push(oval([x,y,-2],[3.02,2.56,3.42],Math.atan2(b-y,a-x),1,9));
  }
  const breast=[
    shape([-48.9,-15.4,7],[23.34,9.71,10.54],-.83,(x,y,z)=>[x,y*(1-.11*x),z,.86+.116*cos(42*y+9*x)]),
    shape([-28,-29.9,6.9],[19.27,6.05,10.57],-.24,(x,y,z)=>[x,y*(1-.18*x),z,.86+.118*cos(35*y+13*x)])
  ];
  add("spine","颈部与躯干脊柱","Cervical and trunk spine","inside","#ead4ad",spine,[-46,58,1]);
  add("heart","心脏","Heart","inside","#d44943",heart,[-37,5,17]);
  add("kidneys","肾与输尿管","Kidneys and ureters","inside","#95607a",kidneys,[33,10,13]);
  add("breast","胸大肌","Pectoralis","inside","#ca7a69",breast,[-48,-21,16]);
}
export function organs(add){
  airway(add);
  digestion(add);
  bodyCavity(add);
}
