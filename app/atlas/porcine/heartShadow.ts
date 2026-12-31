// BenchViewport has a single directional PCF shadow in packed RGBA.
// A sloping two-sided wall crosses many depths under the filter. Test
// each blocker at its texel centre against the receiver plane there.
// Other light setups retain the renderer's standard shadow path.
const active="defined(USE_SHADOWMAP) && defined(SHADOWMAP_TYPE_PCF) && !defined(USE_REVERSED_DEPTH_BUFFER) && (NUM_DIR_LIGHT_SHADOWS == 1) && (NUM_SPOT_LIGHT_SHADOWS == 0)";

const receiver=/* glsl */`
 #if ${active}
  vec3 heartWeights(float f){
   return vec3(.5*(.5-f)*(.5-f),.75-f*f,.5*(.5+f)*(.5+f));
  }
  float heartReceiver(sampler2D depths,vec2 size,float intensity,float bias,float radius,vec4 coord){
   vec3 q=coord.xyz/coord.w;
   vec3 p=vec3(q.xy*size,q.z);
   vec3 dx=dFdx(p),dy=dFdy(p);
   float det=dx.x*dy.y-dx.y*dy.x;
   vec2 slope=vec2(dx.z*dy.y-dx.y*dy.z,dx.x*dy.z-dx.z*dy.x);
   slope*=sign(det)/max(abs(det),1.e-7);
   if(any(lessThan(q,vec3(0.)))||any(greaterThan(q,vec3(1.))))return 1.;
   // Quadratic reconstruction gives continuous weights and slopes
   // as a pixel moves from one nearest texel to the next.
   vec2 f=fract(p.xy)-.5;
   vec3 col=vec3(-1.,0.,1.)-f.x;
   vec3 wx=heartWeights(f.x),wy=heartWeights(f.y);
   ivec2 end=ivec2(size)-1;
   ivec2 at=clamp(ivec2(floor(p.xy)),ivec2(0),end);
   int left=max(0,at.x-1),right=min(end.x,at.x+1);
   // Limit extrapolation near grazing incidence. Keep the comparison
   // soft only over a fraction of the existing bias.
   float guard=max(.000014,abs(bias)*.53);
   float bound=guard*15.;
   vec3 sum=vec3(0.);
   for(int j=0;j<3;j++){
    int row=clamp(at.y+j-1,0,end.y);
    vec3 z=vec3(p.z+bias*.81)+clamp(col*slope.x+(float(j-1)-f.y)*slope.y,-bound,bound);
    vec3 d=vec3(unpackRGBAToDepth(texelFetch(depths,ivec2(left,row),0)),
                unpackRGBAToDepth(texelFetch(depths,ivec2(at.x,row),0)),
                unpackRGBAToDepth(texelFetch(depths,ivec2(right,row),0)));
    sum+=wy[j]*smoothstep(-guard,guard,d-z);
   }
   return mix(1.,dot(wx,sum),intensity);
  }
 #endif
`;

export function heartShadow(s:{vertexShader:string;fragmentShader:string}){
 // The stock offset uses the unflipped vertex normal. A double-sided
 // lining can show either side. Its geometric plane already supplies
 // the receiver correction, so use the actual surface position here.
 s.vertexShader=s.vertexShader.replace("#include <shadowmap_vertex>",`$&
  #if ${active}
   vDirectionalShadowCoord[0]=directionalShadowMatrix[0]*worldPosition;
  #endif
 `);
 s.fragmentShader=s.fragmentShader
  .replace("#include <shadowmap_pars_fragment>","$&\n"+receiver)
  .replace("#include <lights_fragment_begin>",`
   #if ${active}
    #define getShadow heartReceiver
   #endif
   $&
   #if ${active}
    #undef getShadow
   #endif
  `);
}
