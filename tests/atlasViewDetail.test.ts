import {strict as assert} from "node:assert";
import test from "node:test";
import {defaultLook,setMode,startingLook} from "../app/atlas/appearance";
import {ViewFocus,viewportDensity,watchDensity} from "../app/atlas/viewDetail";

const film=setMode(defaultLook,"cinema");
const custom={...film,aperture:.94};
function link(){
 const view=new EventTarget();
 const canvas=Object.assign(new EventTarget(),{ownerDocument:{defaultView:view}});
 const emit=(type:string,pointerId:number)=>canvas.dispatchEvent(Object.assign(new Event(type),{pointerId}));
 return {canvas:canvas as unknown as HTMLCanvasElement,emit,view};
}

test("new cinema views stay clear and saved lens choices only apply at rest",()=>{
 const focus=new ViewFocus();
 const url=new URL("http://localhost/?look=cinema");
 assert.equal(startingLook(url,null).aperture,0);
 assert.equal(focus.aperture(film,true),0);
 assert.equal(focus.aperture(startingLook(url,JSON.stringify(custom)),false),0);
 assert.equal(focus.aperture(custom,true),.94);
 assert.equal(focus.aperture({...custom,clay:true},true),0);
 assert.equal(focus.aperture({...custom,cinema:undefined},true),0);
});

test("a held or interrupted pinch keeps full focus through the lighting refinement",()=>{
 const focus=new ViewFocus(),target=link();
 let draws=0;
 focus.bind(target.canvas,()=>draws++);
 target.emit("pointerdown",21);target.emit("pointerdown",37);
 assert.equal(focus.aperture(custom,false),0);
 assert.equal(focus.aperture(custom,true),0);
 target.emit("pointercancel",21);target.emit("lostpointercapture",21);
 assert.equal(draws,0);
 assert.equal(focus.aperture(custom,true),0);
 target.emit("pointerup",37);target.emit("lostpointercapture",37);
 assert.equal(draws,1);
 assert.equal(focus.aperture(custom,true),.94);
 target.emit("pointerdown",52);
 assert.equal(focus.aperture(custom,false),0);
 target.view.dispatchEvent(new Event("blur"));
 assert.equal(draws,2);
 assert.equal(focus.aperture(custom,true),.94);
 target.emit("pointerdown",64);
 assert.equal(focus.aperture(custom,true),0);
 const next=link();
 focus.bind(next.canvas,()=>draws++);
 target.emit("pointerup",64);target.emit("pointerdown",12);
 assert.equal(draws,2);
 assert.equal(focus.aperture(custom,true),.94);
 focus.dispose();
});

test("silent monitor changes refresh the buffer before interaction and detach cleanly",()=>{
 const events:EventTarget[]=[];
 const view=Object.assign(new EventTarget(),{devicePixelRatio:1,matchMedia:(query:string)=>{
   assert.equal(query,"(resolution: "+view.devicePixelRatio+"dppx)");
   const result=new EventTarget();events.push(result);return result;
 }});
 let count=0;
 const dispose=watchDensity(()=>count++,view as unknown as Window);
 view.dispatchEvent(new Event("wheel"));
 assert.equal(count,0);
 view.devicePixelRatio=1.25;view.dispatchEvent(new Event("pointerdown"));
 assert.equal(count,1);
 view.devicePixelRatio=1.75;
 events[0].dispatchEvent(new Event("change"));assert.equal(count,1);
 events[1].dispatchEvent(new Event("change"));assert.equal(count,2);
 view.devicePixelRatio=1;view.dispatchEvent(new Event("wheel"));
 view.dispatchEvent(new Event("focus"));assert.equal(count,3);
 dispose();
 view.devicePixelRatio=2;events[3].dispatchEvent(new Event("change"));
 view.dispatchEvent(new Event("keydown"));assert.equal(count,3);
});

test("rendering matches the device on phones and never scales under the CSS grid",()=>{
 assert.equal(viewportDensity(390,700,3),3);
 assert.equal(viewportDensity(1400,820,1.5),1.5);
 assert.equal(viewportDensity(2100,900,.7),1);
 assert.equal(viewportDensity(3480,2060,1),1);
 assert.equal(viewportDensity(1280,720,NaN),1);
 const ratio=viewportDensity(1720,900,2);
 assert.ok(ratio>1.5&&ratio<2);
 assert.ok(Math.floor(1720*ratio)*Math.floor(900*ratio)<=4032000);
});
