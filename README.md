# 案件記錄簿（Android）

網頁版案件記錄簿的 APK。資料存在手機本機；自動辨識訂單需要在「設定」貼上自己的 Anthropic API 金鑰。

- 推上 `main` 會由 GitHub Actions 自動打包，到 Releases 下載 `CaseLog.apk`（可直接覆蓋安裝舊版）。
- 頁面原始檔：`web/case-log.html`；手機本機儲存轉接層：`web/shim.js`；組裝：`tools/make_index.py`。
- 打包失敗時，錯誤會放在 `buildlog` release。
