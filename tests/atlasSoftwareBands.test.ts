import assert from "node:assert/strict";
import test from "node:test";
import * as T from "three";
import {Rasterizer} from "../app/atlas/softwareRaster";
import {createLighting,studio} from "../app/atlas/softwareLight";
import {BandEncoder,BandRaster,type Command,type Result} from "../app/atlas/softwareBands";
import {bandRows,SoftwarePool} from "../app/atlas/softwarePool";
import {SoftwareRenderer} from "../app/atlas/SoftwareRenderer";

test("software bands reproduce the full perspective cut, guide, glass and contact shadow across joins",()=>{
  const width=243,height=185;
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(38,width/height,.1,50);
  camera.position.set(.54,.12,5);
  camera.focus=5;camera.lookAt(0,0,0);camera.updateMatrixWorld();
  scene.userData.look={realistic:true,cinema:true,exposure:.9,azimuth:.42};
  const map=new Uint8Array(16*16*4);
  for(let i=0;i<map.length;i++)map[i]=i*37;
  const tissue=new T.Mesh(new T.PlaneGeometry(4.4,3.5),new T.MeshStandardMaterial({side:T.DoubleSide}));
  tissue.material.userData.cutSurface=new T.DataTexture(map,16,16).image;
  tissue.material.userData.guide=new T.Vector4(1,0,0,-.83);
  tissue.rotation.y=-.2;
  const vessel=new T.Mesh(new T.TorusGeometry(1.1,.27,12,36),new T.MeshStandardMaterial({side:T.DoubleSide,color:0xb41219}));
  vessel.position.z=.28;
  vessel.material.clippingPlanes=[new T.Plane(new T.Vector3(1,.5,0).normalize(),.71)];
  vessel.material.userData.tissue="vessel";
  const glass=new T.Mesh(new T.SphereGeometry(.72),new T.MeshStandardMaterial({color:0x89eaba,transparent:true,opacity:.3}));
  glass.position.z=.7;
  scene.add(tissue,vessel,glass);
  const raster=new Rasterizer(),encoder=new BandEncoder();
  const bands=Array.from({length:4},()=>new BandRaster());
  const compare=()=>{
    scene.updateMatrixWorld();
    const look=studio(scene);
    const view=raster.collect(scene,camera,width,height);
    const packet=encoder.pack(view);
    const frame=raster.rows(view);
    frame.surfaces.forEach((surface,group)=>{
      raster.project(surface);
      raster.triangles(frame,group,surface.first,surface.end);
    });
    // Give alternating pixels identical geometry under different IDs.
    // This forces a run length of one without changing a single sample.
    const single={
      ...frame,surfaces:frame.surfaces.concat(frame.surfaces),
      layers:frame.layers.map(layer=>({
        ...layer,owner:layer.owner.map((id,i)=>id&&i%2?id+frame.surfaces.length:id)
      }))
    };
    const runs=bands.map((band,i)=>{
      const first=Math.floor(height*i/bands.length),end=Math.floor(height*(i+1)/bands.length);
      return {first,shade:band.prepare(structuredClone({id:1,packet,look,first,end}))};
    });
    for(const resolve of [false,true]){
      const expected=new Uint8ClampedArray(width*height*4),actual=new Uint8ClampedArray(expected.length);
      createLighting(single,look,resolve)(expected,0,height);
      actual.fill(117);
      createLighting(frame,look,resolve)(actual,0,height);
      assert.equal(actual.findIndex((v,i)=>v!==expected[i]),-1,"run crossed a face, layer, or row");
      actual.fill(71);
      for(const {first,shade} of runs){
        const run=shade(resolve);
        let data=run(0);
        while(!data)data=run(0);
        actual.set(data,first*width*4);
      }
      assert.equal(actual.findIndex((v,i)=>v!==expected[i]),-1,"mismatch at band boundary");
    }
    return packet.updates.size;
  };
  assert.ok(compare()>6);
  vessel.rotation.y=.4;
  glass.position.x=.3;
  assert.equal(compare(),0,"existing frames should send transforms only");
  const positions=vessel.geometry.getAttribute("position");
  positions.setZ(0,positions.getZ(0)+.6);
  positions.needsUpdate=true;
  assert.equal(compare(),1,"a modified array requires just one new upload");
  glass.visible=false;assert.equal(compare(),0);
  glass.visible=true;assert.ok(compare()>0,"dropped meshes must repopulate the worker cache");
});

test("full-size worker frames compose atomically, supersede stale resolves and stop on resize or disposal",{timeout:5000},async()=>{
  const workers:Stub[]=[];
  class Stub {
    messages:Command[]=[];
    onmessage?:({data}:{data:Result})=>void;
    terminated=false;
    constructor(){workers.push(this)}
    postMessage(job:Command){this.messages.push(job)}
    terminate(){this.terminated=true}
    submit(index:number,value:number){
      const job=this.messages[index];
      const motion=this.messages.slice(0,index+1).reverse().find(m=>"packet" in m)!;
      const data=new Uint8ClampedArray((motion.end-motion.first)*motion.packet.width*4).fill(value);
      this.onmessage?.({data:{id:job.id,data}});
    }
  }
  const old=Object.getOwnPropertyDescriptor(globalThis,"Worker");
  Object.defineProperty(globalThis,"Worker",{configurable:true,value:Stub});
  const events:string[]=[];
  const canvas={
    width:1,height:1,style:{},ownerDocument:{},dataset:{} as DOMStringMap,
    getContext:()=>({
      createImageData:(width:number,height:number)=>({width,height,data:new Uint8ClampedArray(width*height*4)}),
      putImageData({width,height,data}:ImageData){
        assert.equal(width,canvas.width);assert.equal(height,canvas.height);
        assert.equal(data.findIndex(x=>x!==data[0]),-1,"no old or torn rows");
        events.push(canvas.dataset.rasterPass+"-"+data[0]);
      },
    }),
  };
  const renderer=new SoftwareRenderer(canvas as unknown as HTMLCanvasElement);
  try{
    renderer.setPixelRatio(1.5);renderer.setSize(960,720);
    const scene=new T.Scene(),camera=new T.OrthographicCamera(-2,2,1.5,-1.5,.1,10);
    camera.position.z=4;
    scene.add(new T.Mesh(new T.PlaneGeometry(2,1),new T.MeshStandardMaterial()));
    renderer.render(scene,camera,()=>events.push("first"));
    assert.ok(workers.length>0&&workers.length<=6);
    const [first,...rest]=workers;
    for(const w of rest.reverse())w.submit(0,81);
    assert.equal(events.length,0);
    first.submit(0,81);
    assert.equal(canvas.dataset.rasterWidth,"1440");
    assert.equal(canvas.dataset.rasterHeight,"1080");
    assert.deepEqual(events,["motion-81","first"]);
    await new Promise(r=>setTimeout(r,140));
    assert.ok("resolve" in first.messages[1]);
    camera.zoom=1.5;camera.updateProjectionMatrix();
    renderer.render(scene,camera,()=>events.push("second"));
    for(const w of workers){w.submit(1,12);w.submit(2,49)}
    assert.deepEqual(events,["motion-81","first","motion-49","second"]);
    renderer.render(scene,camera,()=>events.push("obsolete"));
    renderer.setSize(2048,1600);
    for(const w of workers)w.submit(3,255);
    assert.equal(canvas.dataset.rasterPass,undefined);
    assert.ok(canvas.width*canvas.height<1802000);
    assert.equal(events.length,4);
  }finally{
    renderer.dispose();
    if(old)Object.defineProperty(globalThis,"Worker",old);
    else Reflect.deleteProperty(globalThis,"Worker");
  }
  assert.ok(workers.every(w=>w.terminated));
});

test("adaptive bands preserve all pixels after portrait, landscape, rotation and focus jumps",()=>{
  const raster=new Rasterizer(),encoder=new BandEncoder();
  const bands=Array.from({length:5},()=>new BandRaster());
  const scene=new T.Scene();
  scene.userData.look={realistic:true,cinema:true,exposure:1.06,azimuth:.86};
  const mesh=new T.Mesh(new T.TorusKnotGeometry(.85,.31,96,14),
    new T.MeshStandardMaterial({color:0xae4840,side:T.DoubleSide}));
  mesh.material.userData.tissue="muscle";
  scene.add(mesh);
  let changed=false;
  for(const [width,height] of [[321,193],[213,289]]){
    const data=new Uint8ClampedArray(width*height*4);
    const image={data,width,height} as ImageData;
    const camera=new T.PerspectiveCamera(37,width/height,.1,100);
    camera.focus=5;camera.position.z=5;camera.updateMatrixWorld();
    let rows=bandRows(image,bands.length);
    for(let i=0;i<6;i++){
      mesh.rotation.set(i*.94,i*1.37,-i*.48);
      mesh.position.y=i===1?1.35:i===2?-1.4:0;
      camera.zoom=[.74,1.12,.8,2.7,1.87,.75][i];camera.updateProjectionMatrix();
      scene.updateMatrixWorld();
      const look=studio(scene),view=raster.collect(scene,camera,width,height);
      const packet=encoder.pack(view),frame=raster.rows(view);
      for(const [group,s] of view.surfaces.entries()){
        raster.project(s);raster.triangles(frame,group,s.first,s.end);
      }
      const draws=bands.map((band,j)=>band.prepare(structuredClone({
        id:i,first:rows[j],end:rows[j+1],packet,look,
      })));
      for(const resolve of [false,true]){
        const expected=new Uint8ClampedArray(data.length);
        createLighting(frame,look,resolve)(expected,0,height);
        draws.forEach((draw,j)=>data.set(draw(resolve)()!,rows[j]*width*4));
        assert.equal(data.findIndex((v,k)=>v!==expected[k]),-1,"a band changed depth or shading");
      }
      rows=bandRows(image,bands.length);
      assert.equal(rows[0],0);assert.equal(rows.at(-1),height);
      for(let j=0;j<bands.length;j++){
        const size=rows[j+1]-rows[j];
        assert.ok(size>=Math.floor(height/(3*bands.length))&&size<=Math.ceil(2.25*height/bands.length));
        if(Math.abs(size-height/bands.length)>5)changed=true;
      }
    }
  }
  assert.ok(changed,"the new partition must actually move");
});

test("a complete motion owns its exact rows through resolve, interruption and worker rejection",()=>{
  const workers:Stub[]=[];
  class Stub {
    jobs:Command[]=[];
    stopped=false;
    onmessage?:({data}:{data:Result})=>void;
    constructor(){workers.push(this)}
    postMessage(job:Command){this.jobs.push(job)}
    terminate(){this.stopped=true}
    answer(index:number,value:number,invalid=false){
      const {id}=this.jobs[index];
      const motion=this.jobs.slice(0,index+1).reverse().find(q=>"packet" in q)!;
      const {first,end,packet:{width,height}}=motion;
      const data=new Uint8ClampedArray(invalid?1:(end-first)*width*4);
      if(value)data.fill(value);
      else for(let y=first;y<end;y++)if(y<height*.28)data.fill(255,(y-first)*width*4,(y-first+1)*width*4);
      this.onmessage?.({data:{id,data}});
    }
  }
  const saved=Object.getOwnPropertyDescriptor(globalThis,"Worker");
  Object.defineProperty(globalThis,"Worker",{configurable:true,value:Stub});
  const pool=new SoftwarePool();
  const width=643,height=591,image={width,height,data:new Uint8ClampedArray(width*height*4)} as ImageData;
  const scene=new T.Scene(),cam=new T.PerspectiveCamera(34,width/height,.1,20);
  cam.position.z=4;cam.updateMatrixWorld();
  scene.add(new T.Mesh(new T.PlaneGeometry(2,1),new T.MeshStandardMaterial()));
  scene.updateMatrixWorld();
  const view=new Rasterizer().collect(scene,cam,width,height);
  const done:string[]=[];
  const send=(resolve:boolean)=>pool.draw(view,studio(scene),image,resolve,()=>done.push(resolve?"still":"moving"),()=>done.push("fail"));
  try{
    assert.ok(send(false));
    for(const worker of workers)worker.answer(0,0);
    const prediction=bandRows(image,workers.length);
    assert.ok(send(true));
    for(const worker of workers)worker.answer(1,71);
    assert.deepEqual(done,["moving","still"]);
    assert.ok(send(false));
    workers.forEach((worker,i)=>{
      const job=worker.jobs[2];assert.ok("packet" in job);
      assert.equal(job.first,prediction[i]);assert.equal(job.end,prediction[i+1]);
    });
    for(const worker of workers)worker.answer(2,29);
    assert.ok(send(true));
    assert.ok(send(false));
    for(const worker of workers){worker.answer(3,35);worker.answer(4,72);worker.answer(4,98)}
    assert.ok(image.data.every(v=>v===72));
    assert.deepEqual(done,["moving","still","moving","moving"]);
    assert.ok(send(false));workers[0].answer(5,0,true);
    assert.equal(done.at(-1),"fail");
    assert.ok(workers.every(w=>w.stopped));
    assert.equal(send(false),false,"the next frame must switch to local rasterization");
  }finally{
    pool.release();
    if(saved)Object.defineProperty(globalThis,"Worker",saved);
    else Reflect.deleteProperty(globalThis,"Worker");
  }
});
