import {surfaceGLSL} from "./tissueFinish";
import {layerGLSL,glazeGLSL} from "./opticalFinish";
import {finishGLSL} from "./FilmPass";
import {wildGLSL} from "./wildSurface";

export const atlasVertex=/* glsl */`
invariant gl_Position;
#include <clipping_planes_pars_vertex>
#ifdef WILD_DETAIL
 attribute vec4 atlasWild;
 varying vec4 vWild;
#endif
#ifdef SECTION_DETAIL
 varying vec2 vSection;
 varying float vWall;
#endif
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
 #ifdef SECTION_DETAIL
   vSection=uv;
   #ifdef USE_COLOR_ALPHA
     vWall=clamp(1.-color.a,0.,1.);
   #else
     vWall=0.;
   #endif
 #endif
 #ifdef WILD_DETAIL
   vWild=atlasWild;
 #endif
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
#ifdef SECTION_DETAIL
 varying vec2 vSection;
 varying float vWall;
 uniform highp sampler2D uCutSurface;
#endif
#ifdef SECTION_GUIDE
 uniform vec4 uGuide;
#endif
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
uniform highp sampler3D uSlopes;
uniform highp sampler2D uDepth;
uniform highp sampler2D uFront;
uniform vec4 uScreen;
uniform vec4 uProjection;
uniform highp sampler2D uLightMask;
uniform vec4 uRender;
uniform vec3 uOptics;
${finishGLSL}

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
vec2 kernelPhase(vec2 d){
 float a=uRender.w*1.256637;
 return mat2(cos(a),sin(a),-sin(a),cos(a))*d;
}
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
 // Use a continuous filter on the comparisons, never on the raw
 // light-map depth. Hopping across a blocker should not pop the
 // receiver's shadow or wash out the tissue underneath it.
 vec2 p=uv*texels-.5;
 ivec2 corner=ivec2(floor(p))-1;
 vec2 plane=slope/texels;
 vec4 sx=vec4(-1.,0.,1.,2.)-fract(p.x);
 vec4 sy=vec4(-1.,0.,1.,2.)-fract(p.y);
 vec4 wx=1.-.25*sx*sx,wy=1.-.25*sy*sy;
 wx*=wx;wy*=wy;
 vec4 sum=vec4(0.);
 for(int j=0;j<4;j++){
   ivec2 row=corner+ivec2(0,j);
   vec4 z=atlasLight.z-bias+clamp(sx*plane.x+sy[j]*plane.y,-bias*6.,bias*6.);
   vec4 depth=vec4(texelFetch(uDepth,row,0).r,texelFetch(uDepth,row+ivec2(1,0),0).r,
                   texelFetch(uDepth,row+ivec2(2,0),0).r,texelFetch(uDepth,row+ivec2(3,0),0).r);
   sum+=wy[j]*smoothstep(-bias*.6,bias*.6,depth-z);
 }
 return dot(sum,wx)/(dot(wx,vec4(1.))*dot(wy,vec4(1.)));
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
 vec2 direction=kernelPhase(vec2(.93358,.35836));
 const mat2 spiral=mat2(-.737368878,.675490294,-.675490294,-.737368878);
 for(int i=0;i<16;i++){
   if(i==6&&uView.z<.5)break;
   float f=(float(i)+.5)/(uView.z>.5?16.:6.);
   vec2 delta=round(direction*(1.6+uScreen.w*f*f));
   vec2 uv=(pixel+delta)*uScreen.xy;
   float other=textureLod(uFront,uv,0.).r;
   float axial=(z-other)*uScreen.z/max(.000001,1.-uProjection.x*other);
   vec2 offset=delta-(pixel+delta-uProjection.zw)*(axial*uProjection.y);
   vec3 v=vec3(offset,axial);
   float length2=dot(v,v);
   float falloff=max(0.,1.-length2/sq(uScreen.w*1.32));
   total+=max(0.,(dot(v,n)-.31)*inversesqrt(max(.0001,length2))-.095)*falloff;
   direction=spiral*direction;
 }
 return max(.29,1.-total*(uView.z>.5?.176:.42));
}

${surfaceGLSL}
#ifdef WILD_DETAIL
 uniform float uAnimal;
 ${wildGLSL}
#endif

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
 #ifdef WILD_DETAIL
   wildDetail(uAnimal,base,gloss,relief,n,p,wide,a,b,grain);
 #else
 if(kind==0||kind==1){
   vec3 mineral=skeletalFinish(d,a,b,grain,gloss);
   tone+=mineral.x;
   warmth+=mineral.y;
   relief+=mineral.z;
   if(kind==1){tone*=.46;relief*=.29;gloss=clamp(gloss*.79,.30,.49);}
 }else if(kind==2||kind==3){
   vec3 fibre=muscleFinish(d,wide,a,b,grain,base,gloss,kind==3);
   tone+=fibre.x;warmth+=fibre.y;relief+=fibre.z;
 }else if(kind==4){
   vec4 film=texture(uFields,rotateField(d.zxy)*2.31);
   float seam=lineField(b.g,.22)*smoothstep(.33,.8,a.b);
   float coats=.86*(a.b-.5)+.42*(b.r-.5)+.37*(film.b-.5);
   tone+=.52*coats-.135*seam+.14*(grain.r-.5);
   warmth+=coats*.31-.16*seam;
   gloss=clamp(gloss+.081*coats+.028*seam,.247,.5);
   relief=.00081*(b.r-.5)+.0017*mid+.0001*speckle+.0016*coats-.00028*seam;
 }else if(kind==5){
   vec3 lobe=lungFinish(d,a,b,grain,gloss);
   tone+=lobe.x;warmth+=lobe.y;relief+=lobe.z;
 }else if(kind==6||kind==7){
   vec3 tissue=organFinish(d,a,b,grain,gloss,kind==7);
   tone+=tissue.x;warmth+=tissue.y;relief+=tissue.z;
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
 #endif
 base*=clamp(1.+tone,.29,1.53)*vec3(1.+warmth*.48,1.-warmth*.34,1.-warmth*.45);
 return reliefNormal(n,relief*span);
}

// Broad studio source, narrow dielectric reflection and a cooler grazing light.
// The halfway vector follows each ray at short viewing distances.
float reflection(vec3 n,vec3 l,vec3 eye,float r){
 vec3 h=normalize(l+eye);
 float a2=sq(r*r);
 float noH=sat(dot(n,h)), noL=sat(dot(n,l)), noV=sat(dot(n,eye));
 float d=a2/(3.14159265*sq(max(.001,1.+(a2-1.)*sq(noH))));
 float k=sq(r+1.)*.125;
 float vis=1./(4.*mix(noV,1.,k)*mix(noL,1.,k));
 float f=.028+.972*pow(1.-sat(dot(h,eye)),5.);
 return min(2.45,d*f*vis*noL);
}
// The nearest blocker can belong to another structure. Evaluate light
// travel per tap before interpolation. Mixing IDs or depth first creates
// false thin layers at silhouettes and hard stripes on grazing surfaces.
float transmitted(ivec2 uv,float invReach) {
 vec4 hit=texelFetch(uLightMask,uv,0);
 if(hit.a<.99||distance(hit.gb,uOptics.gb)>.001)return 0.;
 float distanceInScales=max(0.,atlasLight.z-texelFetch(uDepth,uv,0).r)*invReach;
 return exp2(-distanceInScales)*smoothstep(.006,.28,distanceInScales);
}

float transmission(float nl,float visible){
 if(uView.w==0.||uSurface.z<.105||opacity<.995||nl>=.12||visible>=.999||
    min(atlasLight.x,atlasLight.y)<=.004||max(atlasLight.x,atlasLight.y)>=.996)return 0.;
 vec2 grid=atlasLight.xy*vec2(textureSize(uDepth,0))-.5;
 // Separable quadratic B-spline. Both weights and their derivatives
 // are continuous as the nearest light texel changes during a turn.
 ivec2 base=ivec2(floor(grid+.5));
 vec2 t=grid-vec2(base);
 vec2 lo=.5*(.5-t)*(.5-t),hi=.5*(.5+t)*(.5+t);
 vec3 wx=vec3(lo.x,.75-t.x*t.x,hi.x);
 vec3 wy=vec3(lo.y,.75-t.y*t.y,hi.y);
 float invReach=uRender.z/max(.2,uSurface.y*(.026+uSurface.z*.16));
 float sum=0.;
 for(int i=0;i<3;i++){
   ivec2 row=base+ivec2(-1,i-1);
   vec3 value=vec3(transmitted(row,invReach),transmitted(row+ivec2(1,0),invReach),transmitted(row+ivec2(2,0),invReach));
   sum+=wy[i]*dot(value,wx);
 }
 // Fully lit surface samples must not count themselves as thin walls.
 return sum*(1.-visible)*smoothstep(-.12,.63,-nl);
}

// Rectangular softboxes at different elevations. Their angular extent
// widens with roughness. The catchlight is built in view space.
float softbox(vec3 r,vec3 axis,vec3 right,vec2 shape,float blur){
 vec3 up=cross(axis,right);
 vec2 q=vec2(dot(r,right),dot(r,up));
 vec2 d=abs(q)-shape;
 float distanceToLight=length(max(d,vec2(0.)))+min(max(d.x,d.y),0.);
 return (1.-smoothstep(-blur,blur,distanceToLight))*smoothstep(.3,.75,dot(r,axis));
}

// The last two scales are evaluated directly in the specimen volume.
 // They only become resolvable in close-up. They stay fixed on the surface
 // through orbiting, and continue around a trabecular strut or chamber lip.
vec3 microSurface(vec3 n,inout vec3 pigment,inout float gloss){
 vec3 p=(atlasLocal-uCenter)/uSurface.y;
 vec3 footprint=fwidth(p);
 float projected=max(max(footprint.x,footprint.y),footprint.z);
 float gain=1.-smoothstep(.00052,.00220,projected);
 if(uSurface.x==8.)gain*=.03;
 vec3 q=rotateField(p);
 #if !defined(WILD_DETAIL)
 if(uSurface.x==2.||uSurface.x==3.){
   q=rotateField(p-uFibre.xyz*dot(p,uFibre.xyz)*.79);
 }
 #endif
 vec4 grain=texture(uFields,q*26.38+vec3(.08,.45,.73));
 vec4 nap=texture(uFields,(q.yzx+grain.rbg*.0018)*61.42);
 float weave=.62*(grain.r-.5)+.41*(grain.b-.5)+.49*(nap.a-.5);
 float pits=.5-grain.g;
 pigment*=1.+gain*(.24*weave-.066*pits+.12*(nap.r-.5));
 gloss=clamp(gloss+gain*(.083*pits+.104*weave),.185,.91);
 return reliefNormal(n,uSurface.y*gain*(.00031*weave-.000073*pits));
}

// Two independently oriented scales follow model coordinates even while
// the specimen opens. Only differentiate positions to transform a local
// slope. Dyadic pixel derivatives of the shaded normal would be unstable.
vec3 filmSurface(vec3 base,vec3 relief,float wet,inout float rough){
 vec3 p=atlasLocal/uSurface.y;
 vec4 a=texture(uSlopes,p*2.39);
 vec4 b=texture(uSlopes,p.yzx*6.91+.16);
 vec3 g=a.xyz-.5,h=b.zxy-.5;
 float lost=.31*max(0.,a.w*.25-dot(g,g))+.052*max(0.,b.w*.25-dot(h,h));
 vec3 field=.56*g+.228*h;
 vec3 ds=dFdx(atlasView),dt=dFdy(atlasView);
 vec3 du=cross(dt,base),dv=cross(base,ds);
 float det=dot(ds,du);
 vec3 slope=dot(field,dFdx(atlasLocal))*du+dot(field,dFdy(atlasLocal))*dv;
 slope*=sign(det)/max(abs(det),.0000001);
 float scale=mix(.40,.13,wet);
 #ifdef SECTION_DETAIL
    scale=.28;
 #endif
 float strength=mix(.50,1.,wet);
 if(uSurface.x==8.)strength=0.;
 vec3 sx=dFdx(base),sy=dFdy(base);
 float variance=.31*(dot(sx,sx)+dot(sy,sy))+lost*strength*strength;
 rough=sqrt(min(.84,rough*rough+min(.08,variance)));
 return normalize(mix(base,relief,scale)-strength*slope*min(1.,.155/max(.001,length(slope))));
}

${layerGLSL}
vec3 shoulder(vec3 c){
 vec3 above=max(c-vec3(.56),vec3(0.));
 return min(c,vec3(.56))+above/(1.+above/.44);
}
void main(){
 vec4 diffuseColor=vec4(diffuse,opacity);
 #include <clipping_planes_fragment>
 vec3 n=normalize(atlasNormal);
 vec3 eye=uProjection.x>0.?normalize(-atlasView):vec3(0.,0.,1.);
 // Preserve shading across an interpolated normal at the silhouette.
 // The side is a property of the projected face, not each fragment.
 #ifdef DOUBLE_SIDED
   vec3 face=cross(dFdx(atlasView),dFdy(atlasView));
   if(dot(n,face)<0.)n=-n;
 #endif
 #ifdef FLIP_SIDED
   n=-n;
 #endif
 float vesselBack=uFibre.w<0.&&!gl_FrontFacing?-uFibre.w:1.;
 vec3 albedo=diffuse*atlasShade*vesselBack;
 float r=roughness;
 #ifdef SECTION_DETAIL
   // Both halves address one rest-space map. Surface relief is in alpha, so
   // the same section is opaque at every angle, even in the deepest pores.
   vec4 section=texture(uCutSurface,vSection);
   albedo=section.rgb*atlasShade;
 #endif
 vec3 outLight;
 if(uView.x<.5){
   float sun=sat(dot(n,uSun));
   float fill=sat(dot(n,vec3(.68,.27,.68)));
   outLight=albedo*(.53+.61*sun+.26*fill)+emissive+vec3(.04)*pow(1.-sat(dot(n,eye)),3.);
 }else if(uView.x>1.5){
   // Untextured inspection uses geometry normals, real shadow depth and
   // neutral plaster. No albedo, bump, tissue masks or texture highlights.
   float key=sat(dot(n,uSun));
   float shadow=visibility(key);
   float env=.17+.073*n.y+.065*sat(dot(n,eye));
   float fill=.22*sat(dot(n,normalize(vec3(-uSun.x,-uSun.y,.65))));
   float rim=.21*sq(1.-sat(dot(n,eye)));
   float gloss=reflection(n,uSun,eye,.49)*shadow;
   outLight=(vec3(.72,.70,.66)*(key*shadow*.84+env)+vec3(.67,.78,.91)*(fill+rim)+gloss)*proximity(n);
 }else{
   if(uOcular.w==1.){
      vec2 irisUV=(atlasLocal.xy-uOcular.xy)*uOcular.z+.5;
      albedo=texture(uIris,irisUV).rgb*atlasShade;
      r=.56;
   }
   if(uOcular.w==2.)albedo=vec3(.0025,.004,.0055)*atlasShade;
   if(uOcular.w==3.)albedo*=vec3(.10,.155,.155);
   vec3 macroN=n;
   float contact=proximity(n);
   #ifdef SECTION_DETAIL
     // Fine surface tooth rides on the three-dimensional tissue field.
     // Cap UVs are only for stable material coordinates, never screen space.
     vec3 tissue=(atlasLocal-uCenter)/uSurface.y;
     vec4 cell=texture(uFields,rotateField(tissue)*4.33);
     vec4 grit=texture(uFields,tissue.yzx*11.93);
     // Use pigment in the solid where a projected chart collapses. Both
     // volume samples are already filtered at this pixel's actual scale.
     // The packed fourth component is a chart weight, never opacity.
     float wall=(uSurface.x==0.||uSurface.x==5.)?vWall:0.;
     vec3 body=uSurface.x==0.?vec3(.50,.27,.15):vec3(.55,.17,.143);
     float fleck=.72*(cell.r-.5)+.54*(grit.b-.5);
     albedo=mix(albedo,body*atlasShade*(1.+.51*fleck),wall);
     float tooth=mix(section.a-.5,.19*fleck,wall);
     float grain=(grit.a-.5)*.62+(cell.b-.5)*.72;
     float wetness=smoothstep(.55,.82,1.-roughness+grain*.17);
     float pore=.32*grain+.8*tooth;
     albedo*=clamp(1.+.27*grain+.2*(cell.a-.5)+min(0.,tooth)*.33,.62,1.28);
     r=clamp(roughness-.196*pore-.06*wetness,.292,.82);
     n=reliefNormal(n,min(.37,.0046*uSurface.y)*(tooth+.055*grain+.045*(cell.r-.5)));
   #else
     n=detail(albedo,r,n);
   #endif
   float hydrate=sublayer(albedo,r);
   n=microSurface(n,albedo,r);
   float film=uRender.x;
   n=filmSurface(macroN,n,smoothstep(.47,.72,1.-roughness),r);
   float nl=dot(n,uSun);
   float direct=sat(nl);
   float visible=visibility(direct);
   float scatter=uSurface.z;
   float wrap=sat((nl+.42)/(1.+.42));
   float nv=sat(dot(n,eye));
   float grazing=sq(1.-nv);
   vec3 key=mix(vec3(1.17,.97,.81),vec3(1.31,.97,.67),film);
   vec3 sky=mix(vec3(.53,.81,1.05),vec3(.39,.74,1.28),film);
   vec3 cool=normalize(vec3(-uSun.x*.77+.33,.35,-.55));
   float rim=sat(dot(n,cool));
   float upper=sat(.5+n.y*.5);
   float damp=smoothstep(.47,.72,1.-roughness);
   if(uSurface.x==8.)damp=.035;
   vec3 indirect=mix(vec3(.093,.059,.06),vec3(.157,.20,.282),upper)*(1.-.37*film);
   float bounce=sat(dot(n,vec3(.73,-.52,.43)));
   indirect+=bounce*vec3(.082,.105,.14)*(1.-.24*film);
   // Give concave chamber faces a broad, view-independent bounce. Direct
   // light and occlusion continue to use both the wall and its cut rim.
   if(uFibre.w>.5)indirect+=vec3(.143,.093,.068)*(.67+.33*upper);
   #ifdef SECTION_DETAIL
     indirect+=vec3(.065,.058,.047);
   #endif
   float travel=transmission(nl,visible);
   vec3 back=vec3(1.,.37,.22)*scatter*(sq(1.-direct)*(.101+.29*grazing)+.27*(1.-visible)*wrap);
   back+=vec3(1.,.41,.21)*travel*scatter*1.81;
   float diffuseLight=mix(direct,wrap,scatter*.81)*(1.31+.11*film)*(.078+.922*visible);
   outLight=albedo*(indirect+key*diffuseLight+back+sky*rim*(.8+.36*film));
   float ao=clamp(vesselBack*dot(atlasShade,vec3(.25,.62,.13)),.14,1.);
   vec3 spec=key*reflection(n,uSun,eye,max(.235,r))*(.49+.58*damp)*visible;
   spec+=sky*reflection(n,cool,eye,max(.255,r+.017))*(.82+.72*damp+.38*film);
   vec3 ray=reflect(-eye,n);
   vec3 east=normalize(vec3(uSun.y,-uSun.x,0.));
   vec3 north=cross(uSun,east);
   float major=dot(ray,east), minor=dot(ray,north);
   float blur=.03+.94*r*r;
   float card=softbox(ray,normalize(uSun+north*.19),east,vec2(.378,.095),blur);
   float slot=softbox(ray,normalize(uSun-north*.085+east*.06),east,vec2(.31,.016),blur*.7);
   vec3 strip=normalize(vec3(.875,.036,-.483));
   float band=softbox(ray,strip,normalize(cross(strip,vec3(.05,0.,1.))),vec2(.59,.063),blur);
   vec3 high=normalize(vec3(.04,.987,-.19));
   float top=softbox(ray,high,normalize(cross(high,vec3(0.,0.,1.))),vec2(.48,.069),blur);
   float coat=clamp(.11+1.13*damp+1.69*(roughness-r),.083,1.39);
   if(uSurface.x==8.)coat=.084;
   if(uFibre.w>.5)coat*=.85;
   #ifdef SECTION_DETAIL
     // Diffuse cut faces have a broken sheen. Preserve pigment detail even
     // at oblique light angles instead of reflecting the complete softbox.
     coat*=.44+.52*wetness;
   #endif
   float varnish=pow(1.-nv,4.);
   spec+=(key*(card*.151+slot*.071)*visible+sky*band*.157+vec3(.93,1.,1.06)*top*.17)*coat;
   spec+=sky*(.016+(.36+.34*film)*rim)*grazing+vec3(.006)*sq(upper)*nv;
   spec+=(.028+.093*film)*varnish*vec3(.98,.89,.68)*smoothstep(-.74,.87,n.y);
   ${glazeGLSL}
   if(uOcular.w==1.)spec*=.11;
   if(uOcular.w==2.)spec*=.043;
   if(uOcular.w==3.){
     outLight*=.22;spec*=.38;
     float windowLight=(1.-smoothstep(.105,.20,abs(major)))*(1.-smoothstep(.075,.14,abs(minor-.05)));
     windowLight*=.56+.44*smoothstep(.009,.023,abs(major+.043));
     spec+=vec3(1.19,1.56,1.68)*windowLight*step(0.,dot(ray,uSun));
     diffuseColor.a=mix(diffuseColor.a,1.,min(1.,dot(spec,vec3(.18,.32,.10))));
   }
   if(uFibre.w>.5){
     outLight+=albedo*vec3(.131,.112,.085)*(.45+.55*nv);
     spec+=vec3(.04,.033,.031)*smoothstep(.55,.88,nv)*(.75-r);
   }
   outLight+=spec*ao;
   outLight*=mix(vec3(contact),vec3(sqrt(contact),contact,contact),scatter);
   outLight*=smoothstep(vec3(-.31),vec3(.27),outLight)*.35+.687;
   if(uSurface.w>.5)outLight+=vec3(.045,.23,.21)*pow(1.-nv,3.3);
 }
 #ifdef SECTION_GUIDE
   // The guide belongs to the model's actual surface. It neither bridges
   // gaps nor floats in front of occluders when orbiting.
   float sep=dot(uGuide.xyz,atlasLocal)+uGuide.w;
   float dx=length(vec2(dFdx(sep),dFdy(sep)));
   float d=abs(sep)/max(dx,.00001);
   if(dot(uGuide.xyz,uGuide.xyz)>.5&&dx>.000001){
      float band=1.-smoothstep(.52,1.62,d);
      outLight=mix(outLight,vec3(.17,.074,.012),.58*(1.-smoothstep(1.65,3.08,d)));
      outLight=mix(outLight,vec3(1.85,.94,.163),band);
   }
 #endif
 vec3 image=max(vec3(0.),outLight*uView.y);
 if(uRender.y<.5)image=uView.x>.5?printLight(image,uRender.x):shoulder(image);
 gl_FragColor=vec4(image,diffuseColor.a);
 #include <colorspace_fragment>
}
`;
