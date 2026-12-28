import type { SpeciesId } from "../species/SpeciesManifest";
import { anatomyKnowledgeGraph } from "./relations/KnowledgeGraph";
import { LessonManager } from "./lessons/LessonManager";
export class TeachingAssistant{constructor(private lessons=new LessonManager()){}queryStructure(speciesId:SpeciesId,id:string){return anatomyKnowledgeGraph.get(speciesId,id);}queryLesson(id:string){return this.lessons.get(id);}}
