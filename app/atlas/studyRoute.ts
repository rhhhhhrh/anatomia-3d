import {sectionById, speciesOptions, type Catalog} from "./catalog";
import {lessons, matchingLessons, type Lesson, type LessonFilter} from "./learning";

export const groups = [{id:"all",name:"全部"}, ...speciesOptions.map(({id,name})=>({id,name:id==="fish"?"鲤鱼":id==="rat"?"大鼠":name.replace(/解剖$/,"")}))];
export const groupOf = (lesson:Lesson)=>sectionById(lesson.section).species ?? "human";
export const numberOf = (lesson:Lesson)=>String(lessons.indexOf(lesson)+1).padStart(2,"0");

export type StudyHome = "courses"|"library";
export type StudyRoute = {home:StudyHome; filter:LessonFilter; lesson?:Lesson; step?:number};
export type Progress = {id:string; step:number};
export const progressKey = "anatomia.atlas.resume.v1";

function safeStep(lesson:Lesson,n:unknown){
 return typeof n==="number"&&Number.isInteger(n)&&n>=0&&n<lesson.ids.length?n:0;
}
export function readProgress(raw:string|null):Progress|null{
 try{
  const parsed=JSON.parse(raw??"null");
  const lesson=lessons.find(l=>l.id===parsed?.id);
  return lesson?{id:lesson.id,step:safeStep(lesson,parsed.step)}:null;
 }catch{return null}
}

export function readStudy(params:URLSearchParams):StudyRoute|null{
 const home=params.get("study");
 const lesson=lessons.find(l=>l.id===params.get("lesson"));
 if(!lesson&&home!=="courses"&&home!=="library")return null;
 const group=groups.find(g=>g.id===params.get("group"))?.id??"all";
 const filter={group:lesson&&group!=="all"&&group!==groupOf(lesson)?groupOf(lesson):group,unread:params.get("unread")==="1"};
 return {home:home==="library"?"library":"courses",filter,
   ...(lesson?{lesson,step:safeStep(lesson,Number(params.get("step"))-1)}:{})};
}

/** Keep the free atlas link underneath the course. A hard refresh must
 * never confuse a teaching preset or an isolated quiz target with it. */
export function writeStudy(url:URL,route:StudyRoute|null){
 const params=url.searchParams;
 for(const key of ["study","lesson","step","group","unread"])params.delete(key);
 if(!route)return url;
 params.set("study",route.home);
 if(route.filter.group!=="all")params.set("group",route.filter.group);
 if(route.filter.unread)params.set("unread","1");
 if(route.lesson){
  params.set("lesson",route.lesson.id);
  if(route.step)params.set("step",String(safeStep(route.lesson,route.step)+1));
 }
 return url;
}

export function courseList(db:Catalog,filter:LessonFilter,completed:string[],query:string,after?:Lesson){
 const key=query.trim().toLowerCase();
 const rows=matchingLessons(filter,completed,after);
 if(!key)return rows;
 return rows.filter(l=>{
  const parts=l.ids.map(id=>db.byId.get(id));
  return [l.name,l.topic,l.level,groups.find(g=>g.id===groupOf(l))?.name,
    ...parts.map(p=>p?.name),...parts.map(p=>p?.en)].some(t=>t?.toLowerCase().includes(key));
 });
}
