import type {Part} from "./catalog";

// The reference frame is shared by the outer fibre finish and its section.
// Data are fixed in atlas/model coordinates (not camera or screen space).
export function fibreDirection(part:Part):[number,number,number]{
 const side=part.id.endsWith("-r")?-1:1;
 const {id,size:[x,y,z]}=part;
 if(id==="worm-longitudinal")return [0,0,1];
 if(id.startsWith("pectoral-"))return [side,.14,-.13];
 if(id.startsWith("minor-"))return [side*.64,1,.3];
 if(id.startsWith("oblique-"))return [side*.54,.85,-.28];
 if(id.startsWith("serratus-"))return [side*.46,.22,-1];
 if(id.startsWith("rhomboid-"))return [side,-.56,0];
 if(id.startsWith("transverse-"))return [side,0,-.15];
 if(id.startsWith("heart")||id.startsWith("ventricle-"))return [.66,-.66,.35];
 return y>=x&&y>=z?[0,1,0]:x>=z?[1,0,0]:[0,0,1];
}

// Composite a few correlated, band-limited structures. The irregular fine
// strands are value fields in the tissue's local frame. No time or pixel-based
// random term is used. At a distance the mips blend back into the pigment.
export const surfaceGLSL=/* glsl */`
uniform vec4 uFibre;
uniform vec3 uCenter;
vec3 rotateField(vec3 x){
 return vec3(.8*x.x+.6*x.y,-.48*x.x+.64*x.y+.6*x.z,.36*x.x-.48*x.y+.8*x.z);
}
float lineField(float d,float width){
 return 1.-smoothstep(.0,width,d);
}
vec3 muscleFinish(vec3 d,vec4 wide,vec4 a,vec4 b,vec4 grain,inout vec3 base,inout float gloss,bool heart){
 vec3 axis=uFibre.xyz;
 vec3 q=(atlasLocal-uCenter)/uSurface.y;
 vec3 bend=q+vec3(wide.g-.52,a.r-.54,wide.b-.48)*vec3(.021,.075,.061);
 if(heart){
   float s=dot(bend,axis);
   // A curved bias follows the taper towards the apex. It does not encode a
   // measured myofibre orientation or represent a vessel segmentation.
   bend+=vec3(s*.24,-.18,.04)*bend.x*bend.x+vec3(.26,.23,.29)*s*bend.z;
 }
 vec3 u=bend-axis*(.945*dot(bend,axis));
 vec3 strandUV=rotateField(u)*2.85;
 vec4 draw=texture(uFields,strandUV+vec3(.14,.27,.1));
 vec4 hairs=texture(uFields,strandUV*3.35+rotateField(bend)*.41);
 vec4 grain2=texture(uFields,rotateField(d)*4.82);
 float yarn=.58*(draw.a-.5)+.68*(draw.r-.5)+.82*(hairs.a-.5)+.45*(hairs.b-.5);
 float fascicle=lineField(draw.g,.27)*smoothstep(.28,.78,draw.b+.30*(b.r-.5));
 float rough=.37*(a.r-.5)+.59*(b.b-.5)+.62*(b.r-.5)+.37*(grain2.b-.5);
 float streak=(heart?.49:.86)*(.78*yarn-.28*fascicle);
 float patches=smoothstep(.43,.81,.39*wide.b+.29*a.r+.32*grain2.b);
 float fine=grain2.a-.5;
 float fleck=smoothstep(.59,.88,.61*grain.r+.39*grain2.a);
 float strand=streak*(.57+.8*patches);
 float tint=rough*.77+.23*strand+.46*(a.b-.5)-.27*fascicle;
 float height=.0012*strand+.0038*rough+.0026*(a.b-.5)+.00048*fine+.00063*(grain.r-.5);
 float tone=.35*(a.b-.5)+.58*rough+.64*strand+.22*(grain.r-.5)-.33*fascicle-.11*fleck;
 if(heart){
   // The underlying field was integrated from the actual four surface
   // vessels. Restrict warmer lobules to the shoulders of those grooves.
   float mask=clamp((atlasShade.g/max(.012,atlasShade.r)-1.)*.72,0.,1.);
   float edge=1.-smoothstep(.03,.4,b.g);
   vec4 sac=texture(uFields,rotateField(d)*2.164+vec3(.29,.38,.56));
   float fatty=1.3*(sac.b-.5)+.42*(sac.r-.5)+.74*(wide.r-.5)+.26*(sac.g-.5);
   float cushion=smoothstep(.16,.83,mask+.28*rough+.13*fine+.21*(grain2.r-.5)+fatty*.86)*smoothstep(.0,.29,mask);
   float film=smoothstep(.0,.45,mask)*(.7+.30*patches);
   float seam=lineField(sac.g,.36)*.7+lineField(grain2.g,.32)*.33;
   float fold=.23*(grain2.b-.5)+.34*(b.r-.5)-.107*seam-.12*edge+.15*(grain.r-.5);
   vec3 pale=vec3(.60,.315,.121)*clamp(.76+fold,.27,1.16);
   base=mix(base,pale,clamp(cushion*.52+film*.13,0.,.81));
   tint-=.59*cushion;
   height+=.0056*cushion+.004*film*fold;
   tone+=.15*cushion+.12*film-.09*edge;
   gloss=clamp(gloss+.048*rough+.034*fine+.02*strand+.06*cushion,.238,.61);
 }else{
   float membrane=smoothstep(.28,.85,patches+.18*strand)*smoothstep(.48,.71,b.b);
   base=mix(base,vec3(.68,.44,.31),membrane*.23);
   height+=.0021*membrane-.0011*fascicle;
   gloss=clamp(gloss+.13*yarn-.085*membrane,.27,.65);
 }
 return vec3(tone,tint,height);
}
vec3 skeletalFinish(vec3 d,vec4 a,vec4 b,vec4 grain,inout float r){
 vec4 powder=texture(uFields,rotateField(d)*5.337);
 vec4 mineral=texture(uFields,d.yzx*1.85+powder.r*.022);
 float deposit=smoothstep(.30,.74,.5*mineral.b+.3*a.b+.2*b.r);
 float holes=smoothstep(.655,.83,.64*powder.r+.36*powder.a)*(.24+.76*deposit);
 float edge=lineField(mineral.g,.19)*deposit*smoothstep(.58,.73,b.b);
 float flecks=smoothstep(.72,.94,grain.a)*grain.b;
 float tone=.32*(mineral.b-.5)+.29*(powder.r-.5)+.22*(b.r-.5)-.57*holes-.25*flecks-.19*edge;
 r=clamp(r+.23*(deposit-.45)+.23*holes,.39,.83);
 return vec3(tone,.37*(a.b-.5)+.28*deposit+.4*holes,
             .00151*(mineral.r-.5)+.00088*(powder.r-.5)-.0018*holes-.00056*flecks);
}
vec3 lungFinish(vec3 d,vec4 a,vec4 b,vec4 g,inout float gloss){
 vec4 haze=texture(uFields,rotateField(d.yzx)*5.741);
 float fx=haze.b-.5;
 float fine=.6*g.r+.4*haze.a;
 float dry=smoothstep(.42,.70,a.b*.44+b.b*.41+haze.r*.15);
 float web=lineField(a.g,.30)*(.43+.78*dry);
 float net=lineField(b.g,.235)*(.38+.76*haze.b);
 float pit=smoothstep(.62,.81,fine+.06*(b.r-.5))*(.32+.76*dry);
 float seed=smoothstep(.51,.78,.42*g.b+.21*haze.a+.37*b.r)*net;
 float tone=.31*(a.r-.5)+.55*fx-.47*web-.21*net-.46*pit-.31*seed;
 gloss=clamp(gloss-.067+.074*web+.065*fx,.31,.65);
 return vec3(tone,.33*fx+.18*net-.16*dry,.0029*(a.r-.5)-.00154*web-.00054*net-.00048*pit+.00134*fx);
}
vec3 organFinish(vec3 d,vec4 a,vec4 b,vec4 grain,inout float gloss,bool brain){
 vec4 q=texture(uFields,rotateField(d.yzx)*4.918);
 float crease=lineField(a.g,.29)*smoothstep(.45,.67,b.b+.074*(grain.r-.5));
 float thin=lineField(q.g,.26)*smoothstep(.48,.69,b.b);
 float tissue=(q.r-.5)+.55*(b.b-.5)+.34*(q.b-.5)+.44*(grain.r-.5);
 float line=lineField(b.g,.14)*smoothstep(.22,.62,grain.b);
 float tone=.46*(a.b-.5)+.56*tissue-.21*crease-.17*thin-.11*line;
 float relief=.0026*(a.b-.5)+.0013*(b.r-.5)+.0015*(q.b-.5)-.0011*crease-.00037*thin;
 gloss=clamp(gloss+.11*tissue+.022*line-(brain?.092:.0),.237,.58);
 return vec3(tone*(brain?.65:1.),.32*tissue+.29*thin-.19*line,relief*(brain?.83:1.));
}
`;
