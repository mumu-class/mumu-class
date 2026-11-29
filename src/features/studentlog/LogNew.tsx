import { useEffect, useMemo, useState } from "react";
import { useAuth } from "../../lib/auth";
import { useClassData } from "../../lib/classData";
import type { LogCategory } from "../../lib/types";
import { Dialog } from "../../shared/Dialog";
import { useToast } from "../../shared/Toast";
import { RuleError, useCreateLogs, useShortcutMutations, useUndoBatch } from "./api";
import { useLogData } from "./LogData";
import { categoryLabel, CONTENT_MAX, SHORTCUT_MAX } from "./logic/categories";
import { afterSave, draftIsEmpty, draftKey, loadDraft, saveDraft, type Draft } from "./logic/draft";
import { seatText } from "./logic/exportRows";
import { weekNo, weekText } from "./logic/weeks";
import { CategoryPicker, CharCount, ConfirmDialog } from "./parts";

/** 新增紀錄（PRD F01、F05）：一次選多人、一次記一項事件 */
export function LogNew() {
  const userId = useAuth().session?.user.id ?? "anon";
  const { cls, students } = useClassData();
  const { sem, today, weeks, shortcuts, latestBatch, logs } = useLogData();
  const toast = useToast();
  const create = useCreateLogs();
  const undo = useUndoBatch();
  const key = draftKey(userId, cls.id, sem.id);
  const activeIds = useMemo(() => new Set(students.map((s) => s.id)), [students]);
  const [draft, setDraft] = useState<Draft>(() => loadDraft(key, today, activeIds));
  const [storageOk, setStorageOk] = useState(true);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [ask, setAsk] = useState<null | "reuse" | "undo" | { shortcut: string } | "add-shortcut">(null);

  useEffect(() => { setStorageOk(saveDraft(key, draft)); }, [key, draft]);

  /** 改草稿的任何欄位都會換掉操作鍵：內容變了就是另一次新增 */
  const edit = (patch: Partial<Draft> | ((d: Draft) => Partial<Draft>)) => {
    setSaveError(null);
    setDraft((d) => ({ ...d, ...(typeof patch === "function" ? patch(d) : patch), opKey: null, touched: today }));
  };

  const valid = draft.ids.length > 0 && draft.content.trim() !== "" && draft.content.length <= CONTENT_MAX && !!draft.date && draft.date <= today;
  const hint = !draft.date || draft.date > today ? "日期不能是未來"
    : !draft.ids.length ? "請至少選擇一位學生"
    : !draft.content.trim() ? "請輸入事件說明（不可只有空白）"
    : draft.content.length > CONTENT_MAX ? `事件說明最多 ${CONTENT_MAX} 字` : null;
  const wk = weekNo(weeks, draft.date);

  function save() {
    if (!valid || create.isPending) return;
    const batchId = draft.opKey ?? crypto.randomUUID();
    setDraft((d) => ({ ...d, opKey: batchId }));
    setSaveError(null);
    create.mutate({
      batchId, classId: cls.id, semesterId: sem.id, date: draft.date, category: draft.category,
      content: draft.content, notified: draft.notified, studentIds: draft.ids,
    }, {
      onSuccess: (r) => {
        setDraft((d) => afterSave(d));
        toast(r.replayed ? `這批紀錄先前已儲存（${r.count} 筆），沒有重複新增` : `已新增 ${r.count} 筆紀錄`);
      },
      onError: (e) => setSaveError(e instanceof RuleError ? e.message
        : "儲存失敗，網路可能中斷。內容都還在，恢復連線後再按一次「儲存」，不會重複新增。"),
    });
  }

  // ── 重新選取上一批（F01-07）──
  const seatOf = (id: string) => students.find((x) => x.id === id)?.student_no ?? 0;
  const lastIds = (latestBatch?.input.student_ids ?? []).filter((id) => activeIds.has(id)).sort((a, b) => seatOf(a) - seatOf(b));
  const reuse = () => { edit({ ids: lastIds }); setAsk(null); };

  // ── 復原上一筆新增（F01-09、F08）──
  const batchRows = latestBatch ? logs.filter((r) => r.batch_id === latestBatch.id) : [];
  const undoRows = batchRows.filter((r) => !r.deleted_at);
  const canUndo = !!latestBatch && !latestBatch.undone_at && undoRows.length > 0;
  const nameOf = (id: string) => { const s = students.find((x) => x.id === id); return s ? `${seatText(s.student_no)} ${s.name_zh}` : "已轉出學生"; };
  function doUndo() {
    if (!latestBatch) return;
    undo.mutate({ batchId: latestBatch.id, versions: Object.fromEntries(batchRows.map((r) => [r.id, r.version])) }, {
      onSuccess: (n) => {
        const i = latestBatch.input;
        setDraft({ date: i.date, category: i.category, content: i.content, notified: i.notified, ids: i.student_ids.filter((id) => activeIds.has(id)), opKey: null, touched: today });
        setAsk(null);
        toast(`已撤銷 ${n as number} 筆，原內容帶回草稿`);
      },
      onError: (e) => { setAsk(null); toast(e instanceof RuleError ? e.message : "復原失敗，請檢查網路後再試一次"); },
    });
  }

  // ── 快捷事件（F05-02）──
  const chips = shortcuts.filter((s) => s.category === draft.category);
  const applyShortcut = (label: string) => {
    if (draft.content.trim() && draft.content !== label) setAsk({ shortcut: label });
    else edit({ content: label });
  };

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <section className="card min-w-0 p-4">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <label className="label" htmlFor="log-date">事件日期</label>
            <input id="log-date" type="date" className="input w-auto" max={today} value={draft.date} onChange={(e) => edit({ date: e.target.value })} />
          </div>
          <span className="text-sm font-bold text-muted">{weekText(wk)}</span>
        </div>
        {draft.date && !wk && <p className="mt-2 text-sm text-gold-ink">這天不在本學期（{sem.start_date}～{sem.end_date}）內，會列為「未歸屬週次」。</p>}
        {draft.date !== today && <button type="button" className="mt-1 text-sm text-sage underline" onClick={() => edit({ date: today })}>改回今天</button>}

        <div className="mt-4 flex items-center justify-between border-t border-line pt-3">
          <h2 className="font-black">選擇學生</h2>
          <span className="text-sm text-muted" aria-live="polite">已選 {draft.ids.length} 人</span>
        </div>
        <div className="my-3 grid grid-cols-5 gap-1.5">
          {students.map((s) => {
            const on = draft.ids.includes(s.id);
            return (
              <button key={s.id} type="button" aria-pressed={on} aria-label={`${seatText(s.student_no)} ${s.name_zh}`}
                onClick={() => edit((d) => ({ ids: d.ids.includes(s.id) ? d.ids.filter((x) => x !== s.id) : [...d.ids, s.id] }))}
                className={`flex min-h-13 flex-col items-center justify-center rounded-lg border px-0.5 py-1.5 leading-tight ${on ? "border-sage bg-sage text-white" : "border-line bg-sheet hover:border-sage"}`}>
                <b className="text-base tabular-nums">{on ? "✓" : ""}{seatText(s.student_no)}</b>
                <span className="mt-0.5 max-w-full truncate text-xs">{s.name_zh}</span>
              </button>
            );
          })}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button type="button" className="btn" disabled={!lastIds.length} onClick={() => (draft.ids.length ? setAsk("reuse") : reuse())}>重新選取上一批</button>
          <div className="flex gap-2">
            <button type="button" className="btn" onClick={() => edit({ ids: students.map((s) => s.id) })}>全選</button>
            <button type="button" className="btn" disabled={!draft.ids.length} onClick={() => edit({ ids: [] })}>清除</button>
          </div>
        </div>
      </section>

      <section className="card min-w-0 p-4">
        <h2 className="mb-2 font-black">事件內容</h2>
        <div className="label">事件分類</div>
        <CategoryPicker value={draft.category} onChange={(c: LogCategory) => edit({ category: c })} />
        <div className="mt-3 flex items-center justify-between">
          <span className="label mb-0">常用事件</span>
          <button type="button" className="text-sm font-bold text-sage" onClick={() => setAsk("add-shortcut")}>＋ 新增快捷</button>
        </div>
        <div className="my-2 flex flex-wrap gap-1.5">
          {chips.length ? chips.map((s) => (
            <button key={s.id} type="button" className={draft.content === s.label ? "chip-on" : "chip"} onClick={() => applyShortcut(s.label)}>{s.label}</button>
          )) : <span className="text-sm text-muted">{categoryLabel(draft.category)}尚無快捷事件</span>}
        </div>
        <label className="label mt-3" htmlFor="log-content">事件說明</label>
        <textarea id="log-content" className="input min-h-28" placeholder="點選快捷事件，或輸入觀察內容…"
          value={draft.content} onChange={(e) => edit({ content: e.target.value })} />
        <CharCount n={draft.content.length} />
        <label className="mt-2 flex items-center gap-2">
          <input type="checkbox" className="h-5 w-5 accent-sage" checked={draft.notified} onChange={(e) => edit({ notified: e.target.checked })} />
          已通知家長 <span className="text-sm text-muted">（只標記已完成，不會傳送訊息）</span>
        </label>

        <div className="mt-4 grid gap-2">
          <button type="button" className="btn-primary py-3 text-lg" disabled={!valid || create.isPending} onClick={save}>
            {create.isPending ? "儲存中…" : `儲存紀錄（${draft.ids.length} 位學生）`}
          </button>
          {hint && <p className="text-center text-sm text-muted">{hint}</p>}
          {saveError && <p role="alert" className="rounded-lg bg-rose p-2 text-sm text-rose-ink">{saveError}</p>}
          <button type="button" className="btn" disabled={!canUndo || undo.isPending} onClick={() => setAsk("undo")}>↶ 復原上一筆新增</button>
        </div>
        <p className="mt-3 text-xs text-muted">
          多人儲存會替每位學生各建立一筆紀錄，之後可逐人修改或標記通知。儲存後保留日期與分類。
          {storageOk ? "未儲存的草稿會留在這台裝置。" : "這台裝置無法保存草稿（可能是無痕模式），離開頁面前請先儲存。"}
        </p>
      </section>

      {ask === "reuse" && (
        <ConfirmDialog title="以上一批學生取代目前選擇？" onCancel={() => setAsk(null)} onConfirm={reuse} confirmLabel="取代">
          <p>目前已選 {draft.ids.length} 人，將改為上一批的 {lastIds.length} 人：</p>
          <p className="text-muted">{lastIds.map(nameOf).join("、")}</p>
        </ConfirmDialog>
      )}
      {ask === "undo" && latestBatch && (
        <ConfirmDialog title="復原上一筆新增？" confirmLabel={`撤銷 ${undoRows.length} 筆`} danger busy={undo.isPending} onCancel={() => setAsk(null)} onConfirm={doUndo}>
          <p>將把這批仍有效的 <b>{undoRows.length}</b> 筆紀錄移到回收桶，原輸入帶回草稿：</p>
          <p className="text-muted">{latestBatch.input.date}・{categoryLabel(latestBatch.input.category)}・「{latestBatch.input.content}」</p>
          <p className="text-muted">{undoRows.map((r) => nameOf(r.student_id)).join("、")}</p>
          {undoRows.some((r) => r.version > 1) && (
            <p className="rounded bg-gold-soft p-2 text-gold-ink">⚠ 其中 {undoRows.filter((r) => r.version > 1).length} 筆在儲存後已修改過（例如改了內容或通知），撤銷後這些修改也會一起移到回收桶。</p>
          )}
          {batchRows.length > undoRows.length && (
            <p className="rounded bg-gold-soft p-2 text-gold-ink">⚠ 這批有 {batchRows.length - undoRows.length} 筆已經刪除，不受影響。</p>
          )}
          {!draftIsEmpty(draft) && <p className="rounded bg-gold-soft p-2 text-gold-ink">⚠ 目前的草稿（已選 {draft.ids.length} 人{draft.content.trim() ? "、已輸入文字" : ""}）會被取代。</p>}
        </ConfirmDialog>
      )}
      {typeof ask === "object" && ask && (
        <ConfirmDialog title="以快捷事件取代目前文字？" confirmLabel="取代" onCancel={() => setAsk(null)} onConfirm={() => { edit({ content: ask.shortcut }); setAsk(null); }}>
          <p>目前文字：「{draft.content.length > 60 ? draft.content.slice(0, 60) + "…" : draft.content}」</p>
          <p>改為：「{ask.shortcut}」</p>
        </ConfirmDialog>
      )}
      {ask === "add-shortcut" && <AddShortcutDialog category={draft.category} onClose={() => setAsk(null)} />}
    </div>
  );
}

/** 不離開登記畫面就新增快捷（F05-01） */
export function AddShortcutDialog({ category, onClose, editId, initial = "" }: {
  category: LogCategory; onClose: () => void; editId?: string; initial?: string;
}) {
  const { cls } = useClassData();
  const { shortcuts } = useLogData();
  const m = useShortcutMutations(cls.id);
  const toast = useToast();
  const [label, setLabel] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const t = label.trim();
  const dup = shortcuts.some((s) => s.category === category && s.label === t && s.id !== editId);
  const busy = m.add.isPending || m.rename.isPending;
  const submit = () => {
    const done = { onSuccess: () => { toast("快捷事件已更新"); onClose(); }, onError: (e: unknown) => setError(e instanceof RuleError ? e.message : "儲存失敗，請再試一次") };
    if (editId) m.rename.mutate({ id: editId, label: t }, done);
    else m.add.mutate({ category, label: t, sort_order: Math.max(0, ...shortcuts.filter((s) => s.category === category).map((s) => s.sort_order)) + 1 }, done);
  };
  return (
    <Dialog title={`${editId ? "修改" : "新增"}快捷事件｜${categoryLabel(category)}`} onClose={onClose}>
      <label className="label" htmlFor="shortcut-label">快捷文字</label>
      <input id="shortcut-label" className="input" value={label} autoFocus onChange={(e) => { setLabel(e.target.value); setError(null); }}
        onKeyDown={(e) => { if (e.key === "Enter" && !e.nativeEvent.isComposing && t && !dup && t.length <= SHORTCUT_MAX && !busy) submit(); }} />
      <CharCount n={t.length} max={SHORTCUT_MAX} />
      {dup && <p className="text-sm text-rose-ink">這個分類已有相同的快捷文字</p>}
      {error && <p role="alert" className="text-sm text-rose-ink">{error}</p>}
      <p className="mt-1 text-xs text-muted">快捷只影響之後的登記，不會改動已儲存的紀錄。</p>
      <div className="mt-4 flex justify-end gap-2">
        <button type="button" className="btn" onClick={onClose}>取消</button>
        <button type="button" className="btn-primary" disabled={!t || dup || t.length > SHORTCUT_MAX || busy} onClick={submit}>儲存</button>
      </div>
    </Dialog>
  );
}
