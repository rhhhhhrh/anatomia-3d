import {profile,loft,patch,strand,oval,smooth,mix,bell} from "./fishGeometry.mjs";
const {PI,cos,sin,sqrt,abs,max,min} = Math;
// x increases towards the caudal peduncle. Each transverse section uses
// its own dorsal and ventral limits and half breadth.
export const body = profile([
  [-185,-10,-10,0],[-183,-5,-15,5],[-172,4,-22,13],[-155,19,-31,20],
  [-135,31,-41,24],[-114,42,-50,27],[-88,55,-56,30],[-50,62,-59,32],
  [-21,62,-59,31],[9,57,-55,29],[36,48,-47,25],[63,35,-34,20],
  [92,22,-23,14],[111,18,-18,10],[121,19,-18,7],[124,2,2,0],
]);
const opening=profile([
  [-149,4,3],[-144,17,-15],[-134,24,-30],[-115,34,-43],[-91,46,-50],
  [-45,54,-54],[0,52,-51],[34,41,-41],[68,24,-26],[92,15,-15],[105,8,-8],[110,0,-1],
]);
const openAt=(x,y)=>{
  const [a,b]=opening(x);
  return smooth(min(x+149,110-x,a-y,y-b)/4.4);
};
const halfZ=(x,y)=>{
  const [a,b,r]=body(x);
  return r*sqrt(max(0,1-((2*y-a-b)/(a-b||1))**2));
};
const tone=(x,h)=>1.04-.76*smooth((h+.58)/1.56)-.10*bell(h-.01,.09)+.03*sin(x*.11);
const sideY=x=>1+4*bell(x+96,38)-2*bell(x-13,54);

// One intact flank and a deep, rounded opening towards the viewer. A
// matching removable plate closes the opening for external observations.
function shell(add){
  const base=[loft(192,108,(t,a)=>{
    const x=-185+309*(.5-.5*cos(PI*t)),[top,low,w]=body(x),h=cos(a);
    const y=mix(low,top,.5+.5*h),cut=sin(a)>0?openAt(x,y):0;
    return [x,y,sin(a)*w*(1-1.81*cut),mix(tone(x,h),.29,cut)+.1*sin(PI*cut)];
  })];
  const wall=[patch(132,50,(u,v,s)=>{
    const x=mix(-149.7,110.7,u),[a,b]=opening(x),[top,low]=body(x);
    const y=mix(b-1.35,a+1.35,v),z=halfZ(x,y);
    return [x,y,z+(s>0?.23:-1.35),tone(x,(2*y-top-low)/(top-low))];
  })];
  // Convex scale caps in staggered rows, set into the shell at their roots.
  for(const s of [-1,1])for(let row=-6;row<=6;row++){
    for(let j=0;j<32;j++){
      const x=-98+j*6.86+(abs(row)%2)*3.43+max(0,abs(row)-4)*1.45;
      const [hi,lo]=body(x),h=(row*.123),height=(hi-lo)*.069;
      const y=mix(lo,hi,(1+h)*.5);
      if(x>116||x< -100+7*h*h)continue;
      const plate=loft(5,8,(t,a)=>{
        const dx=-cos(PI*t)*4.6,dy=height*sin(PI*t)*cos(a);
        const sx=x+dx,sy=y+dy,sz=halfZ(sx,sy);
        const raised=.2+.61*sin(PI*t)*sin(a)+.18*t;
        return [sx,sy,s*(sz+raised),tone(sx,h)*(.92+.18*t+.04*sin(j*17+row*11))];
      });
      (s>0&&x<115?wall:base).push(plate);
    }
  }
  const covers=[];
  for(const s of [-1,1]){
    const cover=loft(28,40,(u,a)=>{
      const y= -8+32*sin(PI*u)*cos(a),x=-124-23*cos(PI*u)-.12*y+.75*cos(a)*sin(2*PI*u);
      const dz=sin(PI*u)*sin(a);
      return [x,y,s*(halfZ(x,y)+.18+2.3*dz),(.88-.34*smooth((y+17)/40))*(1-.4*bell(u-.91,.039))];
    });
    (s>0?covers:base).push(cover);
    base.push(oval([-167,4,s*11.45],[1.8,.9,.83],.25,.045,10));
  }
  const line=[];
  for(const s of [-1,1]){
    const dest=s>0?line:base;
    dest.push(strand(q=>{
      const x=-100+217*q,y=sideY(x);
      return [x,y,s*(halfZ(x,y)+.80)];
    },.42,70,7,s>0?.83:.22));
    for(let j=0;j<32;j++){
      const x=-98+j*6.86,y=sideY(x);
      dest.push(oval([x,y,s*(halfZ(x,y)+.91)],[1.12,.81,.42],0,s>0?.38:.06,6));
    }
  }
  const shellColor="#b3cccc";
  add("body","体壁与鱼鳞","Body wall and scales","surface",shellColor,base,[108.1,15.7,5.3]);
  add("wall","近侧体壁","Removable flank","surface",shellColor,wall,[0,29,29],"",false);
  add("operculum","鳃盖","Operculum","surface","#bbcfc9",covers,[-114,5,28],"",false);
  add("lateral","侧线","Lateral line","surface","#37585e",line,[17.7,-.7,28.9],"",false);
}

function face(add){
  const lips=[],barbels=[],eyes=[];
  // The near wall of the buccopharyngeal cavity is omitted. Its concave
  // floor leads from the lips, past the gill arches, into the gullet.
  const lumen=profile([
    [-184,-9.6,-12.5,1],[-170,-6,-18,6],[-151,-2,-22,10],
    [-140,4,-23,11],[-131,7,-22,9],[-120,1,-14,5],[-114,-4,-10,3],
  ]);
  lips.push(patch(40,20,(u,v,s)=>{
    const x=mix(-184,-114,u),[a,b,w]=lumen(x);
    const h=2*v-1,k=.26+.43*h*h+.04*sin(31*v+4*u);
    return [x,mix(b,a,v),w*(.81*h*h-.65)+.85*s-.9,k];
  }));
  for(const d of [0,1])lips.push(strand(q=>{
    const x=mix(-184,-115,q),[a,b,w]=lumen(x);
    return [x,d?a:b,.16*w-.52];
  },t=>.93+.87*sin(PI*t),28,9,.69));
  for(const s of [-1,1]){
    const corner=q=>[-185+17*q*q,-11-1.7*sin(PI*q)+.37*q, s*12.75*q];
    lips.push(strand(corner,q=>1.45-.75*q,20,9,.062));
    for(const d of [-1,1])lips.push(strand(q=>{
      const [x,y,z]=corner(q);
      return [x+.4*q,y+d*(1.9-1.1*q),z];
    },q=>1.45-.75*q,20,10,d===1?.78:.97));
    barbels.push(strand([[-177,-10,s*11],[-182,-15,s*14],[-183,-19,s*16],[-180,-23,s*16]],q=>1.28-1.06*q,18,9));
    barbels.push(strand([[-168,-9,s*14],[-169,-15,s*18],[-166,-24,s*21],[-158,-29,s*22]],q=>1.45-1.17*q,21,9));
    // Recessed gold iris, dark pupil and orbital rim are one selectable eye.
    const x=-155,y=2,z=17.8;
    eyes.push(oval([x,y,s*z],[9.4,9.1,7.0],0,.08));
    eyes.push(oval([x-.6,y+.2,s*(z+4.3)],[7.65,7.5,3.4],0,(u,a)=>.87+.12*sin(a*12+u*5),32));
    eyes.push(oval([x-1.3,y+.28,s*(z+6.52)],[4.92,4.95,1.86],0,.004));
  }
  add("mouth","口与咽腔","Mouth and pharynx","surface","#e5ad91",lips,[-181,-12,8],"breath");
  add("barbels","口须","Barbels","surface","#d9b884",barbels,[-166,-23,21]);
  add("eye","眼球","Eyes","senses","#f6c46c",eyes,[-156,2,26],"surface");
}

// Curved fin membranes with scalloped margins and tapered supporting rays.
// The paired fins flare away from the midline, so both remain visible below.
function fin(root,tip,rays,camber=1){
  const edge=profile(tip);
  function point(u,v){
    const end=edge(u),a=root(u),ang=sin(v*PI);
    const [x,y,z]=a.map((c,i)=>mix(c,end[i],v));
    const notch=.38*v**6*(1-cos(2*PI*u*rays));
    return [x+ang*(.7-3*u)-notch*(end[0]-a[0])*.027,
      y+ang*(1-1.3*u)-notch*(end[1]-a[1])*.027,
      z+camber*ang*(.65+.45*cos(PI*u))];
  }
  const shapes=[patch(5*rays,10,(u,v,s)=>{
    const [x,y,z]=point(u,v),stripe=cos(2*PI*u*rays);
    return [x,y,z+s*(.52-.30*v+.1*stripe),.5+.24*v+.09*stripe];
  })];
  for(let j=0;j<=rays;j++){
    const u=j/rays,stout=j===0||j===rays;
    shapes.push(strand(t=>point(u,t),q=>(stout?1.14:.83)*(1-.71*q),9,7,1));
    if(!stout){
      for(const k of [-1,1])shapes.push(strand(q=>point(u+.27*k*q/rays,.57+.43*q),q=>.40-.26*q,4,5,.95));
    }
  }
  return shapes;
}
function fins(add){
  const tail=fin(u=>[108+4*cos(2*PI*u),17-34*u,0],[
    [0,185,60,2],[.065,185,55,3],[.24,167,26,1],[.49,154,2,-2],
    [.56,155,-5,-2],[.78,171,-32,0],[.94,183,-53,2],[1,184,-57,3],
  ],20,2);
  const dorsal=fin(u=>{const x=mix(-60,65,u);return [x,body(x)[0]-2,0]},[
    [0,-35,99,-1],[.047,-28,101,0],[.23,-5,85,1.3],[.65,53,66,0],[1,84,44,-1],
  ],19);
  const anal=fin(u=>{const x=mix(41,66,u);return [x,body(x)[1]+1.5,0]},[
    [0,63,-69,1],[.15,69,-69,1],[.8,85,-52,-1],[1,88,-45,-1],
  ],8);
  add("tail","尾鳍","Caudal fin","motion","#cf8357",tail,[153,26,1],"surface");
  add("dorsal","背鳍","Dorsal fin","motion","#b49572",dorsal,[-17,76,2],"surface");
  add("anal","臀鳍","Anal fin","motion","#d49658",anal,[63,-54,2],"surface");
  const chest=[],pelvic=[];
  for(const s of [-1,1]){
    chest.push(...fin(u=>[-98-4*u,-30-16*u,s*(23.6-10.4*u)],[
      [0,-45,-57,s*42],[.22,-49,-62,s*43],[.76,-73,-69,s*39],[1,-89,-61,s*28],
    ],15,3*s));
    pelvic.push(...fin(u=>[-26+14*u,-55+2*u,s*(9+u*1.7)],[
      [0,-5,-83,s*28],[.23,1,-82,s*31],[.82,20,-69,s*28],[1,22,-63,s*22],
    ],9,1.9*s));
  }
  add("pectoral","胸鳍","Pectoral fins","motion","#dfa367",chest,[-77,-53,35],"surface");
  add("pelvic","腹鳍","Pelvic fins","motion","#d79254",pelvic,[0,-71,24],"surface");
}

export function exterior(add){shell(add);face(add);fins(add)}

