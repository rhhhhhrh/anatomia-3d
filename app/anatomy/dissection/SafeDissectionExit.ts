export interface SafeExitAction {kind:"disable-surgical-tools"}
/** Top-bar and explicit exits use the same scene-level safety action. */
export function requestSafeDissectionExit(dispatch:(action:SafeExitAction)=>void):void {
  dispatch({kind:"disable-surgical-tools"});
}
