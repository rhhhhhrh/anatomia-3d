// Two independent cutaway studies share a body wall. The cavity, air tubes
// and fine structures are enlarged. Only representative branches are drawn.
import {bell,interpolate,loft,mix,oval,pair,profile,smooth,strand} from "./locustGeometry.mjs";
import {bodySection,stigmata,pore} from "./locustBody.mjs";
const {PI,cos,sin,min}=Math;

const front=profile([
  [-146,24,0,0],[-143,24,12,6],[-137,22,21,13],[-129,21,25.6,18.3],
  [-119,20,25.5,19],[-108,18,22,17],[-102,17.5,20.5,18],
]);
function outline(x){
  return x<-102?front(x):bodySection(x);
}
function point(x,up,out){
  const [y,h,r]=outline(x);
  return [x,y+h*up,r*out];
}

function frame(add){
  const wall=loft(158,68,(u,a)=>{
    const x=1-147*cos(PI*u),[y,h,r]=outline(x);
    const c=cos(a),s=sin(a),inner=s>0?smooth(min(x+140,147.5-x)/9):0;
    const seam=bell(x+102,1.8)+bell(x+64,1.5)+bell(x+38,1.5)+bell(x+7,1.5);
    const k=mix(.87-.43*seam,.29+.32*bell(s,.16),inner);
    return [x,y+h*c,r*s*(1-1.91*inner),k];
  });
  const edge=pair(s=>strand(t=>point(-136+277*t,.993*s,0),t=>.57+.28*sin(PI*t),74,8,.96));
  add("wall","侧剖体壁","Cutaway body wall","breath digest","#d3cb87",[wall,...edge],[-140,30,8]);
}

function breathing(add){
  const tracheae=[],branches=[],sacs=[],cells=[];
  // Two longitudinal trunks on either side joined to the external openings.
  // Keep their positions on the same stations as the whole animal.
  for(const s of [1,-1]){
    const side=(x,y,z=.54)=>point(x,y+.012*sin(x*.3),s*z);
    for(const row of [-.49,.47]){
      tracheae.push(strand(t=>side(mix(-133,132,t),row),t=>
        (1.28+.49*sin(PI*t))*(1-.35*smooth((t-.84)/.16)),82,11,
        t=>.92+.07*cos(t*84*PI)));
    }
    for(const [i,x] of stigmata.entries()){
      const opening=pore(x,s);
      const node=side(x-.4,-.035,.69);
      const k=x>99?.83:1;
      tracheae.push(strand([opening,node],1.43*k,5,9,.9));
      for(const row of [-.49,.47]){
        const pt=side(x+2.2,row);
        tracheae.push(strand([node,side(x+.83,row*.41,.64),pt],t=>(1.36-.22*t)*k,7,9));
        const d=row>0?-1:1,shift=d*1.5;
        const link=side(x+7+shift,row);
        const end=side(x+10+shift,row+.247*d,.31);
        tracheae.push(strand([link,side(x+8+shift,row+.127*d,.48),end],t=>k*(.97-.36*t),6,8));
        // The pale terminal tree visibly narrows toward the supplied tissue.
        for(let j=-1;j<=1;j++){
          const offset=(i%2===0?.91:1.04)*k;
          const tip=[end[0]+j*3.55*offset,end[1]+d*(3.4-.8*j*j)*offset,end[2]-s*3*offset];
          const base=interpolate(end,tip,.49);
          base[0]+=.53;
          branches.push(strand([end,base,tip],t=>k*(.58-.36*t),6,7));
          const fork=interpolate(base,tip,.78);
          fork[0]+=1.43;
          fork[1]-=d*.46;
          branches.push(strand([base,fork],t=>k*(.35-.16*t),4,6));
        }
      }
    }
    for(const x of [-121,-104,-89,-74]){
      for(const row of [-.49,.47]){
        const r=row>0?-1:1;
        const a=side(x,row),b=side(x-3+1.55*r,row+.235*r,.4);
        tracheae.push(strand([a,b],t=>.94-.39*t,6,8));
        for(const j of [-1,0,1]){
          branches.push(strand([b,side(x-3+2.1*r+j*4.14,row+(.416-.055*j*j)*r,.28)],t=>.54-.32*t,6,7));
        }
      }
    }
    for(const [x,rx,ry,h] of [[-81,10,5.9,.11],[-19,11.3,6.6,.07],[10,6.7,4.1,-.15],[27.5,7.6,4.9,-.10]]){
      const center=side(x,h,.55);
      sacs.push(oval(center,[rx,ry,4.5],-.19,(u,a)=>.95-.19*bell(u-.16,.1)+.035*sin(12*a),20));
      tracheae.push(strand([side(x-2,.47),center],1.45,6,9));
    }
  }
  // A few ventral transverse connections, visible when the tree is turned.
  for(const x of [-90,-48,-26,10,27,48,73,98]){
    tracheae.push(strand(t=>point(x-1.34*sin(PI*t),-.49-.18*sin(PI*t),mix(-.54,.54,t)),.85,12,7));
  }
  // Flight musculature shown as a small bundle, deliberately leaving the
  // deeper tracheal network visible rather than filling the entire thorax.
  for(let i=0;i<7;i++){
    cells.push(oval([-47.8,9.9+(i-3)*2.55,0],[10.4-.46*(i-3)**2,1.82,3.7],-.15,
      (u,a)=>.94-.21*bell(u-.12,.09)+.04*sin(4*a),12));
  }
  add("tracheae","气管","Tracheal trunks and branches","breath","#4fcac5",tracheae,[44,4,11]);
  add("tracheoles","微气管","Tracheoles","breath","#d0fcf0",branches,[64,-6.5,5]);
  add("airsacs","气囊","Tracheal air sacs","breath","#85bdee",sacs,[-80,19,15.5]);
  add("muscle","飞行肌束","Flight muscle bundle","breath","#eb8565",cells,[-48,10,4]);
}

function digest(add){
  const gut=(key,name,en,color,shapes,anchor)=>add(key,name,en,"digest",color,shapes,anchor);
  const oral=strand([[-133,-3,0],[-135,5.8,0],[-132,12.5,0],[-123,17.8,0],[-103,17.3,0]],
    t=>3.34+.91*bell(t-.36,.13),32,14,t=>.91+.08*cos(PI*t*16));
  gut("foregut","口、咽与食道","Mouth, pharynx and oesophagus","#f6ba6f",[oral],[-131,14,3.2]);

  function tube(keys,rows,texture){
    const f=profile(keys),x0=keys[0][0],x1=keys.at(-1)[0];
    return loft(rows,28,(u,a)=>{
      const t=.5-.5*cos(PI*u),x=mix(x0,x1,t),[y,h,r]=f(x);
      const d=texture(t,a);
      return [x,y+h*d*cos(a),r*d*sin(a),.92+1.75*(d-1)];
    });
  }
  gut("crop","嗉囊","Crop","#f0a05c",[tube([
    [-107,17.4,0,0],[-103,17.4,3.55,3.5],[-89,16.1,9.7,9.7],[-74,14.8,12.6,11.7],
    [-61,13.6,10.7,10.4],[-52,12.6,6.3,6.65],[-49,12.3,0,0],
  ],46,(t,a)=>1+.048*sin(a*7+.83*t)+.024*cos(PI*12*t))],[-77,15,12]);
  gut("proventriculus","前胃","Proventriculus","#ce7360",[tube([
    [-55,12.9,0,0],[-51.8,12.8,6.26,6.1],[-45,11.8,7.23,7.08],
    [-40,10.8,5.65,4.73],[-37,10.55,0,0],
  ],32,(t,a)=>1+.064*cos(a*6)+.035*sin(t*PI*12))],[-48,11.7,7.8]);
  gut("midgut","中肠","Midgut","#db825b",[tube([
    [-42,10.7,0,0],[-38,10.4,6.12,6.56],[-30,9.2,8.86,9.21],[-8,6.3,9.52,9.04],
    [18,2.4,8.01,7.3],[37,.15,6.63,6.43],[45,-1,4.09,4.7],[48,-1.6,0,0],
  ],84,(t,a)=>1+.041*sin(t*PI*39)+.024*sin(a*7))],[9,4,8]);

  // Each of the six caeca meets the anterior midgut near its middle.
  // Shift the two near-side lobes slightly apart to reveal the valve.
  const caeca=[];
  for(let i=0;i<6;i++){
    const a=i*PI/3,c=cos(a),s=sin(a);
    const b=i%2===0?0:2.3;
    const node=[-34,9.8+c*6.8,s*6.8];
    const forward=[-56+b,13+12.7*c,s*11.9];
    const backward=[-5-b,6.3+12.1*c,s*12.05];
    caeca.push(strand([forward,[-46,11.9+13.46*c,s*12.67],[-35,9.8+10.7*c,s*10.56],
      [-23,8.5+12.36*c,s*12.1],backward],t=>.66+2.06*sin(PI*t)**.43,34,12,
      t=>.94+.058*sin(PI*t*26)));
    caeca.push(strand([node,[-35,9.8+10.7*c,s*10.56]],2.3,6,9));
  }
  gut("caeca","胃盲囊","Gastric caeca","#f0d377",caeca,[-28,15,13.6]);
  const hind=strand([[44,-1,0],[55,-.62,0],[68,-4.12,0],[80,-7.4,0],[94,-6.85,0],[113,-10.7,0]],
    (t,a)=>(4.25+.43*sin(t*PI*18)+.43*cos(6*a))*(1-.16*t),64,14,
    t=>.91+.08*sin(t*PI*18));
  gut("hindgut","回肠与结肠","Ileum and colon","#c6947f",[hind],[87,-7,4.8]);
  gut("rectum","直肠与肛门","Rectum and anus","#cc887a",[tube([
    [110,-10.6,0,0],[113,-10.4,3.55,3.54],[122,-12.1,5.7,5.3],[129,-12.3,5.44,5.14],
    [137,-12.34,3.53,3.71],[145,-12.7,1.81,1.94],[148,-12.6,0,0],
  ],36,(t,a)=>1+.086*cos(6*a)*sin(PI*t))],[124,-12.1,6.1]);

  // Show only a few of the numerous blind-ended Malpighian tubules.
  const excretory=[];
  for(let i=0;i<16;i++){
    const a=i*PI/8,c=cos(a),s=sin(a);
    const dir=i%3===1?-1:1;
    const length=dir<0?26:29+7*cos(i*3);
    excretory.push(strand(t=>{
      const x=44.8+dir*length*t;
      const [y]=outline(x);
      const r=min(4.4+43*t,10.2+1.9*sin(t*PI*3+i*2.06));
      return [x,y+r*c+1.25*sin(PI*5*t+.2*i),r*s+.89*sin(PI*3*t+3*i)];
    },t=>.72-.24*t,25,7,t=>.88+.11*sin(8*PI*t)));
  }
  gut("malpighian","马氏管","Malpighian tubules","#f9eaa2",excretory,[61,6,10]);

  const cord=[oval([-124,28,0],[8.7,5.9,9.8],.04,.92,16)];
  for(const s of [-1,1]){
    cord.push(strand([[-124,26,s*5],[-121,18,s*6],[-122,9,s*4],point(-116,-.66,s*.088)],1.39,17,9));
    cord.push(strand(t=>point(-116+225*t,-.66,.088*s),1.06,58,8));
  }
  for(const x of [-116,-90,-54,-19,16,35,55,75,92,108]){
    const pt=point(x,-.66,0);
    if(x>=0){
      cord.push(oval(pt,[3.27,1.6,3.3],-.13,.92,11));
    }else cord.push(oval(pt,[5.1,2.4,4.12],-.14,.96,12));
  }
  gut("nerves","脑与腹神经索","Brain and ventral nerve cord","#8cd5bf",cord,[-54,-4,4.3]);

  const vessel=strand(t=>point(-113+241*t,.75,0),
    t=>t<.42?1.22:1.54+.33*sin((t-.42)*PI*27),92,10,
    t=>.91+.076*cos(t*PI*29));
  gut("dorsal","背血管","Dorsal vessel","#e76f66",[vessel],[36,14,1.7]);
}

export function organs(add){
  frame(add);
  breathing(add);
  digest(add);
}
