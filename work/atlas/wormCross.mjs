import {loft,mix,oval,strand,tube} from "./wormGeometry.mjs";

const {PI,cos,sin}=Math;
// A separately magnified midbody segment. Turned for a face-on view:
// the observer looks into the tube from the anterior, dorsal remains +Y.
// Thin layers and chaetae are enlarged. Colours are a teaching convention.
function annulus(inner,outer,front,back,texture,sides=80,rows=6,faceRows=1){
  return tube(rows,sides,(t,a,edge)=>{
    const [dr,shade]=texture(t,a,edge);
    const r=mix(inner,outer,edge)+dr;
    return [sin(a)*r,cos(a)*r,mix(back,front,t),shade];
  },faceRows);
}
function bristles(){
  const hairs=[],roots=[];
  for(const s of [-1,1])for(const a of [1.78,1.89,2.53,2.64]){
    const at=(r,shift,z)=>[s*(sin(a)*r+cos(a)*shift),cos(a)*r-sin(a)*shift,z];
    hairs.push(strand(t=>at(24.1+12.3*t,.58*sin(2*PI*t)-1.14*t*t,3.8+.24*sin(PI*t)),
      t=>.56*(1-.78*t**4),20,8,t=>.91+.085*t));
    roots.push(oval(at(25.4,.28,3.63),[1.94,.92,.7],s*(PI/2-a),.93,10));
  }
  return {hairs,roots};
}

export function transverse(add){
  const group="cross";
  const skin=annulus(29.4,31.2,2.72,-10.2,(t,a,edge)=>[
    .14*sin(PI*t)*edge,.85-.1*cos(a)+.046*sin(t*2*PI)+.025*cos(13*a),
  ]);
  add("epidermis","表皮与角质膜","Epidermis and cuticle",group,"#dd8471",
    [skin],[21,22,2.72]);
  const circular=annulus(26.9,29.4,3.05,-10.2,(t,a,edge)=>[
    .054*cos(14*PI*t),.9+.06*cos(14*PI*t)+.022*sin(9*a)+.103*cos(PI*9*edge),
  ],88,24,18);
  add("circular","环肌","Circular muscle",group,"#f3b28b",
    [circular],[-18.4,21.3,3.05]);
  const longitudinal=annulus(22.2,26.9,3.36,-10.2,(_,a,edge)=>{
    const texture=(.5+.5*cos(48*a+1.8*sin(4*a)))**2;
    return [.38*texture*(1-edge),.96-.32*texture];
  },192);
  add("longitudinal","纵肌","Longitudinal muscle",group,"#b65856",
    [longitudinal],[24.05,4,3.36]);
  const {hairs,roots}=bristles();
  add("setae","四对刚毛","Four pairs of chaetae",group,"#efd58b",
    [...hairs,...roots],[15.7,-28.2,4]);
  // The lower front plane marks the volume of coelomic fluid. It does not
  // close the intestinal lumen or imply a solid tissue in the coelom.
  const fluid=annulus(13.48,22.22,.3,-10,(_,a,edge)=>[
    0,.78+.13*sin(edge*PI)+.043*sin(6*a),
  ]);
  add("coelom","体腔","Fluid-filled coelom",group,"#6caaad",[fluid],[-18,1,.3]);
  const gut=annulus(9.61,13.52,3.48,-10.15,(t,a,edge)=>{
    const fold=.5+.5*cos(17*a+.32*sin(PI*t)+1.43*sin(3*a));
    return [-.22*fold*(1-edge),.83+.15*edge-.088*fold];
  },128,8);
  add("gut-wall","肠壁","Intestinal wall",group,"#ecad63",[gut],[8.55,-7.6,3.48]);
  const fold=loft(20,42,(t,a)=>{
    const w=Math.min(1,5.7*sin(PI*t));
    const z=mix(-10.15,3.58,.5-.5*cos(PI*t));
    return [(2.4-1.27*cos(a))*sin(a)*w+.38*sin(.25*z),5.72+5.58*cos(a)*w,z,
      .93+.057*cos(5*a+.27*z)];
  });
  add("typhlosole","盲道","Typhlosole",group,"#ef8b4d",[fold],[.17,5.48,3.48]);
  const lumen=(y,r)=>tube(5,38,(t,a,edge)=>{
    const s=r*(.61+.39*edge);
    return [s*sin(a),y+s*cos(a),mix(-10.2,3.76,t),.55+.4*edge];
  });
  add("dorsal-section","背血管横切面","Dorsal vessel in section",group,"#ed6160",
    [lumen(15.83,2.13)],[1.54,16.77,3.76]);
  add("ventral-section","腹血管横切面","Ventral vessel in section",group,"#d8464c",
    [lumen(-15.55,1.73)],[-1.35,-15.7,3.76]);
  const cords=[-1,1].map(s=>strand(t=>[s*1.05,-19.33,mix(-10.1,3.45,t)],1.26,5,24));
  add("cord-section","腹神经索横切面","Ventral nerve cord in section",group,"#f4d278",
    cords,[1.05,-19.33,4]);
}
