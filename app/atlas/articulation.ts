import { Matrix4, Vector3 } from "three";

export type HandSide = "right" | "left";
/** Manual illustration controls. No hand pose is inferred from wrist motion. */
export type FingerValues = readonly [thumb:number, index:number, middle:number, ring:number, little:number];
export const fingerNames = ["拇指","食指","中指","无名指","小指"] as const;
export const handPoses:Readonly<Record<"open"|"pinch"|"fist",FingerValues>> = {
  open:[0,0,0,0,0],
  pinch:[.78,.65,.12,.10,.08],
  fist:[1,1,1,1,1],
};

type Vec = readonly [number,number,number];
type Digit = {
  /** Rounded joint centres in the coordinates of the unmodified hands.glb. */
  pivots:readonly [Vec,Vec,Vec];
  axis:Vec;
  /** Additional example rotations from the existing relaxed pose. */
  bend:Vec;
  close:number;
};

// BodyParts3D 4.0, atlas coordinates (x,z,-y). Compare the two facing caps
// on each joint and centre the hinge inside the rounded proximal head. The
// source hands are nearly mirrored. Both use this positive-X reference.
// Each row corresponds to MCP, PIP, DIP on digits II through V. The slight
// differences of axis let the fingers converge towards the wrist as they curl.
// https://pmc.ncbi.nlm.nih.gov/articles/PMC10840131/ (Fig. 1–2)
const fingers:readonly Digit[] = [
  {
    pivots:[[285.2,726.15,136.65],[297.7,690.6,153],[304.7,674.2,169.7]],
    axis:[-1,-.30,.095], bend:[48,78,44], close:19,
  },
  {
    pivots:[[265.4,727.55,136.4],[271.95,688.4,159.82],[275.48,665.2,178.15]],
    axis:[-1,-.125,.08], bend:[46,76,48], close:22,
  },
  {
    pivots:[[247,731.5,136],[248.8,694.3,157.9],[249.6,672.7,178]],
    axis:[-1,.02,.104], bend:[46,78,45], close:22,
  },
  {
    pivots:[[231.5,738.2,138.6],[226.1,707.1,155.95],[223,690.15,169.3]],
    axis:[-1,.17,.155], bend:[51,82,51], close:20,
  },
];
const carpals = ["scaphoid","lunate","triquetral","pisiform","trapezium","trapezoid","capitate","hamate"];
const phalanges = ["proximal","middle","distal"];

function value(x:number){
  return Number.isFinite(x)?Math.max(0,Math.min(1,x)):0;
}

/**
 * Bind-space to posed-space transforms for one hand, including the eight
 * fixed carpals. Apply the part's matrix to its mesh and label landmark
 * before applying any global model/wrist transform. Recompute from the
 * source pose every frame. The slider values and chosen arcs are illustrative,
 * not measured joint angles or clinical limits.
 */
export function articulateHand(side:HandSide, values:readonly number[]):Map<string,Matrix4> {
  const sign=side==="left"?1:-1, suffix=side==="left"?"l":"r";
  const matrices=new Map<string,Matrix4>();
  for(const name of carpals)matrices.set(name+"-"+suffix,new Matrix4());

  // A reflection reverses handedness. The pivot is a position, while the
  // rotation axis is an axial vector, so its other two components change sign.
  const rotate=([x,y,z]:Vec,degrees:number)=>new Matrix4().makeRotationAxis(
    new Vector3(x,y*sign,z*sign).normalize(),degrees*Math.PI/180
  );
  function around(parent:Matrix4, [x,y,z]:Vec, turn:Matrix4){
    const pivot=new Vector3(x*sign,y,z);
    // T(p) R T(-p) has translation p - R p. Multiplying on the right
    // carries this pivot and axis with the preceding joint in the chain.
    const moved=pivot.clone().applyMatrix4(turn);
    turn.setPosition(pivot.sub(moved));
    return new Matrix4().multiplyMatrices(parent,turn);
  }

  // Opposition involves both the first metacarpal and the two phalanges.
  // Combine the oblique CMC sweep with rotation about the metacarpal shaft;
  // the MCP and IP then flex progressively as the thumb approaches the index.
  // https://pubmed.ncbi.nlm.nih.gov/16643926/
  const q=value(values[0]);
  let m=new Matrix4();
  if(q>0){
    const sweep=rotate([-.84,-.53,.01],42*q);
    sweep.multiply(rotate([.61,-.69,.43],26*q));
    m=around(m,[278.6,793.5,133.6],sweep);
  }
  matrices.set("metacarpal-"+suffix+"1",m);
  m=q>0?around(m,[301.8,768.9,147.4],rotate([-.19,-.52,-.84],15*q*q)):new Matrix4();
  matrices.set("finger-"+suffix+"1-proximal",m);
  m=q>0?around(m,[313.5,741.8,158.3],rotate([-.2,-.51,-.84],42*q*q)):new Matrix4();
  matrices.set("finger-"+suffix+"1-distal",m);

  for(const [i,digit] of fingers.entries()){
    const t=value(values[i+1]), id=suffix+(i+2);
    let parent=new Matrix4();
    matrices.set("metacarpal-"+id,parent);
    for(let j=0;j<3;j++){
      // Extra MCP flexion near the fist end keeps the fingertip arc clear
      // of the palm while the interphalangeal joints are still closing.
      const angle=t*digit.bend[j]+(j===0?digit.close*t*t*t:0);
      parent=t>0?around(parent,digit.pivots[j],rotate(digit.axis,angle)):new Matrix4();
      matrices.set("finger-"+id+"-"+phalanges[j],parent);
    }
  }
  return matrices;
}
