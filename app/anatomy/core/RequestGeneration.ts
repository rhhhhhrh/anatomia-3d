/** 为异步模型请求生成代次，旧代次结果不能覆盖新状态。 */
export class RequestGeneration {
  private generations = new Map<string, number>();
  next(id: string): number { const next = (this.generations.get(id) ?? 0) + 1; this.generations.set(id, next); return next; }
  isCurrent(id: string, generation: number): boolean { return this.generations.get(id) === generation; }
  invalidate(id: string): number { return this.next(id); }
}
