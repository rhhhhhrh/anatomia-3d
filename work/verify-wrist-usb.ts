/** Receives live NDJSON from an explicitly selected serial port over stdin.
 * No raw samples or device identifiers are emitted or persisted. */
import {createInterface} from "node:readline";
import {WristImuPipeline} from "../app/anatomy/dissection/input/WristImuPipeline";
import {WristImuProtocol} from "../app/anatomy/dissection/input/WristImuProtocol";

const input = createInterface({input:process.stdin,crlfDelay:Infinity});
console.log("reader-ready");
const id="anatomia-xiao-wrist-candidate", parser=new WristImuProtocol(id);
let invalid=0, missing=0, total=0, first=0, last=0, seq=0, maxGap=0, poses=0, trigger=0;
const faults:string[]=[];
const pipeline=new WristImuPipeline(id,r=>faults.push(r),q=>{
  if(Number.isFinite(q.lengthSq())&&Math.abs(1-q.lengthSq())<1e-5)poses++;
  else invalid++;
});
input.on("line",line=>{
  if(!line.trim())return;
  const result=parser.push(line+"\n");
  invalid+=result.errors;
  if(result.fault)faults.push("parser-fault");
  for(const packet of result.packets){
    if(!total)first=packet.timestampMs;
    else {maxGap=Math.max(maxGap,packet.timestampMs-last);missing+=packet.sequence-seq-1}
    if(packet.buttons.primary||packet.buttons.grip)trigger++;
    seq=packet.sequence;last=packet.timestampMs;total++;
    pipeline.feed(line+"\n",performance.now(),!pipeline.status().biasCalibrated);
    if(pipeline.status().biasCalibrated&&!pipeline.status().headingCalibrated)pipeline.fusion.resetHeading();
  }
});
input.on("close",()=>{
  const hz=last>first?Math.round(1e4*(total-1)/(last-first))/10:0;
  const summary={total,hz,maxGap,invalid,missing,trigger,calibrated:pipeline.status().biasCalibrated,poses,faults:[...new Set(faults)]};
  console.log(JSON.stringify(summary));
  process.exitCode=total>=200&&!invalid&&!missing&&!trigger&&hz>80&&maxGap<100&&poses>0&&!faults.length?0:1;
  pipeline.dispose();
});
