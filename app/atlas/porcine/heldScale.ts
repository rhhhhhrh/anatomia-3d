// Display-space relationships only. Assembly axes are normalized by
// the specimen deck. Other than the eye, they have no millimetre scale.
export type Grip="cup"|"open"|"nest";
export function heldProfile(eye:boolean,assembly:boolean,whole:boolean,flat:boolean,sourceScale:number,span:number,fixed:boolean){
 const nominal=assembly?120:82;
 const factor=fixed?(eye?12:nominal*sourceScale/2.17):
  eye&&whole?33:(assembly&&whole?120:flat?97:76)/Math.max(.00001,span);
 const width=span*factor;
 const grip:Grip=width<38?"nest":flat||width>91?"open":"cup";
 // Smaller pieces get optical magnification. Their size against the
 // hand never changes as an effect of the cut or of selecting them.
 const framing=fixed?Math.min(1,Math.max(.042,width/(eye?43:66))):1;
 return {factor,width,grip,framing};
}
export function holdLens(aspect:number,framing:number,radius:number){
 const clearance=Math.max(.014,framing*.09);
 const minimum=Math.max(radius+clearance,framing*2.45);
 const distance=Math.max(minimum*1.2,framing*Math.max(9.46,8.7/Math.max(.1,aspect)));
 return {minimum,near:Math.min(.033,minimum*.008),distance,offset:framing};
}
