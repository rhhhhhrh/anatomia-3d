import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import {assetRoot,Catalog,isolate,speciesOptions} from "../app/atlas/catalog";
import {lessons} from "../app/atlas/learning";
import {landing,linkForView} from "../app/atlas/navigation";
import {courseList,groupOf,groups,readProgress,readStudy,writeStudy} from "../app/atlas/studyRoute";

const db=new Catalog(JSON.parse(readFileSync("public"+assetRoot+"/index.json","utf8")));
const all={group:"all",unread:false};
const home=()=>new URL("http://127.0.0.1:3058/?look=cinema");

test("all course steps deep-link without replacing the original isolated atlas selection or lighting",()=>{
 const original=isolate(db.preset("hand-left"),db);
 for(const lesson of lessons)for(let step=0;step<lesson.ids.length;step++){
  const filter={group:groupOf(lesson),unread:true};
  const u=linkForView(home(),db,original);
  const bare=u.href;
  const route={home:"courses" as const,lesson,filter,step};
  writeStudy(u,route);
  assert.deepEqual(readStudy(u.searchParams),route);
  assert.deepEqual(landing(db,u.searchParams).ids,original.ids);
  assert.equal(writeStudy(u,null).href,bare);
 }
});
test("unknown ids, stale filters and invalid progress cannot redirect outside an available lesson",()=>{
 const wrist=lessons[0];
 assert.equal(readStudy(new URLSearchParams("lesson=invalid")),null);
 assert.deepEqual(readStudy(new URLSearchParams("study=library&group=old&lesson=bad&step=200")),{home:"library",filter:all});
 for(const step of ["-1","1.7","999","Infinity","NaN","0"]){
  const route=readStudy(new URLSearchParams("lesson=wrist&group=fish&step="+step))!;
  assert.equal(route.step,0);assert.equal(route.filter.group,"human");
 }
 for(const bad of [null,"","null","[]","[","{}",'{"id":"unknown"}'])assert.equal(readProgress(bad),null);
 for(const step of [null,-1,8,.5,"2",{}])assert.deepEqual(readProgress(JSON.stringify({id:wrist.id,step})),{id:wrist.id,step:0});
 assert.deepEqual(readProgress(JSON.stringify({id:wrist.id,step:2})),{id:wrist.id,step:2});
});
test("course discovery, resume and next work within the current species, query and completion filter",()=>{
 assert.deepEqual(groups.map(g=>g.id),["all",...speciesOptions.map(s=>s.id)]);
 const done=lessons.filter((_,i)=>i%2===0).map(l=>l.id);
 for(const {id} of speciesOptions){
  const filter={group:id,unread:true};
  const expected=lessons.filter(l=>groupOf(l)===id&&!done.includes(l.id));
  assert.deepEqual(courseList(db,filter,done,"  "),expected);
  assert.deepEqual(courseList(db,filter,done,"",expected[0]),expected.slice(1));
 }
 const wrist=lessons[0];
 assert.equal(courseList(db,all,[],"  腕骨 ")[0],wrist);
 assert.equal(courseList(db,all,[],"scAPHoId")[0],wrist);
 assert.equal(courseList(db,all,[],"示指")[0],wrist);
 assert.deepEqual(courseList(db,all,[],"无此课程"),[]);
 assert.equal(courseList(db,all,[],"进阶").every(l=>l.level==="进阶"),true);
});
