import type { FlowPathDefinition } from "./flowTypes";

const source = "ANATOMIA BodyParts3D 教学近似中心线";
const licenseEntry = "LICENSES-FLOW-PATHS.md";
const shared = {
  closed: false,
  direction: "forward" as const,
  enabled: true,
  placeholder: true,
  coordinateSpace: "bodyparts3d-source-mm" as const,
  calibrationStatus: "approximate" as const,
  source,
  licenseEntry,
};

// Source coordinates are millimetres: +X right, +Z up, -Y front.
export const circulationFlowPaths: readonly FlowPathDefinition[] = [
  { id: "systemic-aorta-main", nameZh: "主动脉主路径", nameEn: "Main Aortic Flow", loop: "systemic", phase: "outbound", vesselType: "artery", oxygenation: "oxygenated", fromStructureId: "heart:heart", toStructureId: "arteries:aorta", relatedStructureIds: ["heart:heart", "arteries:aorta"], requiredSystems: ["heart", "arteries"], controlPoints: [[-20, 120, 1230], [-10, 90, 1320], [0, 100, 1500]], speedMultiplier: 1, particleDensity: 1, ...shared },
  { id: "systemic-peripheral-transition", nameZh: "体循环外周过渡", nameEn: "Systemic Peripheral Transition", loop: "systemic", phase: "capillary-transition", vesselType: "transition", oxygenation: "mixed", fromStructureId: "arteries:aorta", toStructureId: "veins:venacava", relatedStructureIds: ["arteries:aorta", "veins:venacava"], requiredSystems: ["arteries", "veins"], controlPoints: [[0, 100, 1500], [180, 100, 1300], [90, 120, 800], [130, 90, 180], [-130, 90, 180], [-70, 100, 800]], speedMultiplier: 0.8, particleDensity: 0.8, ...shared },
  { id: "systemic-vena-cava-return", nameZh: "腔静脉回流路径", nameEn: "Vena Cava Return", loop: "systemic", phase: "return", vesselType: "vein", oxygenation: "deoxygenated", fromStructureId: "veins:venacava", toStructureId: "heart:heart", relatedStructureIds: ["veins:venacava", "heart:heart"], requiredSystems: ["veins", "heart"], controlPoints: [[-70, 100, 800], [-20, 100, 1150], [20, 120, 1240]], speedMultiplier: 1, particleDensity: 1, ...shared },
  { id: "pulmonary-artery", nameZh: "肺动脉路径（缺氧血）", nameEn: "Pulmonary Artery Flow", loop: "pulmonary", phase: "outbound", vesselType: "artery", oxygenation: "deoxygenated", fromStructureId: "heart:heart", toStructureId: "respiratory:lung", relatedStructureIds: ["heart:heart", "arteries:aorta", "respiratory:lung"], requiredSystems: ["heart", "arteries", "respiratory"], controlPoints: [[10, 110, 1210], [60, 100, 1250], [150, 80, 1280]], speedMultiplier: 1.15, particleDensity: 1, ...shared },
  { id: "pulmonary-capillary-transition", nameZh: "肺毛细血管抽象过渡", nameEn: "Pulmonary Capillary Transition", loop: "pulmonary", phase: "capillary-transition", vesselType: "transition", oxygenation: "mixed", fromStructureId: "respiratory:lung", toStructureId: "respiratory:lung", relatedStructureIds: ["respiratory:lung"], requiredSystems: ["respiratory"], controlPoints: [[150, 80, 1280], [210, 80, 1250], [140, 90, 1210]], speedMultiplier: 0.65, particleDensity: 0.7, ...shared },
  { id: "pulmonary-vein-return", nameZh: "肺静脉回流路径（含氧血）", nameEn: "Pulmonary Vein Return", loop: "pulmonary", phase: "return", vesselType: "vein", oxygenation: "oxygenated", fromStructureId: "respiratory:lung", toStructureId: "heart:heart", relatedStructureIds: ["respiratory:lung", "veins:venacava", "heart:heart"], requiredSystems: ["respiratory", "veins", "heart"], controlPoints: [[140, 90, 1210], [40, 100, 1240], [-20, 110, 1250]], speedMultiplier: 1, particleDensity: 1, ...shared },
] as const;
