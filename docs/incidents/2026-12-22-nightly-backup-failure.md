# 夜間備份失敗：新資料表漏設排序鍵

給之後在這個 repo 開發的人與 Claude。日常要遵守的規則在根目錄的 `CLAUDE.md`，這份說明規則的由來。

## 發生什麼事

- 台灣時間 2026-12-21 06:03 與 12-22 09:09 的「Nightly backup」都失敗，兩次都沒有產出備份檔。
- 錯誤訊息：`score_settings: column score_settings.id does not exist`
- 最後一份成功的備份是 12-20 20:57，比 PR #22 合併（21:00）早約 3 分鐘，跑的是舊程式。
- 設定頁的「下載備份（JSON）」有同樣的遺漏。

## 原因

PR #22 新增 `score_settings`，也有把它加進兩份備份清單，但只做了一半。

備份採分頁讀取，每張表都要依唯一鍵排序，沒有特別指定就用 `id`。`score_settings` 的主鍵是 `class_id`，沒有 `id` 欄位，所以查詢出錯。備份程式遇到任何一張表出錯就會停止，這是刻意的，避免留下不完整的備份；因此漏一張表的設定，整晚的備份都沒有。

## 為什麼合併前沒發現

- 型別檢查、單元測試、資料庫測試都不會執行備份，所以 CI 全部通過。
- 合併前手動跑過的備份用的是 `main` 上的舊程式，驗證不到這次的修改。
- 合併後沒有再手動跑一次。

## 修正

1. PR #25 在 `scripts/backup.mjs` 的 `KEYS` 加上 `score_settings: ["class_id"]`，夜間備份恢復正常。
2. PR #24 修正 `src/features/roster/SettingsPage.tsx`：補上 `score_settings` 的排序鍵，以及 #25 新增、但手動備份漏列的 `lottery_states`。
3. PR #24 新增 `src/lib/backupTables.test.ts`：讀取所有 migration，檢查每張表都在兩份備份清單裡，而且排序鍵等於主鍵。漏加表或漏設排序鍵，`npm test` 和 CI 就會失敗。

## 新增資料表時怎麼做

| 新表的主鍵 | `TABLES`、`BACKUP_TABLES` | `KEYS`、`BACKUP_KEYS` |
| --- | --- | --- |
| `id` | 加表名 | 不用加 |
| 其他單一欄位，例如 `class_id` | 加表名 | 加 `表名: ["class_id"]` |
| 複合主鍵，例如 `(day_id, student_id)` | 加表名 | 加 `表名: ["day_id", "student_id"]` |

測試擋不到「正式站還沒套用 migration」這種情況，所以合併後仍要手動跑一次備份。
