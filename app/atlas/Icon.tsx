import type { CSSProperties } from "react";
const shapes={
 disk:"M3 13l3-8h12l3 8v6H3v-6Zm0 0h18M6 16h2m8 0h.2m2.2 0h.2",
 animal:"M7 14c2.3-2.4 2.2-4 5-4s2.7 1.6 5 4c3.8 4.1 1.5 7.5-1.6 6.8-1.4-.4-1.9-.9-3.4-.9s-2 .5-3.4.9C5.5 21.5 3.2 18.1 7 14ZM6.9 5c-.5-3.3 3.1-4.3 3.8-.6.7 3.7-3.2 4.3-3.8.6Zm10.2 0c.5-3.3-3.1-4.3-3.8-.6-.7 3.7 3.2 4.3 3.8.6ZM2.5 10.8c-1.3-3.3 2-4.5 3.5-1.4 1.3 3.2-2 4.6-3.5 1.4Zm19 0c1.3-3.3-2-4.5-3.5-1.4-1.3 3.2 2 4.6 3.5 1.4Z",
 atlas:"M12 3 2 8l10 5 10-5-10-5ZM2 12l10 5 10-5M2 16l10 5 10-5",
 book:"M12 6C9 4 5 4 2 5v14c3-1 7-1 10 1 3-2 7-2 10-1V5c-3-1-7-1-10 1Zm0 0v14",
 notes:"M6 3h12a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2ZM8 3v18m3-13h6m-6 4h4",
 lab:"M8 3h8M10 3v7L4 19c-.7 1.2.2 2 1.5 2h13c1.3 0 2.2-.8 1.5-2l-6-9V3M7 15h10",
 search:"M18 10a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0Zm-2 5.5 5 5",
 close:"M6 6l12 12M6 18 18 6",down:"m6 9 6 6 6-6",right:"m9 6 6 6-6 6",left:"m15 6-6 6 6 6",
 eye:"M2 12s3-7 10-7 10 7 10 7-3 7-10 7S2 12 2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0Z",
 hidden:"M3 3l18 18M9 5.5a11 11 0 0 1 13 6.5q-1 2-3 4M4.5 8A14 14 0 0 0 2 12q6 9 15 6M9 10a3 3 0 0 0 4 5",
 star:"m12 2 3.15 6.35 7.05 1.03-5.1 4.98 1.2 7.01-6.3-3.31-6.3 3.31 1.2-7.01-5.1-4.98 7.05-1.03Z",
 pin:"M6 21V5q0-2 2-2h8q2 0 2 2v16l-6-4-6 4Z",
 expand:"M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5", collapse:"M4 9h5V4m6 0v5h5M4 15h5v5m6 0v-5h5",
 hand:"M5 12V7a1.5 1.5 0 0 1 3 0v4-7a1.5 1.5 0 0 1 3 0v7-8a1.5 1.5 0 0 1 3 0v8-6a1.5 1.5 0 0 1 3 0v9l2-3a1.75 1.75 0 0 1 3 1.5L18 19q-2 3-6.5 3-6.5 0-6.5-7v-3Z",
 usb:"M12 20V3m-3 3 3-3 3 3M12 16l-6-4V9m6 4 6-4V7m-7 14a1 1 0 1 1 2 0 1 1 0 1 1-2 0ZM5 8a1 1 0 1 1 2 0 1 1 0 1 1-2 0Zm12-3h2v2h-2Z",
 help:"M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM9 9a3 3 0 1 1 4.5 2.6Q12 12.5 12 14m0 3h.01",
 reset:"M3 11a9 9 0 1 1 2 7M3 5v6h6",undo:"m8 5-6 6 6 6M2 11h12a7 7 0 0 1 7 7",
 rotate:"M8 6c-3.5 1-6 3-6 6 0 3.7 4.5 6 10 6s10-2.3 10-6c0-3-3-5.3-8-6l3-3m-3 3 3 3M8 9c-1 4 0 10 4 13 3-2 4-5 4-8",
 plus:"M5 12h14M12 5v14",minus:"M5 12h14",
 label:"M20 13 13 20a2 2 0 0 1-3 0L3 13V3h10l7 7a2 2 0 0 1 0 3ZM7 7h.5",
 cut:"M4 16v3l8 3 8-3v-3M4 9V5l8-3 8 3v4M2 12l10 4 10-4-10-4-10 4Zm10 4v5",
 locate:"M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0Zm-8-10v4m0 12v4M2 12h4m12 0h4m-8 0a2 2 0 1 1-4 0 2 2 0 1 1 4 0Z",
 cube:"M12 2 3 7v10l9 5 9-5V7L12 2ZM3 7l9 5 9-5m-9 5v10",
 check:"m4 12 5 5L20 6",mute:"M8 5v14M16 5v14",play:"m6 3 14 9-14 9Z",
 arrow:"M4 12h16m-6-6 6 6-6 6",menu:"M4 6h16M4 12h16M4 18h16",
 info:"M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM12 11v5M12 7h.01",
 note:"M12 4H5q-2 0-2 2v13q0 2 2 2h13q2 0 2-2v-7M8 16l1-4L19 2l3 3-10 10-4 1ZM17 4l3 3",
 pen:"M4 16l12-12 4 4-12 12-5 1 1-5ZM13 7l4 4M13 21h8",dot:"M12 3a9 9 0 1 1 0 18 9 9 0 1 1 0-18Z",
 person:"M15 5a3 3 0 1 1-6 0 3 3 0 1 1 6 0ZM3 10l9 1 9-1M12 11v4m-4 7 4-7 4 7",
 sliders:"M3 7h5m4 0h9M3 17h9m4 0h5M8 4h4v6H8Zm4 10h4v6h-4Z",
 link:"m9 15 6-6M7 11l-2 2a4 4 0 0 0 6 6l2-2m-2-10 2-2a4 4 0 0 1 6 6l-2 2",
};
export type Glyph=keyof typeof shapes;
export function Icon({name,size=18,fill=false,style}:{name:Glyph;size?:number;fill?:boolean;style?:CSSProperties}){
 return <svg viewBox="0 0 24 24" width={size} height={size} fill={fill?"currentColor":"none"} stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{flexShrink:0,...style}}><path d={shapes[name]}/></svg>
}
export function Logo(){return <svg className="at-logo" viewBox="0 0 38 40" width="34" height="36" aria-hidden="true"><path fill="currentColor" d="M16 3.8a3.4 3.4 0 0 1 6.2 0l14.3 30.6h-7.2L19.1 11.5 8.8 34.4H1.5Z"/><path fill="currentColor" opacity=".78" d="M18.9 17 14.8 26l10.8 8.4 1.4-5.5-6-4.3 1.4-3.8Z"/><circle cx="12.2" cy="32.3" r="2.2" fill="currentColor"/></svg>}
