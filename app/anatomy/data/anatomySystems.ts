import type { AnatomyLayer, AnatomySystemId } from "../types";
export interface AnatomySystemDefinition { id: AnatomySystemId; nameZh: string; nameEn: string; layer: AnatomyLayer; defaultColor: string; description: string; relations: AnatomySystemId[]; }
const system = (id: AnatomySystemId, nameZh: string, nameEn: string, layer: AnatomyLayer, defaultColor: string, description: string, relations: AnatomySystemId[]): AnatomySystemDefinition => ({ id, nameZh, nameEn, layer, defaultColor, description, relations });
export const anatomySystems: Record<AnatomySystemId, AnatomySystemDefinition> = {
  skin: system("skin", "皮肤", "Skin", 1, "#d6b39e", "人体外部覆盖层。", ["superficialMuscles"]),
  superficialMuscles: system("superficialMuscles", "浅层肌肉", "Superficial muscles", 2, "#b96862", "体表可见的主要肌群。", ["skin", "deepMuscles"]),
  deepMuscles: system("deepMuscles", "深层肌肉", "Deep muscles", 3, "#9f544f", "浅层肌肉下方的主要肌群。", ["superficialMuscles", "skeleton"]),
  skeleton: system("skeleton", "骨骼", "Skeleton", 4, "#e8e2cf", "支撑和保护人体的骨性结构。", ["deepMuscles", "organs"]),
  organs: system("organs", "内部器官", "Internal organs", 5, "#b47866", "胸腹腔内主要器官。", ["skeleton", "heart", "digestive"]),
  heart: system("heart", "心脏", "Heart", 6, "#b7434f", "循环系统的动力器官。", ["arteries", "veins", "respiratory"]),
  arteries: system("arteries", "动脉", "Arteries", 6, "#d95159", "将血液从心脏输送至全身。", ["heart", "veins"]),
  veins: system("veins", "静脉", "Veins", 6, "#416fae", "将血液回流至心脏。", ["heart", "arteries"]),
  respiratory: system("respiratory", "呼吸系统", "Respiratory system", 6, "#73afa5", "完成通气和气体交换。", ["heart", "arteries"]),
  digestive: system("digestive", "消化系统", "Digestive system", 6, "#c69d68", "完成食物消化和营养吸收。", ["organs", "urinary"]),
  nervous: system("nervous", "神经系统", "Nervous system", 6, "#d8bd55", "协调感觉、运动和高级功能。", ["skeleton"]),
  urinary: system("urinary", "泌尿系统", "Urinary system", 6, "#9173a1", "形成和排出尿液。", ["organs"]),
  lymphatic: system("lymphatic", "淋巴系统", "Lymphatic system", 6, "#7eaa78", "参与体液回流和免疫防御。", ["veins", "organs"]),
};
export const missingFormalModelPaths = Object.keys(anatomySystems).map((id) => `/assets/models/anatomy/formal/${id}.glb`);
