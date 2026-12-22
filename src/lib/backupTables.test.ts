import { describe, expect, it } from "vitest";
import script from "../../scripts/backup.mjs?raw";
import settings from "../features/roster/SettingsPage.tsx?raw";

// 每晚備份與設定頁的手動備份都要列出所有資料表，並依主鍵排序；漏了排序鍵，整份備份會失敗（2026-12-21 發生過）。
const migrations = Object.values(
  import.meta.glob<string>("../../supabase/migrations/*.sql", { query: "?raw", import: "default", eager: true }),
).join("\n").replace(/--.*$/gm, "");

const CREATE = /create table (?:if not exists )?(?:public\.)?(\w+)\s*\(([\s\S]*?)\n\s*\);/gi;
const primaryKeys: Record<string, string[]> = {};
for (const [, table, body] of migrations.matchAll(CREATE)) {
  const composite = body.match(/^\s*primary key\s*\(([^)]*)\)/im)?.[1];
  const single = body.match(/^\s*(\w+)\s[^\n]*\bprimary key\b/im)?.[1];
  primaryKeys[table] = composite ? composite.split(",").map((k) => k.trim().replace(/"/g, "")) : single ? [single] : [];
}

const strings = (s: string) => [...s.matchAll(/"(\w+)"/g)].map((m) => m[1]);
function parse(source: string, tablesName: string, keysName: string) {
  const tables = strings(source.match(new RegExp(`const ${tablesName} = \\[([\\s\\S]*?)\\];`))![1]);
  const block = source.match(new RegExp(`const ${keysName}[^=]*= \\{([\\s\\S]*?)\\n\\};`))![1];
  const keys = Object.fromEntries([...block.matchAll(/(\w+): \[([^\]]*)\]/g)].map((m) => [m[1], strings(m[2])]));
  return { tables, keys };
}

describe("備份清單與 migration 一致", () => {
  it("讀得懂 migration 裡的每一張表", () => {
    expect(Object.keys(primaryKeys)).toHaveLength(migrations.match(/create table/gi)!.length);
    expect(Object.entries(primaryKeys).filter(([, k]) => !k.length)).toEqual([]);
  });

  it.each([
    { name: "scripts/backup.mjs", ...parse(script, "TABLES", "KEYS"), skip: [] as string[] },
    // 手動備份不含全站共用的假日表與稽核紀錄
    { name: "SettingsPage.tsx", ...parse(settings, "BACKUP_TABLES", "BACKUP_KEYS"), skip: ["holidays", "audit_log"] },
  ])("$name 列出所有表，且排序鍵等於主鍵", ({ tables, keys, skip }) => {
    const expected = Object.fromEntries(Object.entries(primaryKeys).filter(([t]) => !skip.includes(t)));
    expect(Object.fromEntries(tables.map((t) => [t, keys[t] ?? ["id"]]))).toEqual(expected);
  });
});
