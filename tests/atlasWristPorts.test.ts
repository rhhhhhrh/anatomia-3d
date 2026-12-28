import test from "node:test";
import assert from "node:assert/strict";
import {selectWristPort,explainWristConnection,type WebSerial} from "../app/atlas/wristPort";
import {WristSerialSession} from "../app/anatomy/dissection/input/WristSerialSession";

function chooser(usbProductId:number,usbVendorId=0x2886) {
 let opened=0,writes=0,signals=0;
 const port={
   getInfo:()=>({usbProductId,usbVendorId}),
   async open(){opened++},async close(){},async setSignals(){signals++},
   readable:new ReadableStream<Uint8Array>(),writable:new WritableStream<Uint8Array>({write(){writes++}})
 };
 const serial:WebSerial={async requestPort(options){
   assert.deepEqual(options.filters,[{usbVendorId:0x2886,usbProductId:0x8065},{usbVendorId:0x2886,usbProductId:0x0065}]);
   return port;
 }};
 return {serial,port,counters:()=>[opened,writes,signals]};
}
test("The XIAO application can be selected without side effects",async()=>{
 const {serial,port,counters}=chooser(0x8065);
 assert.equal(await selectWristPort(serial),port);
 assert.deepEqual(counters(),[0,0,0]);
});
test("A selected bootloader generates one-reset guidance and is never opened or written to",async()=>{
 const {serial,counters}=chooser(0x0065);
 let message="";
 const session=new WristSerialSession({requestPort:()=>selectWristPort(serial)},()=>assert.fail("unexpected pose"),()=>{},(state,reason)=>{if(state==="idle")message=explainWristConnection(reason)});
 await session.connect();
 assert.equal(session.getStatus(),"idle");
 assert.match(message,/轻按一次 RESET/);
 assert.deepEqual(counters(),[0,0,0]);
 await session.dispose();
});
test("Reject unrecognised USB IDs even if the chooser disregards its filter",async()=>{
 for(const [product,vendor] of [[0x8065,42],[0x8064,0x2886]]){
  const {serial,counters}=chooser(product,vendor);
  await assert.rejects(selectWristPort(serial),/unknown-port/);
  assert.deepEqual(counters(),[0,0,0]);
 }
});
test("Empty selection and permission failures use separate, helpful messages",async()=>{
 for(const [name,pattern] of [["NotFoundError",/列表为空/],["SecurityError",/浏览器限制/]] as const){
  const serial:WebSerial={requestPort:async()=>{throw new DOMException("",name)}};
  await assert.rejects(selectWristPort(serial),(e:Error)=>pattern.test(explainWristConnection(e.message)));
 }
});
