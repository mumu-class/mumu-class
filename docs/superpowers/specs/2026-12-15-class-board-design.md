# 班級看板（併入 MuMu 班級工作台）— 2026-12-15

## 來源
- 老師與 ChatGPT 於 2026-12-11～12-15 做出的獨立版「班級看板 V2」（原放在 chatgpt.site，用 ChatGPT 帳號登入）。
- 交接包含 V2 原始碼、PRD、UAT（36 案）、互動 Mockup；本次把核心看板（PRD 階段 A）、系統整合（B）、打卡牆串接（C）一起併入。

## 範圍
- 新頁面 `/board`（老師工作區）與 `/board/screen`（投影頁，不顯示編輯工具）。兩頁在工作台選單之外以全頁顯示，教室模式下不可進入（沿用 ClassroomGuard）。
- 六個情境：早修、課間、午間、打掃、點心、期考；可另外新增、複製自訂看板（最多 30 個）。
- 每個看板都能開啟「時間行程」並自行設定起訖時間，目前時段自動亮起（老師要求：作息時間全部可自行設定，不寫死）。
- 期考：左側科目／時間／應到／實到，右上考程亮燈，右下沙漏倒數；剩 10 分鐘慢閃、5 分鐘快閃，全程無聲。
- 課間留班名單：讀任務打卡「一般任務」進行中、仍有 pending 的學生座號（與缺交總覽同規則，免交、轉出、午間打卡不列入）。只讀，不改動打卡資料。

## 資料
- 新表 `board_states`（每班一列，`state` jsonb 存整份看板，`version` 做條件更新），只開放 select；寫入走 `board_save(class_id, state, version)`，第一次 version 傳 0，衝突回傳 -1。
- 有 audit trigger，修改前內容留在 `audit_log`。
- 不修改、不刪除任何既有資料表。
- 前端邏輯：`src/features/board/logic/board.ts` 與 V2 相同（含驗證與舊格式升級），測試移植自 V2。
- 樣式：V2 的 globals.css 經腳本把所有選擇器限定在 `.mumu-board` 內，keyframes 加 `mb-` 前綴，不影響其他頁面。

## 與 V2 的差異
- 登入、班級改用工作台既有的 Supabase 登入與 `classes`；投影頁顯示班級名稱（原本寫死 311 Da Vinci）。
- 「午間行程」改為各看板通用的「時間行程」，標題顯示「{看板名稱}行程」。
- 時鐘用裝置時間（V2 有伺服器時間校正，這裡未做）。

## 部署
1. 先在正式 Supabase 套用 `supabase/migrations/20261215120000_class_board.sql`（只新增，舊前端不受影響）。
2. 再合併 PR，Netlify 自動部署。
注意：目前 Netlify 的 Deploy Preview 與正式站使用同一個 Supabase 專案，在預覽網址上的操作會寫入正式資料。
