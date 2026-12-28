import type {Part} from "./catalog";

/** The same membership rules are used by the offline overview package and
 * the interactive index. Keep this module free of runtime imports. */
export const core=(p:Part)=>{
 if(p.species!=="human")return false;
 const {system:s,id,tags}=p;
 if(s==="bone")return !tags.includes("cartilage")&&!tags.includes("rib")&&!["sternum","discs"].includes(id);
 if(s==="heart")return !tags.includes("pulmonary")&&!tags.includes("valve");
 if(s==="lung")return tags.includes("lobes")||["trachea","bronchus-l","bronchus-r"].includes(id);
 if(s==="digest")return tags.includes("dental")||(!tags.includes("mouth")&&id!=="colon");
 if(s==="urinary")return id!=="bladder";
 return ["svc","ivc","aortic-arch","thoracic-aorta","abdominal-aorta","carotid-r","carotid-l","brachiocephalic","subclavian-r","subclavian-l","brachial-l","brachial-r","iliac-l","iliac-r"].includes(id);
};
