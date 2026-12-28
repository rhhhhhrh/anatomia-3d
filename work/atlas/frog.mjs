// Original anatomical illustration. The NIH kit's six disconnected print
// components share a bed plane, not an anatomical frame. This file imports
// no kit meshes. See frogSources for the anatomical references.
// +Y towards the snout, +Z ventral, +X on the animal's left.
import {frogFacts, frogSections} from "../../app/atlas/frog.ts";
import {bake, describe, merge} from "./mesh.mjs";
import {bell, loft, mix, oval, patch, profile, sat, smooth, strand} from "./fishGeometry.mjs";

export const frogCredit = "ANATOMIA original 3D teaching illustration of an adult frog. Simplified proportions, organ layers and colours. Independent of the NIH printable kit.";
export const frogPosterGroups = Object.fromEntries(frogSections.map(s=>[s.id,s.match]));

const {PI,sin,cos,sqrt,abs,max,min,pow} = Math;
const sides = [-1,1];
const both = fn => sides.map(fn);
const paired = fn => sides.flatMap(fn);
const point = (s,path) => path.map(([x,y,z])=>[s*x,y,z]);
const shade = (q,a)=>.96+.025*sin(8*a+9*q)+.015*cos(13*a-9*q);

// Height profiles describe the radius in x, radius in z and centre in z.
const contour=profile([
  [-52,0,0,-3],[-49,10,7,-3],[-43,17.5,11,-2],[-32,24,14.5,-1],
  [-14,31,18,0],[3,33,19.5,0],[20,30.8,17.6,-.1],[30,29.7,15,0],
  [39,32.5,13,0],[49,33.2,12,0],[57,29,10.5,-.3],[65,18,7.5,-1],
  [69,9,4,-1.5],[70.5,0,0,-1.8],
]);
function skin(){
  const trunk=loft(168,168,(t,a)=>{
    const y=9.25-61.25*cos(t*PI);
    const [w,d,centre]=contour(y), u=sin(a), v=cos(a);
    const r=Math.hypot(u/.872,(y+6)/42.4);
    const opening=v>0?smooth((1-r)/.19):0;
    const x=w*u, flank=bell(abs(u)-.72,.055)*smooth(-v*4)*bell(y-1,53);
    const rough=sin(.64*y+3*u)*sin(x*.48-y*.24)*cos(y*.1+x*.23);
    const dorsal=smooth(-v*2.5), mottle=sin(.48*y+u*5+sin(.22*x))*cos(.36*x-.16*y+rough*.3);
    const spots=smooth((mottle-.44)*5)*dorsal;
    const throat=bell(y-40,8)*max(0,v)*cos(.77*y+.01*x*x);
    const z=centre+mix(d*v-1.32*flank+.09*rough*min(1,d)+.19*throat,-d*(.8-.2*u*u),opening);
    const tone=.62+.38*smooth((v+.1)*1.75)-.24*spots+.19*flank-.38*opening+.031*throat+.024*rough;
    return [x,y,z,tone];
  });
  // Thin removable abdominal wall. The lip matches the concave trunk surface.
  const wall=loft(42,96,(t,a)=>{
    const r=sin(PI*t), y=-6+42.7*r*sin(a);
    const [w,d,z]=contour(y), u=.877*r*cos(a);
    return [w*u,y,z+d*sqrt(1-u*u)+.08+.6*cos(PI*t)+.08*bell(u,.04),
      .978+.012*cos(5*a)*r-.047*bell(u,.035)];
  });
  return {trunk,wall};
}

// Radially shaped eye and eardrum surfaces face dorsolaterally. A single
// selectable mesh includes both the dark pupil and the lighter iris.
function disk(s,[x,y,z],rx,ry,d,theta,eye=false){
  return loft(36,64,(q,a)=>{
    const r=sin(PI*q), depth=cos(PI*q), u=rx*r*cos(a),v=ry*r*sin(a);
    const pupil=eye && depth>0?smooth((1.04-Math.hypot(u/(rx*.76),v/(ry*.285)))*14):0;
    const ring=eye?bell(r-.78,.055):bell(r-.84,.07);
    const tissue=eye ? .72+.17*sin(29*a)*r+.22*ring:.65+.3*ring-.1*r;
    const h=d*depth+.18*ring*(depth>0?1:0);
    return [s*(x+u*cos(theta)+h*sin(theta)),y+v,z+u*sin(theta)-h*cos(theta),mix(tissue,.055,pupil)];
  });
}
function exterior(add){
  const {trunk,wall}=skin();
  const surface=(id,name,en,color,shapes,anchor)=>add(id,name,en,"surface",color,shapes,anchor);
  const lids=both(s=>strand(t=>{
    const a=PI*(.03+1.02*t), u=8.4*cos(a);
    return [s*(24.7+u*cos(.82)+1.7),52+8.1*sin(a),-7.5+u*sin(.82)-1.52];
  },t=>1.22+1.48*sin(PI*t),32,12,.75));
  surface("skin","头部与躯干皮肤","Head and trunk skin","#cbd994",[trunk,...lids],[1,48,12]);
  surface("wall","腹壁","Ventral body wall","#d6d99a",[wall]);
  surface("mouth","口裂","Mouth opening","#7b5e44",[
    strand(t=>{
      const x=(t-.5)*64, y=69.9-23*pow(abs(x)/32,2.64);
      const [w,d,z]=contour(y);
      return [x,y,z+d*sqrt(max(.0001,1-(x/w)**2))-.15];
    },t=>.47+.16*sin(PI*t),72,8),
  ],[0,70,1]);
  surface("eye","眼","Eyes","#e2ad4b",both(s=>disk(s,[24.7,52,-7.5],8.6,8.3,7.2,.82,true)),[30,55,-7]);
  surface("tympanum","鼓膜","Tympanic membranes","#bfa66b",both(s=>disk(s,[30.2,36.5,-4],5.5,5.6,2.5,1.16)),[32,37,-4]);
  surface("nares","外鼻孔","External nares","#655238",both(s=>oval([s*9.3,64.6,-7.6],[1.15,1.7,.92],-.2*s,1,14)),[9,64,-7]);

  // A single cross-section sweep spans each flexed joint. Vary the
  // radius along arc length for the muscle bellies and joint folds.
  const limb=(s,path,radii,n=40)=>{
    const r=profile(radii);
    const result=strand(point(s,path),(t,a)=>r(t)[0]*(1+.047*sin(3*a+t*4)+.025*cos(6*a)),n,28);
    for(let k=0;k<result.tone.length;k++){
      const x=result.p[k*3]*s,y=result.p[k*3+1],z=result.p[k*3+2];
      const band=smooth(4*(sin(.34*y-.29*x+.7*cos(.23*x+.1*y))-.55));
      const v=smooth(.51-.115*z);
      result.tone[k]=.95-v*(.18+.24*band)+.023*sin(.46*x+.25*y);
    }
    return result;
  };
  surface("forelimbs","前肢","Forelimbs","#c7d38c",both(s=>
    limb(s,[[22,25,-2],[34,22,-2],[43,16,-1],[48,15,-.3],[53,17,1],[59,25,2],[64.7,37.5,3]],
      [[0,5],[.22,7.1],[.44,6],[.54,4.9],[.72,6.2],[.87,4.8],[1,2.8]],68)
  ),[57,22,7]);
  surface("hands","前掌与四指","Hands and fingers","#d0d78d",paired(s=>{
    const fingers=[[57,53],[67,60],[81,56],[86,44]];
    return [oval([s*66.3,39.5,3],[5.3,7.6,3.4],-s*.56,.91),
      ...fingers.flatMap(([x,y],i)=>{
        const x0=61.9+i*2.9,y0=41.8-i*.58,dx=x-x0,dy=y-y0;
        return [strand(point(s,[[x0,y0,3.4],[x0+dx*.36,y0+.36*dy,4.6],[x0+dx*.74-.65,y0+.74*dy,3.5],[x,y,3]]),
          t=>1.68-.85*t+.21*bell(t-.66,.13),20,10,.87),
          oval([s*x,y,3],[1.07,1.17,.86],0,.95,9)];
      }),
    ];
  }),[66,42,6]);
  surface("hindlimbs","后肢","Hindlimbs","#c1d18b",paired(s=>[
    limb(s,[[13,-40,-2],[26,-35,-1],[46,-24,1],[56,-22,3],[64,-25,3],[67,-32,2.5],
      [64,-40,2],[56,-53,.2],[42,-69,-2],[33,-79,-1]],
      [[0,6.4],[.13,12.5],[.26,14.45],[.39,11.4],[.48,7.75],[.55,8],[.68,10.9],[.85,7.8],[1,4.68]],114),
    oval([s*33,-79.7,-1],[5.25,5.3,4.9],-.8*s,.89),
  ]),[45,-25,16]);

  const feet=[],web=[];
  for(const s of sides){
    feet.push(limb(s,[[32.8,-80,-1],[37,-85,-1],[48,-91,-.5],[58,-96,1]],
      [[0,4.25],[.25,5.6],[.72,5.4],[1,4.15]],34));
    feet.push(oval([s*59,-96,1],[10,7.5,4.8],-.46*s,.87));
    // Inner to outer, with the fourth toe longest. Each web has a free,
    // concave leading edge and two thin faces sharing the same toe paths.
    const toes=[[57,-118],[67,-125],[80,-128],[96,-124],[95,-107]].map(([x,y],i)=>{
      const x0=54+i*2.65,y0=-100+2.06*i;
      return t=>[s*(mix(x0,x,t)+1.3*sin(PI*t)),mix(y0,y,t)+1.5*sin(PI*t),
        1+.9*sin(1.72*PI*t+i*.5)+1.35*(1-t)];
    });
    for(const [j,toe] of toes.entries()){
      feet.push(strand(toe,t=>1.92-.99*t+.25*bell(t-.51,.1)+.13*bell(t-.83,.06),25,10,.9),
        oval(toe(1),[1.1,1.07,.89],0,.91,10));
      if(j>0)web.push(patch(16,12,(t,f,side)=>{
        const q=t*(.87-.23*sin(f*PI))+.05;
        const a=toes[j-1](q),b=toe(q);
        return [mix(a[0],b[0],f),mix(a[1],b[1],f),
          mix(a[2],b[2],f)-.78*sin(f*PI)*sin(PI*t)+side*(.25-.12*t),.87+.1*sin(f*PI)];
      }));
    }
  }
  surface("feet","后足与五趾","Hind feet and toes","#c9d28c",feet,[79,-119,2]);
  surface("web","趾蹼","Interdigital webbing","#a4b966",web,[76,-111,0]);
}


// Smooth asymmetric lobes with a selectable colour channel and rounded poles.
function lobe([x,y,z],[rx,ry,rz],skew=0,lean=0,taper=.15,texture=shade,detail=34){
  return loft(detail,Math.round(detail*1.4),(t,a)=>{
    const h=-cos(PI*t),r=sin(PI*t),u=r*cos(a),v=r*sin(a);
    const factor=1+taper*h+.025*sin(3*a+4*t)*r;
    return [x+skew*h+rx*u*factor,y+ry*h+lean*u,z+rz*v*factor,texture(t,a)];
  });
}
function cardiopulmonary(add){
  for(const side of sides){
    const left=side>0,cn=left?"左":"右",en=left?"Left":"Right",id=left?"l":"r";
    const sacs=(t,a)=>{
      const r=sin(t*PI),u=cos(a)*r,v=sin(a)*r,h=cos(t*PI);
      const cell=sin(u*16+v*9+h*5)*cos(36*t+2*sin(4*a));
      const f=1+.13*h+.023*cell*r;
      return [side*(14.3+2.6*h+7.5*u*f),13.1-14.5*h,1+6.3*v*f-.9*h,.9+.107*cell];
    };
    const lungs=[loft(55,70,sacs)];
    for(const [j,angle] of [1.38,1.72].entries()){
      const line=(t,a)=>{
        const [x,y,z]=sacs(t,a);
        return [x,y,z-.12];
      };
      lungs.push(strand(t=>line(.21+.61*t,angle+.16*sin(PI*t)),t=>.32-.16*t,24,7,.57));
      for(let i=0;i<4;i++){
        const start=.785-.115*i;
        const branch=t=>[start-.142*t+.013*sin(t*PI*2),angle+.16*sin(PI*start)+(j?1:-1)*t*(.87+.06*i)];
        lungs.push(strand(t=>line(...branch(t)),t=>.225-.11*t,14,7,.65));
        for(const [k,f] of [.39,.71].entries()){
          const [u,v]=branch(f);
          lungs.push(strand(t=>line(u-(k?-.048:.085)*t,v+(j?1:-1)*(.22*t+.08*sin(PI*t))),
            t=>.154-.07*t,8,6,.72));
        }
      }
    }
    add("lung-"+id,cn+"肺",en+" lung","heart","#e99987",lungs,[side*14,20,7]);
    add("atrium-"+id,cn+"心房",en+" atrium","heart",left?"#d56661":"#9b6377",
      [lobe([side*4.2,24,8.1],[4.7,4.2,3.8],side*.82,-side*.58,.08)], [side*5,25,11]);
  }
  add("ventricle","心室","Ventricle","heart","#ce493e",[
    lobe([0,18.4,10.4],[5.8,6.83,4.2],-.52,.55,.54,
      (t,a)=>.95+.03*sin(15*a+8*t)-.1*bell(t-.8,.045),44),
  ],[.5,17,14]);
  add("outflow","动脉圆锥与动脉干","Conus and arterial trunk","heart","#ee8873",[
    strand([[-4.4,20.5,11.5],[-3.6,22.8,13.3],[-1,25,13],[0,28.6,10.9]],t=>1.1+.47*sin(t*PI),30,14),
    ...both(s=>strand(point(s,[[0,28.5,11],[3.5,30.7,9.7],[7,31,6.5],[10,30,2.5]]),t=>1.23-.44*t,24,12)),
  ],[0,28,12]);
}

function digestive(add){
  const organ=(id,name,en,color,shapes,anchor,extra)=>add(id,name,en,"digest",color,shapes,anchor,extra);
  // Ventrally convex lobes with tapered edges. Varying the lower margins
  // preserves a view of the gallbladder and the left-sided stomach.
  const leaf=(x,y,z,w,d,h,skew,tilt,tip)=>loft(48,62,(q,a)=>{
    const v=-cos(PI*q), r=pow(sin(PI*q),.72);
    const u=r*cos(a),k=r*sin(a),top=1+.24*v;
    return [x+skew*v+u*w*top-.07*w*r*r, y+d*v+tilt*u+tip*u*u,
      z+h*k*(1+.28*v)-1.4*u*u-1.75*v*v-.7*v+.24*sin(3*a+q*3)*r,
      .96+.015*cos(5*a+3*q)+.011*sin(12*a-5*q)];
  });
  organ("liver","肝脏","Liver","#a65343",[
    leaf(-11.6,4.7,10.1,9.83,11.8,4.75,.65,1.62,.52),
    leaf(.78,3.5,12.3,8.9,10,3.88,-2.48,.76,.18),
    leaf(10.55,6.8,9.42,8.3,8,3.71,-1.04,-2.7,1.3),
  ],[-10,4,14]);
  organ("gallbladder","胆囊","Gallbladder","#79ad55",[
    lobe([-5.1,-1.3,6.8],[2.6,4.95,2.55],1.55,0,-.34),
  ]);
  organ("esophagus","食管","Esophagus","#df9879",[
    strand([[1,31,-4.2],[3,24,-4.8],[7,17,-4],[9.5,10.5,-1]],t=>2.6+.8*t,38,16),
  ]);
  organ("stomach","胃","Stomach","#f0ba97",[
    strand([[9.35,10.9,-1.25],[14.4,5,-.3],[17.7,-3,1.15],[18.1,-10,2.1],[14.6,-16.7,2.4],[10.6,-18,2.4]],
      (t,a)=>(2.02+3.7*bell(t-.45,.4)+.8*(1-t))*(1+.036*sin(7*a+8*t)),58,28,shade),
  ],[18,-8,7]);
  organ("duodenum","十二指肠","Duodenum","#e9a373",[
    strand([[10.9,-18,2.4],[7.6,-17.6,2.5],[5.9,-13.3,2.1],[5.8,-6,.04],[3,-3,-.7],[-2,-5,.5]],
      t=>2.23+.29*sin(PI*t),42,18,shade),
  ],[6,-11,4.3]);
  organ("pancreas","胰腺","Pancreas","#edc362",[
    lobe([10.3,-10.5,4.42],[1.6,5.55,1.3],.67,-.19,.08,shade),
    ...Array.from({length:9},(_,i)=>oval([9.6+i*.15+sin(i*3)*.73,-15+i*1.08,5.23],
      [1.25,.79,.92],.58*sin(i*3),.92,9)),
  ]);
  // Folded ileum with successive bends staggered in depth. Deliberately fewer
  // loops than a specimen so a learner can follow the entire continuous path.
  organ("intestine","小肠（回肠）","Ileum","#df8d67",[
    strand([[-1.8,-4.9,.4],[-6.3,-7.3,1.2],[-12.5,-7.4,2.2],[-16.4,-10.6,3.5],
      [-14,-14,4.8],[-8,-13.8,5.6],[-3.2,-12.4,5.8],[.3,-14.7,6.2],
      [-2,-18.6,6.8],[-8.8,-19.4,6.8],[-14,-20.5,6],[-14.2,-24.2,4.6],
      [-10,-26.3,4.8],[-4.2,-24.2,5.6],[2,-23.3,6.4],[9.4,-23.8,5.4],
      [11.8,-27.4,3],[8.2,-30.4,2.4],[3.5,-29,1.8],[1.2,-26,-.8]],
      (t,a)=>2.45+.12*cos(36*t)+.064*sin(8*a+30*t),178,18,shade),
  ],[-6,-19.5,9]);
  organ("spleen","脾脏","Spleen","#96405a",[
    oval([-4,-8.6,4.4],[2.35,2.23,2.2],0,.98,22),
  ]);
  organ("rectum","直肠","Rectum","#cb8368",[
    strand([[1.2,-26,-.8],[-.75,-30,-.9],[-.85,-35,-.85],[0,-40,-1.2]],
      t=>2.32+1.04*sin(PI*t),30,16,shade),
  ],[0,-34,2]);
  organ("cloaca","泄殖腔","Cloaca","#b96658",[
    lobe([0,-42.5,-.6],[2.6,4.31,2.42],0,0,.05),
  ],[0,-45,1.5],["urinary"]);
}

function urinary(add){
  const organ=(id,name,en,color,shapes,anchor)=>add(id,name,en,"urinary",color,shapes,anchor);
  organ("kidneys","肾脏","Kidneys","#99494b",both(s=>
    lobe([s*7.7,-16.2,-8.1],[4.5,15.6,2.55],s*1.5,-s,.17,
      (q,a)=>.95+.047*sin(57*q+1.8*sin(5*a)),48)),[8,-15,-5]);
  organ("ureters","输尿管","Ureters","#e8bd8e",both(s=>
    strand(point(s,[[12,-12,-7.4],[11.45,-20,-7],[9.3,-27,-6.2],[6.4,-33.4,-5.4],[1,-41,-1.3]]),
      t=>.62-.15*t,42,10)),[7,-32,-5]);
  organ("bladder","膀胱","Urinary bladder","#e3ca89",[
    ...both(s=>lobe([s*4.6,-36.5,4.6],[5.2,5.95,2.26],s*2.45,-s,.15)),
    strand([[0,-41,-.5],[0,-41,2.7],[0,-38.8,4.27]],t=>1.5+.5*t,14,12),
  ],[5,-36,6]);
  organ("fat","脂肪体","Fat bodies","#ecc351",paired(s=>
    Array.from({length:5},(_,i)=>{
      const y=8-i*2.68;
      return strand(point(s,[[10,-8,-6.8],[13+i,-5.7-i*.62,-5.8],[14.3+i*1.7,y-2.3,-4.1],[15.4+i*1.7,y,-3.7]]),
        t=>.5+.69*sin(PI*t),21,9,.94);
    })),[18,-1,-3]);
}

export function frog(){
  const parts=[],tones=[];
  function add(key,name,en,group,color,shapes,anchor,extra=[]){
    const id="frog-"+key,system="frog-"+group;
    const tags=["frog",system,...extra.map(s=>"frog-"+s)];
    if(key!=="wall")tags.push("frog-overview");
    const p={id,name,en,species:"frog",source:"illustration",system,tags,color,file:"frog-study",...merge(shapes)};
    describe(p);
    if(anchor){
      let score=Infinity;
      for(let i=0;i<p.p.length;i+=3){
        const d=(p.p[i]-anchor[0])**2+(p.p[i+1]-anchor[1])**2+(p.p[i+2]-anchor[2])**2;
        if(d<score){
          score=d;
          p.point=Array.from(p.p.subarray(i,i+3),v=>Math.round(v*100)/100);
        }
      }
    }
    if(!frogFacts[id]||!frogPosterGroups[system]?.(p))throw Error("Missing frog structure mapping: "+id);
    parts.push(p);
    tones.push(shapes.flatMap(m=>m.tone));
  }
  exterior(add);
  cardiopulmonary(add);
  digestive(add);
  urinary(add);
  // Avoid a permanent dark shadow from the movable abdominal wall. Organ
  // systems receive separate fill light so dorsal structures remain legible.
  const visible=p=>p.id!=="frog-wall";
  const outer=p=>p.system==="frog-surface" && visible(p);
  bake(parts.filter(outer),18);
  bake(parts.filter(p=>!visible(p)),8);
  bake(parts.filter(p=>visible(p)&&!outer(p)),24);
  for(const [i,p] of parts.entries()){
    const light=tones[i], fill=outer(p) ? .15 : .37;
    if(light.length!==p.ao.length||!light.every(Number.isFinite))throw Error("Bad frog shading: "+p.id);
    for(let j=0;j<p.ao.length;j++)p.ao[j]=Math.round(255*sat((fill+(1-fill)*p.ao[j]/255)*light[j]));
  }
  return parts;
}
