import {useEffect,useMemo,useState} from 'react';
import {Bell,Clock3,Timer,Check,Sun,Users} from 'lucide-react';
import {activeSchedule,displayDuration,remainingSeconds,taipeiClock,taipeiDate,type Board,type TimerState,type Task} from './logic/board';
import ExamScreen from './ExamScreen';
export type WaitingList = {status:'unlinked'|'loading'|'ready'|'none'|'error';seats:number[]};
/** 兩欄時的字級（cqw，畫面寬的百分比）：項目越多字越小，10 項以內約 25pt 以上 */
function twoColSize(n:number){return n<=6?2.5:n<=8?2.2:n<=10?1.9:1.6;}
function taskPages(tasks:Task[],side:boolean){
 const columns=side?12:24,budget=5;const entries: (Task&{number:number;part:number})[]=[];
 tasks.forEach((task,index)=>{const chars=Array.from(task.text);const size=columns*3;const chunks=chars.length?Array.from({length:Math.ceil(chars.length/size)},(_,i)=>chars.slice(i*size,(i+1)*size).join('')):[''];chunks.forEach((text,part)=>entries.push({...task,id:`${task.id}-${part}`,text,emphasis:part===chunks.length-1?task.emphasis:'',number:index+1,part}));});
 const pages:typeof entries[]=[[]];let used=0;
 for(const t of entries){const cost=Math.max(1,Math.ceil(t.text.length/columns))+(side&&t.emphasis?1:0);if(used+cost>budget&&pages.at(-1)!.length){pages.push([]);used=0;}pages.at(-1)!.push(t);used+=cost;}
 if(pages.length>1&&pages.at(-1)!.length===1&&pages.at(-2)!.length>=4){pages.at(-1)!.unshift(...pages.at(-2)!.splice(-2));}
 return pages;
}
function WaitingPanel({data}:{data:WaitingList}){
 return <section className="waiting-card"><div className="card-heading"><h2><Users/>留班名單</h2></div><p className="waiting-description">一般任務尚未全部打卡</p>{data.status==='ready'?data.seats.length?<div className="seat-grid">{[...new Set(data.seats)].sort((a,b)=>a-b).map(n=><span key={n}>{String(n).padStart(2,'0')}</span>)}</div>:<div className="waiting-empty">全員完成</div>:<div className="waiting-unlinked"><Users/><strong>{data.status==='unlinked'?'尚未連結打卡牆':data.status==='loading'?'正在讀取名單':data.status==='none'?'目前沒有一般任務':'暫時無法讀取名單'}</strong><span>{data.status==='unlinked'?'連結完成後，自動顯示座號':data.status==='none'?'任務打卡新增任務後，會自動列出座號':'請稍後再確認'}</span></div>}<p className="waiting-rule">不含午間打卡</p></section>;
}
export default function BoardScreen({board,timer,now,onEdit,previewTime,className,waitingList={status:'unlinked',seats:[]}}:{board:Board;timer:TimerState;now:number;onEdit?:()=>void;previewTime?:string;className:string;waitingList?:WaitingList}){
 const isExam=board.kind==='exam';const isBreak=board.kind==='break';
 const dateBase=board.exam?.date||taipeiDate(now);
 const trialNow=previewTime?Date.parse(`${isExam?dateBase:taipeiDate(now)}T${previewTime}:00+08:00`):now;
 const displayNow=Number.isFinite(trialNow)?trialNow:now;
 const clock=taipeiClock(displayNow),seconds=remainingSeconds(timer,now);
 const sortedSchedule=[...board.schedule].sort((a,b)=>a.start.localeCompare(b.start));
 const current=activeSchedule(sortedSchedule,clock.minutes);const activeIndex=sortedSchedule.findIndex(r=>r.id===current);
 const side=board.scheduleOn||timer.visible||isBreak;
 // 超過 3 項改成左右兩欄全部同時顯示，不輪播翻頁（老師要求）；3 項以內維持原本一欄大字
 const twoCol=board.tasks.length>3;
 const pages=useMemo(()=>twoCol?[board.tasks.map((t,i)=>({...t,number:i+1,part:0}))]:taskPages(board.tasks,side),[board.tasks,side,twoCol]);
 const twoColStyle=twoCol?{gridTemplateRows:`repeat(${Math.ceil(board.tasks.length/2)},minmax(0,auto))`,['--task-size' as string]:`${twoColSize(board.tasks.length)*(side?0.82:1)}cqw`}:undefined;const [page,setPage]=useState(0);
 useEffect(()=>{setPage(0);const id=setInterval(()=>setPage(p=>(p+1)%pages.length),12000);return()=>clearInterval(id);},[board.id,pages.length]);
 const safePage=Math.min(page,pages.length-1),visible=pages[safePage];
 const scheduleRows=sortedSchedule.length>4?sortedSchedule.slice(Math.max(0,Math.min(activeIndex<0?0:activeIndex-1,sortedSchedule.length-4)),Math.max(0,Math.min(activeIndex<0?0:activeIndex-1,sortedSchedule.length-4))+4):sortedSchedule;
 const date=new Intl.DateTimeFormat('zh-TW',{timeZone:'Asia/Taipei',month:'long',day:'numeric',weekday:'long'}).format(new Date(displayNow));
 return <div className="board-frame"><div className={`board-screen theme-${board.theme} ${side?'has-side':''} ${board.scheduleOn?'with-schedule':''} ${isExam?'exam-screen':''}`}>
  <header className="screen-header"><div className="screen-heading"><div className="screen-kicker"><Sun aria-hidden="true"/>MuMu Class<span>{className}</span></div><h1>{board.title||'班級看板'}</h1><div className="screen-date">{date}{previewTime&&<span className="screen-trial">僅預覽</span>}</div></div><div className="big-clock" aria-label={`現在時間 ${clock.hour}:${clock.minute}:${clock.second}`}><div className="clock-label"><Clock3/>{previewTime?'預覽時間':'現在時間'}</div><div className="clock-digits">{clock.hour}<span className="colon">:</span>{clock.minute}<small>{clock.second}</small></div></div></header>
  {isExam&&board.exam?<ExamScreen exam={previewTime?{...board.exam,date:dateBase}:board.exam} now={displayNow} onEdit={onEdit}/>:<div className="screen-body">
   <section className={`task-card ${onEdit?'editable':''}`} onClick={onEdit} tabIndex={onEdit?0:undefined} role={onEdit?'button':undefined} onKeyDown={onEdit?e=>{if(e.key==='Enter')onEdit();}:undefined} aria-label={onEdit?'編輯看板內容':undefined}>
    <div className="card-heading"><h2>{board.subtitle||'今日提醒'}</h2>{pages.length>1&&<span className="page-pill">{safePage+1} / {pages.length}</span>}</div><ol className={`task-list ${twoCol?'two-col':''}`} style={twoColStyle}>{visible.map(t=><li key={t.id}><span className="task-number">{String(t.number).padStart(2,'0')}{t.part>0&&<small>續</small>}</span><div><span className="task-text">{t.text||(onEdit?'請輸入任務內容':'')}</span>{t.emphasis&&<span className="task-emphasis">{t.emphasis}</span>}</div></li>)}</ol>{!board.tasks.length&&<div className="empty-tasks">今天想提醒大家什麼？</div>}{onEdit&&<span className="edit-hint">點一下，修改內容</span>}
   </section>
   {side&&<aside className={`screen-side ${timer.visible&&(board.scheduleOn||isBreak)?'both':''}`}>
    {isBreak?<WaitingPanel data={waitingList}/>:board.scheduleOn&&<section className="schedule-card"><div className="card-heading"><h2>{board.name}行程</h2></div><div className="schedule-list">{scheduleRows.map(r=><div key={r.id} className={`schedule-row ${current===r.id?'current':''} ${clock.minutes>=Number(r.end.slice(0,2))*60+Number(r.end.slice(3))?'past':''}`}><div className="schedule-time">{r.start}<span>－</span>{r.end}</div><div className="schedule-title">{r.text||'未命名行程'}{current===r.id?<span className="now-badge">現在</span>:clock.minutes>=Number(r.end.slice(0,2))*60+Number(r.end.slice(3))?<Check className="past-check"/>:null}</div></div>)}</div>{!board.schedule.length&&<p className="schedule-empty">加入行程時間<br/>讓現在的任務亮起</p>}</section>}
    {timer.visible&&<section className={`timer-card ${seconds===0?'finished':''}`}><div className="timer-heading"><Timer/><span>{seconds===0?'時間到囉':timer.running?'倒數計時':'倒數已暫停'}</span></div><div className="timer-digits">{displayDuration(seconds)}</div><div className="timer-progress"><i style={{width:`${Math.min(100,seconds/timer.duration*100)}%`}}/></div><div className="timer-caption">{seconds===0?'把手邊的事情收個尾。':timer.label}</div></section>}
   </aside>}
  </div>}
  {board.note&&<footer className="screen-note"><Bell/><span>{board.note}</span></footer>}
 </div></div>;
}
