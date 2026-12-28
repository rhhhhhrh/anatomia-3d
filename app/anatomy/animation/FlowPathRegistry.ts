import * as THREE from "three";
import {
  bodyParts3DCommonTransform,
  expandedBodyPartsBounds,
  transformFlowPointToAnatomySpace,
  validateFlowCurveRange,
  type AnatomyCommonTransform,
} from "../data/flowCoordinates";
import type {
  FlowLoop,
  FlowPathDefinition,
  Oxygenation,
  RegisteredFlowPath,
  VesselType,
} from "../data/flowTypes";

/** Registers paths after converting BodyParts3D source millimetres exactly once. */
export class FlowPathRegistry {
  private paths = new Map<string, RegisteredFlowPath>();
  private warnings: string[] = [];

  constructor(
    private readonly commonTransform: AnatomyCommonTransform = bodyParts3DCommonTransform,
    private readonly anatomyBounds = expandedBodyPartsBounds(),
  ) {}

  register(definition: FlowPathDefinition): RegisteredFlowPath {
    if (this.paths.has(definition.id)) throw new Error(`重复血流路径 ID：${definition.id}`);
    if (definition.calibrationStatus === "invalid") throw new Error(`路径 ${definition.id} 已标记为 invalid`);
    if (definition.controlPoints.length < 2) throw new Error(`路径 ${definition.id} 至少需要两个控制点`);
    if (definition.controlPoints.some((point) => point.length !== 3 || point.some((value) => !Number.isFinite(value)))) {
      throw new Error(`路径 ${definition.id} 包含非法控制点`);
    }

    const points = definition.controlPoints.map((point) =>
      transformFlowPointToAnatomySpace(point, this.commonTransform),
    );
    const curve = new THREE.CatmullRomCurve3(points, definition.closed, "centripetal");
    const length = curve.getLength();
    if (!Number.isFinite(length) || length <= 0) throw new Error(`路径 ${definition.id} 无法生成有效曲线`);

    const validation = validateFlowCurveRange(points, curve, length, this.anatomyBounds);
    if (validation.outsideSampleRatio > 0.1 || validation.lengthMeters > 4) {
      throw new Error(`路径 ${definition.id} 超出人体合理范围：${validation.warnings.join("；")}`);
    }
    this.warnings.push(...validation.warnings.map((warning) => `${definition.id}: ${warning}`));

    const path: RegisteredFlowPath = {
      ...definition,
      curve,
      length,
      transformedControlPoints: points.map((point) => point.toArray()),
      validation,
    };
    this.paths.set(path.id, path);
    return path;
  }

  registerSafe(definition: FlowPathDefinition): RegisteredFlowPath | null {
    try { return this.register(definition); }
    catch (error) {
      this.warnings.push(error instanceof Error ? error.message : String(error));
      return null;
    }
  }

  unregister(id: string): boolean { return this.paths.delete(id); }
  all(): RegisteredFlowPath[] { return [...this.paths.values()]; }
  byLoop(loop: FlowLoop): RegisteredFlowPath[] { return this.all().filter((path) => path.loop === loop); }
  byStructure(id: string): RegisteredFlowPath[] { return this.all().filter((path) => path.relatedStructureIds.includes(id)); }
  byVesselType(type: VesselType): RegisteredFlowPath[] { return this.all().filter((path) => path.vesselType === type); }
  byOxygenation(value: Oxygenation): RegisteredFlowPath[] { return this.all().filter((path) => path.oxygenation === value); }
  setEnabled(id: string, enabled: boolean): void { const path = this.paths.get(id); if (path) path.enabled = enabled; }
  getWarnings(): readonly string[] { return this.warnings; }
  clear(): void { this.paths.clear(); this.warnings = []; }
}
