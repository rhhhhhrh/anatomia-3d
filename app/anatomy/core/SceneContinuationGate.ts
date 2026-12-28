/** Prevent old preload continuations from consuming a different scene's action cursor. */
export function canRunSceneContinuation<T,C>(cancelled:boolean,currentScene:T|null,scene:T,currentCursor:C,cursor:C):boolean {
  return !cancelled&&currentScene===scene&&currentCursor===cursor;
}
