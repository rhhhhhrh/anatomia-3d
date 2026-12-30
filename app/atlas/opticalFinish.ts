// The film adjusts albedo and roughness *before* diffuse and specular lighting.
// It never moves silhouettes or affects the unshaded or plaster inspections.
export const layerGLSL=/* glsl */`
// Pigment below the thin surface film. All scales are sampled in the
// undeformed organ's volume, including the two new faces after a cut.
float filaments(float v,float width){
 float footprint=max(fwidth(v),.002);
 float band=(1.-smoothstep(width*.12,width+.43*footprint,abs(v)));
 return band*(width/max(width,footprint*.68));
}
float sublayer(inout vec3 color,inout float gloss){
 int kind=int(uSurface.x+.5);
 if(kind<2||kind>7)return 0.;
 vec3 p=(atlasLocal-uCenter)/uSurface.y;
 vec4 tissue=texture(uFields,rotateField(p)*.76);
 vec3 w=p+.12*(tissue.rbg-vec3(.5,.5,.44));
 vec4 fold=texture(uFields,w*1.81+.37);
 vec3 q=w+.015*(fold.brg-.5);
 vec4 matrix=texture(uFields,rotateField(q)*4.7);
 vec4 pore=texture(uFields,q.zxy*10.05);
 float size=max(max(length(dFdx(p)),length(dFdy(p))),.00001);
 float fine=1.-smoothstep(.0012,.0068,size);
 float oil=smoothstep(.24,.77,.41*tissue.r+.27*fold.b+.32*matrix.b+.13*(pore.a-.5));
 float skin=smoothstep(.22,.73,.52*fold.r+.22*tissue.b+.26*matrix.r);
 float f=filaments(fold.r-.5+.066*(matrix.b-.5),.014+.014*skin);
 float fineLine=filaments(matrix.b-.49+.081*(pore.r-.5),.021);
 float vein=(f+.54*fineLine)*smoothstep(.38,.66,fold.b+.21*(pore.b-.5));
 float veil=smoothstep(.48,.76,.5*tissue.b+.33*fold.b+.17*matrix.r+.18*(pore.b-.5));
 float wrinkle=filaments(fold.b-.45+.2*(matrix.r-.5),.02)*veil;
 vec3 axis=uFibre.xyz;
 vec3 uv=q-axis*dot(q,axis)*.87;
 vec4 thread=texture(uFields,rotateField(uv)*7.64);
 float strands=thread.b-.5+.76*(thread.r-.5);
 float fleck=(pore.a-.5)*.35+(matrix.r-.5)*.52+(matrix.a-.5)*.47;
 float web=skin*(.3+.7*oil)*filaments(thread.r-.57,.026);
 #ifdef SECTION_DETAIL
   float wet=clamp(.36+.86*oil+.22*(skin-.5)+.36*fleck,.13,1.);
   float fibrous=kind==2||kind==3?1.:.24;
   float sparkle=(strands*.38+web*.29)*fibrous;
   color*=1.+fine*(fleck*.34+sparkle-.17*fineLine);
   color+=vec3(.067,.041,.022)*fine*(web*.56+wrinkle*.40)*fibrous;
   gloss=clamp(gloss-.087*wet+.089*fleck,.225,.77);
   return wet*.82;
 #else
   float wet=clamp(.23+.8*oil+.34*skin+.19*fleck,.11,1.);
   float influence=kind==4?.42:kind==5?.54:1.;
   float lining=uFibre.w>.5?.63:1.;
   float pad=kind==3?smoothstep(.12,.62,atlasShade.g/max(.012,atlasShade.r)-1.):0.;
   color*=vec3(.89,.96,.96)+vec3(.17,.21,.20)*(skin-.5);
   color*=1.+fine*(.22*fleck+.18*strands);
   float network=vein*influence*lining*(1.-.7*pad)*(.25+.75*fine);
   color*=mix(vec3(1.),vec3(.54,.31,.40),network*.54);
   color+=vec3(.093,.056,.044)*(veil*.48+wrinkle*.76+.41*web)*(.29+.71*fine)*influence;
   if(kind==4)color*=mix(vec3(1.),vec3(.875,.733,.81),smoothstep(1.53,2.58,color.r/max(.006,color.b)));
   if(kind==3){
      float webbing=filaments(matrix.g,.27)*smoothstep(.25,.76,pore.b+.19*(fold.b-.5));
      float fat=clamp(.46+1.74*(fold.r-.5)+1.11*(matrix.b-.5)+.82*fleck-.31*webbing+.49*(tissue.b-.5),0.,1.);
      color=mix(color,vec3(.51,.249,.114)*(.77+.57*fat),pad*(.08+.81*fat));
      color*=1.-pad*.36*webbing;
      wet*=1.-.32*pad;
   }
   gloss=clamp(gloss-.057*wet+.051*fleck+.042*network,.209,.81);
   return wet;
 #endif
}
`;

// Uniform across the draw. Skip the extra sources for bone, hair, enamel
// and the dedicated cornea shader. The real occlusion term still applies.
export const glazeGLSL=/* glsl */`
   if(uSurface.x>=2.&&uSurface.x<=7.){
     // Smaller grazing reflections break up over the hydrated ridges.
     vec3 keyStrip=normalize(.44*uSun-.12*north+vec3(.03,.015,.78));
     vec3 across=normalize(cross(keyStrip,vec3(.12,1.,.0)));
     float blurFilm=max(.019,.455*r*r);
     float softLine=softbox(ray,keyStrip,across,vec2(.41,.037),blurFilm);
     float glint=softbox(ray,normalize(keyStrip+.062*cross(keyStrip,across)),across,vec2(.34,.008),blurFilm*.51);
     float stripLight=softbox(ray,normalize(strip-.126*vec3(.0,1.,.0)),normalize(cross(strip,vec3(.08,.0,1.))),vec2(.57,.021),blurFilm);
     float edgeMask=smoothstep(.14,.66,visible);
     float sheet=.68+.32*smoothstep(.05,.36,hydrate);
     float wetFilm=hydrate*hydrate*(.385+.93*grazing)*sheet;
     spec+=wetFilm*((softLine*.26+.53*glint)*vec3(1.,.94,.83)*edgeMask+stripLight*.46*sky);
     spec+=wetFilm*vec3(.97,1.,1.)*reflection(n,keyStrip,eye,max(.157,.74*r))*.45*edgeMask;
   }
`;
