import test from "node:test";
import assert from "node:assert/strict";
import {WristSerialSession} from "../app/anatomy/dissection/input/WristSerialSession";
import {WristImuPipeline} from "../app/anatomy/dissection/input/WristImuPipeline";
const id="anatomia-xiao-wrist-candidate";
const line=(n:number,omega=0,time=n*10)=>JSON.stringify({version:1,deviceId:id,timestampMs:time,sequence:n,accelG:[0,0,1],gyroDps:[0,0,omega],buttons:{primary:false,grip:false}})+"\r\n";
const wait=()=>new Promise(resolve=>setTimeout(resolve,4));

test("calibration preserves a packet spanning the click, relative rotation can be re-centred",async()=>{
 let channel!:ReadableStreamDefaultController<Uint8Array>, n=0, dtr=false;
 const port={open:async()=>{},close:async()=>{},setSignals:async(s:{dataTerminalReady:boolean})=>{dtr=s.dataTerminalReady},
  readable:new ReadableStream<Uint8Array>({start(c){channel=c}}),writable:null};
 const session=new WristSerialSession({requestPort:async()=>port},q=>{assert.ok(Number.isFinite(q.x));n++},()=>{},()=>{});
 const send=(txt:string)=>channel.enqueue(new TextEncoder().encode(txt));
 try {
  await session.connect();assert.equal(dtr,true);
  send(line(1).slice(0,81));await wait();session.calibrate();
  send(line(1).slice(81)+line(2));await wait();assert.equal(session.progress,2);
  send(line(3,20));await wait();assert.equal(session.progress,0);
  send(Array.from({length:103},(_,i)=>line(i+4)).join(""));await wait();
  assert.equal(session.progress,100);assert.equal(session.getStatus(),"heading-required");assert.equal(n,0);
  assert.equal(session.heading(),true);send(line(107,12));await wait();
  assert.equal(n,1);assert.equal(session.recenter(),true);
  send(line(107));await wait();assert.equal(session.getStatus(),"fault");
  assert.equal(session.recenter(),false);
 }finally{await session.dispose()}
});
test("a calibration cannot silently skip a packet outage or arm an old heading",()=>{
 const pipeline=new WristImuPipeline(id,()=>{},()=>assert.fail("no pose"));
 for(let n=1;n<=99;n++)pipeline.feed(line(n),10*n,true);
 pipeline.feed(line(100,0,1600),1600,true);
 assert.equal(pipeline.fusion.stationarySamples,0);
 assert.equal(pipeline.fusion.status().biasCalibrated,false);
 pipeline.tick(1900);assert.equal(pipeline.beginCalibration(),false);
 assert.equal(pipeline.isFresh(1900),false);
 pipeline.dispose();
});
