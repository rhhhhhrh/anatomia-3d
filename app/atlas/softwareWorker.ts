import {BandRaster,type Command,type Result} from "./softwareBands";

const raster=new BandRaster();
let current:ReturnType<BandRaster["prepare"]>|undefined;
let run=0;
self.onmessage=({data:command}:MessageEvent<Command>)=>{
  const id=run=command.id;
  const resolve="resolve" in command;
  if(!resolve)current=raster.prepare(command);
  if(!current)throw new Error("Missing motion depth");
  const shade=current(resolve);
  const step=()=>{
    if(id!==run)return;
    // Resolve can be interrupted between slices by the next motion frame.
    const data=shade(resolve?performance.now()+14:Infinity);
    if(data){
      const result:Result={id,data};
      self.postMessage(result,{transfer:[data.buffer]});
    }else setTimeout(step,0);
  };
  step();
};
