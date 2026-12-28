// The side pose has the head towards -X, dorsal side towards +Y and the
// animal's own left side facing the initial +Z camera.
import {bell,loft,mix,oval,pair,patch,profile,smooth,strand} from "./locustGeometry.mjs";
import {head} from "./locustHead.mjs";
import {legs} from "./locustLegs.mjs";
const {PI,cos,sin,abs,max,sqrt}=Math;

// Each station has the height of the centre, dorsoventral radius and
// transverse radius. The same stations support the cutaway and both poses.
export const bodySection=profile([
  [-113,18,10,11],[-102,17.5,20.5,18],[-84,16.4,21.2,20.2],[-65,13,21.4,19.7],
  [-55,11,22.3,21],[-39,9.5,23,21.8],[-18,7,23,21.5],[-6,5.4,21.7,20],
  [15,3,21,19.8],[49,-2,19.3,18.4],[81,-6.8,16.3,15.3],[105,-10,13.5,12.2],
  [123,-12,10.5,9.5],[139,-13.1,6.8,6],[146,-12.9,2,1.6],[148,-12.6,0,0],
]);
const segments=[-9,10,28,46,64,81,98,113,124,133,141,148];
export const stigmata=[-64,-38,2,19,37,55,72,89.5,105,119];
export function pore(x,sign){
  const [y,h,r]=bodySection(x),c=x===2?-.34:x<0?-.10:-.13;
  return [x,y+c*h,sign*(r*sqrt(1-c*c)+.5)];
}

function segment(x0,x1,index){
  const ab=index>=0;
  return loft(ab?16:28,36,(u,a)=>{
    const t=.5-.5*cos(PI*u),c=cos(a),s=sin(a);
    const edge=smooth(t/.12)*smooth((1-t)/.12);
    const x=x1===148?mix(x0-1.9+1.64*c*edge,148,t):
      mix(x0-1.9,x1+1.9,t)+(ab?1.64:-3.15)*c*edge;
    const [y,h,r]=bodySection(x);
    const taper=sqrt(smooth(t/.133)*smooth((1-t)/.091));
    const plate=1+.039*bell(t-.68,.30)-.039*bell(c+.33,.077)-.022*bell(c+.68,.087);
    const k=(.88+.13*bell(c+.72,.32)-.52*bell(c-.60,.19)
        -.36*bell(c+.31,.098)-.24*bell(c+.77,.093))*(1-.42*smooth((t-.76)/.16));
    return [x,y+h*c*taper*plate,r*s*taper*plate,k];
  });
}

export function trunk(add){
  const collar=[segment(-111,-61,-3)];
  // A saddle-like pronotum with midline and lateral ridges and transverse sulci.
  function shell(t,a,s){
    const c=cos(a),d=sin(a);
    const crest=1.52*bell(d,.087)+1.34*bell(abs(d)-.714,.039);
    const ridges=1.16*bell(t-.029,.024)+1.1*bell(t-.963,.024);
    const groove=1.2*bell(t-.37,.018)+1.55*bell(t-.56,.026);
    const h=crest+ridges-groove+.84*s;
    const x=mix(-106-1.4*d*d,-61-6.6*d*d,t)-2.1*c+2.6*max(0,-c);
    const [y]=bodySection(x);
    const k=.95-.19*groove-.72*bell(c-.35+.22*t,.17)-.23*bell(c-.87,.09);
    return [x,y+(24.65+h)*c+2.13*t*t,(21.7+h)*d,k];
  }
  collar.push(patch(46,56,(u,v,s)=>shell(u,4.36*(v-.5),s)));
  collar.push(...pair(s=>strand(t=>shell(.033+.925*t,s*(.935-.08*t),1).slice(0,3),.67,24,8)));
  add("prothorax","前胸与前胸背板","Prothorax and pronotum","overview jump","#8eca54",collar,[-83,31,19]);
  for(const [id,name,en,i,x0,x1,color] of [
    ["mesothorax","中胸","Mesothorax",-2,-65,-37,"#bdd766"],
    ["metathorax","后胸","Metathorax",-1,-41,-6,"#8ebc56"],
  ]){
    const middle=(x0+x1)*.5;
    const plates=pair(s=>[
      oval([middle,5,s*17.1],[.36*(x1-x0),14.8,4.9],.33,
        (t,a)=>.93-.47*bell(t-.80,.06)-.12*cos(a),17),
      strand([[x1-6,19,s*18],[x1-11,6,s*21],[x1-15,-5,s*18]],.76,14,8,.69),
    ]);
    add(id,name,en,"overview jump",color,[segment(x0,x1,i),...plates],[middle,5,22]);
  }
  const abdomen=segments.slice(1).map((x,i)=>segment(segments[i],x,i));
  abdomen.push(...pair(s=>strand([[133,-12,s*6.3],[141,-10.8,s*7.4],[149,-9.1,s*7.1]],
    t=>2.0-1.75*t,12,9,t=>.87-.69*t)));
  add("abdomen","腹部与尾须","Abdomen and cerci","overview","#ebcf6e",abdomen,[102,-16,13]);
  const ears=pair(s=>[
    oval([.95,7.7,s*20.25],[5.86,6.9,1.74],.11,.38,13),
    oval([.45,7.65,s*21.38],[4.67,5.44,1.45],.19,(u,a)=>.9+.12*cos(a)-.4*bell(u-.44,.18),15),
  ]);
  add("tympanum","鼓膜听器","Tympanal organs","overview","#efbf75",ears,[0,7,23]);
}

export function spiracles(add){
  const shapes=pair(s=>stigmata.flatMap(x=>{
    const [,,z]=pore(x,s);
    const y=pore(x,s)[1];
    const size=x<0?1.22:x>100?.75:1;
    return [
      oval([x,y,z+s*.56],[1.8*size,2.47*size,.69],-.52,.92,11),
      oval([x,y,z+s*.97],[1.22*size,1.85*size,.58],-.52,.11,11),
    ];
  }));
  add("spiracles","气门","Spiracles","breath overview","#f9ca6e",shapes,[72,-8,19]);
}

export function exterior(add){
  head(add);
  trunk(add);
  legs(add);
  spiracles(add);
}
