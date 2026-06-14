# OptiBar

> **AI rebar & post-installed anchor estimating with on-site error-proofing.**
> AI 鋼筋／植筋精算與現場防呆系統。

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://github.com/m0989369498-svg/optibar-rebar-os/blob/main/LICENSE)
[![Build](https://img.shields.io/github/actions/workflow/status/m0989369498-svg/optibar-rebar-os/ci.yml?branch=main)](https://github.com/m0989369498-svg/optibar-rebar-os/actions)
[![React](https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=white)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Vite](https://img.shields.io/badge/Vite-5-646CFF?logo=vite&logoColor=white)](https://vitejs.dev/)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](https://github.com/m0989369498-svg/optibar-rebar-os/pulls)

**🔗 Live Demo: https://m0989369498-svg.github.io/optibar-rebar-os/**
&nbsp;&nbsp;_(Use the language switcher in the top-right corner to toggle 繁中 / 简中 / EN / 日本語.)_

OptiBar is a ConTech (construction technology) B2B tool built on a **"one dataset, two terminals"** architecture: the office side runs AI estimating and a rules engine, while the on-site side shows zero-learning-curve, color-coded error-proofing drawings. It tackles labor shortage, drawing misreads, and high material waste in rebar fabrication and chemical anchoring.

---

## ✨ Features

| Feature | What it really does |
| :--- | :--- |
| **Contract-rule-driven 1D cutting optimization** | `optimizer.ts` runs first-fit-decreasing (FFD) bin packing that nests cuts **across structural members**, plus over-length-bar auto-splitting (adds `nd` lap length / switches to mechanical couplers at/above a bar-size threshold / dodges no-splice zones), kerf accounting, and **mixed 12M/15M stock** selection. Drag a slider and the ROI and cutting diagram **recompute live** (off the main thread, in a Web Worker). |
| **Hallucination-resistant AI contract-PDF parsing** | Backend extracts text, then an LLM/keyword pass returns each field with **verbatim source evidence + a confidence score + dual-model cross-check**. Nothing is written automatically — a human-review modal shows the evidence and diff, and only checked-and-applied fields reach the config. |
| **Real, scannable QR + scan deep-links** | Generates genuine scannable QR codes encoding an `?item=` deep link; scanning opens the matching line item directly on the on-site screen. |
| **Four languages (繁中 / 简中 / EN / 日本語)** | zh-CN via a terminology table + OpenCC; EN/JA via a full translation dictionary with dynamic template rules, applied site-wide (including the browser title) through a non-invasive observer. |
| **BBS inline editing / anchor management / multi-project** | Add, edit, and delete line items and post-installed-anchor items; save and switch between projects. |
| **On-site progress feedback loop** | The site terminal reports "this hole / this batch done" → backend sync → per-floor completion rate on the Dashboard, with an offline queue in `localStorage`. |
| **Offline-first, double-clickable single file** | `npm run build` inlines all JS/CSS into a single `dist/index.html` — copy it anywhere and double-click to present, no Node and no server required. |

> The deterministic optimizer / QR / import-export pipelines contain **no LLM and carry no hallucination risk** — they are reproducible and auditable. The only place an AI guess can appear is a field a human will see and review before it is applied.

---

## 🚀 Quick Start

```bash
# 1. Clone
git clone https://github.com/m0989369498-svg/optibar-rebar-os.git
cd optibar-rebar-os

# 2. Install & run the frontend
npm install
npm run dev          # dev server → http://localhost:5173
npm run build        # single portable file → dist/index.html
npm test             # vitest — optimizer/calc unit tests (42 tests)
```

### Optional backend (real AI parsing + persistence)

```bash
cd server
npm install
npm start            # defaults to mock (no API key needed) → http://localhost:8787
```

To enable **real LLM** parsing, set one of these before `npm start`:

```bash
$env:DASHSCOPE_API_KEY="sk-..."   # Alibaba DashScope (Qwen, China-friendly)
# or
$env:OPENAI_API_KEY="sk-..."      # OpenAI
```

During development the frontend's `/api/*` calls are auto-proxied to `:8787` by Vite. Keys live in backend env vars only — never commit them.

---

## 🏗 Architecture

**Frontend** — a pure client-side app: **Vite + React + TypeScript + Tailwind CSS** (with `lucide-react`, SheetJS/`xlsx`, `qrcode`, `opencc-js`). Charts, section diagrams, and labels are hand-drawn SVG; QR codes are genuinely scannable. Three screens (office Dashboard, BBS · QR report, on-site mobile) share one live state in `src/store.tsx`, so a tweak in one place ripples everywhere.

**Backend** (`server/`, optional) — Node / Express using **unpdf** for PDF text extraction and an OpenAI-compatible LLM (DashScope Qwen / OpenAI). Returns source evidence, confidence, and dual-model agreement per field for human review.

**Single-file mode** — `vite-plugin-singlefile` produces one self-contained `dist/index.html` (no CDN dependencies, system font stack) that runs offline by double-click.

Key modules under `src/`:

- `lib/optimizer.ts` — 1D cutting-stock bin packing → real ROI and cutting diagrams
- `store.tsx` — shared cross-screen live state (BBS / contract / upload / persistence)
- `i18n.tsx` + `lib/translations.ts` — four-language switching and dictionaries
- `lib/qr.ts` — real scannable QR module + scan deep-link parsing

---

## ⚠️ Demo Note

The GitHub Pages demo is **frontend-only**. In that mode:

- **AI parsing** falls back to local estimation + mandatory human review (no real LLM).
- **Storage** uses `localStorage` instead of the backend.
- Everything else — cutting optimization, real QR, import/export, printing, four languages — is **fully functional**.

For real AI parsing, run the optional backend yourself.

> GitHub Pages (and Vercel / Netlify / Cloudflare Pages) can be slow or blocked in mainland China. For China-friendly hosting, deploy the single `dist/index.html` to **Tencent Cloud EdgeOne Pages** or a similar static host.

---

## 🧪 Tests

```bash
npm test         # vitest — 42 unit tests for the optimizer and calculations
npm run typecheck
```

The optimizer, derived-metric, and rule-conflict logic are covered by deterministic unit tests, so cutting plans and ROI numbers are reproducible.

---

## 🗺 Roadmap

- **Scanned-PDF OCR** — handle image-based contract PDFs (e.g. via Tesseract) on top of the current text extraction.
- **Per-bar mixed stock selection** — today each bar size picks a single stock length; allow each individual bar to choose 12M/15M to squeeze waste lower.
- **Multi-tenant accounts + database** — replace the current single-machine file persistence with Postgres + authentication for multi-user collaboration.

---

## 📄 License

[MIT](LICENSE) © 2026 OptiBar contributors

---

<details>
<summary><b>繁體中文 (Traditional Chinese)</b></summary>

<br>

# OptiBar 智鋼精算

> **AI 鋼筋／植筋精算與現場防呆系統。**
> 結合 AI 最佳化演算法與建築法規約束，從辦公室精算到工地防呆一條龍。

**🔗 線上展示：https://m0989369498-svg.github.io/optibar-rebar-os/**
&nbsp;&nbsp;_(右上角語言切換可選 繁中 / 简中 / EN / 日本語。)_

OptiBar 是營造科技 (ConTech) B2B 工具，採「**一數據、雙終端**」架構：辦公室端用 AI 精算與規則引擎，現場端用零學習成本的彩色防呆圖面，解決缺工、圖面誤判與材料高耗損的痛點。

---

## ✨ 功能特色

| 功能 | 實際運作方式 |
| :--- | :--- |
| **合約規則驅動的一維下料裝箱最佳化** | `optimizer.ts` 以 FFD（first-fit-decreasing）裝箱**跨構件套裁**，並支援超長料自動拆段（搭接加 `nd` 長度／達門檻號數改走機械續接器／禁接區避讓接點）、kerf 切口計算與 **12M/15M 混合母材**選擇。拉滑桿時 ROI 與裁切圖**即時重算**（Web Worker，不卡主執行緒）。 |
| **防幻覺 AI 合約 PDF 解析** | 後端抽取文字後，LLM／關鍵字流程為每個欄位附上**原文佐證＋信心分數＋雙模型交叉驗證**。**不自動寫入** —— 跳出人工複核視窗呈現佐證與 diff，只有勾選並套用的欄位才會進入 config。 |
| **真實可掃 QR + 掃描深連結** | 產生真實可掃描的 QR，編碼 `?item=` 深連結；掃描即在現場端直接聚焦對應料項。 |
| **四語系（繁中／简中／EN／日本語）** | zh-CN 走術語表＋OpenCC；EN/JA 走完整翻譯字典＋動態樣板規則，透過零侵入觀察器全站套用（含瀏覽器標題）。 |
| **BBS 行內編輯／植筋管理／多專案** | 新增、編輯、刪除料項與植筋項；專案另存與切換。 |
| **現場進度回報閉環** | 現場端回報「完成本孔／本批裁切」→ 後端同步 → Dashboard 顯示各樓層完工率，離線時於 `localStorage` 排隊。 |
| **離線優先、單檔可雙擊** | `npm run build` 將 JS/CSS 全部內嵌成單一 `dist/index.html` —— 複製到任何電腦雙擊即展示，免 Node、免架站。 |

> 確定性的 optimizer / QR / 匯入匯出流程**不含 LLM、無幻覺風險**，可重現、可稽核。AI 推估只可能出現在「人會看到並複核」的那一格，不會污染下游計算。

---

## 🚀 快速開始

```bash
# 1. Clone
git clone https://github.com/m0989369498-svg/optibar-rebar-os.git
cd optibar-rebar-os

# 2. 安裝並啟動前端
npm install
npm run dev          # 開發伺服器 → http://localhost:5173
npm run build        # 單檔可攜版 → dist/index.html
npm test             # vitest — optimizer/calc 單元測試（42 tests）
```

### 可選後端（真實 AI 解析 + 持久化）

```bash
cd server
npm install
npm start            # 預設 mock（免金鑰即可用）→ http://localhost:8787
```

啟用**真 LLM** 解析，於 `npm start` 前設定其一：

```bash
$env:DASHSCOPE_API_KEY="sk-..."   # 阿里雲 DashScope（通義千問，大陸友善）
# 或
$env:OPENAI_API_KEY="sk-..."      # OpenAI
```

開發時前端 `/api/*` 由 Vite proxy 自動轉到 `:8787`。金鑰只放後端環境變數，**絕不 commit**。

---

## 🏗 架構

**前端** —— 純前端 App：**Vite + React + TypeScript + Tailwind CSS**（搭配 `lucide-react`、SheetJS/`xlsx`、`qrcode`、`opencc-js`）。圖表、剖面圖、標籤皆為手刻 SVG，QR 為真實可掃碼。三畫面（辦公室 Dashboard、BBS · QR 報表、現場手機端）共用 `src/store.tsx` 的同一份即時狀態，調一處全站連動。

**後端**（`server/`，可選）—— Node / Express，使用 **unpdf** 抽取 PDF 文字，串接 OpenAI 相容 LLM（DashScope 通義千問 / OpenAI）。每欄回傳原文佐證、信心分數與雙模型一致性供前端複核。

**單檔模式** —— `vite-plugin-singlefile` 產出完全自含的單一 `dist/index.html`（無 CDN 依賴、系統字型堆疊），離線雙擊即可運行。

`src/` 重點模組：

- `lib/optimizer.ts` —— 一維下料裝箱 → 真實 ROI 與裁切圖
- `store.tsx` —— 跨畫面共用即時狀態（料單／合約／上傳／持久化）
- `i18n.tsx` + `lib/translations.ts` —— 四語系切換與字典
- `lib/qr.ts` —— 真實可掃 QR 模組 + 掃描深連結解析

---

## ⚠️ 展示說明

GitHub Pages 展示為**純前端**。在此模式下：

- **AI 解析**退回本地推估 + 強制人工複核（無真 LLM）。
- **儲存**改走 `localStorage`，不連後端。
- 其餘 —— 裁切最佳化、真實 QR、匯入匯出、列印、四語系 —— **全功能可用**。

要真 AI 解析，請自行啟動可選後端。

> GitHub Pages（及 Vercel / Netlify / Cloudflare Pages）在大陸常較慢或被牆。大陸友善托管建議把單檔 `dist/index.html` 部署到**騰訊雲 EdgeOne Pages** 等靜態主機。

---

## 🧪 測試

```bash
npm test         # vitest —— optimizer 與計算的 42 個單元測試
npm run typecheck
```

optimizer、衍生指標與規則衝突邏輯皆有確定性單元測試覆蓋，裁切計畫與 ROI 數字可重現。

---

## 🗺 後續規劃

- **掃描 PDF OCR** —— 在現有文字抽取之上，處理影像式合約 PDF（如以 Tesseract）。
- **混合母材逐支選** —— 目前每號數選單一母材長度；可進一步允許每支母材各自選 12M/15M 以再壓低廢料。
- **多租戶帳號 + 資料庫** —— 將目前單機檔案式持久化換成 Postgres + 認證，支援多人協作。

---

## 📄 授權

[MIT](LICENSE) © 2026 OptiBar contributors

</details>
