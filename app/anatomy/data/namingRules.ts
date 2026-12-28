import type { AnatomySystemId, StructureMetadata, StructureSide } from "../types";
import { anatomySystems } from "./anatomySystems";

const prefixRules: Array<[string, AnatomySystemId]> = [["MUSCLE_SUPERFICIAL_", "superficialMuscles"], ["MUSCLE_DEEP_", "deepMuscles"], ["RESPIRATORY_", "respiratory"], ["DIGESTIVE_", "digestive"], ["URINARY_", "urinary"], ["ARTERY_", "arteries"], ["VEIN_", "veins"], ["NERVE_", "nervous"], ["LYMPH_", "lymphatic"], ["SKIN_", "skin"], ["BONE_", "skeleton"], ["HEART_", "heart"], ["ORGAN_HEART", "heart"], ["ORGAN_", "organs"]];
const knownNames: Record<string, [string, string, string, StructureSide?]> = {
  BODY: ["人体皮肤占位", "Body skin placeholder", "人体外层", "bilateral"], PECTORALISMAJORL: ["左侧胸大肌占位", "Left pectoralis major placeholder", "左侧胸前", "left"], DELTOIDR: ["右侧三角肌占位", "Right deltoid placeholder", "右肩", "right"], STERNUM: ["胸骨占位", "Sternum placeholder", "胸廓前壁", "midline"], HEART: ["心脏占位", "Heart placeholder", "胸腔中央偏左", "midline"], AORTA: ["主动脉占位", "Aorta placeholder", "心脏上方", "midline"], VENACAVA: ["腔静脉占位", "Vena cava placeholder", "躯干中央", "midline"], LUNG: ["肺占位", "Lung placeholder", "胸腔", "bilateral"], STOMACH: ["胃占位", "Stomach placeholder", "上腹部", "midline"], SPINALCORD: ["脊髓占位", "Spinal cord placeholder", "椎管", "midline"], KIDNEY: ["肾脏占位", "Kidney placeholder", "后腹膜", "bilateral"], THORACICDUCT: ["胸导管占位", "Thoracic duct placeholder", "胸腔", "midline"]
};

export function inferStructureSide(name: string, metadataSide?: unknown): StructureSide {
  if (["left", "right", "midline", "bilateral", "unknown"].includes(String(metadataSide))) return metadataSide as StructureSide;
  if (/(?:_L|\.L|_LEFT)$/i.test(name)) return "left";
  if (/(?:_R|\.R|_RIGHT)$/i.test(name)) return "right";
  return "unknown";
}

export function classifyNodeName(nodeName: string, metadataSide?: unknown): StructureMetadata | null {
  if (!nodeName || /[^A-Za-z0-9_.]/.test(nodeName)) return null;
  const withoutPlaceholder = nodeName.toUpperCase().startsWith("PLACEHOLDER_") ? nodeName.slice("PLACEHOLDER_".length) : nodeName;
  const normalized = withoutPlaceholder.toUpperCase();
  const match = prefixRules.find(([prefix]) => normalized.startsWith(prefix)); if (!match) return null;
  const [prefix, systemId] = match;
  const rawName = prefix === "ORGAN_HEART" ? "Heart" : withoutPlaceholder.slice(prefix.length); if (!rawName) return null;
  const key = rawName.replace(/[_.]/g, "").toUpperCase(); const fallback = rawName.replace(/[_.]/g, " ");
  const names = knownNames[key] ?? [fallback, fallback, "位置资料待补充"];
  return { id: `${systemId}:${rawName.toLowerCase()}`, nameZh: names[0], nameEn: names[1], system: systemId, layer: anatomySystems[systemId].layer, side: inferStructureSide(rawName, metadataSide ?? names[3]), description: `${anatomySystems[systemId].description} 当前节点来自架构测试占位模型。`, location: names[2], relations: anatomySystems[systemId].relations };
}
