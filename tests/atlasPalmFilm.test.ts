import assert from "node:assert/strict";
import test from "node:test";
import * as T from "three";
import {HeldView} from "../app/atlas/porcine/HeldView";
import {gloveGeometry} from "../app/atlas/porcine/gloveGeometry";
import {SupportMap} from "../app/atlas/porcine/palmSupport";

test("finger shading leaves the palm contact frame and material points intact",()=>{
 const g=gloveGeometry("left",true,"cup");
 const {position:p,normal:n,gloveBand:bands,gloveForm:form,gloveRest:rest}=g.attributes;
 assert.deepEqual(rest.array,p.array);
 assert.notEqual(rest.array,p.array);
 const a=new T.Vector3(),b=new T.Vector3();
 let tips=0,creases=0;
 for(let i=0;i<p.count;i++){
  a.fromBufferAttribute(n,i);b.fromBufferAttribute(form,i);
  assert.ok(a.dot(b)>.95&&Math.abs(b.lengthSq()-1)<1e-5);
  if(bands.getZ(i)>.5&&a.dot(b)<.998)tips++;
  if(bands.getY(i)>.2)creases++;
 }
 assert.ok(tips>p.count*.01&&creases>p.count*.04&&bands.array.every(Number.isFinite));
 const held=new HeldView(true);
 const visible=(held.root.getObjectByName("glove.left")!.children[0] as T.Mesh).geometry;
 assert.deepEqual(visible.attributes.normal.array,form.array);
 assert.deepEqual(visible.attributes.position.array,p.array);
 assert.deepEqual(visible.index!.array,g.index!.array);
 const contact=new SupportMap(g);
 const start=p.array.slice(),basis=bands.array.slice();
 for(let x=-18;x<=18;x++)for(let y=-19;y<=19;y++)contact.offer(x,y,0);
 contact.resolve(1,"cup");
 assert.ok(p.array.some((v,i)=>Math.abs(v-start[i])>.05));
 assert.deepEqual(rest.array,start);
 assert.deepEqual(bands.array,basis);
 contact.begin();contact.resolve(0,"cup");
 assert.deepEqual(p.array,start);
 g.dispose();held.hide();
});
