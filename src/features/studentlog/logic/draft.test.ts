import { describe, expect, it } from "vitest";
import { afterSave, clearAllDrafts, draftIsEmpty, freshDraft, restoreDraft } from "./draft";

const active = new Set(["a", "b"]);

describe("restoreDraft", () => {
  it("恢復日期、學生、分類、內容、通知與操作鍵", () => {
    const d = { date: "2026-11-24", ids: ["a"], category: "life", content: "x", notified: true, opKey: "k", touched: "2026-11-24" };
    expect(restoreDraft(d, "2026-11-25", active)).toEqual(d);
  });
  it("只保留仍在籍的學生", () => {
    expect(restoreDraft({ ...freshDraft("2026-11-25"), ids: ["a", "gone"] }, "2026-11-25", active).ids).toEqual(["a"]);
  });
  it("未來日期改回今天；空白草稿隔天打開日期回到今天", () => {
    expect(restoreDraft({ ...freshDraft("2026-11-25"), date: "2026-12-01" }, "2026-11-25", active).date).toBe("2026-11-25");
    expect(restoreDraft({ ...freshDraft("2026-11-20"), category: "peer" }, "2026-11-25", active))
      .toMatchObject({ date: "2026-11-25", category: "peer" });
  });
  it("格式不對就重來", () => {
    expect(restoreDraft(null, "2026-11-25", active)).toEqual(freshDraft("2026-11-25"));
    expect(restoreDraft({ date: 1 }, "2026-11-25", active)).toEqual(freshDraft("2026-11-25"));
    expect(restoreDraft({ ...freshDraft("2026-11-25"), category: "bad" }, "2026-11-25", active)).toEqual(freshDraft("2026-11-25"));
  });
});

describe("afterSave", () => {
  it("保留日期與分類，清空學生、內容、通知與操作鍵", () => {
    const d = { ...freshDraft("2026-11-24", "state"), ids: ["a"], content: "x", notified: true, opKey: "k" };
    expect(afterSave(d)).toEqual({ ...d, ids: [], content: "", notified: false, opKey: null });
    expect(draftIsEmpty(afterSave(d))).toBe(true);
  });
});

describe("clearAllDrafts", () => {
  it("只清觀察紀錄的鍵", () => {
    const m = new Map<string, string>([["mumu.slog.draft.u.c.s", "{}"], ["mumu.sidebar", "open"]]);
    const storage = {
      get length() { return m.size; }, key: (i: number) => [...m.keys()][i] ?? null,
      removeItem: (k: string) => { m.delete(k); }, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); }, clear: () => m.clear(),
    } as Storage;
    clearAllDrafts(storage);
    expect([...m.keys()]).toEqual(["mumu.sidebar"]);
  });
});
