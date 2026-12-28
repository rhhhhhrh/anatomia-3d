"use client";
import type { SpeciesDefinition } from "../anatomy/species/SpeciesManifest";
import type { AnatomyLesson, CurriculumMode, LessonProgress } from "../anatomy/knowledge/types";

export function CurriculumPanel({species,mode,lessons,activeLesson,progress,onMode,onStart,onClose}:{species:SpeciesDefinition;mode:CurriculumMode;lessons:readonly AnatomyLesson[];activeLesson:AnatomyLesson|null;progress:LessonProgress|null;onMode:(mode:CurriculumMode)=>void;onStart:(id:string)=>void;onClose:()=>void}){
 const step=activeLesson&&progress&&!progress.complete?activeLesson.steps[progress.stepIndex]:null;
 return <section className="curriculumPanel" aria-label="虚拟解剖课程">
  <header><div><small>VIRTUAL DISSECTION</small><h2>虚拟解剖课程</h2></div><button onClick={onClose}>关闭</button></header>
  <div className="curriculumModes">{([['free','自由探索'],['lesson','教学模式'],['exam','考试模式']] as const).map(([id,label])=><button key={id} className={mode===id?"active":""} onClick={()=>onMode(id)}>{label}</button>)}</div>
  {mode==="free"&&<p>自由使用旋转、隐藏、透明和切面工具，操作不会推进课程。</p>}
  {mode!=="free"&&<>{lessons.length?<div className="lessonList">{lessons.map(lesson=><button key={lesson.id} onClick={()=>onStart(lesson.id)}><b>{lesson.title}</b><small>{lesson.steps.length} 步 · {lesson.level}</small></button>)}</div>:<p>当前物种没有与已加载结构匹配的课程。</p>}</>}
  {activeLesson&&progress&&<div className="lessonProgress"><b>{activeLesson.title}</b><span>{progress.complete?"已完成":`步骤 ${progress.stepIndex+1}/${activeLesson.steps.length}`}</span><p>{progress.message}</p>{step&&<small>需要操作：{step.action} · {step.target}</small>}</div>}
  {mode==="exam"&&<div className="examNotice">考试模式已隐藏答案名称；选择正确结构后记录结果。</div>}
  <footer>{species.commonNameZh} · {species.completeness} · 课程仅使用当前可用系统</footer>
 </section>;
}
