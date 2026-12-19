import type { Board, Retention } from "./logic/board";
import type { RetentionOptions } from "./retention";

const EMPTY: Retention = { mode: "picked", tasks: [], morning: [], homework: [] };

/** 課間看板編輯：留班名單看哪些項目。「自己勾選」時列出任務打卡、早上打卡台、作業小管家所有進行中的項目 */
export function RetentionPicker({ board, options, edit }: { board: Board; options: RetentionOptions; edit: (fn: (b: Board) => void) => void }) {
  const r = board.retention;
  const picked = r?.mode === "picked";
  const toggle = (group: "tasks" | "morning" | "homework", id: string) => edit((b) => {
    const cur = b.retention?.mode === "picked" ? b.retention : { ...EMPTY };
    const set = new Set(cur[group]);
    if (set.has(id)) set.delete(id); else set.add(id);
    b.retention = { ...cur, [group]: [...set].slice(0, 60) };
  });
  const setAll = (on: boolean) => edit((b) => {
    b.retention = on ? { mode: "picked", tasks: options.tasks.map((o) => o.id), morning: options.morning.map((o) => o.id), homework: options.homework.map((o) => o.id) } : { ...EMPTY };
  });
  const groups: [string, "tasks" | "morning" | "homework", string][] = [
    ["任務打卡", "tasks", "任務打卡目前沒有進行中的任務"],
    ["早上打卡台（今天）", "morning", "今天還沒有早上打卡台"],
    ["作業小管家", "homework", "作業小管家目前沒有進行中的作業"],
  ];
  const count = picked ? r!.tasks.length + r!.morning.length + r!.homework.length : 0;
  return (
    <div className="retention-picker">
      <div className="section-heading"><h3>留班名單看哪些項目</h3>{picked && <span>已勾選 {count} 項</span>}</div>
      <div className="retention-mode" role="radiogroup" aria-label="留班名單依據">
        <button type="button" role="radio" aria-checked={!picked} className={!picked ? "selected" : ""} onClick={() => edit((b) => { b.retention = undefined; })}>任務打卡全部（原本）</button>
        <button type="button" role="radio" aria-checked={picked} className={picked ? "selected" : ""} onClick={() => edit((b) => { if (b.retention?.mode !== "picked") b.retention = { ...EMPTY }; })}>自己勾選</button>
      </div>
      {picked && <>
        <p className="field-help">勾選的項目任一項沒完成，就會列在留班名單。項目結束（封存、換天）後會自動略過。</p>
        <div className="retention-actions"><button type="button" className="text-button" onClick={() => setAll(true)}>全選</button><button type="button" className="text-button" onClick={() => setAll(false)}>全部取消</button></div>
        {groups.map(([title, key, empty]) => (
          <fieldset key={key} className="retention-group">
            <legend>{title}</legend>
            {options[key].length === 0 ? <p className="retention-empty">{empty}</p> : options[key].map((o) => (
              <label key={o.id} className="retention-option">
                <input type="checkbox" checked={r![key].includes(o.id)} onChange={() => toggle(key, o.id)} />
                <span>{o.label}</span>
                <small>{o.missing ? `${o.missing} 人未完成` : "全部完成"}</small>
              </label>
            ))}
          </fieldset>
        ))}
      </>}
    </div>
  );
}
