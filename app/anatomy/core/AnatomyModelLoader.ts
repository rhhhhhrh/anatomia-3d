import * as THREE from "three";
import { DRACOLoader } from "three/examples/jsm/loaders/DRACOLoader.js";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { classifyNodeName } from "../data/namingRules";
import { applyStructureTeachingColor } from "../data/structureColors";
import type { ModelManifestEntry, ModelRuntimeStatus, RegisteredStructure, StructureCapabilities } from "../types";
import { AnatomyRegistry } from "./AnatomyRegistry";

export class AnatomyModelLoader {
  private dracoLoader = new DRACOLoader();
  private loader = new GLTFLoader();

  constructor(private registry: AnatomyRegistry) {
    this.dracoLoader.setDecoderPath("/assets/draco/");
    this.loader.setDRACOLoader(this.dracoLoader);
  }

  load(entry: ModelManifestEntry, requestId: number, onStatus: (status: ModelRuntimeStatus) => void): Promise<THREE.Group> {
    onStatus({ id: entry.id, state: "loading", progress: 0, message: "正在加载模型…", source: entry.path, requestId });
    return new Promise((resolve, reject) => this.loader.load(
      entry.path,
      (gltf: GLTF) => {
        if (entry.unitScale && entry.unitScale !== 1 && shouldApplyRuntimeUnitScale(gltf.scene, entry.unitScale)) {
          gltf.scene.scale.setScalar(entry.unitScale);
        }
        this.registerScene(gltf.scene, entry);
        onStatus({ id: entry.id, state: "loaded", progress: 100, message: entry.placeholder ? "架构测试占位模型已加载" : "候选模型加载完成", source: entry.path, requestId });
        resolve(gltf.scene);
      },
      (event) => {
        const progress = event.total > 0 ? Math.round(event.loaded / event.total * 100) : Math.min(95, Math.round(event.loaded / 1024));
        onStatus({ id: entry.id, state: "loading", progress, message: `正在加载模型 ${progress}%`, source: entry.path, requestId });
      },
      (error) => {
        const state = error instanceof Error && /404|not found/i.test(error.message) ? "missing" : "error";
        onStatus({ id: entry.id, state, progress: 0, message: `模型加载失败：${entry.path}`, source: entry.path, requestId });
        reject(error);
      },
    ));
  }

  private registerScene(scene: THREE.Group, entry: ModelManifestEntry): void {
    scene.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      const metadata = classifyNodeName(object.name, object.userData.side);
      if (!metadata) return;
      object.castShadow = true;
      object.receiveShadow = true;
      const sourceNameZh = typeof object.userData.nameZh === "string" ? object.userData.nameZh.trim() : "";
      const sourceNameEn = typeof object.userData.nameEn === "string" ? object.userData.nameEn : metadata.nameEn;
      const structureId = typeof object.userData.structureId === "string" ? object.userData.structureId : metadata.id;
      const defaults:StructureCapabilities={selectable:true,hideable:true,isolatable:true,opacityAdjustable:true,peelable:true,standardClipping:true,freeClipping:true};
      const capabilities={...defaults,...(typeof object.userData.capabilities==="object"?object.userData.capabilities:{})};
      applyStructureTeachingColor(object, structureId, metadata.system);
      const structure: RegisteredStructure = {
        ...metadata,
        id: structureId,
        nameZh: sourceNameZh || sourceNameEn,
        nameEn: sourceNameEn,
        side: metadata.side,
        description: entry.placeholder ? metadata.description : (typeof object.userData.description==="string"?object.userData.description:`${entry.source??"候选"}解剖结构工程候选模型；已通过技术验证，尚未完成医学审校。`),
        location: entry.placeholder ? metadata.location : (typeof object.userData.location==="string"?object.userData.location:(entry.importTransform??"保留来源模型公共坐标")),
        nodeName: object.name,
        meshes: [object],
        object3D: object,
        originalMaterial: object.material,
        originalPosition: object.position.clone(),
        originalScale: object.scale.clone(),
        originalQuaternion: object.quaternion.clone(),
        initialVisible: object.visible,
        modelSource: entry.source ?? entry.path,
        modelId: entry.id,
        isPlaceholder: entry.placeholder,
        assetLevel: entry.assetLevel,
        license: entry.license,
        attribution: entry.attribution,
        representationId: typeof object.userData.representationId === "string" ? object.userData.representationId : undefined,
        fmaId: typeof object.userData.fmaId === "string" ? object.userData.fmaId : undefined,
        capabilities,
        loadingState: "loaded",
        visibilityState: { systemEnabled: true, layerVisible: true, manuallyHidden: false, sideVisible: true, isolated: false, isolationAffected: false, loaded: true, selected: false, hiddenReason: null },
      };
      this.registry.register(structure);
    });
  }

  dispose(): void {
    this.dracoLoader.dispose();
  }
}

/** Prevents converted GLBs from receiving the source mm-to-m transform twice. */
export function shouldApplyRuntimeUnitScale(scene: THREE.Object3D, unitScale: number): boolean {
  let embedded = false;
  scene.traverse((object) => {
    const declared = Number(object.userData.unitScale);
    if (Number.isFinite(declared) && Math.abs(declared - unitScale) < 1e-8) embedded = true;
  });
  return !embedded;
}
