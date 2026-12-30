import assert from "node:assert/strict";
import test from "node:test";
import * as T from "three";
import {SoftwareRenderer} from "../app/atlas/SoftwareRenderer";

// A minimal Canvas2D sink. No browser, GPU, snapshots or native canvas needed.
function setup(){
  let pixels=new Uint8ClampedArray(0);
  const canvas={
    width:0,height:0,style:{},
    getContext(type:string){
      assert.equal(type,"2d");
      return {
        createImageData:(width:number,height:number)=>({width,height,data:new Uint8ClampedArray(width*height*4)}),
        putImageData(image:ImageData){pixels=image.data.slice()},
        clearRect(){pixels.fill(0)},
      };
    },
  };
  const renderer=new SoftwareRenderer(canvas as unknown as HTMLCanvasElement);
  renderer.setPixelRatio(2);renderer.setSize(64,48,false);
  assert.equal(canvas.width,128);assert.equal(canvas.height,96);
  const camera=new T.OrthographicCamera(-2,2,1.5,-1.5,.1,25);
  camera.position.z=6;
  const scene=new T.Scene();
  const render=()=>renderer.render(scene,camera);
  const pixel=(x:number,y:number)=>[...pixels.slice(4*(x+128*y),4*(x+128*y)+4)];
  return {scene,camera,render,pixel,renderer,canvas};
}
const plane=(color:number,z:number,opacity=1)=>{
  const mesh=new T.Mesh(new T.PlaneGeometry(2.5,2),new T.MeshStandardMaterial({color,opacity,transparent:opacity<1}));
  mesh.position.z=z;
  return mesh;
};

test("depth, clipping and visibility use the current view and world planes",()=>{
  const {scene,render,pixel}=setup();
  const near=plane(0xff0000,1),far=plane(0x0000ff,0);
  scene.add(near,far);
  render();
  assert.equal(pixel(0,0)[3],0);
  assert.ok(pixel(54,48)[0]>pixel(54,48)[2]);
  near.material.clippingPlanes=[new T.Plane(new T.Vector3(1,0,0),-.25)];
  render();
  assert.ok(pixel(70,48)[2]>pixel(70,48)[0]);
  assert.ok(pixel(73,48)[0]>pixel(73,48)[2]);
  near.material.clippingPlanes[0].negate();
  render();
  assert.ok(pixel(73,48)[0]<pixel(73,48)[2]);
  near.visible=false;far.position.z=-22;
  render();
  assert.equal(pixel(64,48)[3],0);
});

test("two tinted transparent surfaces composite by pixel depth, including over empty space",()=>{
  const {scene,render,pixel}=setup();
  const red=plane(0xff0000,1,.5),green=plane(0x00ff00,0,.5),blue=plane(0x0000ff,.5);
  scene.add(green,red);render();
  const rgba=pixel(64,48);
  assert.equal(rgba[3],191);
  assert.ok(rgba[0]>rgba[1]&&rgba[1]>rgba[2]);
  scene.add(green);render();assert.deepEqual(pixel(64,48),rgba);
  scene.add(blue);render();
  const [r,g,b,a]=pixel(64,48);
  assert.ok(r>g&&b>g);assert.equal(a,255);
  green.position.z=2;render();assert.ok(pixel(64,48)[1]>pixel(64,48)[0]);
});

test("projection follows nested rigid transforms, a detached orbit camera and zoom",()=>{
  const {scene,camera,render,pixel,renderer,canvas}=setup();
  const pivot=new T.Group(),finger=new T.Mesh(new T.BoxGeometry(.18,.18,.18),new T.MeshStandardMaterial());
  scene.add(pivot);pivot.add(finger);
  finger.matrixAutoUpdate=false;finger.matrix.makeTranslation(.85,0,0);
  function projected(){
    const point=new T.Vector3().applyMatrix4(finger.matrixWorld).project(camera);
    return [Math.floor(64*(1+point.x)),Math.floor(48*(1-point.y))] as const;
  }
  render();
  const old=projected();
  assert.equal(pixel(...old)[3],255);
  pivot.rotation.z=1.1;camera.position.set(2,1,5);camera.lookAt(0,0,0);
  camera.zoom=1.5;camera.updateProjectionMatrix();
  render();
  assert.equal(pixel(...old)[3],0);assert.equal(pixel(...projected())[3],255);
  renderer.dispose();renderer.forceContextLoss();render();assert.equal(canvas.width,1);
});

test("visible pixels agree with atlas ray picking after oblique cuts and a mirrored transform",()=>{
  const {scene,camera,render,pixel}=setup();
  const cut=new T.Plane(new T.Vector3(1,-.4,.3).normalize(),.21);
  const part=new T.Mesh(new T.TorusGeometry(.76,.21,10,42),new T.MeshStandardMaterial({
    side:T.DoubleSide,clippingPlanes:[cut],
  }));
  part.scale.set(-1.18,.9,.84);
  part.rotation.set(.51,.36,.09);
  part.position.set(.22,-.11,.04);
  scene.add(part);
  camera.position.set(-.5,.7,6.2);camera.lookAt(0,0,0);
  camera.zoom=1.2;camera.updateProjectionMatrix();
  render();
  const ray=new T.Raycaster();
  let count=0;
  for(let y=2;y<96;y+=5)for(let x=2;x<128;x+=5){
    ray.setFromCamera(new T.Vector2((x+.5)/64-1,1-(y+.5)/48),camera);
    const hit=ray.intersectObject(part).some(({point})=>cut.distanceToPoint(point)>=0);
    if(hit)count++;
    assert.equal(pixel(x,y)[3]!==0,hit,`pixel ${x},${y}`);
  }
  assert.ok(count>30);
});

test("linear vertex tints, emissive, exposure and light direction are respected",()=>{
  const {scene,render,pixel}=setup();
  const mesh=plane(0x555555,0);
  mesh.geometry.setAttribute("color",new T.Float32BufferAttribute(Array(4).fill([2,.8,.1,1]).flat(),4));
  mesh.material.vertexColors=true;
  mesh.rotation.y=.45;
  scene.userData.look={realistic:true,exposure:.6,azimuth:-Math.PI/2};
  scene.add(mesh);render();
  const [r,g,b]=pixel(64,48);
  assert.ok(r>g&&g>b);
  scene.userData.look.azimuth=Math.PI/2;render();
  const lit=pixel(64,48)[0];
  assert.ok(lit>r);
  scene.userData.look.exposure=1.5;render();assert.ok(pixel(64,48)[0]>lit);
  mesh.material.emissive.setRGB(0,0,.7);render();assert.ok(pixel(64,48)[2]>pixel(64,48)[0]);
  mesh.material.emissive.setRGB(0,0,0);
  mesh.geometry.setAttribute("color",new T.Uint8BufferAttribute(Array(4).fill([30,245,55,255]).flat(),4,true));
  scene.userData.look.realistic=false;render();
  assert.ok(pixel(64,48)[1]>pixel(64,48)[0]);
});

function staged(record:(stage:"preview"|"refined"|"clear",pixels:ImageData)=>void){
  let last:ImageData;
  function canvas(){
    const element={
      width:1,height:1,style:{width:"",height:""},dataset:{} as DOMStringMap,
      ownerDocument:{createElement:canvas},
      getContext:()=>({
        canvas:element,
        createImageData:(width:number,height:number)=>({width,height,data:new Uint8ClampedArray(width*height*4)}),
        putImageData(image:ImageData){
          last=image;
          if(element===output){
            assert.equal(element.dataset.rasterWidth,String(element.width));
            assert.equal(element.dataset.rasterHeight,String(element.height));
            assert.equal(image.width,element.width);
            assert.equal(image.height,element.height);
            record(element.dataset.rasterPass==="resolve"?"refined":"preview",image);
          }
        },
        drawImage(){assert.fail("A frame must not be stretched on commit")},
        clearRect(){record("clear",last)},
      }),
    };
    return element;
  }
  const output=canvas();
  const renderer=new SoftwareRenderer(output as unknown as HTMLCanvasElement);
  const scene=new T.Scene(),camera=new T.OrthographicCamera(-2,2,1.5,-1.5,.1,10);
  camera.position.z=3;
  const surface=plane(0xff0000,0);
  scene.add(surface);
  renderer.setSize(256,160);
  return {renderer,scene,camera,surface,output};
}

test("only the latest preview unlocks picking, before refinement and after the commit",{timeout:5000},async t=>{
  // Force each slice to yield, independently of the machine running this test.
  let clock=0;
  t.mock.method(performance,"now",()=>clock+=25);
  let finish!:(pixels:ImageData)=>void;
  const settled=new Promise<ImageData>(resolve=>{finish=resolve});
  const events:string[]=[];
  const {renderer,scene,camera,surface,output}=staged((stage,pixels)=>{
    events.push(stage);
    if(stage==="refined")finish(pixels);
  });
  renderer.render(scene,camera,()=>events.push("obsolete"));
  camera.zoom=1.15;camera.updateProjectionMatrix();
  renderer.render(scene,camera,()=>events.push("skipped"));
  surface.material.color.setHex(0x00ff00);
  renderer.render(scene,camera,()=>events.push("current"));
  assert.deepEqual(events,[]);
  const resolved=await settled;
  const k=4*(Math.floor(resolved.height/2)*resolved.width+Math.floor(resolved.width/2));
  assert.ok(resolved.data[k+1]>resolved.data[k]);
  assert.equal(output.style.width,"256px");
  assert.equal(output.width,256);
  assert.deepEqual(events,["preview","preview","current","refined"]);
  renderer.dispose();
});

test("an empty replacement clears the canvas before notifying, including in the synchronous path",t=>{
  let clock=0;
  t.mock.method(performance,"now",()=>clock+=25);
  const events:string[]=[];
  const {renderer,scene,camera}=staged(stage=>events.push(stage));
  renderer.render(scene,camera,()=>events.push("obsolete"));
  scene.clear();
  renderer.render(scene,camera,()=>events.push("empty"));
  renderer.setSize(48,48);
  renderer.render(scene,camera,()=>events.push("small"));
  assert.deepEqual(events,["clear","empty","clear","small"]);
  renderer.dispose();
});

for(const phase of ["preview","refined"] as const){
  test("a deferred "+phase+" failure is reported once and allows immediate retry",{timeout:5000},async t=>{
    let clock=0;
    t.mock.method(performance,"now",()=>clock+=25);
    const fault=new Error(phase+" commit failed");
    const events:string[]=[];
    let fail=true,finish!:()=>void;
    const recovered=new Promise<void>(resolve=>{finish=resolve});
    const {renderer,scene,camera}=staged(stage=>{
      if(fail&&stage===phase)throw fault;
      events.push(stage);
    });
    renderer.onError=error=>{
      assert.equal(error,fault);
      events.push("error");
      fail=false;
      renderer.render(scene,camera,()=>{events.push("recovered");finish()});
    };
    renderer.render(scene,camera,()=>events.push("ready"));
    assert.deepEqual(events,[]);
    await recovered;
    renderer.dispose();
    assert.deepEqual(events,phase==="preview"?["error","preview","recovered"]:
      ["preview","ready","error","preview","recovered"]);
  });
}
