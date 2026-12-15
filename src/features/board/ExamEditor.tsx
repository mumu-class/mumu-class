import {Plus,X,CalendarDays,Users,CopyPlus} from 'lucide-react';
import {addExamDay,defaultExam,examDays,fillExpected,MAX_EXAM_DAYS,minutes,scheduleError,taipeiDate,uid,type Board,type ExamConfig} from './logic/board';

/** 第 i 天在資料裡的位置：第一天是 exam 本身（date／subjects），第二天起是 moreDays */
const dayOf=(exam:ExamConfig,i:number)=>i===0?exam:exam.moreDays![i-1];
const hhmm=(n:number)=>`${String(Math.floor(n/60)).padStart(2,'0')}:${String(n%60).padStart(2,'0')}`;

/**
 * 期考編輯：多天考程在同一個面板一次編好（老師需求：一次編完三天）。
 * 看板投影依今天日期自動顯示當天考程；考前顯示最近的考試日。
 */
export default function ExamEditor({board,editBoard,now,previewTime,setPreviewTime,previewDay,setPreviewDay,headcount}:{board:Board;editBoard:(fn:(b:Board)=>void)=>void;now:number;previewTime:string;setPreviewTime:(s:string)=>void;previewDay:string;setPreviewDay:(s:string)=>void;headcount:number}){
 const exam=board.exam??defaultExam();const days=examDays(exam);
 const allSubjects=days.flatMap(d=>d.subjects);
 const matchesRoster=allSubjects.length>0&&allSubjects.every(s=>s.expected===headcount);
 const dated=days.map(d=>d.date).filter(Boolean);const duplicateDate=new Set(dated).size!==dated.length;
 const previewIndex=Math.max(0,days.findIndex(d=>d.id===previewDay));
 const trial=(remaining:number)=>{const d=days[previewIndex];const r=d?.subjects[0];if(!r)return;setPreviewDay(d.id);const t=Math.max(minutes(r.start),minutes(r.end)-remaining);setPreviewTime(hhmm(t));};
 const edit=(i:number,fn:(d:{date:string;subjects:ExamConfig['subjects']})=>void)=>editBoard(b=>fn(dayOf(b.exam!,i)));
 return <>
  <label className="field-label">看板大標題<input value={board.title} maxLength={40} onChange={e=>editBoard(b=>{b.title=e.target.value;})}/></label>
  <p className="field-help">可以一次排好多天的考程（最多 {MAX_EXAM_DAYS} 天）。看板會依今天的日期自動顯示當天考程、開始倒數；考試前顯示最近的考試日。每科分別記錄應到與實到，實到留空時顯示「尚未點名」。</p>
  <div className="exam-date-editor"><p className="field-help">全班在籍 {headcount} 人（依班級名單，已轉出不算）。{matchesRoster?'每一天各科的應到人數都已與名單一致。':'個別科目可再手動調整。'}</p><button className="button" disabled={matchesRoster||allSubjects.length===0} onClick={()=>editBoard(b=>fillExpected(b.exam!,headcount))}><Users/>各科應到帶入 {headcount} 人</button></div>
  {days.map((day,d)=>{
   const timingError=scheduleError(day.subjects);const attendanceError=day.subjects.some(s=>s.actual!==null&&s.actual>s.expected);
   return <section className="exam-day" key={day.id} aria-label={`第 ${d+1} 天考程`}>
    <div className="exam-day-heading"><h3>第 {d+1} 天</h3>{d>0&&<button className="text-button danger" onClick={()=>{if(previewDay===day.id){setPreviewDay('');setPreviewTime('');}editBoard(b=>{b.exam!.moreDays!.splice(d-1,1);if(!b.exam!.moreDays!.length)delete b.exam!.moreDays;});}}><X/>刪除這一天</button>}</div>
    <div className="exam-date-editor"><label className="field-label">考試日期<input type="date" aria-label={`第 ${d+1} 天考試日期`} value={day.date} onChange={e=>edit(d,x=>{x.date=e.target.value;})}/></label><button className="button" onClick={()=>edit(d,x=>{x.date=taipeiDate(now);})}><CalendarDays/>設為今天</button></div>
    <div className="exam-edit-list">{day.subjects.map((row,index)=><section className="exam-edit-row" key={row.id}><div className="schedule-edit-top"><input aria-label={`第 ${d+1} 天第 ${index+1} 科名稱`} value={row.text} maxLength={12} placeholder="考試科目" onChange={e=>edit(d,x=>{x.subjects[index].text=e.target.value;})}/><button className="icon-button delete" aria-label={`刪除第 ${d+1} 天第 ${index+1} 科`} onClick={()=>edit(d,x=>{x.subjects.splice(index,1);})}><X/></button></div><div className="two-fields"><label className="field-label">開始時間<input type="time" aria-label={`第 ${d+1} 天第 ${index+1} 科開始時間`} value={row.start} onChange={e=>edit(d,x=>{x.subjects[index].start=e.target.value;})}/></label><label className="field-label">結束時間<input type="time" aria-label={`第 ${d+1} 天第 ${index+1} 科結束時間`} value={row.end} onChange={e=>edit(d,x=>{x.subjects[index].end=e.target.value;})}/></label></div><div className="two-fields"><label className="field-label">應到人數<input type="number" aria-label={`第 ${d+1} 天第 ${index+1} 科應到人數`} min={0} max={99} value={row.expected} onChange={e=>edit(d,x=>{x.subjects[index].expected=Math.max(0,Math.min(99,Math.floor(Number(e.target.value)||0)));})}/></label><label className="field-label">實到人數<input type="number" aria-label={`第 ${d+1} 天第 ${index+1} 科實到人數`} min={0} max={99} placeholder="尚未點名" value={row.actual??''} onChange={e=>edit(d,x=>{x.subjects[index].actual=e.target.value===''?null:Math.max(0,Math.min(99,Math.floor(Number(e.target.value)||0)));})}/></label></div></section>)}</div>
    {(timingError||attendanceError)&&<p className="validation-error" role="alert">第 {d+1} 天：{timingError||'實到人數超過應到人數，請確認後再儲存。'}</p>}
    <button className="add-row" disabled={day.subjects.length>=6} onClick={()=>edit(d,x=>{const end=[...x.subjects].sort((a,b)=>a.end.localeCompare(b.end)).at(-1)?.end??'08:00';const start=Math.min(1390,minutes(end)+20);x.subjects.push({id:uid(),text:'新考科',start:hhmm(start),end:hhmm(start+40),expected:headcount,actual:null});})}><Plus/>新增考科（每天最多六科）</button>
   </section>;})}
  {duplicateDate&&<p className="validation-error" role="alert">有兩天的考試日期相同，請調整後再儲存。</p>}
  <button className="add-row add-day" disabled={days.length>=MAX_EXAM_DAYS} onClick={()=>editBoard(b=>addExamDay(b.exam!))}><CopyPlus/>新增一天（複製前一天的考科與時間，日期自動排到下一個上學日）</button>
  <label className="field-label note-field">考試小提醒<textarea rows={2} value={board.note} maxLength={100} onChange={e=>editBoard(b=>{b.note=e.target.value;})}/></label>
  <div className="exam-reminder-info"><strong>無聲視覺提醒</strong><p>剩 10 分鐘：每 4 秒柔和明暗變化。<br/>剩 5 分鐘：改為每 2 秒提醒。<br/>考試結束：停止閃爍與流沙。全程不發聲。</p></div>
  <div className="time-preview-box"><h3>試看考程與沙漏</h3><p>只改變老師預覽，投影維持實際時間。</p>
   {days.length>1&&<div className="exam-preview-day">{days.map((day,d)=><button key={day.id} className={`button ${d===previewIndex?'selected':''}`} aria-pressed={d===previewIndex} onClick={()=>{setPreviewDay(day.id);if(!previewTime&&day.subjects[0])setPreviewTime(day.subjects[0].start);}}>第 {d+1} 天{day.date?`（${day.date.slice(5).replace('-','/')}）`:''}</button>)}</div>}
   <div><input type="time" aria-label="試看期考時間" value={previewTime} onChange={e=>{setPreviewDay(days[previewIndex].id);setPreviewTime(e.target.value);}}/><button className="button" onClick={()=>{setPreviewTime('');setPreviewDay('');}}>恢復即時</button></div>
   <div className="exam-preview-presets"><button onClick={()=>trial(10)}>第一科剩 10 分鐘</button><button onClick={()=>trial(5)}>剩 5 分鐘</button><button onClick={()=>trial(0)}>本節結束</button></div></div>
 </>;
}
