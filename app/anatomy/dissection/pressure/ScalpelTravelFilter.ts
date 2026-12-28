/** Deterministic mouse-travel calibration/filter. Teaching interaction only; not a force sensor. */
export class ScalpelTravelFilter{
 private zero=0;private filtered=0;private lastRaw=0;private calibrated=false;
 constructor(private alpha=.38,private deadband=.00004,private releaseRate=.35){}
 calibrate(raw=0){this.zero=Number.isFinite(raw)?raw:0;this.filtered=0;this.lastRaw=this.zero;this.calibrated=true;return this.snapshot()}
 update(raw:number,contact=true){raw=Number.isFinite(raw)?raw:this.lastRaw;const relative=Math.max(0,raw-this.zero),next=Math.abs(relative-this.filtered)<this.deadband?this.filtered:this.filtered+(relative-this.filtered)*this.alpha;this.filtered=contact?next:Math.max(0,this.filtered*(1-this.releaseRate));this.lastRaw=raw;return this.snapshot()}
 release(){this.filtered=Math.max(0,this.filtered*(1-this.releaseRate));return this.snapshot()}
 reset(){this.zero=0;this.filtered=0;this.lastRaw=0;this.calibrated=false}
 snapshot(){const relative=Math.max(0,this.lastRaw-this.zero);return{zero:this.zero,filteredTravel:this.filtered,rawTravel:this.lastRaw,calibrated:this.calibrated,rebound:Math.max(0,this.filtered-relative)}}
}
