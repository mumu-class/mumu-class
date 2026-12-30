import type { Board, Notice } from "./logic/board";
import type { RetentionOptions } from "./retention";

const EMPTY: Notice = { tasks: [], morning: [], homework: [] };

/** 看板編輯：缺件公告要公告哪些項目（12/30 老師需求）。勾了才會在看板下方出現；全部取消就不顯示 */
export function NoticePicker({ board, options, edit }: { board: Board; options: RetentionOptions; edit: (fn: (b: Board) => void) => void }) {
  const n = board.notice ?? EMPTY;
  const count = n.tasks.length + n.morning.length + n.homework.length;
  const toggle = (group: keyof Notice, id: string) => edit((b) => {
    const cur = b.notice ?? { ...EMPTY };
    const set = new Set(cur[group]);
    if (set.has(id)) set.delete(id); else set.add(id);
    const next = { ...cur, [group]: [...set].slice(0, 60) };
    b.notice = next.tasks.length + next.morning.length + next.homework.length ? next : undefined;
  });
  const groups: [string, keyof Notice, string][] = [
    ["早上打卡台（今天）", "morning", "今天還沒有早上打卡台"],
    ["任務打卡", "tasks", "任務打卡目前沒有進行中的任務"],
    ["作業小管家", "homework", "作業小管家目前沒有進行中的作業"],
  ];
  return (
    <div className="retention-picker">
      <div className="section-heading"><h3>缺件公告</h3><span>{count ? `已勾選 ${count} 項` : "沒有勾＝不顯示"}</span></div>
      <p className="field-help">勾選要公告的項目，看板最下方會列出缺這幾項的座號（每一項分開列）。項目結束（封存、換天、移走）後會自動略過。</p>
      {count > 0 && <div className="retention-actions"><button type="button" className="text-button" onClick={() => edit((b) => { b.notice = undefined; })}>全部取消（不顯示）</button></div>}
      {groups.map(([title, key, empty]) => (
        <fieldset key={key} className="retention-group">
          <legend>{title}</legend>
          {options[key].length === 0 ? <p className="retention-empty">{empty}</p> : options[key].map((o) => (
            <label key={o.id} className="retention-option">
              <input type="checkbox" checked={n[key].includes(o.id)} onChange={() => toggle(key, o.id)} />
              <span>{o.label}</span>
              <small>{o.missing ? `${o.missing} 人未完成` : "全部完成"}</small>
            </label>
          ))}
        </fieldset>
      ))}
    </div>
  );
}
