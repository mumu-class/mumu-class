import { describe, expect, it } from "vitest";
import { oweList, shortLabel } from "./retentionLabels";

describe("留班名單要補的簡短名稱", () => {
  const names = ["國習", "國", "社簿", "數習", "國習本"];
  it("比對作業清單裡最長的項目名稱，比對不到用原本的", () => {
    expect(shortLabel("國習訂正", names)).toBe("國習");
    expect(shortLabel("訂正國習 L7", names)).toBe("國習");
    expect(shortLabel("國習本 p.3", names)).toBe("國習本");
    expect(shortLabel("寫週記", names)).toBe("寫週記");
  });
  it("只列還有人沒完成的，同名只寫一次，不帶人數", () => {
    expect(oweList([
      { label: "國習訂正", short: "國習", missing: 3 },
      { label: "訂正國習 L7", short: "國習", missing: 1 },
      { label: "剪貼", short: "剪貼", missing: 0 },
      { label: "社簿 p.20", short: "社簿", missing: 2 },
    ]).map((o) => o.label)).toEqual(["國習", "社簿"]);
  });
});
