export interface WristImuPacket {version:1;deviceId:string;timestampMs:number;sequence:number;accelG:[number,number,number];gyroDps:[number,number,number];buttons:{primary:boolean;grip:boolean}}
const vector=(value:unknown,limit:number):value is [number,number,number]=>Array.isArray(value)&&value.length===3&&value.every(n=>typeof n==="number"&&Number.isFinite(n)&&Math.abs(n)<=limit);
/** Bounded NDJSON decoder; malformed frames never become motion commands. */
export class WristImuProtocol {
 private buffer="";private dropping=false;private previous:WristImuPacket|null=null;
 constructor(private readonly deviceId:string,private readonly maxLine=1024){}
 reset(){this.buffer="";this.dropping=false;this.previous=null;}
 push(chunk:string):{packets:WristImuPacket[];errors:number;fault:boolean}{
  const packets:WristImuPacket[]=[];let errors=0,fault=false;
  for(const character of chunk){
   if(character!=="\n"){if(!this.dropping){this.buffer+=character;if(this.buffer.length>this.maxLine){this.buffer="";this.dropping=true;errors++;}}continue;}
   if(this.dropping){this.dropping=false;continue;}
   const line=this.buffer.trim();this.buffer="";if(!line)continue;
   let value:unknown;try{value=JSON.parse(line);}catch{errors++;continue;}
   if(value&&typeof value==="object"&&"type" in value&&value.type==="error"){
    fault=true;errors++;packets.length=0;continue;
   }
   if(fault)continue;
   if(!this.valid(value)){errors++;fault=true;packets.length=0;continue;}
   // Any restart/wrap must be explicitly acknowledged by reconnect/reset, never inferred.
   if(this.previous&&(value.sequence<=this.previous.sequence||value.timestampMs<=this.previous.timestampMs)){errors++;continue;}
   this.previous=value;packets.push(value);
  }
  return{packets,errors,fault};
 }
 private valid(value:unknown):value is WristImuPacket{
  if(!value||typeof value!=="object")return false;
  const p=value as Partial<WristImuPacket>;
  return p.version===1&&p.deviceId===this.deviceId&&Number.isInteger(p.sequence)&&p.sequence!>0&&p.sequence!<=0xffffffff&&Number.isInteger(p.timestampMs)&&p.timestampMs!>=0&&p.timestampMs!<=0xffffffff&&vector(p.accelG,16)&&vector(p.gyroDps,2000)&&!!p.buttons&&typeof p.buttons.primary==="boolean"&&typeof p.buttons.grip==="boolean";
 }
}
