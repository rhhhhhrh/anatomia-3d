export const atlasVertex=/* glsl */`
#include <clipping_planes_pars_vertex>
uniform mat4 uLightMatrix;
varying vec3 atlasLocal;
varying vec3 atlasNormal;
varying vec3 atlasView;
varying vec3 atlasShade;
varying vec3 atlasLight;
void main(){
 vec4 mvPosition = modelViewMatrix * vec4(position,1.);
 gl_Position = projectionMatrix * mvPosition;
 atlasLocal=position;
 atlasView=mvPosition.xyz;
 atlasNormal=normalMatrix*normal;
 #if defined(USE_COLOR_ALPHA) || defined(USE_COLOR)
   atlasShade=color.rgb;
 #else
   atlasShade=vec3(1.);
 #endif
 atlasLight=(uLightMatrix * (modelMatrix*vec4(position,1.))).xyz*.5+.5;
 #include <clipping_planes_vertex>
}
`;
export const atlasFragment=/* glsl */`
#include <clipping_planes_pars_fragment>
varying vec3 atlasLocal;
varying vec3 atlasNormal;
varying vec3 atlasView;
varying vec3 atlasShade;
varying vec3 atlasLight;
uniform vec3 diffuse;
uniform vec3 emissive;
uniform float opacity;
uniform float roughness;
uniform vec4 uSurface;
uniform vec4 uOcular;
uniform highp sampler2D uIris;
uniform vec4 uView;
uniform vec3 uSun;
uniform float uShadowBias;
uniform highp sampler3D uFields;
uniform highp sampler2D uDepth;
uniform highp sampler2D uFront;
uniform vec4 uScreen;

float sq(float a){return a*a;}
float sat(float a){return clamp(a,0.,1.);}
float edge(vec3 normal, vec3 viewDir){
 return 1.-sat(dot(normal,viewDir));
}

// Use screen derivatives of the physical rest-space texture. No seams or
// tangent frames are needed on the original OBJ and CT data.
vec3 reliefNormal(vec3 n, float displacement){
 vec3 ds=dFdx(atlasView),dt=dFdy(atlasView);
 vec3 a=cross(dt,n),b=cross(n,ds);
 float det=dot(ds,a);
 vec3 gradient=dFdx(displacement)*a+dFdy(displacement)*b;
 gradient*=sign(det)/max(abs(det),.0000001);
 return normalize(n-gradient*min(1.,.30/max(.0001,length(gradient))));
}

// Compare in light space, with a receiver slope bias in projected units.
// The front depth is independent of the colour pass and ignores faded shells.
float visibility(float nl){
 if(uView.w==0.)return 1.;
 // Project the receiving triangle's plane into the light map. Every tap
 // compares against the expected depth at that texel centre, not the
 // fragment's central depth. Otherwise even a smooth lens grows dark rings.
 vec3 dx=dFdx(atlasLight),dy=dFdy(atlasLight);
 float det=dx.x*dy.y-dx.y*dy.x;
 vec2 slope=vec2(dx.z*dy.y-dy.z*dx.y,dx.x*dy.z-dy.x*dx.z);
 slope=abs(det)>.0000000001?slope/det:vec2(0.);
 if(min(min(atlasLight.x,atlasLight.y),atlasLight.z)<.004||
    max(max(atlasLight.x,atlasLight.y),atlasLight.z)>.996)return 1.;
 float bias=max(.00000032,uShadowBias*(1.03+.56*(1.-nl)/max(.09,nl)));
 vec2 texels=vec2(textureSize(uDepth,0));
 vec2 uv=atlasLight.xy;
 float total=0.;
 vec2 d=vec2(.693,.721);
 const mat2 spiral=mat2(-.737368878,.675490294,-.675490294,-.737368878);
 for(int i=0;i<12;i++){
   vec2 sampleXY=uv+d*(sqrt(float(i)+.5)*uView.w);
   ivec2 ij=ivec2(sampleXY*texels);
   vec2 off=(vec2(ij)+.5)/texels-uv;
   float z=atlasLight.z+clamp(dot(slope,off),-bias*6.,bias*6.)-bias;
   float q=texelFetch(uDepth,ij,0).r;
   total+=smoothstep(-bias*.6,bias*.6,q-z);
   d=spiral*d;
 }
 return total/12.;
}

// Camera-space contact shading. Project the other visible surface back
// onto a hemisphere at the fragment; a flat plane contributes no occlusion.
// Samples use the opaque prepass, so an outer transparent layer does not
// turn the structures the student is studying into silhouettes.
float proximity(vec3 n){
 if(uView.w==0.||opacity<.995)return 1.;
 vec2 pixel=gl_FragCoord.xy;
 float z=gl_FragCoord.z;
 float total=0.;
 vec2 direction=vec2(.93358,.35836);
 const mat2 spiral=mat2(-.737368878,.675490294,-.675490294,-.737368878);
 for(int i=0;i<16;i++){
   float f=(float(i)+.5)/16.;
   vec2 delta=round(direction*(1.6+uScreen.w*f*f));
   vec2 uv=(pixel+delta)*uScreen.xy;
   float other=textureLod(uFront,uv,0.).r;
   vec3 v=vec3(delta,(z-other)*uScreen.z);
   float length2=dot(v,v);
   float falloff=max(0.,1.-length2/sq(uScreen.w*1.32));
   total+=max(0.,(dot(v,n)-.31)*inversesqrt(max(.0001,length2))-.095)*falloff;
   direction=spiral*direction;
 }
 return max(.29,1.-total*.155);
}

vec3 detail(inout vec3 base,inout float gloss,vec3 n){
 int kind=int(uSurface.x+.5);
 float span=uSurface.y;
 vec3 p=atlasLocal/span;
 // Two independent broad fields control mottling and local fibre orientation.
 vec4 wide=texture(uFields,p*.417);
 vec3 d=p+vec3(wide.b-.5,wide.r-.5,wide.g*.3-.1)*.064;
 vec4 a=texture(uFields,d);
 vec4 b=texture(uFields,d.yzx*3.2+vec3(.25,.57,.3));
 vec4 grain=texture(uFields,d.zxy*9.2);
 float cell=1.-smoothstep(.01,.23,a.g);
 float speckle=grain.a-.5;
 float low=wide.r-.5,mid=a.r-.5;
 float tone=.54*low+.38*mid+.21*(b.r-.5)+.15*speckle;
 float relief=(b.r-.5)*.00094+speckle*.00036;
 float warmth=mid*.26;
 gloss=clamp(gloss+.12*(b.b-.5)+.065*mid,.16,.88);
 if(kind==0||kind==1){
   // Cancellous detail is kept finer and less specular than cartilage.
   float pores=smoothstep(.72,.89,b.b+.11*speckle)*smoothstep(.31,.6,grain.r);
   float flecks=smoothstep(.74,.93,grain.r);
   tone+=.22*(a.b-.5)-pores*.27-flecks*.16;
   relief+=.0012*(mid-pores-.2*flecks);
   warmth+=.15*(a.b-.55);
   if(kind==1){tone*=.6;relief*=.42;}
 }else if(kind==2||kind==3){
   // Let fibres follow a curved low-frequency field. Each layer is filtered
   // before it gets finer than a pixel; this avoids a regular printed weave.
   float flow=kind==3?.43*p.x+.67*p.y-.28*p.z+.118*sin(2.87*p.x+1.62*p.y-1.4*p.z):.87*p.x+.44*p.z+.15*p.y;
   float phase=(flow+.038*wide.r+.027*a.r)*197.+2.35*b.b;
   float fibre=.36*sin(phase+3.1*a.b+1.7*grain.r)+.28*sin(phase*.61+wide.b*6.4+2.2*b.r);
   fibre*=.28+.67*smoothstep(.26,.63,b.b);
   fibre*=1.-smoothstep(.85,3.48,fwidth(phase));
   float finePhase=phase*2.46+grain.b*2.;
   fibre+=sin(finePhase)*.145*(1.-smoothstep(.92,3.35,fwidth(finePhase)));
   float patchiness=(b.b-.5)+.55*(b.r-.5)+.28*(grain.r-.5);
   float vein=(1.-smoothstep(.02,.23,b.g))*smoothstep(.42,.66,a.b);
   tone+=.52*(a.b-.5)+.59*patchiness+.133*fibre-.09*cell-.128*vein;
   warmth+=.39*(b.r-.5)-.37*vein+.23*patchiness;
   relief+=.00048*fibre+.0039*(a.b-.5)+.002*mid+.002*patchiness;
   gloss=clamp(gloss+.085*patchiness+.04*fibre,.21,.59);
 }else if(kind==4){
   float film=.88*(a.b-.5)+.43*(b.r-.5);
   tone+=.30*film;
   warmth+=film*.17;
   relief=.00054*(b.r-.5)+.0015*mid+.0001*speckle+.001*film;
 }else if(kind==5){
   float lobule=cell*(.36+.85*b.b);
   float freckle=smoothstep(.66,.88,b.r+.094*speckle);
   tone+=.38*mid-lobule*.36-.26*freckle-.19*(1.-smoothstep(.04,.2,b.g));
   warmth+=.24*lobule-.23*freckle;
   relief+=.002*mid-.00115*lobule+.00031*speckle;
 }else if(kind==6||kind==7){
   float line=cell*smoothstep(.34,.68,a.b)*smoothstep(.32,.56,wide.r);
   tone+=.44*(a.b-.5)+.12*(grain.r-.5)-.18*line;
   warmth+=.20*line;
   relief+=.0014*(a.b-.5)+.0012*mid-.00034*line;
   if(kind==7){tone*=.75;relief*=.63;}
 }else if(kind==8){
   tone*=.42;
   relief*=.045;
 }else if(kind==9){
   float marks=smoothstep(.53,.65,.57*wide.b+.43*a.b+speckle*.09);
   tone+=.28*mid-.49*marks;
   relief+=.002*(b.b-.5)+speckle*.00049;
   warmth-=marks*.055;
 }else if(kind==10){
   // Curved, offset rows along the fish flank.
   vec2 q=d.xy*vec2(9.,13.);
   q.x+=.5*mod(floor(q.y),2.);
   vec2 f=fract(q)-.5;
   float rim=abs(length(vec2(f.x-.24,f.y*.76))-.55);
   float scales=(1.-smoothstep(0.,.09,rim))*(1.-smoothstep(.09,.6,abs(f.y)));
   tone+=.28*mid-.32*scales;
   relief-=.0014*scales;
 }else if(kind==11){
   float axis=440.*(d.x*.67+d.y*.91+d.z*.34);
   float strands=sin(axis+8.*a.r)*(1.-smoothstep(.4,3.15,fwidth(axis)));
   tone+=.15*strands;
   relief+=.00032*strands;
   base*=vec3(.98,1.01,1.08)-vec3(-.05,.02,.08)*sq(1.-n.z);
 }else if(kind==12){
   tone+=.26*mid-.25*smoothstep(.63,.84,b.r+speckle*.18);
   relief+=.001*mid;
 }else if(kind==13){
   tone+=.18*(a.b-.5)-.10*cell;
   relief*=.48;
 }else{
   tone+=.17*(a.b-.5);
   relief*=.65;
 }
 base*=clamp(1.+tone,.29,1.53)*vec3(1.+warmth*.48,1.-warmth*.34,1.-warmth*.45);
 return reliefNormal(n,relief*span);
}

// Broad studio source, narrow dielectric reflection and a cooler grazing light.
// Viewport is orthographic, so the eye vector is constant in camera space.
float reflection(vec3 n,vec3 l,float r){
 vec3 h=normalize(l+vec3(0.,0.,1.));
 float a2=sq(r*r);
 float noH=sat(dot(n,h)), noL=sat(dot(n,l)), noV=sat(n.z);
 float d=a2/(3.14159265*sq(max(.001,1.+(a2-1.)*sq(noH))));
 float k=sq(r+1.)*.125;
 float vis=1./(4.*mix(noV,1.,k)*mix(noL,1.,k));
 float f=.028+.972*pow(1.-sat(h.z),5.);
 return min(2.45,d*f*vis*noL);
}
vec3 shoulder(vec3 c){
 vec3 above=max(c-vec3(.56),vec3(0.));
 return min(c,vec3(.56))+above/(1.+above/.44);
}
void main(){
 vec4 diffuseColor=vec4(diffuse,opacity);
 #include <clipping_planes_fragment>
 vec3 n=normalize(atlasNormal);
 if(n.z<0.)n=-n;
 vec3 albedo=diffuse*atlasShade;
 float r=roughness;
 vec3 outLight;
 if(uView.x<.5){
   float sun=sat(dot(n,uSun));
   float fill=sat(dot(n,vec3(.68,.27,.68)));
   outLight=albedo*(.53+.61*sun+.26*fill)+emissive+vec3(.04)*pow(1.-sat(n.z),3.);
 }else{
   if(uOcular.w==1.){
      vec2 irisUV=(atlasLocal.xy-uOcular.xy)*uOcular.z+.5;
      albedo=texture(uIris,irisUV).rgb*atlasShade;
      r=.56;
   }
   if(uOcular.w==2.)albedo=vec3(.0025,.004,.0055)*atlasShade;
   if(uOcular.w==3.)albedo*=vec3(.10,.155,.155);
   float contact=proximity(n);
   if(uView.z>.5)n=detail(albedo,r,n);
   float nl=dot(n,uSun);
   float direct=sat(nl);
   float visible=visibility(direct);
   float scatter=uSurface.z;
   float wrap=sat((nl+.42)/(1.+.42));
   float nv=sat(n.z);
   float grazing=sq(1.-nv);
   vec3 key=vec3(1.17,.965,.78);
   vec3 sky=vec3(.53,.81,1.05);
   vec3 cool=normalize(vec3(-uSun.x*.52+.48,.32,-.72));
   float rim=sat(dot(n,cool));
   float upper=sat(.5+n.y*.5);
   float damp=smoothstep(.51,.69,1.-roughness);
   vec3 indirect=mix(vec3(.102,.066,.063),vec3(.184,.225,.291),upper);
   float bounce=sat(dot(n,vec3(.66,-.55,.51)));
   indirect+=bounce*vec3(.105,.116,.145);
   // A narrower warm transmission lobe close to the terminator picks up
   // thin structures without replacing the pigment with a flat glow.
   vec3 back=vec3(1.,.32,.18)*scatter*(sq(1.-direct)*(.115+.37*grazing)+.36*(1.-visible)*wrap);
   float diffuseLight=mix(direct,wrap,scatter*.72)*1.20*(.12+.88*visible);
   outLight=albedo*(indirect+key*diffuseLight+back+sky*rim*.76);
   float ao=clamp(dot(atlasShade,vec3(.25,.62,.13)),.12,1.);
   vec3 spec=key*reflection(n,uSun,max(.255,r))*(.61+.72*damp)*visible;
   spec+=sky*reflection(n,cool,max(.30,r+.045))*(.7+.39*damp);
   // A broad overhead card and soft, cool strip reflected by moist surfaces.
   // These are evaluated in reflection space; turning a specimen moves the
   // highlights across its surface instead of painting them into its texture.
   vec3 ray=reflect(vec3(0.,0.,-1.),n);
   vec3 east=normalize(vec3(uSun.y,-uSun.x,0.));
   vec3 north=cross(uSun,east);
   float major=dot(ray,east), minor=dot(ray,north);
   float card=exp2(-(4.6*sq(major)+45.*sq(minor-.21)))*sat(dot(ray,uSun)*2.-.9);
   float band=exp2(-sq((dot(ray,vec3(.90,.1,-.36))-.86)*18.))*sat(ray.x*2.-.65);
   spec+=(key*card*visible*.24+sky*band*.088)*damp;
   spec+=sky*(.014+.25*rim)*grazing+vec3(.012)*sq(upper)*nv;
   if(uOcular.w==1.)spec*=.11;
   if(uOcular.w==2.)spec*=.043;
   if(uOcular.w==3.){
     float windowLight=(1.-smoothstep(.105,.20,abs(major)))*(1.-smoothstep(.075,.14,abs(minor-.05)));
     windowLight*=.56+.44*smoothstep(.009,.023,abs(major+.043));
     spec+=vec3(1.19,1.56,1.68)*windowLight*step(0.,dot(ray,uSun));
     diffuseColor.a=mix(diffuseColor.a,1.,min(1.,dot(spec,vec3(.18,.32,.10))));
   }
   outLight+=spec*ao;
   outLight*=mix(vec3(contact),vec3(sqrt(contact),contact,contact),scatter);
   // Deepen contact without tinting the entire subject when it is selected.
   outLight*=smoothstep(vec3(-.37),vec3(.28),outLight)*.36+.69;
   if(uSurface.w>.5)outLight+=vec3(.05,.30,.25)*pow(1.-nv,3.2);
 }
 gl_FragColor=vec4(shoulder(max(vec3(0.),outLight*uView.y)),diffuseColor.a);
 #include <colorspace_fragment>
}
`;
