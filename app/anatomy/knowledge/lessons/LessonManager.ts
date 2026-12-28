import type { RegisteredStructure } from "../../types";
import type { SpeciesDefinition,SpeciesId } from "../../species/SpeciesManifest";
import { anatomyKnowledgeGraph } from "../relations/KnowledgeGraph";
import { anatomyLessons } from "./catalog";
import type { AnatomyLesson,LessonAction,LessonProgress } from "../types";

export class LessonManager{
 constructor(private lessons:readonly AnatomyLesson[]=anatomyLessons){}
 available(species:SpeciesDefinition,structures:readonly RegisteredStructure[]=[]){return this.lessons.filter(lesson=>lesson.speciesId===species.id&&lesson.requiredSystems.every(system=>species.availableSystems.includes(system))&&this.targetsResolvable(lesson,species,structures));}
 get(id:string){return this.lessons.find(lesson=>lesson.id===id)??null;}
 start(id:string):LessonProgress{const lesson=this.get(id);if(!lesson)throw new Error(`Unknown lesson: ${id}`);return{lessonId:id,stepIndex:0,completedSteps:[],complete:false,message:lesson.steps[0]?.instruction??"课程没有步骤"};}
 evaluate(progress:LessonProgress,action:LessonAction,target:string){const lesson=this.get(progress.lessonId);if(!lesson||progress.complete)return progress;const step=lesson.steps[progress.stepIndex];if(!step||step.action!==action||!this.matches(lesson.speciesId,step.target,target))return{...progress,message:"当前操作尚未满足本步骤要求。"};const completed=[...progress.completedSteps,step.order],nextIndex=progress.stepIndex+1,complete=nextIndex>=lesson.steps.length;return{lessonId:progress.lessonId,stepIndex:nextIndex,completedSteps:completed,complete,message:complete?"课程完成。":lesson.steps[nextIndex].instruction};}
 private matches(speciesId:SpeciesId,expected:string,actual:string){
  const normalize=(value:string)=>value.toLowerCase().replace(/[^a-z0-9]+/g,"_").replace(/^_+|_+$/g,"");
  const wanted=normalize(expected),received=normalize(actual);
  if(wanted===received||received.endsWith(`_${wanted}`))return true;
  const item=anatomyKnowledgeGraph.get(speciesId,actual);
  return item?.id===expected||item?.system===expected;
 }
 private targetsResolvable(lesson:AnatomyLesson,species:SpeciesDefinition,structures:readonly RegisteredStructure[]){return lesson.steps.every(step=>{
  if(species.availableSystems.includes(step.target as never))return true;
  const knowledge=anatomyKnowledgeGraph.get(species.id,step.target);
  if(knowledge&&species.availableSystems.includes(knowledge.system))return true;
  return structures.some(structure=>this.matches(species.id,step.target,structure.id)||this.matches(species.id,step.target,structure.nodeName));
 });}
}
