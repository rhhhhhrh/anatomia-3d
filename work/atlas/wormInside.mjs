import {bell,mix,oval,patch,profile,smooth,strand,tube} from "./wormGeometry.mjs";
const {PI,sin,cos}=Math;

// Enlarged longitudinal plate, showing only the anterior portion. Five
// local units per segment. Organ transitions are schematic, not landmarks
// for identifying individual specimens.
const gut=profile([
  [-60,4.5,3.4],[-57,5.3,4.3],[-54,5.5,4.2],[-51,6.7,3.6],[-47,8.7,3.3],
  [-43,9.1,3.4],[-40,7.8,3.1],[-36,4.3,2.6],[-33,3.45,2.5],
  [-26,3.21,2.3],[-18,3.54,2.31],[-13,4.52,3.15],[-8,4.89,3.18],
  [-3,4.67,3.24],[1,4.2,3.3],[4,6.5,5.7],[7,10.15,9.26],
  [11,11.9,10.95],[16,11.32,10.45],[19,8.64,7.7],[20,8.46,7.4],
  [22,9.93,5.4],[26,11.56,4.14],[30,11.38,4.1],[33,9.42,4.35],
  [35,6.81,5.12],[37,7.03,5.66],[42,8.6,7.29],[52,8.35,7.05],[60,8.66,7.17],
]);
const axis=x=>1.05*bell(x+45,7)-.59*bell(x-10,8)+.3*sin(.14*x);
const top=x=>axis(x)+gut(x)[0];
const bottom=x=>axis(x)-gut(x)[0];
const along=(a,b,fn)=>t=>{const x=mix(a,b,t);return [x,...fn(x)]};
const pair=fn=>[-1,1].map(fn);

function support(add){
  const wall=patch(192,26,(u,v,side)=>{
    const x=mix(-60,60,u),a=-PI*v;
    const seam=(.5+.5*cos(2*PI*24*u))**3;
    const r=20.3-9.6*bell(x+60,7.6)-.58*seam+(side===1?0:-1.46);
    return [x,r*cos(a),r*sin(a),(.91-.24*seam+.04*cos(2*PI*48*u))*(side===1?1:.78)];
  });
  add("wall","前段体壁","Anterior body wall","inside","#b57665",[wall],[2.5,18.8,0]);
  const septa=[35,40,45,50,55].map(x=>patch(4,26,(u,v,side)=>{
    const a=-PI*(.022+v*.956),r=mix(18.83,gut(x)[0]+1.67,u);
    return [x+.17*side+.38*sin(PI*u)*sin(2*a),r*cos(a),r*sin(a),.84+.13*u];
  }));
  add("septa","节间隔膜","Intersegmental septa","inside","#e9b492",septa,[45,14,-.7]);
}

function passage(add){
  function section(id,name,en,color,start,end,anchor,folds,amplitude){
    const mesh=tube(Math.max(14,folds*7,Math.ceil((end-start)*1.4)),28,(u,a,outer)=>{
      const x=mix(start,end,u),[r,lumen]=gut(x);
      const wave=2*PI*folds*u+1.25*sin(a-.11*x)+.44*cos(2*a)+.38*sin(.7*x);
      const striae=(.5+.5*cos(wave))**2;
      const strength=smooth(u*9)*smooth((1-u)*9);
      const dy=amplitude*strength*(.26-striae);
      const radius=mix(lumen,r,outer)+dy*(outer ? .92 : .31);
      const k=(.66+.31*outer)*(1-.19*amplitude*strength*striae+.027*cos(9*a+.4*x));
      return [x,axis(x)+radius*cos(a),radius*sin(a),k];
    });
    add(id,name,en,"digest inside",color,[mesh],[anchor,axis(anchor),gut(anchor)[0]]);
  }
  section("buccal","口腔","Buccal cavity","#dc9177",-60,-54,-57,2,.16);
  section("pharynx","咽","Muscular pharynx","#d77968",-54,-36,-43,7,.30);
  section("esophagus","食管","Esophagus","#e8b184",-36,1,-24.5,7,.11);
  section("crop","嗉囊","Crop","#e3b66b",1,20,11,4,.14);
  section("gizzard","肌胃","Muscular gizzard","#cb655c",20,35,28,9,.58);
  section("intestine","肠的前段","Anterior intestine","#d99a61",35,60,49,5,.48);
}

function circulation(add){
  const group="circulation inside";
  const dorsalY=x=>top(x)+1.46+2.43*bell(x+47.5,3.7);
  const ventralY=x=>bottom(x)-1.67;
  const vessel=(fn,r)=>strand(along(-53,60,x=>[fn(x),0]),t=>r*(.67+.33*smooth(t*11)),132,12,
    t=>.95+.045*cos(2*PI*22*t));
  add("dorsal","背血管","Dorsal blood vessel",group,"#e05a58",
    [vessel(dorsalY,1.01)],[16,dorsalY(16),1]);
  add("ventral","腹血管","Ventral blood vessel",group,"#d04550",
    [vessel(ventralY,.85)],[22,ventralY(22),.86]);
  // Paired contractile vessels wrap around the esophagus. Opposite arcs
  // meet the same dorsal and ventral trunks, without crossing the lumen.
  const arches=Array.from({length:5},(_,i)=>-27.5+i*5).flatMap(x=>pair(s=>{
    const a=dorsalY(x),b=ventralY(x),depth=gut(x)[0]+1.77;
    return strand(t=>[x+sin(PI*t)*(1.19*s-.66*cos(PI*t)),
      mix(a,b,.5-.5*cos(PI*t)),s*depth*sin(PI*t)],
      t=>.62+.36*sin(PI*t)**2,22,12,t=>.97+.027*cos(10*PI*t));
  }));
  add("arches","五对环血管","Five pairs of aortic arches",group,"#f36f5f",arches,[-16.31,0,5.92]);
  const branches=[7.5,12.5,22.5,27.5,32.5].flatMap(x=>pair(sign=>
    strand(t=>{
      const a=(.04+.89*t)*PI/2,px=x+1.35*t*sin(2.7*t+sign);
      const r=gut(px)[0]+mix(1.46,.18,smooth(4*t));
      return [px,axis(px)+r*cos(a),sign*r*sin(a)];
    },t=>.37-.21*t,15,7)
  ));
  add("branches","消化管表面血管","Vessels on the digestive tract","inside","#ae4740",branches,[13,7.2,9.8]);
}

function nerves(add){
  const group="circulation inside";
  const brain=pair(s=>oval([-47.5+.36*s,11.48,s*1.47],[2.04,1.34,1.64],.19*s,.99,16));
  add("brain","咽上神经节","Cerebral ganglia",group,"#f0dc99",brain,[-47.3,11.7,3]);
  const below=[-45.2,-13.74,0];
  const ring=pair(s=>strand([
    [-47.5,11.56,s*1.58],[-47.98,9.02,s*6.39],[-48.11,5.53,s*9.05],
    [-47.4,.14,s*10],[-46.42,-6.2,s*8.24],[-45.77,-10.34,s*4.96],below,
  ],t=>.64+.16*cos(PI*t)**2,32,10));
  add("collar","围咽神经环","Circumpharyngeal connectives",group,"#f0c267",
    [...ring,oval(below,[2.01,1.14,1.85],0,1,14)],[-47.42,.3,10.54]);
  const cordY=x=>-16.75+3.02*bell(x+45.2,4.74)+.18*cos(.12*x);
  const cords=pair(s=>strand(along(-45.2,60,x=>[cordY(x),s*.47]),.54,92,9));
  const nodes=Array.from({length:21},(_,i)=>{
    const x=-42.5+5*i;
    return oval([x,cordY(x),0],[1.27,.86,1.21],0,.98,9);
  });
  add("cord","腹神经索","Ventral nerve cord",group,"#f1cd72",cords,[0,cordY(0),.97]);
  add("ganglia","节神经节","Segmental ganglia",group,"#f5df9c",nodes,[42.5,cordY(42.5),1.22]);
}
export function anterior(add){support(add);passage(add);circulation(add);nerves(add)}
