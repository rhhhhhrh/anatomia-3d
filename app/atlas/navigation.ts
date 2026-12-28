import {isolate,sectionById,type Catalog,type SceneView} from "./catalog";
import {compareView,comparisonById,type Example} from "./comparisons";

/** A deep link from the two-panel comparison retains exactly the visible
 * context, including faded neighbours and the selected internal chamber. */
export function fromStudy(db:Catalog,topic:string,example:Example,id:string,nonce:number):SceneView{
  return {...compareView(db,example,id,false,nonce),topic};
}
export function landing(db:Catalog,params:URLSearchParams){
 const target=db.byId.get(params.get("part")??"");
 const section=sectionById(params.get("view")??(target?db.section(target):"overview"));
 const topic=comparisonById(params.get("topic"));
 const example=topic?.examples.find(e=>e.section===section.id);
 if(topic&&example)return fromStudy(db,topic.id,example,target?.id??example.key,0);
 const view=db.preset(section.id);
 if(!target)return view;
 const selected=db.jump(target.id,view);
 return params.get("solo")==="1"?isolate(selected,db):selected;
}

export function linkForView(url:URL,db:Catalog,view:SceneView,share=false){
 const params=url.searchParams;
 const picked=db.byId.get(view.selected)!;
 const custom=view.preset==="custom";
 const id=custom?db.section(picked):view.preset;
 const topic=custom?undefined:view.topic;
 const single=custom&&view.ids.length===1;
 const focused=view.fitting.length===1&&view.fitting[0]===picked.id;
 const identify=!!topic||custom||share||focused||sectionById(id).primary!==view.selected;
 for(const k of ["animals","compare","part","topic","solo","view"])params.delete(k);
 if(id!=="overview"||identify)params.set("view",id);
 if(identify)params.set("part",picked.id);
 if(topic)params.set("topic",topic);
 if(single)params.set("solo","1");
 return url;
}
