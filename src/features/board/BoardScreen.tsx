import {useLayoutEffect,useMemo,useRef,useState,type ReactNode} from 'react';
import {Bell,Clock3,Timer,Check,Sun} from 'lucide-react';
import {activeSchedule,autoCountdownStatus,examDays,examForNow,DEFAULT_TIMER_SECONDS,ongoingSchedule,scheduleLayout,displayDuration,remainingSeconds,taipeiClock,taipeiDate,noticeShown,type Board,type TimerState,type ScheduleItem} from './logic/board';
import ExamScreen from './ExamScreen';
import type {NoticeList} from './retention';
export type WaitingList = {status:'unlinked'|'loading'|'ready'|'none'|'error';seats:number[];/** 勾選模式的說明，例：依勾選的 3 項 */rule?:string;emptyText?:string;/** 留班要補的項目與人數（老師回饋 2026-12-21：列在名單下面），只列還有人沒完成的 */items?:{label:string;missing:number}[]};
/**
 * 任務字級自動填滿：從最大字級開始，逐步縮小到整份清單剛好放得下（不捲動、不翻頁）。
 * 老師要求任務字至少跟大標題（早修提醒，3.8cqw）一樣大、最好更大，但版面要舒服、不要過度滿版：最大 4.6cqw（約標題 1.2 倍），四周留白；補充說明（重點標籤、序號）與主字等比例（0.5 倍）。
 * 項目太多或字太長、標題字級放不下時才會再縮小，最小 1.6cqw。
 */
const TASK_MAX=4.6,TASK_MIN=1.6,KEEP_MIN=2.6;
type Wrap='nowrap'|'keep'|'any';
/** 3 項以內固定一欄（兩欄會把短句拆成好幾行）；4 項以上一欄、兩欄都試，選字比較大的，平手用兩欄 */
function useFitTaskSize(count:number,deps:unknown[]){
 const ref=useRef<HTMLOListElement>(null);const [fit,setFit]=useState({size:TASK_MAX,twoCol:count>3,wrap:'keep' as Wrap});
 useLayoutEffect(()=>{
  const list=ref.current;if(!list)return;
  const fits=()=>list.scrollHeight<=list.clientHeight+1&&[...list.children].every(li=>li.scrollWidth<=li.clientWidth+1&&li.scrollHeight<=li.clientHeight+1);
  const search=()=>{let x=TASK_MAX;list.style.setProperty('--task-size',`${x}cqw`);while(x>TASK_MIN&&!fits()){x=Math.round((x-0.1)*10)/10;list.style.setProperty('--task-size',`${x}cqw`);}return x;};
  const mode=(w:Wrap)=>{list.classList.toggle('nowrap',w==='nowrap');list.classList.toggle('keep',w==='keep');};
  // 換行方式依序試：每項一行（版面最整齊）→ 詞不斷開（只在空白、標點換行，避免「收好今日書／包」）→ 任意斷行。
  // 一行版只要字級不低於 KEEP_MIN、也不比詞不斷開版小超過兩成五就採用
  const best=()=>{mode('keep');let x=search();let wrap:Wrap='keep';
   if(x<KEEP_MIN){mode('any');x=search();wrap='any';}
   mode('nowrap');const one=search();if(one>=KEEP_MIN&&one>=x*0.75){x=one;wrap='nowrap';}
   return {x,wrap};};
  const layout=(two:boolean)=>{list.classList.toggle('two-col',two);list.style.gridTemplateRows=two?`repeat(${Math.ceil(count/2)},auto)`:'';};
  const run=()=>{
   layout(false);const one=best();
   let pick={size:one.x,twoCol:false,wrap:one.wrap};
   if(count>3){layout(true);const two=best();if(two.x>one.x||(two.x===one.x&&count>3))pick={size:two.x,twoCol:true,wrap:two.wrap};}
   layout(pick.twoCol);mode(pick.wrap);list.style.setProperty('--task-size',`${pick.size}cqw`);
   setFit(f=>f.size===pick.size&&f.twoCol===pick.twoCol&&f.wrap===pick.wrap?f:pick);
  };
  run();
  const ro=new ResizeObserver(()=>run());ro.observe(list.parentElement??list);
  void document.fonts?.ready.then(run);
  return()=>ro.disconnect();
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[count,...deps]);
 return {ref,...fit};
}
/** 缺件公告（12/30）：看板下方一條，每一項列出缺交的座號（和留班名單一樣只寫座號） */
function NoticeStrip({data}:{data:NoticeList}){
 if(data.status==='off')return null;
 return <section className="notice-strip" aria-label="缺件公告"><h2><Bell aria-hidden="true"/>缺件公告</h2><div className="notice-rows">
  {data.status==='loading'?<span className="notice-muted">讀取中…</span>:data.status==='error'?<span className="notice-muted">暫時讀不到，稍後會自動更新</span>:data.rows.length===0?<span className="notice-muted">勾選的項目都已結束</span>:
   data.rows.map(r=><span key={r.id} className="notice-row"><b>{r.label.replace(/｜/g,' ')}</b>{r.seats.length?r.seats.map(n=><i key={n}>{String(n).padStart(2,'0')}</i>):<em><Check aria-hidden="true"/>全員完成</em>}</span>)}
 </div></section>;
}
/**
 * 缺件公告（放在右邊；1/2 起課間的留班名單也併進來）：每一項一列，列出缺交的座號。
 * 項目多或右邊還有行程、倒數時自動縮小字、改成一行一項，盡量一眼看完。
 */
function NoticePanel({data,crowded}:{data:NoticeList;crowded:boolean}){
 const n=data.rows.length;
 const inline=crowded||n>3;
 // 從最大字（2.1cqw）開始，放不下再縮，讓字盡量大
 const start=2.1;
 // 放不下就把字縮小（最小 0.85cqw），讓每一項都看得到
 const ref=useRef<HTMLDivElement>(null);const [size,setSize]=useState(start);
 const key=data.rows.map(r=>r.id+':'+r.seats.join(',')).join('|')+(crowded?'c':'');
 useLayoutEffect(()=>{const el=ref.current;if(!el)return;
  const fit=()=>{let s=start;el.style.setProperty('--np',`${s}cqw`);let guard=0;
   while(el.scrollHeight>el.clientHeight+1&&s>0.85&&guard<40){s=Math.round((s-0.05)*100)/100;el.style.setProperty('--np',`${s}cqw`);guard++;}
   setSize(s);};
  fit();const ro=new ResizeObserver(fit);ro.observe(el);return()=>ro.disconnect();
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[key,start]);
 return <section className={`notice-card ${inline?'inline':''}`} aria-label="缺件公告"><div className="card-heading"><h2><Bell aria-hidden="true"/>缺件公告</h2></div>
  {data.status==='loading'?<p className="notice-muted">讀取中…</p>:data.status==='error'?<p className="notice-muted">暫時讀不到，稍後會自動更新</p>:data.status==='off'||n===0?<p className="notice-muted">{data.status==='off'?'還沒有勾選要公告的項目':'目前沒有進行中的項目'}</p>:
   <div ref={ref} className="notice-list" style={{['--np' as string]:`${size}cqw`}}>{data.rows.map(r=><div key={r.id} className="notice-item"><b>{r.label.replace(/｜/g,' ')}</b><span className="notice-seats">{r.seats.length?r.seats.map(s=><i key={s}>{String(s).padStart(2,'0')}</i>):<em><Check aria-hidden="true"/>全員完成</em>}</span></div>)}</div>}
 </section>;
}
/**
 * 時間行程全部顯示（不再只顯示 4 段）。字級自動填滿：先試一欄，放不下或字太小就分左右兩欄；
 * 分欄時以「最外層行程＋縮排在它裡面的行程」為一組，同一組不會被拆到兩欄。
 */
const SCHED_MAX=2.6,SCHED_MIN=1.5,SCHED_ONE_OK=2.4;
function splitGroups(layout:{row:ScheduleItem;depth:number}[]){
 const groups:{row:ScheduleItem;depth:number}[][]=[];
 for(const x of layout){if(x.depth===0||!groups.length)groups.push([x]);else groups[groups.length-1].push(x);}
 let best=1,diff=Infinity;const total=layout.length;let acc=0;
 for(let i=1;i<groups.length;i++){acc+=groups[i-1].length;const d=Math.abs(total-2*acc);if(d<diff){diff=d;best=i;}}
 return groups.length<2?[layout,[]]:[groups.slice(0,best).flat(),groups.slice(best).flat()];
}
function ScheduleList({layout,renderRow}:{layout:{row:ScheduleItem;depth:number}[];renderRow:(r:ScheduleItem)=>ReactNode}){
 const ref=useRef<HTMLDivElement>(null);const [fit,setFit]=useState({size:SCHED_MAX,two:false});
 const key=layout.map(x=>`${x.row.id}|${x.row.start}|${x.row.end}|${x.row.text}|${x.depth}`).join(',');
 const [colA,colB]=splitGroups(layout);
 useLayoutEffect(()=>{
  const box=ref.current;if(!box)return;
  const fits=()=>[box,...box.children].every(el=>el.scrollHeight<=el.clientHeight+1&&el.scrollWidth<=el.clientWidth+1)&&[...box.querySelectorAll('.schedule-row')].every(el=>el.scrollWidth<=el.clientWidth+1);
  const search=()=>{let x=SCHED_MAX;box.style.setProperty('--sched-size',`${x}cqw`);while(x>SCHED_MIN&&!fits()){x=Math.round((x-0.1)*10)/10;box.style.setProperty('--sched-size',`${x}cqw`);}return x;};
  const run=()=>{
   box.classList.remove('two');const one=search();let pick={size:one,two:false};
   if(one<SCHED_ONE_OK&&colB.length){box.classList.add('two');const two=search();if(two>one)pick={size:two,two:true};}
   box.classList.toggle('two',pick.two);box.style.setProperty('--sched-size',`${pick.size}cqw`);
   setFit(f=>f.size===pick.size&&f.two===pick.two?f:pick);
  };
  run();const ro=new ResizeObserver(()=>run());ro.observe(box.parentElement??box);void document.fonts?.ready.then(run);
  return()=>ro.disconnect();
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[key]);
 return <div ref={ref} className={`schedule-list fit-sched ${fit.two?'two':''}`} style={{['--sched-size' as string]:`${fit.size}cqw`}}>
  {/* 兩欄的分組固定渲染；一欄時欄容器以 display:contents 攤平，量測一欄／兩欄都不必重排 DOM */}
  <div className="schedule-col">{colA.map(x=>renderRow(x.row))}</div>
  <div className="schedule-col">{colB.map(x=>renderRow(x.row))}</div>
 </div>;
}
export default function BoardScreen({board,timer,now,onEdit,previewTime,previewDay,className,onTimerTap,notice={status:'off',rows:[]}}:{board:Board;timer:TimerState;now:number;onEdit?:()=>void;previewTime?:string;previewDay?:string;className:string;onTimerTap?:()=>void;notice?:NoticeList}){
 const isExam=board.kind==='exam';
 const dateBase=taipeiDate(now);
 const trialNow=previewTime?Date.parse(`${isExam?dateBase:taipeiDate(now)}T${previewTime}:00+08:00`):now;
 const displayNow=Number.isFinite(trialNow)?trialNow:now;
 const clock=taipeiClock(displayNow),seconds=remainingSeconds(timer,now);
 // 行程可重疊：開始時間落在前一段還沒結束時縮排；最內層亮起「現在」，外層顯示「進行中」
 const layout=scheduleLayout(board.schedule);const sortedSchedule=layout.map(x=>x.row);const depthOf=new Map(layout.map(x=>[x.row.id,x.depth]));
 const current=activeSchedule(sortedSchedule,clock.minutes);const ongoing=ongoingSchedule(sortedSchedule,clock.minutes);
 // 倒數框：午間等看板的自動倒數優先（平時固定顯示，到開始時間自動倒數）；否則顯示老師手動的倒數計時（早修、打掃、點心預設常駐，其他看板在老師開啟時出現）
 const auto=autoCountdownStatus(board.autoCountdown,board.schedule,displayNow);const showAuto=!isExam&&auto.phase!=='hidden';
 const showTimer=!isExam&&!showAuto&&(timer.visible||!!board.timerBox);
 // 缺件公告（1/2）：午間看板放最下面一條，其他看板放右邊，和今日行程、倒數一起排
 const noticeOn=!isExam&&noticeShown(board);const noticeBottom=noticeOn&&board.kind==='noon';const noticeSide=noticeOn&&!noticeBottom;
 const hasPanel=board.scheduleOn||noticeSide;
 const side=hasPanel||showTimer||showAuto;
 // 沒有行程、只有倒數時，倒數放在最右邊的窄直框，任務區保留大部分寬度
 const narrow=side&&!hasPanel;
 const pages=useMemo(()=>[board.tasks.map((t,i)=>({...t,number:i+1,part:0}))],[board.tasks]);
 // 全部任務同時顯示、不輪播翻頁；字級與一欄／兩欄由 useFitTaskSize 依畫面自動決定
 const fit=useFitTaskSize(board.tasks.length,[board.tasks,side,noticeSide]);const twoCol=fit.twoCol;
 const taskStyle={...(twoCol?{gridTemplateRows:`repeat(${Math.ceil(board.tasks.length/2)},auto)`}:{}),['--task-size' as string]:`${fit.size}cqw`};const page=0;
 const safePage=Math.min(page,pages.length-1),visible=pages[safePage];
 const date=new Intl.DateTimeFormat('zh-TW',{timeZone:'Asia/Taipei',month:'long',day:'numeric',weekday:'long'}).format(new Date(displayNow));
 return <div className="board-frame"><div className={`board-screen theme-${board.theme} ${side?'has-side':''} ${narrow?'narrow-side':''} ${board.scheduleOn?'with-schedule':''} ${isExam?'exam-screen':''}`}>
  <header className="screen-header"><div className="screen-heading"><div className="screen-kicker"><Sun aria-hidden="true"/>MuMu Class<span>{className}</span></div><h1>{board.title||'班級看板'}</h1><div className="screen-date">{date}{previewTime&&<span className="screen-trial">僅預覽</span>}</div></div><div className="big-clock" aria-label={`現在時間 ${clock.hour}:${clock.minute}:${clock.second}`}><div className="clock-label"><Clock3/>{previewTime?'預覽時間':'現在時間'}</div><div className="clock-digits">{clock.hour}<span className="colon">:</span>{clock.minute}<small>{clock.second}</small></div></div></header>
  {isExam&&board.exam?(()=>{const exam=board.exam;const day=examForNow(exam,displayNow,previewTime?previewDay:undefined);const all=examDays(exam);const idx=all.findIndex(d=>d.date===day.date&&d.subjects===day.subjects);const label=all.length>1&&idx>=0?`第 ${idx+1} 天`:undefined;return <ExamScreen exam={previewTime?{...day,date:dateBase}:day} dayLabel={label} now={displayNow} onEdit={onEdit}/>;})():<div className="screen-body">
   <section className={`task-card ${onEdit?'editable':''}`} onClick={onEdit} tabIndex={onEdit?0:undefined} role={onEdit?'button':undefined} onKeyDown={onEdit?e=>{if(e.key==='Enter')onEdit();}:undefined} aria-label={onEdit?'編輯看板內容':undefined}>
    <div className="card-heading"><h2>{board.subtitle||'今日提醒'}</h2>{pages.length>1&&<span className="page-pill">{safePage+1} / {pages.length}</span>}</div><ol ref={fit.ref} className={`task-list fit ${twoCol?'two-col':''} ${fit.wrap==='any'?'':fit.wrap}`} style={taskStyle}>{visible.map(t=><li key={t.id}><span className="task-number">{String(t.number).padStart(2,'0')}{t.part>0&&<small>續</small>}</span><div><span className="task-text">{t.text||(onEdit?'請輸入任務內容':'')}</span>{t.emphasis&&<span className="task-emphasis">{t.emphasis}</span>}</div></li>)}</ol>{!board.tasks.length&&<div className="empty-tasks">今天想提醒大家什麼？</div>}{onEdit&&<span className="edit-hint">點一下，修改內容</span>}
   </section>
   {side&&<aside className={`screen-side ${hasPanel&&(showTimer||showAuto)?'both':''} ${board.scheduleOn&&noticeSide?'sched-notice':''}`}>
    {board.scheduleOn&&<section className="schedule-card"><div className="card-heading"><h2>{board.name}行程</h2></div><ScheduleList layout={layout} renderRow={r=><div key={r.id} className={`schedule-row depth-${depthOf.get(r.id)??0} ${current===r.id?'current':ongoing.has(r.id)?'ongoing':''} ${clock.minutes>=Number(r.end.slice(0,2))*60+Number(r.end.slice(3))?'past':''}`}><div className="schedule-time">{r.start}<span>－</span>{r.end}</div><div className="schedule-title">{r.text||'未命名行程'}{current===r.id?<span className="now-badge">現在</span>:ongoing.has(r.id)?<span className="ongoing-badge">進行中</span>:clock.minutes>=Number(r.end.slice(0,2))*60+Number(r.end.slice(3))?<Check className="past-check"/>:null}</div></div>}/>{!board.schedule.length&&<p className="schedule-empty">加入行程時間<br/>讓現在的任務亮起</p>}</section>}
    {showAuto&&board.autoCountdown&&<section className={`timer-card auto-countdown ${auto.phase==='done'?'finished glow':''}`} aria-label={`自動倒數到 ${board.autoCountdown.target}`}><div className="timer-heading"><Timer/><span>{auto.phase==='done'?'時間到囉':auto.phase==='idle'?`${auto.fromLabel} 開始倒數`:`倒數到 ${board.autoCountdown.target}`}</span></div><div className="timer-digits">{displayDuration(auto.remaining)}</div><div className="timer-progress"><i style={{width:`${Math.min(100,auto.remaining/auto.total*100)}%`}}/></div><div className="timer-caption">{board.autoCountdown.label||(auto.phase==='done'?'把手邊的事情收個尾。':'')}</div></section>}
    {showTimer&&(()=>{
     // 老師還沒設定或已收起倒數時，倒數框平常顯示 4 分鐘「準備倒數」；設定開始後顯示實際倒數
     const idle=!timer.visible;const sec=idle?DEFAULT_TIMER_SECONDS:seconds;const total=idle?DEFAULT_TIMER_SECONDS:timer.duration;
     // 老師端可以直接點倒數框：待命／暫停時開始、倒數中暫停、時間到回到待命
     const tap=onTimerTap?{role:'button',tabIndex:0,onClick:(e:React.MouseEvent)=>{e.stopPropagation();onTimerTap();},onKeyDown:(e:React.KeyboardEvent)=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();e.stopPropagation();onTimerTap();}},'aria-label':sec===0?'重設倒數':!idle&&timer.running?'暫停倒數':'開始倒數',title:sec===0?'點一下重設':!idle&&timer.running?'點一下暫停':'點一下開始倒數'}:{};
     return <section className={`timer-card ${sec===0?'finished glow':''} ${onTimerTap?'timer-tap':''}`} {...tap}><div className="timer-heading"><Timer/><span>{sec===0?'時間到囉':!idle&&timer.running?'倒數計時':idle||(!timer.endAt&&sec===total)?'準備倒數':'倒數已暫停'}</span></div><div className="timer-digits">{displayDuration(sec)}</div><div className="timer-progress"><i style={{width:`${Math.min(100,sec/total*100)}%`}}/></div><div className="timer-caption">{sec===0?'把手邊的事情收個尾。':timer.label}</div>{onTimerTap&&<div className="timer-tap-hint">{sec===0?'點一下重設':!idle&&timer.running?'點一下暫停':'點一下開始'}</div>}</section>;})()}
    {noticeSide&&<NoticePanel data={notice} crowded={board.scheduleOn||showTimer||showAuto}/>}
   </aside>}
  </div>}
  {noticeBottom&&<NoticeStrip data={notice}/>}
  {board.note&&<footer className="screen-note"><Bell/><span>{board.note}</span></footer>}
 </div></div>;
}
