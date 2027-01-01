// 班級看板的資料結構與純時間運算（移植自看板 V2 lib/board.ts，邏輯不變）。時間一律以臺灣時間（Asia/Taipei）判定。
export type Task = { id: string; text: string; emphasis: string };
export type ScheduleItem = { id: string; start: string; end: string; text: string };
export const CORE_MODES = ['morning','homeroom','break','prep','noon','cleaning','snack','exam'] as const;
export type BoardKind = typeof CORE_MODES[number] | 'custom';
export const MODE_NAMES: Record<BoardKind,string> = {morning:'早修',homeroom:'現主時',break:'課間',prep:'預備鐘',noon:'午間',cleaning:'打掃',snack:'點心',exam:'期考',custom:'自訂'};
export type ExamSubject = ScheduleItem & { expected: number; actual: number | null };
/** 期考：第一天沿用 date／subjects（舊資料不用轉換），第二天起放在 moreDays；看板依今天日期自動顯示當天考程 */
export type ExamDay = { id: string; date: string; subjects: ExamSubject[] };
export type ExamConfig = { date: string; subjects: ExamSubject[]; moreDays?: ExamDay[];
  /** 不是考試日時投影要顯示哪一天（第幾天的 id）；考試當天一律自動顯示當天 */ showDay?: string };
export const MAX_EXAM_DAYS = 5;
export type Board = { id: string; kind: BoardKind; name: string; title: string; subtitle: string; tasks: Task[]; note: string; scheduleOn: boolean; schedule: ScheduleItem[]; theme: 'blue' | 'sage' | 'rose'; exam?: ExamConfig;
  /** 顯示倒數計時框（老師手動設定、按開始）；沒有行程時放在最右邊的窄直框 */ timerBox?: boolean;
  /** 自動倒數：從 from（空白＝第一段行程開始）倒數到 target，時間到亮燈、無聲 */ autoCountdown?: AutoCountdown;
  /** 課間留班名單依據（沒設定＝任務打卡所有進行中的任務，原本的做法） */ retention?: Retention;
  /** 缺件公告（12/30 老師需求）：勾選的項目，列出缺這幾項的座號 */ notice?: Notice;
  /** 顯示缺件公告（1/2 老師需求：和倒數、今日行程一樣可以開關）；舊資料沒有＝課間看板、或有勾選項目的看板顯示 */ noticeOn?: boolean };
/** picked：只看勾選的項目，任一項沒完成就留班。tasks＝任務打卡、morning＝早上打卡台項目、homework＝作業小管家的作業 */
export type Retention = { mode: 'checkin' | 'picked'; tasks: string[]; morning: string[]; homework: string[] };
/** auto：自動列出任務打卡所有進行中的任務（原本課間留班名單的做法） */
export type Notice = { tasks: string[]; morning: string[]; homework: string[]; auto?: boolean };
/** sound：時間到要不要響鈴（老師回饋 2026-12-22：除了期考，其他倒數都可以自己開聲音；舊資料沒有＝不響） */
export type AutoCountdown = { on: boolean; target: string; from: string; label: string; sound?: boolean };
export type TimerState = { visible: boolean; duration: number; remaining: number; endAt: number | null; running: boolean; label: string; sound: boolean };
/** removed：老師刪掉的核心看板（1/2 起可以刪），之後不會被自動補回來 */
export type BoardState = { schemaVersion: 2; activeId: string; boards: Board[]; timer: TimerState; removed?: BoardKind[] };
/** 不能刪的看板：期考、午間（午休） */
export const LOCKED_KINDS: BoardKind[] = ['exam', 'noon'];
export const canDeleteBoard = (b: Board) => !LOCKED_KINDS.includes(b.kind);
/**
 * 看板實際用的缺件公告設定：課間看板舊的「留班名單」設定直接沿用（沒有另外存，老師改了才寫進 notice）。
 * 舊資料完全不動，只在畫面上換算。
 */
export function effectiveNotice(b: Board): Notice | undefined {
 if(b.notice)return b.notice;
 if(b.kind!=='break')return undefined;
 const r=b.retention;
 if(!r||r.mode==='checkin')return {auto:true,tasks:[],morning:[],homework:[]};
 return {auto:false,tasks:[...r.tasks],morning:[...r.morning],homework:[...r.homework]};
}
/** 這個看板要不要顯示缺件公告 */
export function noticeShown(b: Board): boolean {
 if(b.kind==='exam')return false;
 if(b.noticeOn!==undefined)return b.noticeOn;
 return b.kind==='break'||!!b.notice;
}
/** 倒數計時框平常（老師還沒設定或已收起）顯示的時間：4 分鐘 */
export const DEFAULT_TIMER_SECONDS = 240;
export const uid = () => globalThis.crypto.randomUUID();
const task = (id: string, text: string, emphasis = '') => ({ id, text, emphasis });
/** expected：應到人數預設值，傳入班級在籍人數；沒傳時沿用 V2 的 30 */
export function defaultExam(expected = 30): ExamConfig {
 return {date:'',subjects:[{id:'exam-1',start:'08:40',end:'09:20',text:'國語',expected,actual:null},{id:'exam-2',start:'09:40',end:'10:20',text:'數學',expected,actual:null},{id:'exam-3',start:'10:40',end:'11:20',text:'社會',expected,actual:null}]};
}
export function initialState(expected = 30): BoardState {
 return withFeatureDefaults({schemaVersion:2,activeId:'morning',boards:[
  {id:'morning',kind:'morning',name:'早修',title:'早修提醒',subtitle:'依照順序完成',theme:'blue',scheduleOn:false,schedule:[],tasks:[task('m1','收好今日書包','完成後打卡'),task('m2','交作業、聯絡簿','完成後打卡'),task('m3','拿出國乙本、iPad'),task('m4','訂正國課練','完成後打卡'),task('m5','訂正國卷、社卷','交給老師'),task('m6','閱讀共讀書')],note:'準備好了，就開始閱讀。'},
  HOMEROOM_DEFAULT(),
  {id:'break',kind:'break',name:'課間',title:'課間提醒',subtitle:'下一堂課前',theme:'blue',scheduleOn:false,schedule:[],tasks:[task('b1','準備下一堂課的用品'),task('b2','喝水、上廁所'),task('b3','留班同學先完成任務')],note:'完成任務後，再安心下課。'},
  {id:'prep',kind:'prep',name:'預備鐘',title:'預備鐘提醒',subtitle:'上課前準備',theme:'sage',scheduleOn:false,schedule:[],tasks:[task('p1','回到座位坐好'),task('p2','拿出下一堂課的課本與用品'),task('p3','安靜等待老師上課')],note:'鐘聲響起，準備好開始上課。'},
  {id:'noon',kind:'noon',name:'午間',title:'午間時光',subtitle:'個人任務',theme:'sage',scheduleOn:true,tasks:[task('n1','完成今天的個人任務'),task('n2','整理桌面與座位'),task('n3','準備下午的課本'),task('n4','完成後，安靜閱讀')],note:'留意亮起的行程。',schedule:[{id:'s1',start:'12:00',end:'12:30',text:'午餐時間'},{id:'s2',start:'12:30',end:'12:40',text:'整理與潔牙'},{id:'s3',start:'12:40',end:'13:00',text:'個人任務'},{id:'s4',start:'13:00',end:'13:30',text:'安靜午休'}]},
  {id:'cleaning',kind:'cleaning',name:'打掃',title:'打掃時間',subtitle:'一起整理教室',theme:'sage',scheduleOn:false,schedule:[],tasks:[task('c1','整理自己的座位'),task('c2','完成負責的打掃區域'),task('c3','清洗、歸位打掃用具'),task('c4','完成後請老師檢查')],note:'留意角落，也照顧公共空間。'},
  {id:'snack',kind:'snack',name:'點心',title:'點心時間',subtitle:'好好享用，整理乾淨',theme:'rose',scheduleOn:false,schedule:[],tasks:[task('k1','洗手，準備好餐具'),task('k2','坐在座位上享用點心'),task('k3','收好餐具與垃圾'),task('k4','擦拭桌面，補充水分')],note:'保持桌面與地面乾淨。'},
  {id:'exam',kind:'exam',name:'期考',title:'期考看板',subtitle:'',theme:'blue',scheduleOn:false,schedule:[],tasks:[],note:'專心作答，完成後仔細檢查。',exam:defaultExam(expected)}
 ],timer:{visible:false,duration:DEFAULT_TIMER_SECONDS,remaining:DEFAULT_TIMER_SECONDS,endAt:null,running:false,label:'專心完成眼前的任務',sound:false}});
}
// Upgrade in memory. Existing texts, custom boards, and the old dismissal board are preserved.
/** 新增欄位的預設值：早修、打掃、點心顯示倒數計時框；午間自動倒數到 12:50。只補沒有設定過的看板，老師關掉的不會被打開 */
const FEATURE_DEFAULTS:Partial<Record<BoardKind,Pick<Board,'timerBox'|'autoCountdown'>>>={
 morning:{timerBox:true},homeroom:{timerBox:true},prep:{timerBox:true},cleaning:{timerBox:true},snack:{timerBox:true},
 noon:{autoCountdown:{on:true,target:'12:50',from:'',label:'完成任務'}},
};
function withFeatureDefaults(s:BoardState):BoardState{
 // 新增的核心看板（例如預備鐘）：舊資料沒有就插在課間後面，內容用預設值；已經有的不會動
 // 現主時（2026-12-20 老師需求，比照早修）：舊資料沒有就插在早修後面，任務、提醒語、顏色複製目前的早修，之後各自編輯
 const removed=new Set(s.removed??[]);
 if(!removed.has('homeroom')&&!s.boards.some(b=>b.kind==='homeroom')){const m=s.boards.find(b=>b.kind==='morning');const at=s.boards.findIndex(b=>b.kind==='morning');s.boards.splice(at>=0?at+1:0,0,HOMEROOM_DEFAULT(m));}
 if(!removed.has('prep')&&!s.boards.some(b=>b.kind==='prep')){const d=PREP_DEFAULT();const at=s.boards.findIndex(b=>b.kind==='break');s.boards.splice(at>=0?at+1:s.boards.length,0,d);}
 for(const b of s.boards){const d=FEATURE_DEFAULTS[b.kind];if(!d)continue;
  if(b.timerBox===undefined&&d.timerBox!==undefined)b.timerBox=d.timerBox;
  if(b.autoCountdown===undefined&&d.autoCountdown)b.autoCountdown={...d.autoCountdown};}
 return s;
}
export function upgradeState(value: unknown): BoardState {
 const s=structuredClone(value) as BoardState;
 if(s.schemaVersion===2)return withFeatureDefaults(s);
 const defaults=initialState();
 const old=s.boards.map(b=>({...b,kind:(CORE_MODES.includes(b.id as typeof CORE_MODES[number])?b.id:'custom') as BoardKind}));
 const core=defaults.boards.map(d=>{const previous=old.find(b=>b.kind===d.kind);return previous?{...previous,name:d.name,exam:d.kind==='exam'?(previous.exam??defaultExam()):previous.exam}:d;});
 const ids=new Set(core.map(b=>b.id));const rest=old.filter(b=>!ids.has(b.id));
 return withFeatureDefaults({...s,schemaVersion:2,boards:[...core,...rest]});
}
export const minutes = (s: string) => Number(s.slice(0,2))*60+Number(s.slice(3));
export const isTime = (s: unknown): s is string => typeof s === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
export const taipeiDate = (now:number) => new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(now));
/** allowOverlap：看板的時間行程允許重疊（重疊的行程會縮排顯示）；期考考程不允許 */
export function scheduleError(rows: ScheduleItem[], allowOverlap = false): string | null {
 if(rows.some(r=>!isTime(r.start)||!isTime(r.end)||minutes(r.end)<=minutes(r.start)))return '每個行程的結束時間需晚於開始時間。';
 if(allowOverlap)return null;
 const sorted=[...rows].sort((a,b)=>minutes(a.start)-minutes(b.start));
 if(sorted.some((r,i)=>i>0&&minutes(r.start)<minutes(sorted[i-1].end)))return '行程時間有重疊，請調整後再儲存。';
 return null;
}
export function taipeiClock(now:number){
 const p=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Taipei',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).formatToParts(new Date(now));
 const get=(key:string)=>p.find(x=>x.type===key)?.value??'00';return {hour:get('hour'),minute:get('minute'),second:get('second'),minutes:Number(get('hour'))*60+Number(get('minute'))};
}
/** 目前亮起的行程：時間內的行程中最晚開始的那一個（重疊時是最內層）；沒有就回傳 null */
export const activeSchedule=(rows:ScheduleItem[],currentMinutes:number)=>{
 const on=rows.filter(r=>minutes(r.start)<=currentMinutes&&currentMinutes<minutes(r.end));
 on.sort((a,b)=>minutes(b.start)-minutes(a.start)||minutes(a.end)-minutes(b.end));
 return on[0]?.id??null;
};
/** 行程依開始時間排序（同時開始時較長的在前），開始時間落在前面行程尚未結束時縮排一層，最多兩層 */
export function scheduleLayout(rows:ScheduleItem[]):{row:ScheduleItem;depth:number}[]{
 const sorted=[...rows].sort((a,b)=>minutes(a.start)-minutes(b.start)||minutes(b.end)-minutes(a.end));
 const open:ScheduleItem[]=[];
 return sorted.map(row=>{
  while(open.length&&minutes(open[open.length-1].end)<=minutes(row.start))open.pop();
  const depth=Math.min(open.length,2);open.push(row);return {row,depth};
 });
}
/** 在某個時間仍在進行、但不是最內層亮起的行程（例如午餐時間內的社團加餐亮起時，午餐時間為進行中） */
export const ongoingSchedule=(rows:ScheduleItem[],currentMinutes:number)=>{
 const current=activeSchedule(rows,currentMinutes);
 return new Set(rows.filter(r=>r.id!==current&&minutes(r.start)<=currentMinutes&&currentMinutes<minutes(r.end)).map(r=>r.id));
};
export const remainingSeconds=(timer:TimerState,now:number)=>timer.running&&timer.endAt!==null?Math.max(0,Math.ceil((timer.endAt-now)/1000)):timer.remaining;
export const displayDuration=(seconds:number)=>`${String(Math.floor(seconds/60)).padStart(2,'0')}:${String(seconds%60).padStart(2,'0')}`;
export type ExamPhase='unconfigured'|'empty'|'upcoming'|'active'|'break'|'finished'|'other-date';
export function examSession(exam:ExamConfig,now:number){
 const subjects=[...exam.subjects].sort((a,b)=>a.start.localeCompare(b.start));
 const result=(phase:ExamPhase,subject:ExamSubject|null,remaining=0,progress=0)=>({phase,subject,remaining,progress,activeId:phase==='active'?subject?.id??null:null,warning:phase==='active'&&remaining>0&&remaining<=300?'five':phase==='active'&&remaining>0&&remaining<=600?'ten':'normal'} as const);
 if(!subjects.length)return result('empty',null);
 if(!exam.date)return result('unconfigured',subjects[0]);
 if(exam.date!==taipeiDate(now))return result('other-date',subjects[0]);
 const stamp=(t:string)=>Date.parse(`${exam.date}T${t}:00+08:00`);
 const active=subjects.find(s=>stamp(s.start)<=now&&now<stamp(s.end));
 if(active){const remaining=Math.max(0,Math.ceil((stamp(active.end)-now)/1000));const duration=(stamp(active.end)-stamp(active.start))/1000;return result('active',active,remaining,Math.min(1,Math.max(0,1-remaining/duration)));}
 const next=subjects.find(s=>stamp(s.start)>now);
 if(next)return result(subjects[0].id===next.id?'upcoming':'break',next);
 return result('finished',subjects.at(-1)!,0,1);
}
const bounded=(s:unknown,max:number)=>typeof s==='string'&&s.length<=max;
const validDate=(s:string)=>s===''||/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s+'T12:00:00+08:00'))&&taipeiDate(Date.parse(s+'T12:00:00+08:00'))===s;
const validRows=(rows:unknown,max:number,allowOverlap=false)=>Array.isArray(rows)&&rows.length<=max&&new Set(rows.map(r=>r?.id)).size===rows.length&&rows.every(r=>r&&bounded(r.id,64)&&bounded(r.text,40)&&isTime(r.start)&&isTime(r.end))&&!scheduleError(rows as ScheduleItem[],allowOverlap);
const validExamDay=(d:{date:string;subjects:ExamSubject[]})=>bounded(d.date,10)&&validDate(d.date)&&validRows(d.subjects,6)&&d.subjects.every(r=>Number.isInteger(r.expected)&&r.expected>=0&&r.expected<=99&&(r.actual===null||Number.isInteger(r.actual)&&r.actual>=0&&r.actual<=r.expected));
function validExam(e:ExamConfig){
 if(!validExamDay(e))return false;
 if(e.showDay!==undefined&&!bounded(e.showDay,64))return false;
 if(e.moreDays===undefined)return true;
 if(!Array.isArray(e.moreDays)||e.moreDays.length>MAX_EXAM_DAYS-1||!e.moreDays.every(d=>d&&bounded(d.id,64)&&validExamDay(d)))return false;
 const dates=examDays(e).map(d=>d.date).filter(Boolean);return new Set(dates).size===dates.length;
}
export function validState(value:unknown):value is BoardState {
 if(!value||typeof value!=='object')return false;const v=value as BoardState;
 if(v.schemaVersion!==2||!Array.isArray(v.boards)||!v.boards.length||v.boards.length>30||!v.boards.some(b=>b?.id===v.activeId))return false;
 if(new Set(v.boards.map(b=>b?.id)).size!==v.boards.length)return false;
 if(!v.boards.every(b=>b&&bounded(b.id,64)&&[...CORE_MODES,'custom'].includes(b.kind)&&bounded(b.name,12)&&bounded(b.title,40)&&bounded(b.subtitle,20)&&bounded(b.note,100)&&['blue','sage','rose'].includes(b.theme)&&typeof b.scheduleOn==='boolean'&&Array.isArray(b.tasks)&&b.tasks.length<=30&&b.tasks.every(t=>t&&bounded(t.id,64)&&bounded(t.text,100)&&bounded(t.emphasis,30))&&validRows(b.schedule,8,true)&&(!b.exam||validExam(b.exam))&&(b.kind!=='exam'||!!b.exam)))return false;
 const validAuto=(a:unknown)=>{if(a===undefined)return true;const x=a as AutoCountdown;return !!x&&typeof x.on==='boolean'&&isTime(x.target)&&(x.from===''||isTime(x.from)&&minutes(x.from)<minutes(x.target))&&bounded(x.label,20)&&(x.sound===undefined||typeof x.sound==='boolean');};
 const ids=(x:unknown)=>Array.isArray(x)&&x.length<=60&&x.every(i=>bounded(i,64));
 const validRetention=(r:unknown)=>{if(r===undefined)return true;const x=r as Retention;return !!x&&(x.mode==='checkin'||x.mode==='picked')&&ids(x.tasks)&&ids(x.morning)&&ids(x.homework);};
 const validNotice=(r:unknown)=>{if(r===undefined)return true;const x=r as Notice;return !!x&&typeof x==='object'&&ids(x.tasks)&&ids(x.morning)&&ids(x.homework)&&(x.auto===undefined||typeof x.auto==='boolean');};
 if(!v.boards.every(b=>(b.timerBox===undefined||typeof b.timerBox==='boolean')&&(b.noticeOn===undefined||typeof b.noticeOn==='boolean')&&validAuto(b.autoCountdown)&&validRetention(b.retention)&&validNotice(b.notice)))return false;
 if(v.removed!==undefined&&!(Array.isArray(v.removed)&&v.removed.length<=20&&v.removed.every(k=>CORE_MODES.includes(k as typeof CORE_MODES[number])&&!LOCKED_KINDS.includes(k))))return false;
 const t=v.timer;return !!t&&typeof t.visible==='boolean'&&typeof t.running==='boolean'&&typeof t.sound==='boolean'&&bounded(t.label,40)&&Number.isInteger(t.duration)&&t.duration>=1&&t.duration<=10800&&Number.isInteger(t.remaining)&&t.remaining>=0&&t.remaining<=10800&&(t.endAt===null||Number.isFinite(t.endAt))&&(!t.running||t.endAt!==null);
}

/** 依班級名單帶入應到人數：每科應到改成 n；已填的實到若超過 n（名單變少）就清空，請老師重新點名 */
export function fillExpected(exam: ExamConfig, n: number): void {
  const count = Math.max(0, Math.min(99, Math.floor(n)));
  for (const s of examDays(exam).flatMap((d) => d.subjects)) {
    s.expected = count;
    if (s.actual !== null && s.actual > count) s.actual = null;
  }
}

/**
 * 自動倒數的狀態（臺灣時間）：
 * - 開始時間前、時間到 10 分鐘後：idle（倒數框固定顯示完整時間，等開始時間自動倒數）
 * - 開始顯示～目標時間：running，remaining 為剩餘秒數
 * - 目標時間起 10 分鐘內：done（亮燈，無聲）
 * 開始顯示時間沒填時，用第一段行程的開始時間；沒有行程就從目標前 30 分鐘開始。
 */
export const AUTO_DONE_SECONDS=600;
export function autoCountdownStatus(a:AutoCountdown|undefined,schedule:ScheduleItem[],now:number):{phase:'hidden'|'idle'|'running'|'done';remaining:number;total:number;fromLabel:string}{
 if(!a?.on||!isTime(a.target))return {phase:'hidden',remaining:0,total:0,fromLabel:''};
 const c=taipeiClock(now);const sec=c.minutes*60+Number(c.second);const target=minutes(a.target)*60;
 const firstStart=[...schedule].filter(r=>isTime(r.start)).map(r=>minutes(r.start)*60).filter(x=>x<target).sort((x,y)=>x-y)[0];
 const from=a.from&&isTime(a.from)?minutes(a.from)*60:firstStart??target-1800;
 const total=Math.max(1,target-from);const fromLabel=`${String(Math.floor(from/3600)).padStart(2,'0')}:${String(Math.floor(from/60)%60).padStart(2,'0')}`;
 // 平時固定顯示（idle：顯示完整倒數時間），到開始時間才自動倒數
 if(sec<from||sec>=target+AUTO_DONE_SECONDS)return {phase:'idle',remaining:total,total,fromLabel};
 if(sec<target)return {phase:'running',remaining:target-sec,total,fromLabel};
 return {phase:'done',remaining:0,total,fromLabel};
}

/** 所有考試日（第一天＋moreDays），順序同編輯畫面 */
export function examDays(exam:ExamConfig):ExamDay[]{
 return [{id:'day-1',date:exam.date,subjects:exam.subjects},...(exam.moreDays??[])];
}
/**
 * 看板要顯示哪一天：指定 dayId（老師試看）就用那天；今天是考試日就一定顯示今天（避免忘記切換）；
 * 不是考試日時用老師選的那一天（exam.showDay），沒選就用接下來最近的考試日；都過了就顯示最後一天；日期都沒填就顯示第一天。
 */
export function examForNow(exam:ExamConfig,now:number,dayId?:string):{date:string;subjects:ExamSubject[]}{
 const days=examDays(exam);const pick=(d:ExamDay)=>({date:d.date,subjects:d.subjects});
 const chosen=dayId?days.find(d=>d.id===dayId):undefined;if(chosen)return pick(chosen);
 const today=taipeiDate(now);const dated=days.filter(d=>d.date).sort((a,b)=>a.date.localeCompare(b.date));
 const todays=dated.find(d=>d.date===today);if(todays)return pick(todays);
 // 不是考試日：老師在看板上選的那一天優先，沒選就顯示最近的考試日
 const shown=exam.showDay?days.find(d=>d.id===exam.showDay):undefined;if(shown)return pick(shown);
 return pick(dated.find(d=>d.date>today)??dated.at(-1)??days[0]);
}
/** 新增一天：複製前一天的考科與時間（人數保留應到、實到清空），日期預設為前一天的下一個上學日（週一～週五） */
export function addExamDay(exam:ExamConfig):void{
 const days=examDays(exam);if(days.length>=MAX_EXAM_DAYS)return;
 const last=days[days.length-1];let date='';
 if(last.date){const d=new Date(`${last.date}T12:00:00+08:00`);do{d.setUTCDate(d.getUTCDate()+1);}while([0,6].includes(d.getUTCDay()));date=taipeiDate(d.getTime());}
 (exam.moreDays??=[]).push({id:uid(),date,subjects:last.subjects.map(s=>({...s,id:uid(),actual:null}))});
}

/** 預備鐘看板的預設內容（給舊資料補上用；和 initialState 的一致） */
function PREP_DEFAULT():Board{return {id:'prep',kind:'prep',name:'預備鐘',title:'預備鐘提醒',subtitle:'上課前準備',theme:'sage',scheduleOn:false,schedule:[],tasks:[task('p1','回到座位坐好'),task('p2','拿出下一堂課的課本與用品'),task('p3','安靜等待老師上課')],note:'鐘聲響起，準備好開始上課。'};}

/** 現主時看板：比照早修。有早修就複製它的任務、提醒語與顏色（任務 id 另取，兩個看板互不影響） */
function HOMEROOM_DEFAULT(from?:Board):Board{
 const tasks=from&&from.tasks.length?from.tasks.map((t,i)=>({...t,id:`h${i+1}`})):[task('h1','收好今日書包','完成後打卡'),task('h2','交作業、聯絡簿','完成後打卡'),task('h3','拿出今天要用的課本')];
 return {id:'homeroom',kind:'homeroom',name:'現主時',title:'現主時提醒',subtitle:from?.subtitle||'依照順序完成',theme:from?.theme??'blue',scheduleOn:false,schedule:[],tasks,note:from?.note||'準備好了，就開始。'};
}
