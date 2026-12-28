import type {PlaneAxis,SceneView,Part} from "./catalog";

type Axes=[PlaneAxis,string][];
const upright:Axes=[["x","矢状面"],["y","横断面"],["z","冠状面"]];
const lateral:Axes=[["x","横断面"],["y","水平面"],["z","纵切面"]];
const neutral:Axes=[["x","左右"],["y","上下"],["z","前后"]];
const transverse:Axes=[["x","矢状面"],["y","水平面"],["z","横断面"]];

// Directions are actual camera locations. The viewer calls +X "left" in the
// human reference pose. Animal views and magnified plates have their own axes.
export function orientation(view:SceneView,selected:Part){
 const name=view.preset==="custom"?selected.system:view.preset;
 function result(axes:Axes,front:string,back:string,left:string,right:string,top:string,bottom:string){
   const labels:Record<string,string>={front,back,left,right,top,bottom,oblique:"斜视"};
   return {labels,axes};
 }
 if(name==="bird-flight")return result(neutral,"背侧","腹侧","翼尖侧","翼根侧","上方","下方");
 if(name==="locust-flight")return result(upright,"背侧","腹侧","右侧","左侧","头端","尾端");
 if(name==="worm-cross")return result(transverse,"头端","尾端","左侧","右侧","背侧","腹侧");
 if(selected.id==="frog-body"||selected.id==="frog-organs")
   return result(neutral,"初始面","背面","左侧","右侧","上方","下方");
 if(view.species==="frog")return result(upright,"腹侧","背侧","左侧","右侧","头侧","尾侧");
 if(view.species==="rat")return result(lateral,"侧面","对侧","头侧","尾侧","背侧","腹侧");
 if(view.species!=="human")return result(lateral,"侧面","对侧","尾侧","头侧","背侧","腹侧");
 return result(upright,"正面","背面","左侧","右侧","上方","下方");
}
