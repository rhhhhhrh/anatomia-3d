import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import {frameColorPenPreview, HoverOnlySurfaceBridge} from "../app/anatomy/dissection/input/camera/CameraWorkspaceScene";
import {teachingFixture} from "./helpers/CameraTeachingFixture";

const viewports=[[983,624,1],[368,275,3],[290,210,2],[1700,410,2],[3840,2160,2]];

test("only the projection changes and the preview stays inside the pixel budget",()=>{
  const camera=new THREE.PerspectiveCamera(38,1,.001,5);
  camera.position.set(0,.98,.4);
  camera.lookAt(0,.8,.2);
  camera.updateMatrixWorld();
  const basis=camera.matrixWorld.clone();
  for(const [width,height,dpr] of viewports){
    const ratio=frameColorPenPreview(camera,width,height,dpr);
    const w=Math.floor(width*ratio),h=Math.floor(height*ratio);
    assert.ok(w>0&&h>0&&w*h<=1_200_000&&w<=1600&&h<=1200);
    if(width<=1000)assert.ok(w>=width&&h>=height);
    assert.equal(camera.aspect,width/height);
    camera.updateMatrixWorld();
    assert.ok(camera.matrixWorld.equals(basis));
    const center=new THREE.Vector3(0,.8,.2).project(camera);
    assert.ok(Math.abs(center.x-.38)<1e-6&&Math.abs(center.y)<1e-6);
  }
});

// Test projected vertices, including the rounded end of the actual handle, not just the tip.
function projectedBounds(root:THREE.Object3D,camera:THREE.Camera){
  const bounds=new THREE.Box3(),point=new THREE.Vector3();
  root.updateWorldMatrix(true,true);
  root.traverseVisible(object=>{
    if(!(object instanceof THREE.Mesh)||object.material.visible===false)return;
    const positions=object.geometry.getAttribute("position");
    for(let i=0;i<positions.count;i++){
      bounds.expandByPoint(point.fromBufferAttribute(positions,i).applyMatrix4(object.matrixWorld).project(camera));
    }
  });
  assert.ok(!bounds.isEmpty());
  return bounds;
}

for(const professional of [true,false])test("horizontal red pen stays framed at all four corners with "+(professional?"the GLB":"the fallback"),async()=>{
  const f=await teachingFixture(professional,"production");
  try{
    f.controller.disable(true);
    f.controller.setStraightBridge(new HoverOnlySurfaceBridge(f.asset));
    f.bridge.dispose();
    f.controller.enable(f.tool);
    assert.ok(f.controller.beginCameraHover("preview","color-pen"));
    assert.ok(f.controller.armCameraHover("preview"));
    const original=f.asset.mesh.geometry;
    for(const [width,height,dpr] of viewports){
      frameColorPenPreview(f.camera,width,height,dpr);
      const pad=projectedBounds(f.asset.group,f.camera);
      const viewport=new THREE.Box3(new THREE.Vector3(-.99,-.99,-1),new THREE.Vector3(.99,.99,1));
      assert.ok(viewport.containsBox(pad));
      for(const [x,y] of [[0,0],[-1,-1],[-1,1],[1,-1],[1,1]]){
        f.advance(20);
        assert.ok(f.controller.applyCameraHover("preview",{
          pointer:[x,y],relativeQuaternion:[0,0,0,1],timestamp:f.now(),
        }));
        const tool=projectedBounds(f.tool.root,f.camera);
        assert.ok(viewport.containsBox(tool),"cropped at "+[width,height,x,y]);
        const tip=f.tool.tip.getWorldPosition(new THREE.Vector3());
        assert.ok(tip.distanceTo(new THREE.Vector3(x*.057,.8,.2-y*.038))<1e-6);
        assert.equal(f.controller.snapshot().actualDepth,0);
        assert.equal(f.asset.snapshot().committed,false);
        assert.equal(f.asset.mesh.geometry,original);
      }
    }
  }finally{f.close()}
});
