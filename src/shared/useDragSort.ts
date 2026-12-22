import { useEffect, useRef, useState, type PointerEvent as RPointerEvent } from "react";

/**
 * 拖拉排序（老師回饋 2026-12-22：箭頭換順序不好用 → 改成拖拉；iPad 手指和滑鼠都能用）。
 * - 手指：按住約 0.3 秒、項目浮起來後再拖（短按照樣是點選，左右滑照樣是捲動）
 * - 滑鼠：按住移動一點點就開始拖
 * - immediate：整塊都是拖拉用（例如「調整位置」模式），手指一動就開始拖
 * 拖的時候其他項目會即時讓位；放開才存（onCommit 收到新順序），沒有變就不存。
 */
export function useDragSort(ids: string[], onCommit: (ids: string[]) => void, group: string, immediate = false) {
  const [live, setLive] = useState<string[] | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  const st = useRef<{ id: string; x: number; y: number; timer?: number; active: boolean; moved: boolean; order: string[] } | null>(null);
  const suppressClick = useRef(false);
  const imm = useRef(immediate);
  imm.current = immediate;
  const commit = useRef(onCommit);
  commit.current = onCommit;

  // 拖的時候擋住頁面捲動（iOS 要用非 passive 的 touchmove）
  useEffect(() => {
    const block = (e: TouchEvent) => { if (st.current?.active) e.preventDefault(); };
    document.addEventListener("touchmove", block, { passive: false });
    return () => document.removeEventListener("touchmove", block);
  }, []);

  const begin = () => {
    const s = st.current;
    if (!s || s.active) return;
    s.active = true;
    setDragging(s.id);
    setLive(s.order);
    navigator.vibrate?.(10);
  };

  useEffect(() => {
    const move = (e: PointerEvent) => {
      const s = st.current;
      if (!s) return;
      const dist = Math.hypot(e.clientX - s.x, e.clientY - s.y);
      if (!s.active) {
        if ((e.pointerType === "mouse" || imm.current) && dist > 6) begin();
        else if (e.pointerType !== "mouse" && dist > 10) { window.clearTimeout(s.timer); st.current = null; } // 手指先動了＝在捲動
        return;
      }
      const el = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>(`[data-sort-group="${group}"]`);
      const over = el?.dataset.sortId;
      if (!over || over === s.id) return;
      const next = s.order.filter((x) => x !== s.id);
      const at = next.indexOf(over);
      const from = s.order.indexOf(s.id), to = s.order.indexOf(over);
      next.splice(to > from ? at + 1 : at, 0, s.id);
      s.order = next; s.moved = true;
      setLive(next);
    };
    const up = () => {
      const s = st.current;
      if (!s) return;
      window.clearTimeout(s.timer);
      st.current = null;
      if (s.active) {
        suppressClick.current = true;
        window.setTimeout(() => { suppressClick.current = false; }, 50);
        setDragging(null); setLive(null);
        if (s.moved) commit.current(s.order);
      }
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    return () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); window.removeEventListener("pointercancel", up); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [group]);

  const bind = (id: string) => ({
    "data-sort-group": group,
    "data-sort-id": id,
    onPointerDown: (e: RPointerEvent) => {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      st.current = { id, x: e.clientX, y: e.clientY, active: false, moved: false, order: ids };
      if (e.pointerType !== "mouse" && !immediate) st.current.timer = window.setTimeout(begin, 300);
    },
    onClickCapture: (e: { preventDefault: () => void; stopPropagation: () => void }) => {
      if (suppressClick.current) { e.preventDefault(); e.stopPropagation(); }
    },
    onContextMenu: (e: { preventDefault: () => void }) => { if (st.current) e.preventDefault(); },
    style: { touchAction: dragging || immediate ? ("none" as const) : undefined, WebkitTouchCallout: "none" as const, userSelect: "none" as const },
  });

  return { order: live ?? ids, dragging, bind };
}
