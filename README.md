# OptiBar

> **AI rebar & post-installed anchor estimating with on-site error-proofing.**
> AI 鋼筋／植筋精算與現場防呆系統。

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://github.com/m0989369498-svg/optibar-rebar-os/blob/main/LICENSE)
[![Build](https://img.shields.io/github/actions/workflow/status/m0989369498-svg/optibar-rebar-os/ci.yml?branch=main)](https://github.com/m0989369498-svg/optibar-rebar-os/actions)
[![React](https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=white)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Vite](https://img.shields.io/badge/Vite-5-646CFF?logo=vite&logoColor=white)](https://vitejs.dev/)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](https://github.com/m0989369498-svg/optibar-rebar-os/pulls)

![OptiBar demo](docs/demo.gif)

**🔗 Live Demo: https://m0989369498-svg.github.io/optibar-rebar-os/**
&nbsp;&nbsp;_(Single offline-capable file, no sign-up required.)_

OptiBar is a ConTech (construction technology) tool built on a **"one dataset, two terminals"** architecture: the office side runs a contract-rule-driven cutting optimizer, while the on-site side shows zero-learning-curve, color-coded error-proofing drawings. It targets labor shortage, drawing misreads, and material waste in rebar fabrication and chemical anchoring.

---

## ⚠️ Honest numbers

> The savings shown in the demo — loss rate 16.4% → 8.9%, NT$62,936 saved on a 22.68-ton bill of materials — come from a **synthetic material list the founder constructed himself** to exercise the optimizer, not from a real job site. The "traditional" baseline it is compared against is a deliberately weak one (no cross-member nesting, no sorting). Publicly documented industry cutting-optimization gains run **around 1–2%**, and the delta against the optimizers already built into commercial detailing software has **not been measured**.
>
> There are currently **no paying customers and no real-site validation**. This is a solo-founder project with no construction-industry background. Nothing in this repo or the demo should be read as evidence of production deployment — it's a working prototype of the optimization logic, built to be checked against real material lists.

---

## ✨ Features

| Feature | What it really does |
| :--- | :--- |
| **Contract-rule-driven 1D cutting optimization** | `optimizer.ts` runs first-fit-decreasing (FFD) bin packing that nests cuts **across structural members**, plus over-length-bar auto-splitting (adds `nd` lap length / switches to mechanical couplers at/above a bar-size threshold / dodges no-splice zones), kerf accounting, and **mixed 12M/15M stock** selection. Drag a slider and the ROI and cutting diagram **recompute live** (off the main thread, in a Web Worker). |
| **Hallucination-resistant AI contract-PDF parsing** | Backend extracts text, then an LLM/keyword pass returns each field with **verbatim source evidence + a confidence score**. Nothing is written automatically — a human-review modal shows the evidence and diff, and only checked-and-applied fields reach the config. |
| **Real, scannable QR + scan deep-links** | Generates genuine scannable QR codes encoding an `?item=` deep link; scanning opens the matching line item directly on the on-site screen. |
| **Multi-language UI** | Terminology-table + dictionary-driven translation, applied site-wide (including the browser title) through a non-invasive observer. |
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
npm test             # vitest — 42 unit tests for the optimizer and calc logic
```

### Optional backend (real AI parsing + persistence)

```bash
cd server
npm install
npm start            # defaults to mock (no API key needed) → http://localhost:8787
```

To enable **real LLM** parsing, set an API key before `npm start` (see `server/.env.example`). Keys live in backend env vars only — never commit them.

---

## 🏗 Architecture

**Frontend** — a pure client-side app: **Vite + React + TypeScript + Tailwind CSS**. Charts, section diagrams, and labels are hand-drawn SVG; QR codes are genuinely scannable. Three screens (office Dashboard, BBS · QR report, on-site mobile) share one live state, so a tweak in one place ripples everywhere.

**Backend** (`server/`, optional) — Node / Express, extracts PDF text and calls an OpenAI-compatible LLM. Returns source evidence and a confidence score per field for human review.

**Single-file mode** — `vite-plugin-singlefile` produces one self-contained `dist/index.html` that runs offline by double-click.

**Open core** — the open-source edition ships the Taiwan CNS rule pack. Rule packs for other regions and enterprise features are not part of this repo.

---

## 🙋 Two asks

This is a solo-founder, pre-revenue prototype. What actually moves it forward right now:

**Looking for 3 rebar fabrication shops** to run a free, one-month trial on your real material lists. Your own detailer checks the output against what you'd cut by hand. If it doesn't save material, you pay nothing. Reach out via [GitHub Issues](https://github.com/m0989369498-svg/optibar-rebar-os/issues) or [Discussions](https://github.com/m0989369498-svg/optibar-rebar-os/discussions).

**Looking for a domain co-founder or advisor** — a rebar detailer (翻樣), structural engineer, or someone who has built systems for a fabrication shop. I need someone who can find where the rule logic is wrong, or build the rest of this with me. Same contact channels above.

---

## 🗺 Roadmap

- **Scanned-PDF OCR** — handle image-based contract PDFs on top of the current text extraction.
- **Per-bar mixed stock selection** — today each bar size picks a single stock length; allow each individual bar to choose 12M/15M to squeeze waste lower.
- **Multi-tenant accounts + database** — replace single-machine file persistence with Postgres + authentication for multi-user collaboration.

---

## 📄 License

[MIT](LICENSE) © 2026 OptiBar contributors

---

<details>
<summary><b>繁體中文 (Traditional Chinese)</b></summary>

<br>

# OptiBar 智鋼精算

> **AI 鋼筋／植筋精算與現場防呆系統。**

![OptiBar 展示動圖](docs/demo.gif)

**🔗 線上展示：https://m0989369498-svg.github.io/optibar-rebar-os/**
&nbsp;&nbsp;_(單檔離線可跑，免註冊。)_

OptiBar 是營造科技 (ConTech) 工具，採「**一數據、雙終端**」架構：辦公室端跑合約規則驅動的下料最佳化，現場端用零學習成本的彩色防呆圖面，解決缺工、圖面誤判與材料耗損的痛點。

---

## ⚠️ 誠實聲明

> 展示中出現的數字 —— 損耗率 16.4% → 8.9%、22.68 噸料單省下 NT$62,936 —— 來自**創辦人自行構造的合成演示料單**，用來跑通最佳化邏輯，**不是真實案場的實績**；被拿來對比的「傳統工法」是刻意不跨構件、不排序的弱基準。公開可查的業界下料最佳化案例約在 **1–2%** 之間，而與商用翻樣軟體內建最佳化的實際差距**尚未實測**。
>
> 目前**零真實付費客戶、零真實案場驗證**，單一創辦人、無營造業背景。這個 repo 與展示不代表已量產部署 —— 它是最佳化邏輯的可運作原型，等待用真實料單來檢驗。

---

## ✨ 功能特色

| 功能 | 實際運作方式 |
| :--- | :--- |
| **合約規則驅動的一維下料裝箱最佳化** | `optimizer.ts` 以 FFD（first-fit-decreasing）裝箱**跨構件套裁**，並支援超長料自動拆段（搭接加 `nd` 長度／達門檻號數改走機械續接器／禁接區避讓接點）、kerf 切口計算與 **12M/15M 混合母材**選擇。拉滑桿時 ROI 與裁切圖**即時重算**（Web Worker，不卡主執行緒）。 |
| **防幻覺 AI 合約 PDF 解析** | 後端抽取文字後，LLM／關鍵字流程為每個欄位附上**原文佐證＋信心分數**。**不自動寫入** —— 跳出人工複核視窗呈現佐證與 diff，只有勾選並套用的欄位才會進入 config。 |
| **真實可掃 QR + 掃描深連結** | 產生真實可掃描的 QR，編碼 `?item=` 深連結；掃描即在現場端直接聚焦對應料項。 |
| **多語系介面** | 術語表＋字典驅動翻譯，透過零侵入觀察器全站套用（含瀏覽器標題）。 |
| **BBS 行內編輯／植筋管理／多專案** | 新增、編輯、刪除料項與植筋項；專案另存與切換。 |
| **現場進度回報閉環** | 現場端回報「完成本孔／本批裁切」→ 後端同步 → Dashboard 顯示各樓層完工率，離線時於 `localStorage` 排隊。 |
| **離線優先、單檔可雙擊** | `npm run build` 將 JS/CSS 全部內嵌成單一 `dist/index.html` —— 複製到任何電腦雙擊即展示，免 Node、免架站。 |

> 確定性的 optimizer / QR / 匯入匯出流程**不含 LLM、無幻覺風險**，可重現、可稽核。AI 推估只可能出現在「人會看到並複核」的那一格。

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
npm test             # vitest —— optimizer 與 calc 邏輯共 42 個單元測試
```

### 可選後端（真實 AI 解析 + 持久化）

```bash
cd server
npm install
npm start            # 預設 mock（免金鑰即可用）→ http://localhost:8787
```

啟用**真 LLM** 解析，於 `npm start` 前設定 API 金鑰（見 `server/.env.example`）。金鑰只放後端環境變數，**絕不 commit**。

---

## 🏗 架構

**前端** —— 純前端 App：**Vite + React + TypeScript + Tailwind CSS**。圖表、剖面圖、標籤皆為手刻 SVG，QR 為真實可掃碼。三畫面（辦公室 Dashboard、BBS · QR 報表、現場手機端）共用同一份即時狀態，調一處全站連動。

**後端**（`server/`，可選）—— Node / Express，抽取 PDF 文字後串接 OpenAI 相容 LLM。每欄回傳原文佐證與信心分數供前端複核。

**單檔模式** —— `vite-plugin-singlefile` 產出完全自含的單一 `dist/index.html`，離線雙擊即可運行。

**Open core** —— 開源版收錄台灣 CNS 規則包；其他地區規則包與企業功能不隨開源釋出。

---

## 🙋 兩個請求

這是一個單一創辦人、尚未有營收的原型專案。目前真正能推進它的是：

**找 3 家鋼筋加工廠**免費用你們的真實料單試跑一個月，由你們自己的翻樣師傅核對結果 —— 省不到料，不收錢。歡迎透過 [GitHub Issues](https://github.com/m0989369498-svg/optibar-rebar-os/issues) 或 [Discussions](https://github.com/m0989369498-svg/optibar-rebar-os/discussions) 聯絡。

**找懂這行的共同創辦人或顧問** —— 翻樣師傅、結構技師，或做過加工廠系統的人。需要有人能挑出規則邏輯錯在哪，或一起把剩下的部分做完。聯絡管道同上。

---

## 🗺 後續規劃

- **掃描 PDF OCR** —— 在現有文字抽取之上，處理影像式合約 PDF。
- **混合母材逐支選** —— 目前每號數選單一母材長度；可進一步允許每支母材各自選 12M/15M 以再壓低廢料。
- **多租戶帳號 + 資料庫** —— 將目前單機檔案式持久化換成 Postgres + 認證，支援多人協作。

---

## 📄 授權

[MIT](LICENSE) © 2026 OptiBar contributors

</details>
