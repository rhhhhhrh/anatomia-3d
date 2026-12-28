// Head, left and right jaws and palps of the representative winged adult.
// Mouthparts point down. The three ocelli sit between and beside the antennae.
import {bell,loft,mix,oval,pair,profile,smooth,strand} from "./locustGeometry.mjs";
const {PI,cos,sin,max,pow,abs}=Math;

const outline=profile([
  [-6,-122,-122,0],[-3,-134,-114,9],[5,-138,-108,14],[13,-141,-104,17.8],
  [29,-145,-101,20],[39,-142,-104,17],[46,-133,-110,12],[49,-125,-118,4],[49.5,-122,-122,0]
]);

function face(y,a,lift=0){
  const [front,back,r]=outline(y);
  return [mix(front,back,.5-.5*cos(a))-lift*cos(a),y,(r+lift)*sin(a)];
}

export function head(add){
  const capsule=[loft(46,64,(u,a)=>{
    const y=21.75-27.75*cos(PI*u);
    const [x,,z]=face(y,a,.48*bell(abs(sin(a))-.29,.066)*max(0,cos(a)));
    const stripe=bell(y-31+.25*(x+125),6)*smooth((x+132)/15);
    return [x,y,z,.98-.63*stripe-.20*bell(abs(z)-4.2,1.3)*smooth((-x-129)/8)-.10*bell(y-6,2)];
  })];
  for(const s of [1,-1]){
    capsule.push(strand(t=>face(8+28*t,s*(.34-.10*t),.14),q=>.38+.26*sin(PI*q),16,8,.81));
    capsule.push(oval([-131,31,s*15.4],[10.5,14.5,5.85],-.27,.31,19));
    capsule.push(oval([-139.2,25.5,s*12.8],[4.6,4.7,3.6],0,.7,12));
    capsule.push(strand(t=>face(6+11*t,s*(1.06+.82*t),.08),.44,12,7,.43));
  }
  add("capsule","头壳","Head capsule","head overview","#b3cd5e",capsule,[-115,17,18]);

  const eyes=pair(s=>oval([-131.8,31.4,s*16.5],[9.7,13.7,5.85],-.27,(u,a)=>{
    // Vary the honeycomb shading rather than adding a vertebrate-style pupil.
    const x=-cos(PI*u),y=sin(PI*u)*cos(a),z=s*sin(PI*u)*sin(a);
    const band=sin(8*x+3*y+2*y*y);
    const facet=.056*cos(49*x)*cos(44*y+sin(20*x));
    const glint=.31*bell(x+.28,.14)*bell(y-.41,.12)*max(0,z);
    return .73+.13*y-.26*band*band+.08*z+facet+glint-.56*bell(x+.29,.48)*bell(y-.01,.34)*max(0,z);
  },57));
  add("eyes","复眼","Compound eyes","head overview","#d48940",eyes,[-132,33,23]);

  const ocelli=[oval([-145.1,22.5,0],[1.46,1.93,1.7],0,.96,12),
    ...pair(s=>oval([-141.6,31.3,s*11.3],[1.65,1.85,1.5],0,.95,12))];
  add("ocelli","单眼","Ocelli","head overview","#ffe4ad",ocelli,[-146.2,23.4,1]);

  const antennae=pair(s=>{
    function shaft(t){
      const q=s>0;
      return [-141.2-(q?66:98)*t-(q?3:6)*t*t,25.7+(q?91:69)*t-(q?24:32)*t*t,
        s*(13.8+33*t+11*sin(PI*t))];
    }
    // Scape and pedicel are broader than the flagellomeres. Segment lengths
    // and segment count have been simplified for a readable silhouette.
    return [
      strand(t=>shaft(.073*t),t=>2.4+.45*sin(PI*t),6,12,t=>.86-.46*t),
      strand(t=>shaft(.070+.058*t),t=>1.94+.35*sin(PI*t),6,12,t=>.72-.36*t),
      strand(t=>shaft(.125+.875*t),t=>(1.65-.79*t)*(.86+.16*pow(abs(sin(24*PI*t)),.45)),
        120,9,t=>(.95-.39*t)*(.56+.44*pow(abs(sin(24*PI*t)),.48))),
    ];
  });
  add("antennae","触角","Antennae","head overview","#dcaa57",antennae,[-178,67,42]);

  // The upper lip covers the bases of the paired mandibles on the front.
  const lip=loft(18,28,(u,a)=>{
    const t=.5-.5*cos(PI*u),r=pow(sin(PI*t),.43);
    return [-136.75-1.3*t+3.58*r*cos(a)+2.3*sin(a)**2,9.6-13.2*t+r*1.0*cos(a),
      r*11.3*sin(a),.98-.35*smooth((t-.69)/.19)-.27*bell(t-.21,.045)];
  });
  add("labrum","上唇","Labrum","head overview","#e3b14c",[lip],[-139,3,7]);
  const mandibles=pair(s=>{
    const jaw=loft(24,22,(u,a)=>{
      const t=.5-.5*cos(PI*u),r=pow(sin(PI*t),.53);
      return [-128.1-6.6*t+7.2*r*cos(a),8-19.1*t,
        s*(11.7-10*t*t+r*5.8*sin(a)),1-.60*smooth((t-.58)/.35)-.17*bell(t-.25,.055)];
    });
    const teeth=Array.from({length:3},(_,i)=>strand([[-135.8+2.8*i,-6.1,s*6.8],
      [-136.4+2.6*i,-9.3,s*3.4],[-136.1+2.2*i,-10.3-.46*i,s*.2]],
      t=>1.77-1.53*t,5,7,.35));
    return [jaw,...teeth];
  });
  add("mandibles","上颚","Mandibles","head overview","#c57635",mandibles,[-131,0,15.6]);

  const maxillae=pair(s=>[
    oval([-121.6,-1,s*10.9],[5.3,10.1,4.4],-.02,.95,14),
    strand([[-122.2,-5,s*10.7],[-125,-9.8,s*7.3],[-131.1,-10.2,s*4.7]],q=>3.5-2.1*q,12,9,q=>.89-.32*q),
  ]);
  add("maxillae","下颚","Maxillae","head overview","#bebb63",maxillae,[-120,0,14.3]);
  const labium=[oval([-116.5,-3.6,0],[6.3,9.2,10],-.26,1,15),
    ...pair(s=>strand([[-117,-7,s*4.5],[-118.3,-12,s*3.8],[-124,-13.9,s*2.2]],q=>3.2-1.4*q,9,9,.86))];
  add("labium","下唇","Labium","head overview","#dfa05b",labium,[-113,-7,7]);
  const palps=pair(s=>{
    const appendage=(knots,r)=>{
      const pieces=[];
      for(let i=1;i<knots.length;i++){
        const last=i===knots.length-1;
        pieces.push(strand([knots[i-1],knots[i]],t=>r*(.72+(last?.49:.25)*sin(PI*t)),6,9,
          t=>.81+.12*sin(PI*t)-.42*smooth((t-.68)/.32)));
      }
      return pieces;
    };
    const o=s>0?0:4;
    return [...appendage([[-121,-4,s*13],[-121,-8,s*17],[-124,-13,s*19],[-130,-16,s*21],
      [-135-o,-17+o/3,s*19],[-141.4-o,-14.2+o*.7,s*16]],1.53),
      ...appendage([[-115.5,-6,s*7.2],[-114,-13,s*9],[-117,-17,s*10.5],[-123,-20,s*9]],1.25)];
  });
  add("palps","下颚须与下唇须","Maxillary and labial palps","head overview","#ebbb6b",palps,[-131,-16,22]);
}
