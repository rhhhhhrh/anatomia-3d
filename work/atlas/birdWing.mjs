// Dorsal study of the right wing in extension. +X points towards the tip,
// +Y towards the leading edge, +Z towards the viewer. The coverts stop
// short of the skeleton so the attachments can be seen without clipping.
import {bell,mix,oval,plume,profile,strand} from "./birdGeometry.mjs";
const {PI,cos,sin,hypot}=Math;
const pRoot=profile([[0,-28,26,2],[.32,-3,22,1],[.7,19,20,1],[1,39,24,-1]]);
const pTip=profile([[0,40,-105,-14],[.27,90,-98,-13],[.54,133,-80,-10],
  [.75,163,-55,-5],[.9,180,-29,-2],[1,176,-9,1]]);
const sRoot=profile([[0,-97,-1,0],[.38,-74,5,1],[.73,-48,16,2],[1,-30,25,2]]);
const sTip=profile([[0,-138,-66,-9],[.19,-119,-90,-15],[.54,-63,-105,-19],[.84,-8,-110,-18],[1,25,-107,-15]]);

function feather(shapes,root,end,width,options={}){
  const {bend=0,camber=2,shade=.9,tip=.39,rows=24,shaft=false,band}=options;
  const [x,y,z]=root,[a,b,c]=end;
  const len=hypot(a-x,b-y),nx=(y-b)/len,ny=(a-x)/len;
  function sample(t,h){
    const curve=sin(PI*t);
    const w=bend*curve+h*width;
    const line=band?.(t)??1;
    return [mix(x,a,t)+nx*w,mix(y,b,t)+ny*w,mix(z,c,t)+camber*curve-.68*h*h+.65*h,
      shade*line*(.88+.115*t+.04*cos(h*5+t*10))];
  }
  shapes.push(plume(sample,{tip,rows,sides:14,thickness:shaft?.7:.53,asym:shaft?-.18:-.05}));
  if(shaft)shapes.push(strand(t=>{
    const [u,v,d]=sample(.84*t,0);
    return [u,v,d+.84*sin(PI*.84*t)**.48];
  },t=>.78-.56*t,21,7,.97));
}

function bones(add){
  const humerus=[
    strand([[-135,23,3],[-127,21,4],[-111,8,4],[-97,1,3]],
      t=>3.9+2.22*bell(t-.1,.16)+1.44*bell(t-.92,.17),36,14),
    oval([-134,24,3],[6.9,5.7,6.4],-.36,1,14),
    oval([-123,19.8,3],[10,3.86,4.89],-.31,.89,14),
    oval([-98,1,3],[6.2,5.3,5.3],-.35,.96,14)
  ];
  const ulna=[
    strand([[-96,-1,3],[-78,2.6,4],[-55,12.9,5.4],[-29,27.5,6]],
      t=>3.1+1.75*bell(t-.05,.14)+.84*bell(t-.95,.09),38,14),
    oval([-95,-1.4,3],[6.5,4.8,4.7],.07,.95,14)
  ];
  const radius=[
    strand([[-96,4,3],[-75,15.5,5],[-53,23.84,6.2],[-29,31.5,6]],
      t=>1.79+1.02*bell(t-.03,.09)+.97*bell(t-.96,.07),34,12),
  ];
  const hand=[
    oval([-27.75,30.15,5.62],[5.43,4.4,4.63],-.27,.94,14),
    strand([[-25,31,6],[-12,30,5.6],[5,27.5,5],[11,26.5,5]],t=>2.45+.8*bell(t-.93,.14),22,12),
    strand([[-25,28,5],[-15,22,4.2],[0,21.5,4.2],[10,25,5]],t=>1.86+.86*bell(t-.02,.14),26,12),
    strand([[10,26,5],[20,25,4.33],[28,25,3.68],[39,24,2.8]],t=>2.91-1.69*t,24,12),
    strand([[8,23,5],[16,20.5,4.6],[22,20.2,3.77]],t=>1.69-.6*t,17,9),
    strand([[-20,32,6],[-17,36,6.1],[-8,38,6.4]],t=>1.96-1.11*t,14,9)
  ];
  add("humerus","右翼肱骨","Right humerus","flight","#edcd9f",humerus,[-116,11,8]);
  add("ulna","右翼尺骨","Right ulna","flight","#f6ddb6",ulna,[-69,7,8]);
  add("radius","右翼桡骨","Right radius","flight","#f2c381",radius,[-69,18,8]);
  add("hand","右翼腕掌骨与指骨","Right carpometacarpus and digits","flight","#f3dfbb",hand,[-23,30,10]);
}

export function spread(add){
  const primary=[],secondary=[],coverts=[],alula=[];
  for(let i=0;i<10;i++){
    const f=i/9;
    feather(primary,pRoot(f),pTip(f),15.7-4.6*f,
      {shaft:true,tip:.34+.21*f,bend:4.95-7*f,camber:6-4*f,shade:.85+.025*cos(i*4),rows:34});
  }
  for(let i=0;i<11;i++){
    const f=i/10;
    feather(secondary,sRoot(f),sTip(f),14.46,
      {shaft:true,tip:.24,bend:5.5-3*f,camber:6.5,shade:.82+.03*cos(i*5),rows:30});
  }
  for(const outer of [false,true])for(let row=0;row<3;row++){
    const count=(outer?10:11)+row;
    for(let i=0;i<count;i++){
      const f=i/(count-1),from=(outer?pRoot:sRoot)(f),to=(outer?pTip:sTip)(f);
      // Successive rows shorten towards the leading edge. Expose a band on
      // each of the two lower rows of secondary coverts.
      const reach=(outer?.57:.59)-.154*row;
      const start=[from[0],from[1]-1,from[2]+1.22+row*.6];
      const end=from.map((v,n)=>mix(v,to[n],reach));
      end[2]+=9.1+row*1.48;
      feather(coverts,start,end,outer?8.58:9.1,{
        bend:1.92,camber:1.96,tip:.29,rows:21,shade:outer?.71:.99,
        band:!outer&&row<2?t=>1-.76*bell(t-.81,.124):null
      });
    }
  }
  for(let i=0;i<4;i++){
    feather(alula,[-14+i*2.3,35+i*.38,7.3],[35+3.25*i,25+5*i,7.7+i*.74],4.9,
      {shaft:true,bend:1.23,camber:2.08,tip:.46,rows:18});
  }
  add("primaries","初级飞羽","Primary flight feathers","flight","#728ba7",primary,[129,-52,-3]);
  add("secondaries","次级飞羽","Secondary flight feathers","flight","#99b1c6",secondary,[-65,-87,-6]);
  add("coverts","翼覆羽","Wing coverts","flight","#b2cbdc",coverts,[-72,-25,6]);
  add("alula","小翼羽","Alula","flight","#70899a",alula,[26,36,9]);
  bones(add);
}
