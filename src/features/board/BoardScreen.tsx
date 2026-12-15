import {useLayoutEffect,useMemo,useRef,useState} from 'react';
import {Bell,Clock3,Timer,Check,Sun,Users} from 'lucide-react';
import {activeSchedule,displayDuration,remainingSeconds,taipeiClock,taipeiDate,type Board,type TimerState} from './logic/board';
import ExamScreen from './ExamScreen';
export type WaitingList = {status:'unlinked'|'loading'|'ready'|'none'|'error';seats:number[]};
/**
 * 任務字級自動填滿：從最大字級開始，逐步縮小到整份清單剛好放得下（不捲動、不翻頁）。
 * 老師要求任務字至少跟大標題（早修提醒，3.8cqw）一樣大、最好更大；補充說明（重點標籤、序號）與主字等比例（0.5 倍）。
 * 項目太多或字太長、標題字級放不下時才會再縮小，最小 1.6cqw。
 */
const TASK_MAX=5.6,TASK_MIN=1.6,KEEP_MIN=2.6;
/** 一欄或兩欄都試，選字比較大的；平手時 3 項以內用一欄、4 項以上用兩欄（老師要求超過 3 項分兩欄） */
function useFitTaskSize(count:number,deps:unknown[]){
 const ref=useRef<HTMLOListElement>(null);const [fit,setFit]=useState({size:TASK_MAX,twoCol:count>3,keep:true});
 useLayoutEffect(()=>{
  const list=ref.current;if(!list)return;
  const fits=()=>list.scrollHeight<=list.clientHeight+1&&[...list.children].every(li=>li.scrollWidth<=li.clientWidth+1&&li.scrollHeight<=li.clientHeight+1);
  const search=()=>{let x=TASK_MAX;list.style.setProperty('--task-size',`${x}cqw`);while(x>TASK_MIN&&!fits()){x=Math.round((x-0.1)*10)/10;list.style.setProperty('--task-size',`${x}cqw`);}return x;};
  // 先試「詞不斷開」（只在空白、標點處換行，避免「收好今日書／包」）；字會小於 KEEP_MIN 時才允許任意斷行
  const best=()=>{list.classList.add('keep');let x=search();if(x<KEEP_MIN){list.classList.remove('keep');x=search();}return {x,keep:list.classList.contains('keep')};};
  const layout=(two:boolean)=>{list.classList.toggle('two-col',two);list.style.gridTemplateRows=two?`repeat(${Math.ceil(count/2)},auto)`:'';};
  const run=()=>{
   layout(false);const one=best();
   let pick={size:one.x,twoCol:false,keep:one.keep};
   if(count>1){layout(true);const two=best();if(two.x>one.x||(two.x===one.x&&count>3))pick={size:two.x,twoCol:true,keep:two.keep};}
   layout(pick.twoCol);list.classList.toggle('keep',pick.keep);list.style.setProperty('--task-size',`${pick.size}cqw`);
   setFit(f=>f.size===pick.size&&f.twoCol===pick.twoCol&&f.keep===pick.keep?f:pick);
  };
  run();
  const ro=new ResizeObserver(()=>run());ro.observe(list.parentElement??list);
  void document.fonts?.ready.then(run);
  return()=>ro.disconnect();
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[count,...deps]);
 return {ref,...fit};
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
 const pages=useMemo(()=>[board.tasks.map((t,i)=>({...t,number:i+1,part:0}))],[board.tasks]);
 // 全部任務同時顯示、不輪播翻頁；字級與一欄／兩欄由 useFitTaskSize 依畫面自動決定
 const fit=useFitTaskSize(board.tasks.length,[board.tasks,side,isBreak]);const twoCol=fit.twoCol;
 const taskStyle={...(twoCol?{gridTemplateRows:`repeat(${Math.ceil(board.tasks.length/2)},auto)`}:{}),['--task-size' as string]:`${fit.size}cqw`};const page=0;
 const safePage=Math.min(page,pages.length-1),visible=pages[safePage];
 const scheduleRows=sortedSchedule.length>4?sortedSchedule.slice(Math.max(0,Math.min(activeIndex<0?0:activeIndex-1,sortedSchedule.length-4)),Math.max(0,Math.min(activeIndex<0?0:activeIndex-1,sortedSchedule.length-4))+4):sortedSchedule;
 const date=new Intl.DateTimeFormat('zh-TW',{timeZone:'Asia/Taipei',month:'long',day:'numeric',weekday:'long'}).format(new Date(displayNow));
 return <div className="board-frame"><div className={`board-screen theme-${board.theme} ${side?'has-side':''} ${board.scheduleOn?'with-schedule':''} ${isExam?'exam-screen':''}`}>
  <header className="screen-header"><div className="screen-heading"><div className="screen-kicker"><Sun aria-hidden="true"/>MuMu Class<span>{className}</span></div><h1>{board.title||'班級看板'}</h1><div className="screen-date">{date}{previewTime&&<span className="screen-trial">僅預覽</span>}</div></div><div className="big-clock" aria-label={`現在時間 ${clock.hour}:${clock.minute}:${clock.second}`}><div className="clock-label"><Clock3/>{previewTime?'預覽時間':'現在時間'}</div><div className="clock-digits">{clock.hour}<span className="colon">:</span>{clock.minute}<small>{clock.second}</small></div></div></header>
  {isExam&&board.exam?<ExamScreen exam={previewTime?{...board.exam,date:dateBase}:board.exam} now={displayNow} onEdit={onEdit}/>:<div className="screen-body">
   <section className={`task-card ${onEdit?'editable':''}`} onClick={onEdit} tabIndex={onEdit?0:undefined} role={onEdit?'button':undefined} onKeyDown={onEdit?e=>{if(e.key==='Enter')onEdit();}:undefined} aria-label={onEdit?'編輯看板內容':undefined}>
    <div className="card-heading"><h2>{board.subtitle||'今日提醒'}</h2>{pages.length>1&&<span className="page-pill">{safePage+1} / {pages.length}</span>}</div><ol ref={fit.ref} className={`task-list fit ${twoCol?'two-col':''} ${fit.keep?'keep':''}`} style={taskStyle}>{visible.map(t=><li key={t.id}><span className="task-number">{String(t.number).padStart(2,'0')}{t.part>0&&<small>續</small>}</span><div><span className="task-text">{t.text||(onEdit?'請輸入任務內容':'')}</span>{t.emphasis&&<span className="task-emphasis">{t.emphasis}</span>}</div></li>)}</ol>{!board.tasks.length&&<div className="empty-tasks">今天想提醒大家什麼？</div>}{onEdit&&<span className="edit-hint">點一下，修改內容</span>}
   </section>
   {side&&<aside className={`screen-side ${timer.visible&&(board.scheduleOn||isBreak)?'both':''}`}>
    {isBreak?<WaitingPanel data={waitingList}/>:board.scheduleOn&&<section className="schedule-card"><div className="card-heading"><h2>{board.name}行程</h2></div><div className="schedule-list">{scheduleRows.map(r=><div key={r.id} className={`schedule-row ${current===r.id?'current':''} ${clock.minutes>=Number(r.end.slice(0,2))*60+Number(r.end.slice(3))?'past':''}`}><div className="schedule-time">{r.start}<span>－</span>{r.end}</div><div className="schedule-title">{r.text||'未命名行程'}{current===r.id?<span className="now-badge">現在</span>:clock.minutes>=Number(r.end.slice(0,2))*60+Number(r.end.slice(3))?<Check className="past-check"/>:null}</div></div>)}</div>{!board.schedule.length&&<p className="schedule-empty">加入行程時間<br/>讓現在的任務亮起</p>}</section>}
    {timer.visible&&<section className={`timer-card ${seconds===0?'finished':''}`}><div className="timer-heading"><Timer/><span>{seconds===0?'時間到囉':timer.running?'倒數計時':'倒數已暫停'}</span></div><div className="timer-digits">{displayDuration(seconds)}</div><div className="timer-progress"><i style={{width:`${Math.min(100,seconds/timer.duration*100)}%`}}/></div><div className="timer-caption">{seconds===0?'把手邊的事情收個尾。':timer.label}</div></section>}
   </aside>}
  </div>}
  {board.note&&<footer className="screen-note"><Bell/><span>{board.note}</span></footer>}
 </div></div>;
}
