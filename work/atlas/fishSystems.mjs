import {profile,loft,patch,strand,oval,smooth,mix,bell} from "./fishGeometry.mjs";
import {body} from "./fishBody.mjs";
const {PI,sin,cos,min,abs} = Math;
const height=x=>3+13.5*bell(x+70,109)-1.7*smooth((x-40)/62);

export function axial(add){
  const vertebrae=[],ribs=[],muscle=[];
  // The centra lie on a gently curved axis. A neural arch above each
  // centrum leaves a canal for the spinal cord. Posteriorly, ventral
  // processes replace the abdominal ribs.
  const spacing=6.52;
  for(let j=0;j<36;j++){
    const x=-115+spacing*j,y=height(x),s=1-.31*smooth((x-22)/95);
    vertebrae.push(loft(10,14,(u,a)=>{
      const dx=-cos(PI*u)*spacing*.492;
      const w=s*(2.6+1.17*bell(abs(2*u-1)-.68,.23))*min(1,3.5*sin(PI*u));
      return [x+dx,height(x+dx)+w*cos(a),w*sin(a),.84+.16*abs(2*u-1)];
    }));
    vertebrae.push(strand(q=>[x+.95*sin(PI*q),y+s*(2+5*sin(PI*q)),2.29*s*cos(PI*q)],1.08*s,9,7));
    const reach=smooth((x+115)/33)*(1-smooth((x-89)/35));
    const tipX=x+6+9*reach;
    const tipY=y+6*s+reach*(body(tipX)[0]-y-9)*.78;
    vertebrae.push(strand([[x+.78,y+5.8*s,0],[x+3.6,y+6*s+(tipY-y-6*s)*.38,.3],[tipX,tipY,0]],q=>1.31*(1-q)+.29,6,7));
    if(x>31){
      vertebrae.push(strand([[x,y-1,0],[x+2,y-6,0],[min(117,x+7),mix(y,body(min(117,x+9))[1],.46),0],[min(119,x+13),mix(y,body(min(119,x+13))[1],.81),0]],q=>1.37*(1-q)+.25,7,7));
    }else if(x>=-100){
      for(const sign of [-1,1]){
        // The opened flank keeps short rib stumps. At the rear of the
        // cavity two arches remain at full length for comparison.
        const extent=sign<0||x>21?1:.25;
        const shift=17+7*bell(x+30,50);
        ribs.push(strand(t=>{
          const q=t*extent,xx=x+shift*q,yy=mix(y-1,body(xx)[1]*.8,q**1.56);
          return [xx,yy,sign*(1.4+body(xx)[2]*.82*sin(q*PI*.87))];
        },q=>1.48-q*extent*1.14,extent<1?5:13,8));
      }
    }
  }
  // Expose the orderly chevron-shaped myotomes on the deep side of
  // the cut. Each segment has its own rounded, ribbed medial face.
  for(const d of [-1,1]){
    const count=d>0?23:7;
    for(let j=0;j<count;j++){
      muscle.push(patch(8,18,(u,v,side)=>{
        const t=(j+u)/count;
        const x=mix(d===1?-124:39,106,t)+(-7.2*sin(PI*v*1.35)+3.8*v)*(1-.61*t)+
          (d>0?7:3)*(1-v)*(1-t)**5;
        const limit=d>0?body(x)[0]:body(x)[1],y=mix(height(x)+d*3,limit*.979,v);
        const depth=body(x)[2]*(1-.64*v*v);
        const bulge=sin(PI*u)**.45;
        const z=side===1?-1.63+depth*(.046*bulge+.009*cos(v*PI*19)):-depth*.59;
        return [x,y,z,.63+.27*bulge+.06*sin(PI*v*20+u*3)+.05*cos(j*2)];
      }));
    }
  }
  add("spine","脊柱","Vertebral column","motion","#f2dbad",vertebrae,[25,10,3]);
  add("ribs","肋骨","Ribs","motion","#eac999",ribs,[39.9,-13,22]);
  add("muscle","躯干肌","Segmental muscles","motion","#d17761",muscle,[-21,38.2,-.5]);
}

export function nerves(add){
  const optic=[],brain=[];
  for(const s of [-1,1]){
    optic.push(strand([[-155,2,s*13],[-151,3,s*7],[-143,8,s*.85],[-136,13,-s*3]],q=>1.33-.42*q,22,10));
    brain.push(oval([-141,14,s*2.7],[5.1,3.9,3.06],.18,.87,15));
    brain.push(oval([-133,15.8,s*3.4],[5.65,5.28,4.2],.15,1,19));
    brain.push(oval([-124.5,16.8,s*2.5],[5.6,3.9,3],.16,.92,15));
  }
  brain.push(oval([-127.5,20.45,0],[4.56,3.59,4.65],.1,.89,17));
  brain.push(strand([[-130,15,0],[-121,15.7,0],[-115,18.7,0]],q=>3.28-1.85*q,15,10));
  const cord=strand(q=>{
    const x=-116+230*q;
    return [x,height(x)+4.78*(1-.31*smooth((x-22)/95)),0];
  },q=>1.45-.76*q,65,9);
  add("brain","脑","Brain","senses","#e4b6bb",brain,[-133,17,8]);
  add("optic","视神经","Optic nerves","senses","#f7d788",optic,[-147,6,4]);
  add("cord","脊髓","Spinal cord","motion","#efc572",[cord],[-59.4,21.2,1.3]);
}

export function viscera(add){
  // Carp have two chambers linked at a narrow waist. The pneumatic duct
  // originates on the posterior chamber and leads forward to the oesophagus.
  const sac=profile([
    [-94,-7,0,0],[-93.6,-6.9,2.4,2.85],[-91,-6,6,7],[-83,-5,10.8,10.8],[-68,-5,12.6,14.2],
    [-51,-5.6,10.5,13],[-41,-6,6.5,8.4],[-36,-6.7,2.8,3.2],
    [-31,-7,4.7,6.1],[-22,-6.9,8.2,10.3],[-8,-6.5,9.65,11.4],[9,-7.1,8.4,9.7],
    [21,-9,6.4,6.7],[29,-12,3.3,4],[32.72,-13.6,1.04,1.4],[33,-13.6,0,0],
  ]);
  const bladder=loft(88,32,(q,a)=>{
    const x=-94+127*(.5-.5*cos(PI*q)),[y,ry,rz]=sac(x);
    const ripple=1+.012*sin(6*a+q*7)+.009*cos(a*11+q*3);
    return [x,y+ry*ripple*cos(a),rz*ripple*sin(a),.97+.03*sin(a*8+q*8)];
  });
  const duct=strand([[-25,-12.7,3],[-29,-16,6],[-41,-17,9],[-62,-19.8,10],[-81,-19,11],[-92,-17.8,9]],
    q=>1.24+.45*bell(q-.91,.12),35,10);
  const kidneys=[];
  for(const s of [-1,1]){
    kidneys.push(loft(76,18,(q,a)=>{
      const x=-107+142*(.5-.5*cos(PI*q)),f=bell(x+36,8),h=bell(x+98,7);
      const w=(2.72+3.15*f+2.51*h)*(1+.1*sin(x*.54)+.04*sin(3*a+x*.3))*min(1,4*sin(PI*q));
      return [x,height(x)-6.45-3.86*f-1.74*h+w*cos(a),s*(4.2+1.5*f)+w*sin(a)*1.16];
    }));
  }
  const gullet=strand([[-115,-7,-3],[-106,-11,1],[-98,-17,6],[-89,-21,7]],q=>3.7+.59*q,22,14);
  const gut=strand([
    [-89,-21,7],[-78,-24,7],[-59,-26.9,6],[-36,-25,5],[-21,-23.8,2],[-11,-25,2],
    [-10,-31,3],[-24,-36,4],[-49,-37,3],[-62,-41,1],[-58,-47,-4],[-39,-47,-7],
    [-21,-41,-8],[-1,-34,-7],[11,-25,-6],[15,-21,0],[10,-20,8],[1,-26,10.7],[-7,-38,11.1],
    [-18,-44,9],[-33,-45,7],[-39,-44,13],[-32,-37,15],[-17,-33,17.7],[-6,-34,19.9],[2,-35,18],
    [12,-35,9],[23,-28,5],[31,-29,1],[36,-38,0],[37,-45,0],
  ],(q,a)=>(5.28-1.88*q)*(1+.025*sin(q*PI*51)+.016*sin(a*6+37*q)),224,18);
  const liver=[];
  for(const [x,y,z,rx,ry,rz,tilt] of [
    [-92,-28,-5,17,17,13,-.40],[-80,-34,0,21,13,10,-.14],[-93,-30,10,14,13,9,-.87],
    [-79,-35,10,18,8,8,-.22],[-61,-38,-6,20,11,7,.11],[-45,-26,-11,25,9,6,.12],
    [-2,-25,-10,19,8,6,.11],
  ]){
    liver.push(loft(23,22,(u,a)=>{
      const dx=-cos(PI*u)*rx,w=sin(PI*u)*(1+.06*sin(3*a+4*u)+.036*cos(5*a+7*u));
      const dy=cos(a)*w*ry;
      return [x+dx*cos(tilt)-dy*sin(tilt),y+dy*cos(tilt)+dx*sin(tilt),z+w*rz*sin(a)];
    }));
  }
  const bile=[oval([-81,-27.3,16.8],[5.7,3.9,3.3],.31,1,17),
    strand([[-79,-26,16.9],[-75,-24,14],[-74,-23.4,9]],1.1,13,8)];
  add("bladder","鳔","Swim bladder","viscera","#cfebf4",[bladder],[-64,-6,14]);
  add("kidney","肾","Kidneys","viscera","#ac5267",kidneys,[-36,6,12]);
  add("duct","鳔管","Pneumatic duct","viscera","#9dcedc",[duct],[-47,-18,10]);
  add("liver","肝胰腺","Hepatopancreas","viscera","#a94f3f",liver,[-94,-30,19]);
  add("esophagus","食管","Oesophagus","viscera","#df8a62",[gullet],[-102.9,-11.6,6.8]);
  add("intestine","肠","Intestine","viscera","#eea37b",[gut],[-13,-33,22]);
  add("gallbladder","胆囊","Gallbladder","viscera","#95b55f",bile,[-81,-27,20]);
}


export function branchial(add){
  const arches=[],filaments=[],rakers=[],incoming=[],outgoing=[];
  // Four respiratory arches on either side. Arc parameter runs from the
  // ventral root up to the dorsal end. Only the gross filaments are modelled.
  for(const s of [-1,1])for(let k=0;k<4;k++){
    const arc=t=>[-134+5.22*k+8.7*sin(PI*t)+1.1*t,-23.5+34*t+1.1*k*(1-2*t),
      s*(5.1+10.6*sin(PI*t)-k*(1+2.13*sin(PI*t)))];
    arches.push(strand(arc,t=>1.23+.62*sin(PI*t),26,10));
    const count=25-k;
    for(const side of [-1,1])for(let i=0;i<count;i++){
      const t=(i+.48+.12*side)/count,[x,y,z]=arc(t),width=7.65+5.9*sin(PI*t)-k*.66;
      const angle=1.03*(t*2-1);
      filaments.push(strand(q=>[x+q*width*cos(angle),y+q*width*sin(angle)-1.1*sin(q*PI),
        z+s*(side*(.4+q*1.44)+2.85*sin(q*PI*.7))],
        q=>.64+.17*sin(PI*q)-.32*q**5,5,6,side===1?1:.76));
    }
    for(let i=0;i<14;i++){
      const t=(i+.58)/14,[x,y,z]=arc(t),r=3.32+2.46*sin(PI*t);
      rakers.push(strand(q=>[x-r*q,y+1.16*q-1.50*q*q,z+s*(.24-1.6*q)],q=>.94-.85*q,4,6));
    }
    incoming.push(strand([[-130,-30.4,0],[-136+k*5,-28.9,s*3.85],arc(0)],.98,12,8));
    outgoing.push(strand([arc(1),[-130+5*k,12.8,s*3.7],[-118+4*k,11,s*1.4]],.96,11,8));
  }
  const heart=[
    oval([-114,-34,3],[8.13,6.53,6.93],-.31,1),
    oval([-111,-28.1,1],[7.18,5.55,5.66],.13,.55),
    oval([-105,-29,0],[4.53,3.58,4.14],-.47,.42,15),
    oval([-121,-31.9,2],[5.95,3.88,4.29],-.42,1.33,16),
  ];
  incoming.push(strand([[-122,-31.6,2],[-126,-31.35,1],[-130,-30.4,0],[-136,-29.2,0]],q=>1.87-.64*q,18,9));
  outgoing.push(strand([[-118,11,0],[-109,11.2,0],[-101,11.7,0],[-90,11.8,0]],q=>1.09+.69*q,23,10));
  add("gills","鳃弓","Gill arches","breath","#f3cbaf",arches,[-125,-6,17]);
  add("filaments","鳃丝","Gill filaments","breath","#e5534d",filaments,[-116,-8,20]);
  add("rakers","鳃耙","Gill rakers","breath","#f0d69a",rakers,[-129.1,-7.2,14.5]);
  add("heart","心脏","Heart","breath","#dc4850",heart,[-113,-34,10]);
  add("afferent","入鳃动脉","Afferent branchial arteries","breath","#6389c7",incoming,[-129,-31,1]);
  add("efferent","出鳃动脉","Efferent branchial arteries","breath","#e47256",outgoing,[-106,11,2]);
}

