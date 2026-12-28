export type ExperimentalLayerType="skin"|"fat"|"muscle";
export interface ExperimentalLayerSpec {id:ExperimentalLayerType;thickness:number;resistance:number}
export interface ExperimentalLayer extends ExperimentalLayerSpec {top:number;bottom:number}
export interface LayerDepth {id:ExperimentalLayerType;depth:number;penetrated:boolean;through:boolean}
/** Synthetic fixture dimensions in metres, explicitly not measured human tissue. */
export const syntheticLayerSpecs:readonly ExperimentalLayerSpec[]=[
  {id:"skin",thickness:.006,resistance:.38},
  {id:"fat",thickness:.012,resistance:.28},
  {id:"muscle",thickness:.007,resistance:.62},
];
export class ExperimentalLayerStack {
  readonly layers:readonly ExperimentalLayer[];
  readonly totalThickness:number;
  readonly reviewStatus="review-required";
  constructor(specs:readonly ExperimentalLayerSpec[]=syntheticLayerSpecs){
    if(!specs.length)throw new Error("Layer stack must not be empty");
    let boundary=0;const ids=new Set<string>();
    this.layers=specs.map(spec=>{
      if(!spec||typeof spec!=="object"||typeof spec.id!=="string"||!["skin","fat","muscle"].includes(spec.id)||ids.has(spec.id)||typeof spec.thickness!=="number"||!Number.isFinite(spec.thickness)||spec.thickness<=0||typeof spec.resistance!=="number"||!Number.isFinite(spec.resistance)||spec.resistance<0||spec.resistance>1)throw new Error("Invalid synthetic layer specification");
      ids.add(spec.id);const layer={...spec,top:boundary,bottom:boundary+spec.thickness};boundary=layer.bottom;return Object.freeze(layer);
    });
    this.totalThickness=boundary;Object.freeze(this.layers);
  }
  /** Input is depth from the original outer surface, never re-based on exposed layers. */
  mapDepth(absoluteDepth:number,depthLock=this.totalThickness):LayerDepth[]{
    if(!Number.isFinite(absoluteDepth)||!Number.isFinite(depthLock))throw new Error("Depth must be finite");
    const depth=Math.max(0,Math.min(absoluteDepth,Math.max(0,depthLock),this.totalThickness));
    return this.layers.map(layer=>{const through=depth>=layer.bottom,local=through?layer.thickness:Math.max(0,depth-layer.top);return{id:layer.id,depth:local,penetrated:local>0,through};});
  }
}
