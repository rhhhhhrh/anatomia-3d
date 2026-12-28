import type { AnatomySystemId, RegisteredStructure } from "../types";
import type { SpeciesId } from "../species/SpeciesManifest";

export type LearningLevel = "middle-school" | "high-school" | "higher-education";
export type KnowledgeRelationType = "connected" | "adjacent" | "contains" | "part-of" | "supplies";
export interface KnowledgeSource { title:string; url?:string; organization?:string; license?:string; reviewed:boolean; }
export interface StructureKnowledge { id:string; aliases:string[]; speciesId:SpeciesId; nameZh:string; nameEn:string; system:AnatomySystemId; summary:string; functions:string[]; location:string; relations:{type:KnowledgeRelationType;target:string}[]; misconceptions:string[]; learningPoints:string[]; learningLevels:LearningLevel[]; imageReferences:string[]; sources:KnowledgeSource[]; }
export type LessonAction="select"|"hide"|"isolate"|"opacity"|"highlight"|"observe";
export interface LessonStep { order:number; action:LessonAction; target:string; instruction:string; completionText:string; opacity?:number; }
export interface AnatomyLesson { id:string; title:string; description:string; speciesId:SpeciesId; level:LearningLevel; requiredSystems:AnatomySystemId[]; steps:LessonStep[]; }
export type CurriculumMode="free"|"lesson"|"exam";
export interface LessonProgress { lessonId:string; stepIndex:number; completedSteps:number[]; complete:boolean; message:string; }
export interface CurriculumTask { id:string; speciesId:SpeciesId; type:"find"|"hide"|"isolate"|"explain"; target:string; prompt:string; }
export interface TaskResult { correct:boolean; complete:boolean; message:string; }
export interface MeasurementResult { structureId:string; width:number; height:number; depth:number; unit:"mm"; source:"model-bounding-box"; }
export interface PrintPreparationResult extends MeasurementResult { printable:boolean; issues:string[]; exportFormat:"STL"; exportReady:boolean; }
export interface TeachingContext { structure?:RegisteredStructure|null; }
