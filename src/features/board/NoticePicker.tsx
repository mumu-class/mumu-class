import { effectiveNotice, noticeShown, type Board, type Notice } from "./logic/board";
import type { RetentionOptions } from "./retention";

const EMPTY: Notice = { tasks: [], morning: [], homework: [] };
type ListKey = "tasks" | "morning" | "homework";

/**
 * 看板編輯：缺件公告（12/30 老師需求；1/2 起課間的留班名單也併進來，統一叫缺件公告）。
 * 上面的開關決定看板顯不顯示；勾選要公告的項目，或勾「自動列出任務打卡所有進行中的任務」。
 */
export function NoticePicker({ board, options, edit }: { board: Board; options: RetentionOptions; edit: (fn: (b: Board) => void) => void }) {
  const n = effectiveNotice(board) ?? EMPTY;
  const on = noticeShown(board);
  const count = n.tasks.length + n.morning.length + n.homework.length;
  const write = (fn: (x: Notice) => void) => edit((b) => {
    const cur = structuredClone(effectiveNotice(b) ?? EMPTY);
    fn(cur);
    b.notice = cur;
    if (b.noticeOn === undefined) b.noticeOn = noticeShown(b);
  });
  const toggle = (group: ListKey, id: string) => write((cur) => {
    const set = new Set(cur[group]);
    if (set.has(id)) set.delete(id); else set.add(id);
    cur[group] = [...set].slice(0, 60);
  });
  const groups: [string, ListKey, string][] = [
    ["早上打卡台（今天）", "morning", "今天還沒有早上打卡台"],
    ["任務打卡", "tasks", "任務打卡目前沒有進行中的任務"],
    ["作業小管家", "homework", "作業小管家目前沒有進行中的作業"],
  ];
  return (
    <div className="retention-picker">
      <div className="toggle-row"><div><h3>缺件公告</h3><p>{board.kind === "noon" ? "放在看板最下面一條。" : "放在看板右邊，和今日行程、倒數計時一起自動排版。"}每一項列出缺交的座號。</p></div>
        <button role="switch" aria-checked={on} aria-label="顯示缺件公告" className={`switch ${on ? "on" : ""}`} onClick={() => edit((b) => { b.noticeOn = !noticeShown(b); })}><span /></button></div>
      {on && (
        <>
          <div className="section-heading"><h3>要公告的項目</h3><span>{n.auto ? "自動＋" : ""}{count ? `已勾選 ${count} 項` : n.auto ? "" : "還沒勾選"}</span></div>
          <label className="retention-option">
            <input type="checkbox" checked={!!n.auto} onChange={() => write((cur) => { cur.auto = !cur.auto; })} />
            <span>自動列出任務打卡所有進行中的任務</span><small>新任務會自動加入</small>
          </label>
          {count > 0 && <div className="retention-actions"><button type="button" className="text-button" onClick={() => write((cur) => { cur.tasks = []; cur.morning = []; cur.homework = []; })}>取消全部勾選</button></div>}
          {groups.map(([title, key, empty]) => (
            <fieldset key={key} className="retention-group">
              <legend>{title}</legend>
              {options[key].length === 0 ? <p className="retention-empty">{empty}</p> : options[key].map((o) => (
                <label key={o.id} className="retention-option">
                  <input type="checkbox" checked={n[key].includes(o.id) || (key === "tasks" && !!n.auto)} disabled={key === "tasks" && !!n.auto} onChange={() => toggle(key, o.id)} />
                  <span>{o.label}</span>
                  <small>{o.missing ? `${o.missing} 人未完成` : "全部完成"}</small>
                </label>
              ))}
            </fieldset>
          ))}
          <p className="field-help">看板上的名稱會和這裡勾選時看到的文字一樣。項目結束（封存、換天）後會自動略過。</p>
        </>
      )}
    </div>
  );
}
