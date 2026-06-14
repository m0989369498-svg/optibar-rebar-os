# Contributing to OptiBar

Thanks for your interest in OptiBar! Contributions of all kinds are welcome — bug reports, fixes, features, translations, and docs.

## Development environment

- **Node.js 20+** and **npm**
- A modern browser for the dev server

```bash
npm install
npm run dev          # dev server → http://localhost:5173
npm run build        # single portable file → dist/index.html
npm test             # vitest unit tests
npm run typecheck    # tsc --noEmit
```

The optional backend lives in `server/` and is only needed for real AI parsing / persistence — see the README.

## Code style

- **TypeScript strict** — keep types tight; `npm run typecheck` must pass.
- **UI copy is Traditional Chinese (繁中)** by default.
- When you add or change UI copy, **update the `en` and `ja` dictionaries in `src/lib/translations.ts`** so all four languages (繁中 / 简中 / EN / 日本語) stay in sync.
- Keep the optimizer / QR / import-export logic deterministic and covered by tests.

## Pull request flow

1. **Fork** the repo and create a feature branch (`git checkout -b my-feature`).
2. Make your change. Add or update tests where it makes sense.
3. Make sure everything is green: `npm test` **and** `npm run typecheck`.
4. Open a **PR** against `main` with a clear description of what and why.

## Reporting issues

Open a GitHub issue with:

- What you did, what you expected, and what actually happened
- Steps to reproduce (and a minimal sample if possible)
- Environment (OS, Node version, browser)

---

## 貢獻指南（繁體中文）

歡迎參與 OptiBar！各類貢獻都歡迎 —— 回報 bug、修正、新功能、翻譯與文件。

### 開發環境

- **Node.js 20+** 與 **npm**
- 一個現代瀏覽器

```bash
npm install
npm run dev          # 開發伺服器 → http://localhost:5173
npm run build        # 單檔可攜版 → dist/index.html
npm test             # vitest 單元測試
npm run typecheck    # tsc --noEmit
```

可選後端位於 `server/`，僅在需要真實 AI 解析／持久化時使用，詳見 README。

### 程式風格

- **TypeScript strict** —— 型別要嚴謹，`npm run typecheck` 必須通過。
- **UI 文案預設繁體中文（繁中）**。
- 新增或修改 UI 文案時，**記得更新 `src/lib/translations.ts` 的 `en` / `ja` 字典**，讓四語系（繁中／简中／EN／日本語）保持同步。
- optimizer / QR / 匯入匯出邏輯保持確定性並有測試覆蓋。

### PR 流程

1. **Fork** 專案並開功能分支（`git checkout -b my-feature`）。
2. 進行修改，適當補上或更新測試。
3. 確認全綠：`npm test` **與** `npm run typecheck`。
4. 對 `main` 開 **PR**，清楚說明改了什麼、為什麼。

### 回報 issue

開 GitHub issue 並附上：

- 你做了什麼、預期什麼、實際發生什麼
- 重現步驟（可附最小範例）
- 環境（OS、Node 版本、瀏覽器）
