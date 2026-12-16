## 對應的 Issue

Closes #

## 變更內容

<!-- 做了什麼，為什麼這樣做 -->

## 驗收方式

<!-- 對照 Issue 的驗收條件，說明怎麼驗證（哪些測試、手動步驟） -->

## 檢查清單

- [ ] 只修改了自己負責的目錄（見 CLAUDE.md）
- [ ] 新的 API 都有宣告存取規則；分校層級的查詢都用 `@CurrentBranch()` 過濾
- [ ] 金額用整數與 `@erp/shared` 的工具計算
- [ ] 帳務紀錄沒有修改或刪除，修正用調整單／沖正
- [ ] 改了 API 已重新產生 `openapi.json` 與前端型別
- [ ] 本機通過 `pnpm lint && pnpm format:check && pnpm typecheck && pnpm test`
