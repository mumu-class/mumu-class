# MuMu 班級工作台：開發規則

專案說明、測試指令與協作規則見 `README.md`，交接方式見 `SYNC.md`。

## 新增或修改資料表時

1. 把新表加進**兩份**備份清單：`scripts/backup.mjs` 的 `TABLES`、`src/features/roster/SettingsPage.tsx` 的 `BACKUP_TABLES`。
2. 主鍵不是 `id` 的表（例如 `class_id` 或複合主鍵），還要在同檔案的 `KEYS`、`BACKUP_KEYS` 寫明主鍵欄位。漏了會讓**整份**備份失敗，不是只少那張表。
3. 執行 `npm test`。`src/lib/backupTables.test.ts` 會比對 migration 與兩份清單；失敗時補齊清單，不要改測試或把表加進 `skip` 來避開。
4. 先在正式站套用 migration，再合併 PR。
5. 合併後到 Actions 手動執行一次「Nightly backup」，確認成功才算完成。合併前在 `main` 上跑的備份用的是舊程式，不能當作驗證。

由來：[2026-12-22 夜間備份失敗](docs/incidents/2026-12-22-nightly-backup-failure.md)
