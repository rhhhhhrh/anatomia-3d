export type InstrumentReviewStatus = "review-required" | "reviewed";
export interface InstrumentTrayItem {
  id: string; nameZh: string; nameEn: string; specification: string; quantity: number;
  purpose: string; species: readonly string[]; experiments: readonly string[];
  source: string; license: string; reviewStatus: InstrumentReviewStatus;
}
export interface InstrumentTrayManifest {
  id: string; titleZh: string; titleEn: string; assetLevel: "candidate" | "reviewed";
  reviewStatus: InstrumentReviewStatus; quantityPolicy: string; items: readonly InstrumentTrayItem[];
}

export const humanTeachingCandidateTray: InstrumentTrayManifest = {
  id: "human-teaching-basic-candidate",
  titleZh: "人体教学解剖基础器械盘",
  titleEn: "Human Teaching Dissection Basic Tray",
  assetLevel: "candidate",
  reviewStatus: "review-required",
  quantityPolicy: "演示数量，不代表现实机构的统一器械配置",
  items: [
    { id: "scalpel", nameZh: "手术刀", nameEn: "Scalpel", specification: "No.3 handle / compatible blade candidate reference", quantity: 1, purpose: "表面切口模拟", species: ["human"], experiments: ["virtual-dissection"], source: "ANATOMIA procedural candidate", license: "Project-created candidate asset", reviewStatus: "review-required" },
    { id: "forceps", nameZh: "镊子", nameEn: "Forceps", specification: "160 mm articulated candidate", quantity: 1, purpose: "组织抓取交互", species: ["human"], experiments: ["virtual-dissection"], source: "ANATOMIA procedural candidate", license: "Project-created candidate asset", reviewStatus: "review-required" },
    { id: "probe", nameZh: "探针", nameEn: "Probe", specification: "180 mm candidate reference", quantity: 1, purpose: "结构探查", species: ["human"], experiments: ["virtual-dissection"], source: "ANATOMIA Phase 8 generator", license: "CC0-1.0", reviewStatus: "review-required" },
    { id: "scissors", nameZh: "手术剪", nameEn: "Scissors", specification: "145 mm articulated candidate", quantity: 1, purpose: "开合与剪切语义演示", species: ["human"], experiments: ["virtual-dissection"], source: "ANATOMIA Phase 8 generator", license: "CC0-1.0", reviewStatus: "review-required" },
  ],
};

export function validateInstrumentTray(tray: InstrumentTrayManifest): string[] {
  const errors: string[] = [];
  if (!tray.id || !tray.titleZh || !tray.sourceOrFallback) { /* handled below without widening schema */ }
  if (!tray.id || !tray.titleZh || !tray.titleEn) errors.push("tray identity is incomplete");
  if (tray.reviewStatus === "reviewed" && tray.items.some((item) => item.reviewStatus !== "reviewed")) errors.push("reviewed tray contains unreviewed items");
  tray.items.forEach((item) => { if (!item.source || !item.license) errors.push(`${item.id}: source/license missing`); if (!Number.isInteger(item.quantity) || item.quantity < 1) errors.push(`${item.id}: invalid quantity`); });
  return errors;
}

declare module "./InstrumentTray" { interface InstrumentTrayManifest { readonly sourceOrFallback?: string } }

