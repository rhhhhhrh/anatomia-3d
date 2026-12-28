// Upright, blue-bar domestic pigeon. +Y is up, the bill points to -X
// and the opening faces +Z (the animal's left).
import {bell,loft,mix,oval,patch,plume,profile,smooth,strand} from "./birdGeometry.mjs";
const {PI,cos,sin,sqrt,min,max,abs}=Math;

// Station height, cranial and caudal limits, transverse half-breadth.
const outline=profile([
  [-47,-17,-17,0],[-45,-35,4,11],[-39,-51,27,22],[-31,-64,50,30],
  [-19,-76,75,36],[-8,-82,87,39],[6,-86,77,40],[20,-86,52,38],
  [33,-82,29,34],[45,-78,2,30],[56,-76,-23,25],[67,-77,-36,22],
  [76,-81,-41,21],[83,-90,-41,22],[94,-92,-43,22],[103,-89,-47,19],[109,-84,-51,15],
  [112,-79,-56,11],[114,-74,-62,6.3],[114.9,-70,-66,2.0],[115,-68,-68,0],
]);
const aperture=profile([
  [-39,-24,-23],[-36,-41,7],[-30,-54,33],[-19,-65,57],[-7,-70,68],
  [6,-74,58],[19,-74,40],[30,-72,20],[40,-70,-1],[52,-70,-29],
  [63,-69,-42],[72,-69,-48],[77,-69,-53],[79,-65,-64],
]);
function depth(x,y){
  const [front,back,r]=outline(y);
  return r*sqrt(max(0,1-((2*x-front-back)/(back-front||1))**2));
}
function opening(x,y){
  const [front,back]=aperture(y);
  return smooth(min(y+39,79-y,x-front,back-x)/4.5);
}
const tone=(x,y)=>.90-.53*smooth((y-13-.21*x)/52)-.09*smooth((x+47)/80)
  +.17*bell(x-62,23)*bell(y-6,21)+.026*cos(y*.23+x*.09);
function plumage(add){
  // Both views use the same silhouette. Give the cutaway its own lining
  // so no seam is visible on the complete bird in the exterior view.
  const shell=cutaway=>loft(cutaway?186:108,cutaway?132:84,(u,a)=>{
    const y=34-81*cos(PI*u),[front,back,r]=outline(y);
    const x=mix(front,back,.5+.5*cos(a)),cut=cutaway&&sin(a)>0?opening(x,y):0;
    return [x,y,r*sin(a)*(1-1.85*cut),mix(tone(x,y),.275,cut)];
  });
  const body=[shell(false)];

  // Fine overlapping contour feathers on the breast and rump. These sit
  // on the curved surface, not on a flat illustration facing the camera.
  for(const sign of [-1,1]){
    for(let row=0;row<7;row++){
      for(let i=0;i<9;i++){
        const y0=33-row*8.85+2.12*sin(i*.95+row*.5);
        const f=.023+.057*i+.021*(row%2)+.005*sin(row+i);
        const y1=y0-13.6+i*.47;
        if(y1< -41||f>(row<4?.41:.52-.05*(row-4)))continue;
        body.push(plume((t,h)=>{
          const y=mix(y0,y1,t);
          const [front,back]=outline(y);
          const x=mix(front,back,f+.031*t+.037*h);
          return [x,y,sign*(depth(x,y)+.197),tone(x,y)*(.99+.027*cos(5*i+row))];
        },{rows:8,sides:8,sign,thickness:.29,tip:.34}));
      }
    }
  }
  add("body","头部与躯干覆羽","Head and body plumage","overview","#c4d3e0",body,[-55,-12,26]);
  add("frame","侧剖体壁","Cutaway body wall","inside","#c4d3e0",[shell(true)],[-49,94,13]);

  // Two iridescent feather tracts. Colour is illustrative, not view-dependent.
  for(const green of [true,false]){
    const shapes=[];
    for(const sign of [-1,1]){
      function surface(t,f,offset){
        const y=mix(green?78:52,green?45:25,t)+3*f-4*sin(PI*f)+1.35*cos(4.4*f+1.7*t);
        const [front,back,r]=outline(y);
        const a=-.034+f*2.97, lift=green?1.55*smooth((t-.24)/.39):0;
        const x=mix(front,back,.5-.5*cos(a));
        const z=r*sin(a);
        return [x-(offset+lift)*cos(a),y,sign*(z+(offset+lift)*sin(a))];
      }
      shapes.push(patch(19,38,(u,v,s)=>{
        const [x,y,z]=surface(u,v,s>0?.42:-.42);
        return [x,y,z,.65+.22*sin(PI*v)];
      }));
      for(let row=0;row<3;row++)for(let i=0;i<9;i++){
        const f0=(i+.38+(row%2)*.34)/9;
        shapes.push(plume((t,h)=>{
          const f=f0+.067*h+.019*t;
          const d=row*.30+.45*t;
          const [x,y,z]=surface(d,f,.53+.15*t);
          return [x,y,z,.67+.24*sin(PI*f)+.07*sin(i*5+row*3.6)+.055*t];
        },{sign,rows:7,sides:8,thickness:.33,tip:.34}));
      }
    }
    if(green)add("neck","颈部饰羽","Iridescent neck feathers","overview","#31877d",shapes,[-64,60,22]);
    else add("bib","前胸饰羽","Iridescent breast feathers","overview","#855882",shapes,[-57,39,23]);
  }
}

function face(add){
  const eyes=[],cere=[],bill=[];
  // A compact, gently downcurved bill. Upper and lower halves meet along
  // a darker commissure, with the pale cere over the base of the upper bill.
  const beak=profile([
    [-117,78.7,78.7,78.7,0],[-115,82.1,79.4,78.1,1.6],
    [-110,85.2,80.6,77.3,3.5],[-103,86.1,81.8,77.1,4.9],
    [-94,89.3,82.3,77.2,6.9],[-86,91,81,76.7,8.25],
    [-78,83.5,81.6,79.5,6],[-76,82,82,82,0],
  ]);
  for(const upper of [true,false])bill.push(loft(36,24,(u,a)=>{
    const x=-96.5-20.5*cos(PI*u);
    const [hi,seam,lo,w]=beak(x),v=.5+.5*cos(a);
    const y=upper?mix(seam,hi,v):mix(lo,seam,v);
    return [x,y,sin(a)*w*(upper?1.1-.28*v:.78+.24*v),.78-.48*bell(y-seam,.68)-.20*u];
  }));
  for(const s of [-1,1]){
    bill.push(strand(t=>{
      const x=mix(-115,-78,t),[,y,,w]=beak(x);
      return [x,y,s*w*.92];
    },t=>.18+.30*sin(PI*t),25,7,.14));
    cere.push(oval([-96.2,87.1,s*3.4],[9.1,4.2,4.7],.30,(u,a)=>.95+.042*sin(27*u)*sin(8*a),18));
    cere.push(oval([-99.1,86.2,s*7.66],[2.78,1.1,.42],.31,.045,12));
    const x=-74.6,y=92.1,z=depth(x,y);
    eyes.push(oval([x,y,s*(z-1.27)],[6.94,6.7,4.21],0,.11));
    eyes.push(oval([x,y,s*(z+.58)],[5.89,5.72,3.84],0,(u,a)=>.87+.125*cos(a*9+u*11),26));
    eyes.push(oval([x-.4,y,s*(z+3.56)],[3.18,3.21,1.47],0,.01,18));
    cere.push(oval([x-1.56,y+1.59,s*(z+4.82)],[.94,.8,.32],0,1,9));
    // Fine orbital ring set around the iris.
    for(const h of [-1,1]){
      cere.push(strand(t=>{
        const a=PI*t*h;
        return [x+6.3*cos(a),y+6.1*sin(a),s*(z+.81+.65*cos(a))];
      },t=>.46+.24*sin(PI*t),23,7,.86));
    }
  }
  add("beak","喙","Bill","overview inside digest","#596073",bill,[-110,82,4]);
  add("cere","鼻瘤与眼周裸皮","Cere and orbital skin","overview inside","#f6ebe1",cere,[-96,88,8]);
  add("eye","眼","Eyes","overview inside","#ffa33e",eyes,[-75,92,26]);
}

const foldedProfile=profile([
  [-49,22,22,28,0],[-45,31,11,29,5],[-34,38,1,30,9],
  [-15,42,-10,32,13],[6,40,-15,33,13],[30,33,-18,31,12],
  [54,21,-19,26,10],[77,5,-19,20,7],[92,-8,-18,17,4],[104,-16,-16,14,0],
]);
function wingDepth(x,y){
  const [hi,lo,z,r]=foldedProfile(x),h=(2*y-hi-lo)/(hi-lo||1);
  return z+r*sqrt(max(0,1-h*h));
}
function wingTone(x,y){
  // Broken edges of the two wing bars run across several rows of coverts.
  const k=x+.56*y+.002*y*y;
  const bars=max(smooth((5.5-abs(k-24))/2.3),smooth((6.7-abs(k-45))/2.7));
  return ( .84+.06*cos(.04*x+.11*y)-.25*smooth((x-48)/44))*(1-.88*bars);
}
function wings(add){
  const shapes=[],tail=[];
  for(const sign of [1,-1]){
    // Rounded shoulder, then rows of broad coverts, overlapping secondaries
    // and a tight sheaf of swept-back primaries.
    shapes.push(loft(108,50,(t,a)=>{
      const x=27.5-76.5*cos(PI*t),[hi,lo,z,r]=foldedProfile(x);
      const y=mix(lo,hi,.5+.5*cos(a));
      return [x,y,sign*(z+r*sin(a)),wingTone(x,y)];
    }));
    for(let i=0;i<8;i++){
      const f=i/7;
      shapes.push(plume((t,h)=>{
        const x=mix(14+31*f,101+43*f,t);
        const y=mix(-12+21*f,-36+8*f,t)+5.85*h+3*sin(PI*t);
        const z=mix(32+5*f,9+6*f,t)+2.4*sin(PI*t);
        return [x,y,sign*z,(.32+.12*f+.12*sin(t*PI))*(1-.36*smooth((t-.90)/.095))];
      },{sign,rows:26,tip:.47,asym:-.12,thickness:1.0}));
    }
    for(let i=0;i<9;i++){
      const f=i/8;
      shapes.push(plume((t,h)=>{
        const x=mix(3+36*f,68+39*f,t);
        const y=mix(-4+28*f,-23+8*f,t)+6.1*h+3*sin(PI*t);
        const z=mix(36+4*f,24-6*f,t)+1.8*sin(PI*t);
        return [x,y,sign*z,wingTone(x,y)*(.69+.11*f)];
      },{sign,rows:23,tip:.28,thickness:1.17}));
    }
    for(let row=0;row<5;row++)for(let j=0;j<8;j++){
      const x0=-44+14.35*j+2.8*(row%2);
      const a=.11+row*.188;
      const x1=min(97,x0+25+4.0*row);
      shapes.push(plume((t,h)=>{
        const x=mix(x0,x1,t);
        const [hi,lo]=foldedProfile(x);
        const f=a-.104*(t-.52)+.111*h;
        const y=mix(lo,hi,f);
        const z=wingDepth(x,y)+.46+.47*t+.05*row;
        return [x,y,sign*z,wingTone(x,y)*(.96+.05*sin(j*4+row))];
      },{sign,rows:19,sides:10,tip:.33,thickness:.64}));
    }
  }
  for(let j=0;j<12;j++){
    const f=(j-5.5)/5.5,k=abs(f);
    tail.push(plume((t,h)=>{
      const x=mix(66,163-6*k,t);
      const y=mix(-9,-46-11*k*k,t)+1.6*sin(PI*t)-3.0*k*(1-t)-f*1.4;
      const z=f*mix(13,25,t)+7.12*h;
      const band=smooth((t-.792)/.042)*(1-smooth((t-.974)/.026));
      return [x,y,z,(.77-.1*k-.56*band)*(.98+.04*sin(j*4))];
    },{axis:1,rows:33,sides:12,tip:.18,thickness:1.38}));
  }
  add("tail","尾羽","Tail feathers","overview inside","#adbed2",tail,[141,-42,16]);
  add("wing","收拢的双翼","Folded wings","overview","#bdcfe0",shapes,[2,15,46]);
}

function feet(add){
  const shanks=[],toes=[],claws=[],trousers=[];
  for(const s of [-1,1]){
    const x=s===1?-2:18,z=18*s;
    trousers.push(oval([x-5,-37,z],[13.5,19.2,10.1],.38,(u,a)=>.79+.08*cos(7*a+u*19),18));
    shanks.push(strand([[x-1,-45,z],[x+4.5,-53,z],[x+4.8,-57,z],[x-3,-75,z*1.17],[x-5,-78,z*1.2]],
      q=>2.36+.85*bell(q-.26,.15)+.82*bell(q-.97,.13),35,13,q=>.84+.115*cos(q*PI*26)));
    shanks.push(oval([x-5,-78,z*1.2],[4.35,3.4,4],0,.87,13));
    for(const [dx,dz] of [[-18,-12],[-26,0],[-19,14],[15,-3]]){
      const root=[x-5,-78,z*1.2],ox=root[0],oz=root[2];
      const tx=ox+dx,tz=oz+s*dz;
      const tip=[tx,-81,tz];
      toes.push(strand([root,[ox+dx*.33,-79.5,oz+s*dz*.31],[ox+dx*.64,-79,oz+s*dz*.67],tip],
        t=>2.13-.91*t+.23*cos(15*t),24,9,t=>.83+.11*sin(PI*16*t)));
      claws.push(strand([tip,[tx+dx*.12,-81.15,tz+s*dz*.1],[tx+dx*.19,-83.7,tz+s*dz*.17]],
        t=>1.26-1.15*t,9,7,.84));
    }
  }
  add("leg","腿部覆羽","Leg plumage","overview inside","#b1c1d3",trousers,[-4,-47,24]);
  add("shank","跗跖部","Tarsometatarsal region","overview inside","#e46f78",shanks,[0,-65,20]);
  add("toes","足趾","Toes","overview inside","#ed7780",toes,[-27,-80,29]);
  add("claws","趾爪","Claws","overview inside","#605564",claws,[-38,-82,21]);
}
export function exterior(add){
  plumage(add);
  face(add);
  wings(add);
  feet(add);
}
