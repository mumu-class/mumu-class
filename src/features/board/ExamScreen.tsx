import {Clock3,Users,BookOpen,VolumeX} from 'lucide-react';
import {examSession,displayDuration,taipeiDate,type ExamConfig} from './logic/board';
import Hourglass from './Hourglass';
export default function ExamScreen({exam,now,onEdit,dayLabel}:{exam:ExamConfig;now:number;onEdit?:()=>void;dayLabel?:string}){
 const session=examSession(exam,now);const subject=session.subject;const sorted=[...exam.subjects].sort((a,b)=>a.start.localeCompare(b.start));
 const running=session.phase==='active';
 const title=running?'現在考科':session.phase==='finished'?'本日考試結束':session.phase==='break'?'下一節考科':session.phase==='unconfigured'?'待設定考試日期':'即將進行';
 const timerLabel=running?'本節剩餘時間':session.phase==='finished'?'本日考試結束':session.phase==='break'?'休息時間':'等待考試開始';
 const warning=running?(session.warning==='five'?'剩下 5 分鐘內，仔細檢查':session.warning==='ten'?'剩下 10 分鐘內，掌握時間':'專心作答，依序完成'):(session.phase==='unconfigured'?'請先設定考試日期':session.phase==='other-date'?`考試日期 ${exam.date}`:session.phase==='empty'?'請先新增考科':session.phase==='break'?'下一節開始時自動倒數':'依考程自動開始與結束');
 return <div className="exam-layout">
  <section className={`exam-info ${onEdit?'editable':''}`} onClick={onEdit} role={onEdit?'button':undefined} tabIndex={onEdit?0:undefined} aria-label={onEdit?'編輯考程與人數':undefined} onKeyDown={onEdit?e=>{if(e.key==='Enter')onEdit();}:undefined}>
   <div className="exam-section-title"><BookOpen/>{title}</div>
   <h2 className={`exam-subject ${(subject?.text.length??0)>9?'long-subject':''}`}>{subject?.text||'尚無考科'}</h2>
   <div className="exam-time-block"><span className="exam-field-label"><Clock3/>考試時間</span><strong>{subject?`${subject.start}－${subject.end}`:'—'}</strong></div>
   <div className="exam-attendance"><div><span className="exam-field-label"><Users/>應到人數</span><strong>{subject?.expected??'—'}<small>人</small></strong></div><div><span className="exam-field-label">實到人數</span><strong>{subject?.actual??'—'}<small>人</small></strong><span className="attendance-caption">{subject?.actual==null?'尚未點名':subject.actual===subject.expected?'全員到齊':`未到 ${subject.expected-subject.actual} 人`}</span></div></div>
   <div className="exam-date-label">{exam.date?`${dayLabel?`${dayLabel}・`:''}考試日期 ${exam.date}`:'請先設定當天考程與人數'}</div>
  </section>
  <aside className="exam-right">
   <section className={`exam-agenda exam-count-${sorted.length}`}><div className="exam-agenda-heading"><h2>當日考程</h2><span>進行中會亮起</span></div><ol>{sorted.map(row=>{const ended=exam.date===taipeiDate(now)&&Date.parse(`${exam.date}T${row.end}:00+08:00`)<=now;return <li key={row.id} className={`${session.activeId===row.id?'current':''} ${ended?'past':''}`}><span className="exam-lamp" aria-label={session.activeId===row.id?'進行中':ended?'已結束':'尚未開始'}/><span className={`exam-agenda-subject ${row.text.length>8?'long-subject':''}`}>{row.text||'未命名考科'}</span><span className="exam-agenda-time">{row.start}－{row.end}</span></li>;})}</ol>{!sorted.length&&<p className="exam-empty">新增當天的考試科目與時間</p>}</section>
   <section className={`exam-countdown warning-${session.warning}`} aria-label="本節考試沙漏倒數">
    <Hourglass progress={session.progress} flowing={running}/>
    <div className="exam-countdown-text"><div className="exam-timer-label"><VolumeX/>{timerLabel}</div><div className="exam-timer-digits">{running?displayDuration(session.remaining):session.phase==='finished'?'00:00':'— : —'}</div><div className="exam-warning" role="status">{warning}</div></div>
   </section>
  </aside>
 </div>;
}
