import {useEffect,useRef,useState} from 'react';
import {Link} from 'react-router-dom';
import {useClassData} from '../../lib/classData';
import {useNoticeList,useRetentionList} from './retention';
import {NoticePicker} from './NoticePicker';
import './board.css';
import {Sun,Users,Bell,Coffee,Brush,Cookie,ClipboardList,Plus,Check,Cloud,CloudOff,Monitor,Expand,Pencil,Timer,Play,Pause,RotateCcw,X,ChevronUp,ChevronDown,Trash2,Copy,BookOpen,ExternalLink,Settings2,Volume2,VolumeX,ArrowLeft,Eye,EyeOff} from 'lucide-react';
import BoardScreen from './BoardScreen';
import ExamEditor from './ExamEditor';
import {useBoard} from './api';
import {autoCountdownStatus,uid,examDays,examForNow,taipeiDate,DEFAULT_TIMER_SECONDS,displayDuration,remainingSeconds,scheduleError,scheduleLayout,activeSchedule,minutes as toMinutes,CORE_MODES,MODE_NAMES,canDeleteBoard,effectiveNotice,noticeShown,type Board,type BoardState} from './logic/board';
/** 班級看板：老師工作區 /board，投影頁 /board/screen（不顯示編輯工具）。整頁包在 .mumu-board 內，樣式不影響其他頁面 */
export function BoardPage({readonly=false}:{readonly?:boolean}){
  return <div className="mumu-board"><Workspace readonly={readonly}/></div>;
}
function Workspace({readonly}:{readonly:boolean}){
  const {cls,students}=useClassData();
  const {state,status,error,conflict,update,refresh,resolve}=useBoard(cls.id,readonly,students.length);
  const offset=0;
  const waitingList=useRetentionList(cls.id,state?.boards.find(b=>b.kind==='break')?.retention);
  const activeForNotice=state?.boards.find(b=>b.id===state?.activeId);
  const noticeList=useNoticeList(cls.id,activeForNotice&&effectiveNotice(activeForNotice),!!activeForNotice&&noticeShown(activeForNotice));
  const [now,setNow]=useState(Date.now()),[projecting,setProjecting]=useState(false),[editor,setEditor]=useState(false),[editorTab,setEditorTab]=useState<'content'|'schedule'>('content');
  const [timerOpen,setTimerOpen]=useState(false),[minutes,setMinutes]=useState(DEFAULT_TIMER_SECONDS/60),[seconds,setSeconds]=useState(0),[previewTime,setPreviewTime]=useState(''),[previewDay,setPreviewDay]=useState(''),[sound,setSound]=useState(readAlarmPref);
  const [message,setMessage]=useState('');
  const audio=useRef<AudioContext|null>(null),lastRemaining=useRef<number|null>(null),drawerRef=useRef<HTMLElement|null>(null);
  const projection=readonly||projecting;
  useEffect(()=>{const t=setInterval(()=>setNow(Date.now()+offset),250);return()=>clearInterval(t);},[offset]);
  useEffect(()=>{if(!message)return;const t=setTimeout(()=>setMessage(''),5500);return()=>clearTimeout(t);},[message]);
  useEffect(()=>{
    const esc=(e:KeyboardEvent)=>{if(e.key==='Escape'){setEditor(false);setTimerOpen(false);setProjecting(false);}};
    const full=()=>{if(!document.fullscreenElement)setProjecting(false);};
    window.addEventListener('keydown',esc);document.addEventListener('fullscreenchange',full);
    return()=>{window.removeEventListener('keydown',esc);document.removeEventListener('fullscreenchange',full);};
  },[]);
  useEffect(()=>{
    if(!editor)return;
    const previous=document.activeElement as HTMLElement|null;
    drawerRef.current?.querySelector<HTMLElement>('button')?.focus();
    const trap=(e:KeyboardEvent)=>{if(e.key!=='Tab')return;const nodes=[...(drawerRef.current?.querySelectorAll<HTMLElement>('button:not([disabled]),input,textarea,select,[tabindex="0"]')??[])];const first=nodes[0],last=nodes[nodes.length-1];if(e.shiftKey&&document.activeElement===first){e.preventDefault();last?.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first?.focus();}};
    document.addEventListener('keydown',trap);return()=>{document.removeEventListener('keydown',trap);previous?.focus();};
  },[editor]);
  const remaining=state?remainingSeconds(state.timer,now):0;
  useEffect(()=>{
    if(state?.boards.find(b=>b.id===state.activeId)?.kind!=='exam'&&state?.timer.running&&remaining===0&&lastRemaining.current!==null&&lastRemaining.current>0&&sound&&audio.current){
      playAlarm(audio.current);
    }
    lastRemaining.current=remaining;
  },[remaining,sound,state?.timer.running,state?.activeId]);
  // 自動倒數時間到：這個看板有勾「時間到響鈴」、這台裝置開著鬧鈴才響（期考永遠不響）
  const autoPhase=useRef<string|null>(null);
  const activeBoard=state?.boards.find(b=>b.id===state.activeId);
  const autoNow=activeBoard?.kind!=='exam'&&activeBoard?.autoCountdown?.on?autoCountdownStatus(activeBoard.autoCountdown,activeBoard.schedule,now).phase:'hidden';
  useEffect(()=>{
    if(autoPhase.current==='running'&&autoNow==='done'&&sound&&audio.current&&activeBoard?.autoCountdown?.sound)playAlarm(audio.current);
    autoPhase.current=autoNow;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[autoNow,sound]);
  async function fullScreen(){setProjecting(true);setEditor(false);setTimerOpen(false);setPreviewTime('');try{await document.documentElement.requestFullscreen();}catch{setMessage('已進入投影畫面；可使用瀏覽器的全螢幕功能。');}}
  function leaveProjection(){setProjecting(false);if(document.fullscreenElement)void document.exitFullscreen();}
  function editBoard(fn:(b:Board)=>void){update(s=>{const b=s.boards.find(b=>b.id===s.activeId)!;fn(b);return s;});}
  function showEditor(tab:'content'|'schedule'='content'){setEditorTab(tab);setEditor(true);setTimerOpen(false);}
  function choose(id:string){setPreviewTime('');setTimerOpen(false);update(s=>({...s,activeId:id}));}
  function addBoard(duplicate=false){if(!state||state.boards.length>=30)return;const current=state.boards.find(b=>b.id===state.activeId)!;const b:Board=duplicate?{...structuredClone(current),kind:'custom',id:uid(),name:current.name.slice(0,9)+'副本'}:{id:uid(),kind:'custom',name:'新看板',title:'今天，一起完成',subtitle:'今日提醒',note:'',theme:'blue',scheduleOn:false,schedule:[],tasks:[{id:uid(),text:'',emphasis:''}]};update(s=>({...s,activeId:b.id,boards:[...s.boards,b]}));showEditor();}
  // 1/2 起：除了期考、午間，其他看板（包含早修、課間等核心看板）都可以刪；核心看板刪掉後記在 removed，不會被自動補回來
  function removeBoard(){if(!state||state.boards.length<=1)return;const cur=state.boards.find(b=>b.id===state.activeId);if(!cur||!canDeleteBoard(cur))return;if(!confirm(`確定刪除「${cur.name}」看板？看板上的內容會一起刪除，其他看板不受影響。`))return;update(s=>{const b=s.boards.find(x=>x.id===s.activeId)!;if(b.kind!=='custom')s.removed=[...new Set([...(s.removed??[]),b.kind])];s.boards=s.boards.filter(x=>x.id!==s.activeId);s.activeId=(s.boards.find(x=>x.kind==='noon')??s.boards[0]).id;return s;});setEditor(false);}
  const setTimer=(fn:(t:BoardState['timer'])=>void)=>update(s=>{fn(s.timer);return s;});
  const startTimer=()=>{if(sound)void ensureAudio();const duration=Math.min(10800,Math.max(1,Math.floor(minutes*60+seconds)));setTimer(t=>{t.duration=duration;t.remaining=duration;t.endAt=now+duration*1000;t.running=true;t.visible=true;});};
  const pauseTimer=()=>setTimer(t=>{t.remaining=remainingSeconds(t,now);t.running=false;t.endAt=null;});
  const resumeTimer=()=>setTimer(t=>{const r=t.remaining>0?t.remaining:t.duration;t.remaining=r;t.running=true;t.endAt=now+r*1000;t.visible=true;});
  const resetTimer=()=>setTimer(t=>{t.remaining=t.duration;t.running=false;t.endAt=null;});
  // 直接點看板上的倒數框：待命（顯示 4 分鐘）時開始、倒數中暫停、暫停時繼續、時間到回到待命
  const tapTimer=()=>{if(sound)void ensureAudio();setTimer(t=>{const rem=remainingSeconds(t,now);
   if(!t.visible){t.duration=DEFAULT_TIMER_SECONDS;t.remaining=DEFAULT_TIMER_SECONDS;t.endAt=now+DEFAULT_TIMER_SECONDS*1000;t.running=true;t.visible=true;return;}
   if(rem===0){t.remaining=t.duration;t.running=false;t.endAt=null;return;}
   if(t.running){t.remaining=rem;t.running=false;t.endAt=null;return;}
   t.remaining=rem;t.endAt=now+rem*1000;t.running=true;});};
  // 瀏覽器規定要在老師點擊後才能發聲：點倒數框、按開始、或在頁面上任意點一下時先把聲音準備好
  const ensureAudio=async()=>{try{audio.current??=new AudioContext();if(audio.current.state!=='running')await audio.current.resume();return true;}catch{return false;}};
  useEffect(()=>{if(!sound)return;const unlock=()=>{void ensureAudio();};window.addEventListener('pointerdown',unlock,{once:true});return()=>window.removeEventListener('pointerdown',unlock);},[sound]);
  const toggleSound=async()=>{if(sound){setSound(false);writeAlarmPref(false);setMessage('此裝置已關閉鬧鈴。');return;}if(await ensureAudio()){setSound(true);writeAlarmPref(true);playAlarm(audio.current!,1);setMessage('此裝置已開啟鬧鈴（剛剛那聲就是時間到的聲音）。');}else setMessage('此瀏覽器暫時無法播放鬧鈴，倒數仍會顯示時間到。');};
  if(!state)return <div className="loading-shell"><div className="brand-mark"><Sun/></div><h1>MuMu Class 班級看板</h1><p>{error||'正在載入你的看板…'}</p>{error&&<button className="primary" onClick={()=>void refresh()}>重新連線</button>}</div>;
  const board=state.boards.find(b=>b.id===state.activeId)!;
  // 倒數框顯示／收起（每個看板各自記住）：收起時若倒數正在顯示，一併收起並保留剩餘時間
  const timerShown=state.timer.visible||!!board.timerBox;
  const toggleTimerBox=()=>{const hide=timerShown;update(s=>{const b=s.boards.find(x=>x.id===board.id);if(b)b.timerBox=!hide;if(hide&&s.timer.visible){s.timer.remaining=remainingSeconds(s.timer,now);s.timer.visible=false;s.timer.running=false;s.timer.endAt=null;}return s;});};
  const isExam=board.kind==='exam';
  const primary=CORE_MODES.map(mode=>state.boards.find(b=>b.kind===mode)).filter((b):b is Board=>!!b);
  const extras=state.boards.filter(b=>!primary.some(p=>p.id===b.id));
  const icons={morning:Sun,homeroom:Users,break:BookOpen,prep:Bell,noon:Coffee,cleaning:Brush,snack:Cookie,exam:ClipboardList,custom:BookOpen};
  const timingError=scheduleError(board.schedule,true);
  const statusIcon=error?<CloudOff/>:status==='已同步'?<Check/>:<Cloud/>;
  const openSeparate=()=>{window.open('/board/screen','mumu-projection');};
  return <div className={`app-shell ${projection?'is-projecting':''}`}>
    {!projection&&<>
      <header className="app-header"><Link className="brand" to="/homework" aria-label="回 MuMu 班級工作台"><span className="brand-mark"><Sun/></span><span>MuMu <b>Class</b><small>← 回班級工作台</small></span></Link><div className="header-right"><span className={`sync-status ${error?'offline':''}`} role="status">{statusIcon}{status}</span></div></header>
      <main className="workspace">
        <div className="page-intro"><div><div className="eyebrow">CLASSROOM BOARD</div><h1>班級看板<span>把現在要做的事，放在眼前。</span></h1></div><button className="subtle-button" onClick={()=>addBoard()} disabled={state.boards.length>=30}><Plus/>新增看板</button></div>
        <div className="workspace-toolbar"><nav className="scene-tabs" aria-label="選擇看板">{/* 新增的看板也各自一個按鈕（老師回饋 2026-12-21：不要收在下拉選單） */}{[...primary,...extras].map(b=>{const Icon=icons[b.kind];return <button key={b.id} className={b.id===board.id?'active':''} aria-pressed={b.id===board.id} onClick={()=>choose(b.id)}><Icon/>{b.kind==='custom'?(b.name||'新看板'):MODE_NAMES[b.kind]}</button>;})}</nav><div className="toolbar-actions">{!isExam&&<button className="button" onClick={()=>{setTimerOpen(!timerOpen);setEditor(false);}}><Timer/>倒數計時</button>}<button className="button" onClick={()=>showEditor()}><Pencil/>{isExam?'考程與人數':'編輯內容'}</button><button className="primary" onClick={()=>void fullScreen()}><Expand/>開始投影</button></div></div>
        {(error||conflict)&&<div className="sync-warning" role="alert">{conflict?<><span>另一台裝置已更新。請選擇要保留哪一份內容。</span><button onClick={()=>void resolve(false)}>使用已同步內容</button><button onClick={()=>void resolve(true)}>以這台內容覆蓋</button></>:<><span>目前尚未同步，修改已暫存在這台裝置。{error}</span><button onClick={()=>void refresh()}>重試連線</button></>}</div>}
        <div className="preview-label"><span><Monitor/>學生看到的畫面</span><span>1920×1080・主字 50pt／小字 25pt 起<span className="label-divider">·</span>點擊公告即可編輯</span></div>
        <div className="screen-wrap"><BoardScreen board={board} timer={state.timer} now={now} onEdit={()=>showEditor()} previewTime={previewTime} previewDay={previewDay} className={cls.name} notice={noticeList} onTimerTap={tapTimer}/></div>
        <div className="bottom-toolbar"><div className="bottom-tools">{!isExam&&<button className={`tool-button ${timerOpen?'selected':''}`} onClick={()=>{setTimerOpen(!timerOpen);setEditor(false);}}><Timer/><span>倒數計時</span>{state.timer.visible&&<b>{displayDuration(remaining)}</b>}</button>}{!isExam&&!board.autoCountdown?.on&&<button className="tool-button" onClick={toggleTimerBox}>{timerShown?<EyeOff/>:<Eye/>}<span>{timerShown?'收起倒數框':'顯示倒數框'}</span></button>}{!isExam&&<button className={`tool-button ${sound?'selected':''}`} aria-pressed={sound} onClick={()=>void toggleSound()}>{sound?<Volume2/>:<VolumeX/>}<span>{sound?'鬧鈴已開':'鬧鈴已關'}</span></button>}{isExam&&<span className="exam-silent-label"><VolumeX/>期考全程無聲・依考程自動倒數</span>}{isExam&&board.exam&&examDays(board.exam).length>1&&(()=>{
      // 投影顯示第幾天（老師回饋：設好三天但投影永遠是第一天）。考試當天會自動顯示當天，其他日子顯示這裡選的那天
      const exam=board.exam;const days=examDays(exam);const shown=examForNow(exam,now);const today=taipeiDate(now);const isExamDay=days.some(d=>d.date===today);
      return <div className="exam-day-switch" role="group" aria-label="投影顯示哪一天"><span>投影顯示</span>{days.map((d,i)=>{const on=d.date===shown.date&&d.subjects===shown.subjects;return <button key={d.id} className={on?'selected':''} aria-pressed={on} disabled={isExamDay} onClick={()=>editBoard(b=>{b.exam!.showDay=d.id;})}>第 {i+1} 天{d.date?` ${d.date.slice(5).replace('-','/')}`:''}{d.date===today?'（今天）':''}</button>;})}<small>{isExamDay?'今天是考試日，自動顯示當天':'考試當天會自動切換'}</small></div>;
    })()}{board.scheduleOn&&<button className="tool-button" onClick={()=>showEditor('schedule')}><Settings2/>調整行程</button>}<button className="tool-button" onClick={openSeparate}><ExternalLink/>另開投影視窗</button></div><span className="bottom-tip">修改自動儲存，投影同步更新</span></div>
        <p className="workspace-note">今天的內容會保留，下次打開就能繼續使用。<span>MuMu Class · 班級看板</span></p>
      </main>
    </>}
    {projection&&<div className="projection-stage"><BoardScreen board={board} timer={state.timer} now={now} className={cls.name} notice={noticeList} onTimerTap={readonly?undefined:tapTimer}/>{error&&<div className="projection-offline">連線中斷 · 目前顯示最後同步內容</div>}<div className="projection-controls">{!readonly&&<button onClick={leaveProjection}><ArrowLeft/>返回編輯</button>}{!readonly&&isExam&&board.exam&&(()=>{const days=examDays(board.exam);const today=taipeiDate(now);if(days.length<2||days.some(d=>d.date===today))return null;const shown=examForNow(board.exam,now);return <span className="projection-exam-days" role="group" aria-label="投影切換第幾天">{days.map((d,i)=>{const on=d.date===shown.date&&d.subjects===shown.subjects;return <button key={d.id} className={on?'selected':''} aria-pressed={on} onClick={()=>editBoard(x=>{x.exam!.showDay=d.id;})}>第 {i+1} 天</button>;})}</span>;})()}<button onClick={()=>void fullScreen()}><Expand/>全螢幕</button>{!readonly&&!isExam&&<button className={timerOpen?'selected':''} onClick={()=>setTimerOpen(!timerOpen)}><Timer/>倒數計時</button>}{!readonly&&!isExam&&!board.autoCountdown?.on&&<button onClick={toggleTimerBox}>{timerShown?<EyeOff/>:<Eye/>}{timerShown?'收起倒數框':'顯示倒數框'}</button>}{!isExam&&<button onClick={()=>void toggleSound()}>{sound?<Volume2/>:<VolumeX/>}{sound?'鬧鈴已開':'開啟鬧鈴'}</button>}{readonly&&<Link to="/board">老師編輯</Link>}</div></div>}
    {!readonly&&!isExam&&timerOpen&&<section className={`timer-popover ${projection?'in-projection':''}`} aria-label="倒數計時工具"><div className="popover-heading"><div><Timer/><h2>給專心一點時間</h2></div><button className="icon-button" aria-label="關閉倒數工具" onClick={()=>setTimerOpen(false)}><X/></button></div><div className="timer-presets">{[3,4,5,10,15].map(m=><button key={m} className={minutes===m&&seconds===0?'active':''} onClick={()=>{setMinutes(m);setSeconds(0);}}>{m} 分</button>)}</div><div className="timer-input-row"><label><input aria-label="倒數分鐘" type="number" min="0" max="180" value={minutes} onChange={e=>setMinutes(Math.max(0,Math.min(180,Number(e.target.value)||0)))}/>分</label><span>:</span><label><input aria-label="倒數秒數" type="number" min="0" max="59" value={seconds} onChange={e=>setSeconds(Math.max(0,Math.min(59,Number(e.target.value)||0)))}/>秒</label><button className="primary" onClick={()=>{startTimer();if(projection)setTimerOpen(false);}}><Play/>開始倒數</button></div><label className="field-label">倒數提示文字<input value={state.timer.label} maxLength={40} onChange={e=>setTimer(t=>{t.label=e.target.value;})}/></label>{state.timer.visible&&<div className="timer-live-controls"><strong>{displayDuration(remaining)}</strong><button className="button" onClick={state.timer.running&&remaining>0?pauseTimer:resumeTimer}>{state.timer.running&&remaining>0?<><Pause/>暫停</>:<><Play/>繼續</>}</button><button className="icon-button" aria-label="重設倒數" onClick={resetTimer}><RotateCcw/></button><button className="text-button" onClick={()=>setTimer(t=>{t.remaining=remainingSeconds(t,now);t.visible=false;t.running=false;t.endAt=null;})}>收起倒數</button></div>}<div className="timer-sound"><button className="text-button" onClick={()=>void toggleSound()}>{sound?<Volume2/>:<VolumeX/>}此裝置提示音：{sound?'開':'關'}</button><small>其他裝置需各自啟用聲音</small></div></section>}
    {editor&&!projection&&<><div className="drawer-backdrop" onClick={()=>setEditor(false)}/><aside ref={drawerRef} className="editor-drawer" role="dialog" aria-modal="true" aria-labelledby="editor-title"><header className="drawer-heading"><div><span className="eyebrow">{board.name}看板</span><h2 id="editor-title">{isExam?'期考考程與人數':'把今天的提醒寫下來'}</h2></div><button className="icon-button" aria-label="完成編輯" onClick={()=>setEditor(false)}><X/></button></header>{!isExam&&<div className="drawer-tabs"><button className={editorTab==='content'?'active':''} onClick={()=>setEditorTab('content')}>公告內容</button><button className={editorTab==='schedule'?'active':''} onClick={()=>setEditorTab('schedule')}>時間與行程</button></div>}<div className="drawer-body">
      {isExam?<ExamEditor board={board} editBoard={editBoard} now={now} previewTime={previewTime} setPreviewTime={setPreviewTime} previewDay={previewDay} setPreviewDay={setPreviewDay} headcount={students.length}/>:editorTab==='content'?<>
        <div className="two-fields"><label className="field-label">看板名稱<input disabled={board.kind!=='custom'} value={board.name} maxLength={12} onChange={e=>editBoard(b=>{b.name=e.target.value;})}/></label><div className="field-label">看板色彩<div className="theme-choices">{(['blue','sage','rose'] as const).map((theme,i)=><button key={theme} title={['霧藍 #DBEAF0','鼠尾草 #E1EADC','暖粉 #F3E3DF'][i]} aria-label={['霧藍色','鼠尾草綠色','暖粉色'][i]} aria-pressed={board.theme===theme} className={`theme-choice theme-${theme}`} onClick={()=>editBoard(b=>{b.theme=theme;})}>{board.theme===theme&&<Check/>}</button>)}</div></div></div>
        <div className="layout-toggles">
          <div className="section-heading"><h3>版面</h3><span>開哪幾樣，會自動排出適合的位置</span></div>
          <div className="toggle-row"><div><h3>今日行程</h3><p>目前進行的行程會自動亮起；時間在「時間與行程」設定。</p></div><button role="switch" aria-checked={board.scheduleOn} aria-label="顯示今日行程" className={`switch ${board.scheduleOn?'on':''}`} onClick={()=>editBoard(b=>{b.scheduleOn=!b.scheduleOn;})}><span/></button></div>
          <div className="toggle-row"><div><h3>倒數計時器</h3><p>{board.autoCountdown?.on?'這個看板已開「自動倒數」（在「時間與行程」設定）。':'投影時點倒數框就能開始倒數。'}</p></div><button role="switch" aria-checked={!!board.timerBox||!!board.autoCountdown?.on} aria-label="顯示倒數計時器" disabled={!!board.autoCountdown?.on} className={`switch ${board.timerBox||board.autoCountdown?.on?'on':''}`} onClick={()=>editBoard(b=>{b.timerBox=!b.timerBox;})}><span/></button></div>
          <NoticePicker board={board} options={waitingList.options} edit={editBoard}/>
        </div>
        <label className="field-label">大標題<input value={board.title} maxLength={40} onChange={e=>editBoard(b=>{b.title=e.target.value;})}/></label>
        <label className="field-label">公告小標<input value={board.subtitle} maxLength={20} onChange={e=>editBoard(b=>{b.subtitle=e.target.value;})}/></label>
        <div className="section-heading"><h3>要做的事</h3><span>每一項都可以直接修改</span></div>
        <div className="task-edit-list">{board.tasks.map((task,index)=><div className="task-edit-row" key={task.id}><div className="task-edit-top"><span className="edit-number">{index+1}</span><input aria-label={`第 ${index+1} 項內容`} value={task.text} placeholder="輸入一項提醒" maxLength={100} onChange={e=>editBoard(b=>{b.tasks[index].text=e.target.value;})}/><button className="icon-button delete" aria-label={`刪除第 ${index+1} 項`} onClick={()=>editBoard(b=>{b.tasks.splice(index,1);})}><X/></button></div><div className="task-edit-bottom"><input aria-label={`第 ${index+1} 項重點標籤`} value={task.emphasis} maxLength={30} placeholder="重點標籤（選填，例如：完成後打卡）" onChange={e=>editBoard(b=>{b.tasks[index].emphasis=e.target.value;})}/><button className="icon-button small" aria-label={`上移第 ${index+1} 項`} disabled={index===0} onClick={()=>editBoard(b=>{[b.tasks[index-1],b.tasks[index]]=[b.tasks[index],b.tasks[index-1]];})}><ChevronUp/></button><button className="icon-button small" aria-label={`下移第 ${index+1} 項`} disabled={index===board.tasks.length-1} onClick={()=>editBoard(b=>{[b.tasks[index+1],b.tasks[index]]=[b.tasks[index],b.tasks[index+1]];})}><ChevronDown/></button></div></div>)}</div>
        <button className="add-row" disabled={board.tasks.length>=30} onClick={()=>editBoard(b=>{b.tasks.push({id:uid(),text:'',emphasis:''});})}><Plus/>新增一項提醒</button>
        {board.tasks.length>6&&<p className="field-help">內容較多時會分頁，每 12 秒自動翻頁，讓投影文字保持清楚。</p>}
        <label className="field-label note-field">最下方的小提醒<textarea value={board.note} maxLength={100} rows={2} onChange={e=>editBoard(b=>{b.note=e.target.value;})}/></label>
        <div className="board-management"><button className="text-button" disabled={state.boards.length>=30} onClick={()=>addBoard(true)}><Copy/>複製這個看板</button>{canDeleteBoard(board)?<button className="text-button danger" onClick={removeBoard}><Trash2/>刪除「{board.name}」看板</button>:<span className="field-help">期考、午間看板固定，不能刪除</span>}</div>
      </>:<>
        <div className="toggle-row"><div><h3>顯示時間行程</h3><p>依你設定的時間，目前進行的行程會自動亮起。</p></div><button role="switch" aria-checked={board.scheduleOn} aria-label="顯示時間行程" className={`switch ${board.scheduleOn?'on':''}`} onClick={()=>editBoard(b=>{b.scheduleOn=!b.scheduleOn;})}><span/></button></div>
        <p className="field-help">每個看板都可以設定自己的時間行程，請改成班上的實際作息。採臺灣時間；到結束時間就停止反白，空檔不會亮起。時間可以重疊（例如午餐時間內的社團加餐），重疊的行程會往右縮排，亮起最內層那一段。</p>
        <div className="schedule-edit-list">{board.schedule.map((row,index)=><div className="schedule-edit-row" key={row.id}><div className="schedule-edit-top"><input aria-label={`行程 ${index+1} 名稱`} value={row.text} maxLength={40} placeholder="行程名稱" onChange={e=>editBoard(b=>{b.schedule[index].text=e.target.value;})}/><button className="icon-button delete" aria-label={`刪除行程 ${index+1}`} onClick={()=>editBoard(b=>{b.schedule.splice(index,1);})}><X/></button></div><div className="schedule-times"><label>開始<input type="time" aria-label={`行程 ${index+1} 開始時間`} value={row.start} onChange={e=>editBoard(b=>{b.schedule[index].start=e.target.value;})}/></label><span>至</span><label>結束<input type="time" aria-label={`行程 ${index+1} 結束時間`} value={row.end} onChange={e=>editBoard(b=>{b.schedule[index].end=e.target.value;})}/></label></div></div>)}</div>
        {timingError&&<p className="validation-error" role="alert">{timingError}</p>}
        <button className="add-row" disabled={board.schedule.length>=8} onClick={()=>editBoard(b=>{const last=[...b.schedule].sort((a,b)=>a.end.localeCompare(b.end)).at(-1)?.end||'12:00';const minute=Number(last.slice(0,2))*60+Number(last.slice(3));if(minute>=1425){setMessage('今天剩餘時間不足，請先調整最後一個行程。');return;}const end=minute+15;b.schedule.push({id:uid(),start:last,end:`${String(Math.floor(end/60)).padStart(2,'0')}:${String(end%60).padStart(2,'0')}`,text:'新行程'});})}><Plus/>新增一段行程</button>
        <div className="countdown-settings">
          <div className="toggle-row"><div><h3>顯示倒數計時框</h3><p>投影畫面放一個倒數框。用下方「倒數計時」設定時間，按開始才會倒數；沒有行程時放在最右邊的窄框。</p></div><button role="switch" aria-checked={!!board.timerBox} aria-label="顯示倒數計時框" className={`switch ${board.timerBox?'on':''}`} onClick={()=>editBoard(b=>{b.timerBox=!b.timerBox;})}><span/></button></div>
          <div className="toggle-row"><div><h3>自動倒數到指定時間</h3><p>不用按開始：到了開始時間自動倒數，時間到亮燈，亮 10 分鐘後收起。要不要響鈴可以在下面選。</p></div><button role="switch" aria-checked={!!board.autoCountdown?.on} aria-label="自動倒數到指定時間" className={`switch ${board.autoCountdown?.on?'on':''}`} onClick={()=>editBoard(b=>{b.autoCountdown=b.autoCountdown?{...b.autoCountdown,on:!b.autoCountdown.on}:{on:true,target:'12:50',from:'',label:''};})}><span/></button></div>
          {board.autoCountdown?.on&&<div className="auto-countdown-fields">
            <label className="auto-sound-row"><input type="checkbox" checked={!!board.autoCountdown.sound} onChange={e=>editBoard(b=>{b.autoCountdown!.sound=e.target.checked;})}/>時間到響鈴（這台裝置的鬧鈴要開著）</label>
            <div className="two-fields"><label className="field-label">倒數到<input type="time" aria-label="自動倒數目標時間" value={board.autoCountdown.target} onChange={e=>{const v=e.target.value;if(v)editBoard(b=>{b.autoCountdown!.target=v;});}}/></label>
            <label className="field-label">開始顯示（可空白）<input type="time" aria-label="自動倒數開始時間" value={board.autoCountdown.from} onChange={e=>editBoard(b=>{b.autoCountdown!.from=e.target.value;})}/></label></div>
            <label className="field-label">倒數框下方文字<input value={board.autoCountdown.label} maxLength={20} placeholder="例如：完成任務" onChange={e=>editBoard(b=>{b.autoCountdown!.label=e.target.value;})}/></label>
            <p className="field-help">開始顯示留空白時，從第一段行程開始時倒數。{board.autoCountdown.from&&board.autoCountdown.from>=board.autoCountdown.target?<b className="validation-error">開始顯示要早於倒數到的時間。</b>:null}</p>
          </div>}
        </div>
        <div className="time-preview-box"><h3>試看自動反白</h3><p>輸入一個時間，下面會列出那時候亮起的行程。只影響老師這邊的預覽，投影仍依現在時間顯示。</p><div><input type="time" aria-label="試看反白時間" value={previewTime} onChange={e=>setPreviewTime(e.target.value)}/><button className="button" disabled={!previewTime} onClick={()=>setPreviewTime('')}>恢復即時</button></div>
          {/* 編輯面板會蓋住上方的看板預覽，所以在面板內直接列出試看結果 */}
          {previewTime&&/^\d{2}:\d{2}$/.test(previewTime)&&(()=>{const m=toMinutes(previewTime);const cur=activeSchedule(board.schedule,m);return <>
            <ul className="preview-rows" aria-label={`${previewTime} 的行程狀態`}>{scheduleLayout(board.schedule).map(({row,depth})=>{const on=row.id!==cur&&toMinutes(row.start)<=m&&m<toMinutes(row.end);const past=m>=toMinutes(row.end);return <li key={row.id} className={`depth-${depth} ${row.id===cur?'current':on?'ongoing':past?'past':''}`}><span>{row.start}–{row.end}</span><strong>{row.text||'未命名行程'}</strong>{row.id===cur?<b>現在</b>:on?<b>進行中</b>:past?<i>已結束</i>:null}</li>;})}</ul>
            <p className="preview-note">{cur?`${previewTime} 時亮起「${board.schedule.find(r=>r.id===cur)?.text||'未命名行程'}」。`:`${previewTime} 沒有行程亮起（空檔）。`}關閉編輯面板，上方的看板預覽也會顯示這個時間的樣子。</p>
          </>;})()}
        </div>
      </>}
    </div><footer className="drawer-footer"><span className={`sync-status ${error?'offline':''}`}>{statusIcon}{status}</span><button className="primary" onClick={()=>setEditor(false)}><Check/>完成編輯</button></footer></aside></>}
    {message&&<div className="toast" role="status">{message}</div>}
  </div>;
}

/**
 * 倒數時間到的鬧鈴（老師回饋原本太小聲）：高低兩音交替、連續四輪約 5 秒，經過壓縮器放大音量。
 * 期考、午間自動倒數不發聲。rounds 可指定輪數（開啟鬧鈴時試播一輪）。
 */
function playAlarm(ctx:AudioContext,rounds=4){
 const comp=ctx.createDynamicsCompressor();comp.threshold.value=-18;comp.ratio.value=6;comp.connect(ctx.destination);
 const master=ctx.createGain();master.gain.value=.9;master.connect(comp);
 const t0=ctx.currentTime+.05;
 for(let r=0;r<rounds;r++)for(let i=0;i<3;i++){
  const at=t0+r*1.25+i*.24;const osc=ctx.createOscillator(),g=ctx.createGain();
  osc.type='triangle';osc.frequency.value=i%2?1319:988;
  g.gain.setValueAtTime(0,at);g.gain.linearRampToValueAtTime(.8,at+.015);g.gain.setValueAtTime(.8,at+.15);g.gain.exponentialRampToValueAtTime(.001,at+.21);
  osc.connect(g);g.connect(master);osc.start(at);osc.stop(at+.22);
 }
}
/** 鬧鈴開關每台裝置各自記住，預設開啟 */
const ALARM_KEY='mumu.board.alarm';
function readAlarmPref(){try{return localStorage.getItem(ALARM_KEY)!=='off';}catch{return true;}}
function writeAlarmPref(on:boolean){try{localStorage.setItem(ALARM_KEY,on?'on':'off');}catch{/* 無痕模式記不住，只是下次回到預設 */}}
