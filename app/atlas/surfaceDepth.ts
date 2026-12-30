import * as T from "three";

// Run the inexpensive depth pass in the *same* multisampled framebuffer
// as the tissue shader. The ID map has one sample per pixel and cannot be
// used to infer the coverage of thin silhouettes or individual cap edges.
export class SurfaceDepth{
 private readonly material=new T.ShaderMaterial({
   side:T.DoubleSide,depthWrite:true,depthTest:true,colorWrite:false,
   // One unit of slack also covers drivers which round the projection
   // differently when no varyings cross the vertex/fragment interface.
   polygonOffset:true,polygonOffsetFactor:0,polygonOffsetUnits:1,
   vertexShader:`
     invariant gl_Position;
     void main(){
       vec4 mvPosition = modelViewMatrix * vec4(position,1.);
       gl_Position = projectionMatrix * mvPosition;
     }`,
   fragmentShader:`void main(){gl_FragColor=vec4(0.);}`
 });
 private readonly proxies=new T.Group();
 private meshes=new WeakMap<T.Mesh,T.Mesh>();
 private active=false;
 constructor(){
   // Groups have their own sort bucket. Always fill depth before the
   // standard opaque list, including pieces under separate cut groups.
   this.proxies.renderOrder=-10000;
   this.proxies.matrixAutoUpdate=false;
 }
 private fill(scene:T.Scene,camera:T.Camera){
   const {proxies,material}=this;
   scene.traverseVisible(mesh=>{
     if(!(mesh instanceof T.Mesh)||!camera.layers.test(mesh.layers)||mesh instanceof T.SkinnedMesh||
        mesh instanceof T.InstancedMesh||mesh.morphTargetInfluences||mesh.geometry.groups.length)return;
     const m=mesh.material;
     if(!m?.userData?.surface||!m.visible||m.side!==T.DoubleSide||m.transparent||m.opacity!==1||
        !m.depthWrite||!m.depthTest||m.wireframe||m.clippingPlanes||m.alphaTest>0||m.polygonOffset)return;
     let copy=this.meshes.get(mesh);
     if(!copy){
       copy=new T.Mesh(mesh.geometry,material);
       copy.matrixAutoUpdate=false;
       copy.matrixWorldAutoUpdate=false;
       this.meshes.set(mesh,copy);
     }
     // The ID and shadow passes have already evaluated the hierarchy.
     // Borrow current buffers and transforms, including a newly refined
     // display mesh. Never duplicate geometry or modify a source material.
     copy.geometry=mesh.geometry;
     copy.matrixWorld.copy(mesh.matrixWorld);
     copy.frustumCulled=mesh.frustumCulled;
     copy.layers.mask=mesh.layers.mask;
     proxies.add(copy);
   });
 }
 render(renderer:T.WebGLRenderer,scene:T.Scene,camera:T.Camera){
   if(this.active||scene.overrideMaterial){
     renderer.render(scene,camera);return;
   }
   this.active=true;
   try{
     this.fill(scene,camera);
     if(this.proxies.children.length)scene.add(this.proxies);
     renderer.render(scene,camera);
   }finally{
     this.proxies.removeFromParent();
     this.proxies.clear();
     this.active=false;
   }
 }
 dispose(){
   this.material.dispose();
   this.proxies.removeFromParent();
   this.proxies.clear();
   this.meshes=new WeakMap();
 }
}
