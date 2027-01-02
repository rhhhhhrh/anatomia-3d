import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import type {Catalog} from "../app/atlas/catalog";
import {specimens} from "../app/atlas/dissection";
import {readBench,writeBench,entryPose} from "../app/atlas/porcine/benchRoute";
import {actions,available,original,pickAction,transition,visibleParts,type Action} from "../app/atlas/porcine/labState";
import {SpecimenDeck} from "../app/atlas/porcine/SpecimenDeck";
import {Tray,moveItem,type Location} from "../app/atlas/porcine/Tray";

test("Every specimen has a deep link independent of the guided exercise and legacy lab",()=>{
 const routes=["pig-eye",...specimens.map(s=>s.id)];
 assert.equal(new Set(routes).size,24);
 for(const id of routes)for(const method of ["free","guided","layers"] as const){
  const url=writeBench(new URL("https://localhost/?dissect=heart&wrist=1&study=courses"),{id,method});
  assert.deepEqual(readBench(url.searchParams),{id,method});
  assert.equal(url.searchParams.has("dissect"),false);
  assert.equal(url.searchParams.has("wrist"),false);
  assert.equal(writeBench(url,null).search,"?study=courses");
 }
 const view={id:"frog",method:"free",held:true,wide:true} as const;
 const url=writeBench(new URL("https://localhost/?study=courses"),view);
 assert.deepEqual(readBench(url.searchParams),view);
 assert.equal(writeBench(url,null).search,"?study=courses");
 assert.deepEqual(readBench(new URLSearchParams("bench=frog&hold=1&benchUI=focus&method=guided")),{id:"frog",method:"guided"});
 assert.equal(readBench(new URLSearchParams("bench=missing")),null);
 assert.deepEqual(readBench(new URLSearchParams("dissect=pig-eye")),{id:"pig-eye",method:"layers"});
});

test("the free carp link opens intact stock without leaking its pose into another exercise",()=>{
 const url=new URL("https://localhost/?bench=fish&hold=1&benchUI=focus&carpPose=arched&carpPhoto=reverse");
 assert.equal(entryPose(url.searchParams),"arched");
 writeBench(url,{id:"fish",held:true,wide:true,method:"free"});
 assert.equal(entryPose(url.searchParams),"arched");
 url.searchParams.set("carpPose","folded");
 assert.equal(entryPose(url.searchParams),true);
 url.searchParams.set("carpPose","invalid");
 assert.equal(entryPose(url.searchParams),false);
 for(const query of ["bench=frog","bench=fish&method=guided","bench=fish&method=layers"]){
  assert.equal(entryPose(new URLSearchParams(query+"&carpPose=arched")),false);
 }
 writeBench(url,{id:"frog",method:"free"});
 assert.equal(url.search,"?bench=frog");
});

test("Pig-eye observation allows independent separation and refuses impossible transitions",()=>{
 assert.equal(transition(original,"scissors","open"),original);
 assert.equal(pickAction(original,"forceps","lens"),undefined);
 for(const order of [["lens","gel","lift"],["gel","lift","lens"],["gel","lens","lift"]] as const){
  let state=original;
  for(const op of ["incise","open",...order] as Action[]){
   assert.ok(available(state).includes(op));
   if(!state.gel)assert.ok(!available(state).includes("lift"));
   state=transition(state,actions[op].tool,op);
   assert.equal(transition(state,actions[op].tool,op),state);
  }
  assert.deepEqual(available(state),[]);
  assert.ok(visibleParts(state).includes("disc"));
 }
 assert.equal(original.open,false);
});

const deck=()=>new SpecimenDeck("pig-eye",{} as Catalog);
const section=(x:number,y:number,z:number,d=0)=>new T.Plane(new T.Vector3(x,y,z).normalize(),-d);
function pose(row:Location){
 return {id:row.body.uid,q:row.attitude.toArray(),xy:row.xy.toArray(),dish:row.dish};
}
function checkPlacement(tray:Tray){
 const boxes:T.Box2[]=[];
 const dishes=new Set();
 for(const row of tray.state.items){
  const {body,dish,xy}=row;
  const {min,max}=body.footprint(row,tray.factor);
  assert.ok(Math.abs(body.group.position.z+min.z-(dish?.094:.004))<1e-5);
  if(dish){assert.ok(!dishes.has(dish)&&body.radius*tray.factor<1.303);dishes.add(dish);continue}
  const projected=new T.Box2(new T.Vector2(min.x,min.y).add(xy),new T.Vector2(max.x,max.y).add(xy));
  assert.ok(!boxes.some(b=>b.intersectsBox(projected)),"overlapping sample bounds");
  assert.ok(projected.min.x>=-3.04&&projected.max.x<=3.087&&projected.min.y>=-3.23&&projected.max.y<=3.23);
  boxes.push(projected);
 }
 for(const mark of tray.state.marks){
  const found=tray.state.items.find(i=>i.body.uid===mark.body);
  assert.ok(found,"orphaned annotation");
  assert.ok(found.body.constraints.every(p=>p.distanceToPoint(mark.local)>-1e-5));
  assert.ok(mark.local.distanceTo(found.body.native(found.body.point(mark.local)))<1e-5);
 }
}

test("Repeated cuts reparent marks, keep other specimens intact and can be undone",async t=>{
 const tray=new Tray();
 t.after(()=>tray.dispose());
 assert.ok(await tray.add(deck(),true));
 const left=tray.mark(new T.Vector3(.22,.23,-.5),"first");
 const second=tray.mark(new T.Vector3(-.22,-.23,-.5),"second");
 assert.ok(await tray.cut(section(0,1,0),true));
 const other=tray.state.items[1].body;
 assert.equal(tray.state.marks[1].body,other.uid);
 const snapshot=tray.state;
 assert.ok(await tray.cut(section(1,0,0,-.12),true));
 checkPlacement(tray);
 const third=tray.state;
 assert.equal(third.items.length,3);
 assert.equal(third.marks[0].body,tray.current.body.uid);
 assert.equal(third.items.find(i=>i.body.uid===other.uid)?.body,other);
 tray.undo();assert.equal(tray.state,snapshot);
 tray.redo();assert.equal(tray.state,third);
 tray.rename(left,"  observation A ");
 assert.equal(tray.state.marks[0].caption,"observation A");
 tray.remove();
 assert.deepEqual(tray.state.marks.map(m=>m.uid),[second]);
 tray.undo();tray.erase(second);
 assert.ok(!tray.canRedo);
 assert.deepEqual(tray.state.marks.map(m=>m.uid),[left]);
 checkPlacement(tray);
});

test("A parallel double section is atomic. Occupied dishes reject a second sample",async t=>{
 const tray=new Tray();
 t.after(()=>tray.dispose());
 assert.ok(await tray.add(deck(),true));
 for(const y of [-.45,0,.45])tray.mark(new T.Vector3(.18,y,.25),String(y));
 const before=tray.state;
 assert.equal(await tray.slab(section(0,1,0,.98),.45,true),false);
 assert.equal(tray.state,before);
 assert.equal(await tray.slab(section(0,1,0),NaN,true),false);
 assert.ok(await tray.slab(section(0,1,0),.35,true));
 const {items,marks}=tray.state;
 assert.equal(items.length,3);
 assert.equal(new Set(marks.map(m=>m.body)).size,3);
 checkPlacement(tray);
 const chosen=tray.current.body;
 const moved=moveItem(items,chosen,new T.Vector2(),1);
 assert.ok(moved);
 tray.commit({items:moved},"dish");
 assert.equal(tray.current.dish,1);
 const neighbour=moved.find(i=>i.body!==chosen)!;
 assert.equal(moveItem(moved,neighbour.body,new T.Vector2(),1),undefined);
 assert.ok(tray.turn(new T.Vector3(1,0,0),Math.PI));
 assert.deepEqual(pose(tray.state.items.find(i=>i.body===neighbour.body)!),pose(neighbour));
 checkPlacement(tray);
 tray.undo();tray.undo();tray.undo();
 assert.equal(tray.state,before);
 tray.redo();checkPlacement(tray);
});

test("Adding and replacing specimens does not discard the undoable workspace",async t=>{
 const tray=new Tray();
 t.after(()=>tray.dispose());
 for(let i=0;i<5;i++){
  assert.ok(await tray.add(deck(),true));
  checkPlacement(tray);
 }
 tray.mark(new T.Vector3(0,0,1),"keep");
 const full=tray.state;
 assert.ok(await tray.add(deck(),true,true));
 assert.equal(tray.state.items.length,1);
 assert.equal(tray.state.marks.length,0);
 tray.undo();assert.equal(tray.state,full);checkPlacement(tray);
});
