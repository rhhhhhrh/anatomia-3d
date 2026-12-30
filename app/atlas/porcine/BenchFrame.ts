// Coalesce pointer samples up to the render boundary. A hit may update
// only a DOM label. If it also changes geometry, draw it in THIS frame.
// Ongoing animation requested while drawing still belongs to the next tick.
export class BenchFrame{
 private queued?:number;
 private dirty=false;
 private input?:()=>void;
 private closed=false;
 constructor(private draw:(now:number)=>void,
             private ask:(cb:FrameRequestCallback)=>number=cb=>requestAnimationFrame(cb),
             private cancel:(id:number)=>void=id=>cancelAnimationFrame(id)){}
 private schedule(){
  if(this.queued===undefined)this.queued=this.ask(this.flush);
 }
 sample(callback:()=>void){
  if(this.closed)return;
  this.input=callback;
  this.schedule();
 }
 paint(){
  if(this.closed)return;
  this.dirty=true;
  this.schedule();
 }
 private flush=(time:number)=>{
  if(this.closed)return;
  const input=this.input;
  this.input=undefined;
  // While processing the input paint() only needs to mark the view.
  try{input?.()}finally{
   this.queued=undefined;
   if(this.input&&!this.closed)this.schedule();
  }
  if(this.dirty&&!this.closed){this.dirty=false;this.draw(time)}
 };
 dispose(){
  this.closed=true;this.input=undefined;
  if(this.queued!==undefined)this.cancel(this.queued);
  this.queued=undefined;
 }
}
