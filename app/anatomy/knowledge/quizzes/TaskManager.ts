import type { SpeciesId } from "../../species/SpeciesManifest";
import { anatomyKnowledgeGraph } from "../relations/KnowledgeGraph";
import type { CurriculumTask,TaskResult } from "../types";
export class TaskManager{
 evaluate(task:CurriculumTask,event:{type:CurriculumTask["type"];target:string;explanation?:string}):TaskResult{if(task.speciesId!==this.speciesOf(event.target,task.speciesId))return{correct:false,complete:false,message:"该结构不属于当前物种。"};const expected=anatomyKnowledgeGraph.get(task.speciesId,task.target),actual=anatomyKnowledgeGraph.get(task.speciesId,event.target),targetCorrect=task.target===event.target||(expected!==null&&actual?.id===expected.id);const actionCorrect=task.type===event.type;const explanationCorrect=task.type!=="explain"||Boolean(event.explanation?.trim());const correct=targetCorrect&&actionCorrect&&explanationCorrect;return{correct,complete:correct,message:correct?"回答正确，任务完成。":"尚未完成任务，请根据提示重试。"};}
 private speciesOf(target:string,fallback:SpeciesId):SpeciesId{const prefix=target.split(":")[0];return prefix==="human"||prefix==="frog"||prefix==="rat"?prefix:fallback;}
}
