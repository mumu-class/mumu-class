import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useClassData } from "../../lib/classData";
import { must, supabase } from "../../lib/supabase";
import { useToast } from "../../shared/Toast";

type ArchivedClass = { id: string; name: string; school_year: number; archived_at: string };

/** 已封存的班級（資料都還在，只是不顯示） */
function useArchivedClasses() {
  return useQuery({
    queryKey: ["class", "archived"],
    queryFn: () => must(supabase.from("classes").select("id,name,school_year,archived_at").not("archived_at", "is", null)
      .order("archived_at", { ascending: false }).returns<ArchivedClass[]>()),
  });
}

const day = (iso: string) => new Date(iso).toLocaleDateString("zh-TW", { timeZone: "Asia/Taipei" });

/**
 * 已封存班級清單與「恢復使用」。
 * currentId 有值時（設定頁）：先恢復選的班級，再封存目前的班級；沒有值時（建立新班級畫面）只恢復。
 * 任何一步都不刪資料：封存只是在 classes.archived_at 記下時間。
 */
export function ArchivedClassList({ currentId, className = "" }: { currentId?: string; className?: string }) {
  const qc = useQueryClient();
  const toast = useToast();
  const archived = useArchivedClasses();
  const restore = useMutation({
    mutationFn: async (c: ArchivedClass) => {
      await must(supabase.from("classes").update({ archived_at: null }).eq("id", c.id));
      if (currentId) await must(supabase.from("classes").update({ archived_at: new Date().toISOString() }).eq("id", currentId));
    },
    onSuccess: async (_d, c) => { toast(`已恢復使用 ${c.name}`); await qc.invalidateQueries(); },
    onError: () => toast("恢復失敗，請再試一次；資料都沒有變動"),
  });
  if (!archived.data?.length) return null;
  return (
    <div className={`space-y-2 ${className}`}>
      <h3 className="font-bold">已封存的班級</h3>
      <p className="text-sm text-muted">封存的班級資料都完整保留。{currentId ? "恢復使用時，目前的班級會改為封存（一樣不會刪除）。" : ""}</p>
      <ul className="space-y-2">
        {archived.data.map((c) => (
          <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-white px-3 py-2">
            <span><b>{c.name}</b><span className="ml-2 text-sm text-muted">{c.school_year} 學年度・{day(c.archived_at)} 封存</span></span>
            <button className="btn" disabled={restore.isPending} onClick={() => {
              const msg = currentId ? `恢復使用「${c.name}」？目前的班級會改為封存（資料保留）。` : `恢復使用「${c.name}」？`;
              if (window.confirm(msg)) restore.mutate(c);
            }}>恢復使用</button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** 設定頁的「班級」：修改班別名稱與學年度、封存全班以建立新班級、恢復已封存的班級 */
export function ClassSection() {
  const { cls, students } = useClassData();
  const qc = useQueryClient();
  const toast = useToast();
  const [name, setName] = useState(cls.name);
  const [year, setYear] = useState(cls.school_year);
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");

  const rename = useMutation({
    mutationFn: () => must(supabase.from("classes").update({ name: name.trim(), school_year: year }).eq("id", cls.id)),
    onSuccess: async () => { toast("班別已更新"); await qc.invalidateQueries({ queryKey: ["class"] }); },
    onError: () => toast("儲存失敗，請再試一次"),
  });
  const archive = useMutation({
    mutationFn: () => must(supabase.from("classes").update({ archived_at: new Date().toISOString() }).eq("id", cls.id)),
    onSuccess: async () => { await qc.invalidateQueries(); },
    onError: () => toast("封存失敗，請再試一次；資料都沒有變動"),
  });
  const changed = name.trim() !== cls.name || year !== cls.school_year;

  return (
    <section className="card space-y-4 p-4">
      <h2 className="text-lg font-black">班級</h2>
      <div className="flex flex-wrap items-end gap-3">
        <div><label className="label" htmlFor="cls-rename">班別名稱</label>
          <input id="cls-rename" className="input w-48" maxLength={20} value={name} onChange={(e) => setName(e.target.value)} placeholder="例：311 達文西" /></div>
        <div><label className="label" htmlFor="cls-year-edit">學年度</label>
          <input id="cls-year-edit" type="number" className="input w-28" value={year} onChange={(e) => setYear(Number(e.target.value) || cls.school_year)} /></div>
        <button className="btn-primary" disabled={!changed || !name.trim() || rename.isPending} onClick={() => rename.mutate()}>儲存</button>
      </div>
      <p className="text-sm text-muted">班別名稱會顯示在名單、班級看板與投影畫面上。</p>

      <div className="rounded-xl border border-line bg-paper p-3">
        {!open ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-bold">換新班級（封存全班資料）</h3>
              <p className="text-sm text-muted">新學年要帶新班級時使用。學期進行中請不要按。</p>
            </div>
            <button className="btn" onClick={() => setOpen(true)}>封存全班，建立新班級…</button>
          </div>
        ) : (
          <div className="space-y-3">
            <h3 className="font-bold">封存「{cls.name}」並建立新班級</h3>
            <ul className="list-disc space-y-1 pl-5 text-sm">
              <li><b>不會刪除任何資料</b>：{students.length} 位學生、作業、打卡、座位、MUMU 幣、觀察紀錄、課程規劃、班級看板都完整保留。</li>
              <li>封存後工作台會改成「建立新班級」畫面，貼上新名單即可開始。</li>
              <li>作業項目（簿本清單）與規劃表欄位會沿用，新班級的課程規劃、看板、打卡從空白開始。</li>
              <li>需要時可以在這裡或建立新班級畫面「恢復使用」舊班級。</li>
              <li>建議先在下方「備份與帳號」下載一份備份。</li>
            </ul>
            <div><label className="label" htmlFor="archive-confirm">請輸入班別名稱「{cls.name}」確認</label>
              <input id="archive-confirm" className="input w-48" value={typed} onChange={(e) => setTyped(e.target.value)} /></div>
            <div className="flex gap-2">
              <button className="btn-primary" disabled={typed.trim() !== cls.name || archive.isPending} onClick={() => archive.mutate()}>確認封存</button>
              <button className="btn" onClick={() => { setOpen(false); setTyped(""); }}>取消</button>
            </div>
          </div>
        )}
      </div>
      <ArchivedClassList currentId={cls.id} />
    </section>
  );
}
