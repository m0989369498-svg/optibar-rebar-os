# OptiBar 智鋼精算 — 互動原型 + 可用後端

> 結合 AI 最佳化演算法與建築法規約束的「鋼筋 / 植筋精算與現場防呆系統」。
> 高擬真互動原型，**前端關鍵功能皆可實際操作**，並附一個可選的後端服務提供「真實 AI 解析合約 PDF」與「資料持久化」。

營造科技 (ConTech) B2B。採「一數據、雙終端」架構：辦公室端用 AI 精算與規則引擎，現場端用零學習成本的彩色防呆圖面，解決缺工、圖面誤判與材料高耗損痛點。

---

## 三大畫面

| 畫面 | 角色 | 重點 |
| :--- | :--- | :--- |
| **辦公室控制台** (`Dashboard`) | 工程／估價 | KPI 總覽、動態合約設定、**上傳合約 PDF → AI 解析回填**、**雙軌碰筋損耗滑桿（即時連動藥劑量／成本）**、規則衝突檢測、**真實裁切最佳化 ROI（傳統 vs OptiBar 母材對比）**、匯出 BBS(xlsx)／報價單(csv)、匯入資料、儲存／載入 |
| **BBS · QR 報表端** (`BbsReport`) | 加工廠 | 專業 Bar Bending Schedule 料單、彎鉤形狀圖示、樓層色碼、搜尋／樓層篩選、**匯入 CSV/Excel**、**匯出 CSV**、**列印料單**、**生成現場防水標籤（真實可掃 QR）→ 下載 PNG／列印** |
| **現場師傅掃碼端** (`SiteMobile`) | 工地 | 手機滿版、零選單。**掃 QR 深連結直接聚焦該料項**。**鋼筋彩色裁切圖**（來自最佳化求解器、剩料黃色、135° 彎鉤紅圈防呆）＋ **化學植筋剖面圖**（鑽孔深度 / 鋼筋外露 / 本孔注膠 ml 大字） |

三畫面共用同一份即時狀態 (`src/store.tsx`)：在控制台調整碰筋耗損率或匯入料單，BBS 與現場端、KPI、QR 標籤全部一起連動。

---

## 哪些功能是「真的」？

| 功能 | 怎麼運作 | 需要後端？ |
| :--- | :--- | :--- |
| **合約規則驅動的裁切最佳化** | `optimizer.ts`：FFD 跨構件套裁＋**超長料自動拆段**（搭接加 nd 長度／≥門檻號數走續接器／禁接區避讓接點）＋kerf 切口＋12M/15M 混合母材；**拉滑桿 ROI/裁切圖即時重算**（Web Worker） | ❌ 純前端 |
| **四語系切換 (繁中/简中/EN/日本語)** | zh-CN＝術語表＋OpenCC；EN/JA＝完整翻譯字典＋動態樣板規則（`lib/translations.ts`），零侵入觀察器全站套用，含瀏覽器標題 | ❌ 純前端 |
| **工地進度閉環** | 現場端回報「完成本孔／本批裁切」→ 後端同步 → Dashboard 各樓層完工率（離線排隊 localStorage） | ✅（有 fallback）|
| BBS 行內編輯／植筋管理／多專案切換 | 新增/編輯/刪除料項與植筋項，專案另存與切換 | 部分 ✅ |
| **真實可掃 QR + 掃描深連結** | `qrcode` 產生真 QR，編碼 `?item=` 深連結；掃描即開現場端對應料項 | ❌ 純前端 |
| 上傳合約 PDF → AI 解析 → **人工複核才套用（防幻覺）** | 後端 `unpdf` 抽文字 → LLM／關鍵字抽取，每欄附「原文佐證＋信心分數＋雙模型是否一致」→ 前端跳複核視窗，人勾選確認後才寫入 | ✅（離線時退回本地推估，仍需複核）|
| 匯入資料（CSV / Excel）| SheetJS 解析 → 動態替換 BBS 料單，KPI/最佳化/QR 全連動 | ❌ 純前端 |
| 匯出 BBS 料單（.xlsx）/ 報價單（.csv）| SheetJS / Blob 產生真實檔案下載 | ❌ 純前端 |
| 列印料單 / 列印標籤 | 開乾淨列印版型 → `window.print()`（可另存 PDF）| ❌ 純前端 |
| QR 標籤下載 PNG | 由資料生成純 SVG 標籤（含真 QR）→ 光柵化成 PNG | ❌ 純前端 |
| 儲存 / 載入專案 | 後端檔案式持久化；後端離線時退回瀏覽器 `localStorage` | ✅（有 fallback）|

> 後端離線時（例如雙擊 `file://` 的單檔展示），上述「需要後端」的功能會自動退回本地模擬／localStorage，**整個 App 仍可完整操作**。

### 防幻覺設計（AI 合約解析）

LLM 解析可能產生幻覺，因此架構刻意把它框成「**AI 提案 → 人工複核 → 確認才套用**」：

- **不自動寫入**：解析結果不會直接改規則，而是跳出「人工複核」視窗。
- **原文佐證**：每個欄位顯示「來自合約的逐字原文」，工程師一眼對照。
- **信心分數**：每欄 0–100%，低於 50% 標紅。
- **雙模型交叉驗證**：設了兩把金鑰（或同模型跑兩次）時，不一致的欄位標「雙模型不一致」並壓低信心。
- **與現值 diff**：標出 AI 改了什麼（如「5% → 4.5%」）。
- **逐欄勾選**：只有勾選並按「套用」的欄位才寫入 config。
- 決定材料/裁切的**最佳化引擎是確定性的**，吃的是「人工確認後」的規則 → 幻覺只可能出現在「人會看到並複核」的那一格，不會污染下游計算。

> 其餘 optimizer / QR / 匯入匯出 為純演算法，**不含 LLM、無幻覺風險**，可重現可稽核。

---

## 技術棧

**前端**：Vite 5 · React 18 · TypeScript 5 · Tailwind CSS 3 · lucide-react · SheetJS(xlsx) · qrcode。圖表 / 剖面圖 / 標籤皆為**手刻 SVG**，QR 為真實可掃碼。深色「工業科技 (PropTech)」設計系統。
**核心演算法**：`src/lib/optimizer.ts` — 一維下料裝箱（FFD 跨構件套裁 + 12M/15M 母材最佳選擇），純前端即時求解，驅動真實 ROI 與現場裁切圖。
**後端**（`server/`，可選）：Node + Express · multer · **unpdf**（當前 pdf.js，PDF 抽文字）· OpenAI 相容 LLM（DashScope 通義千問 / OpenAI）。每欄回傳原文佐證／信心／雙模型一致性供前端複核。

---

## 快速開始

### 前端

```bash
cd optibar
npm install
npm run dev        # 開發伺服器 (http://localhost:5173)
npm run build      # 產出單檔可攜版 → dist/index.html
npm run preview    # 以 http 預覽 build 產物 (http://localhost:4173)
npm run typecheck
npm test           # vitest — optimizer/calc 單元測試 (42 tests)
```

### 後端（可選，啟用真實 AI 解析 + 持久化）

```bash
cd optibar/server
npm install
npm start          # 預設 mock（免金鑰即可用），http://localhost:8787
```

啟用**真 AI 解析**：設環境變數後再 `npm start`（二選一）：

```bash
# 阿里雲 DashScope（通義千問，大陸友善）
$env:DASHSCOPE_API_KEY="sk-..."     # PowerShell
# 或 OpenAI
$env:OPENAI_API_KEY="sk-..."
```

開發時前端 `/api/*` 由 Vite proxy 自動轉到 `:8787`（見 `vite.config.ts`）。
> ⚠️ 金鑰只放後端環境變數，**絕不寫進前端或 commit**。

可用 `server/sample-contract.pdf` 測試「上傳合約 PDF」功能。

### 拿去簡報（單檔可攜）

`npm run build` 透過 `vite-plugin-singlefile` 把 JS/CSS 全部內嵌成**單一** `dist/index.html`（約 700 KB，含 SheetJS）。

- **雙擊即開**：複製 `dist/index.html` 到任何電腦雙擊即展示，免 Node、免架站。
- **完全自含、無 CDN 依賴**：系統字型堆疊 → 離線、大陸皆可用（無被牆的 Google Fonts 請求）。
- 此單檔模式下「上傳合約」走本地模擬、「儲存」走 localStorage；其餘匯入／匯出／列印／QR 全部照常可用。
- 嚴格瀏覽器策略：改用 `npx serve dist` 或 `python -m http.server -d dist`。

## 給別臺電腦 / 公開上線

- **同網段即時 demo**：`npm run dev -- --host`，他人開 `http://<你的區網IP>:5173`（首次需 Windows 防火牆放行 node）。
- **公開網址（含大陸可訪問）**：`dist/index.html` 為單一靜態檔，可上傳任何靜態托管。
  大陸可訪問且免備案推薦：**騰訊雲 EdgeOne Pages**、**阿里雲 OSS（香港區）**、**Zeabur**。
  ⚠️ Vercel / Netlify / GitHub Pages / Cloudflare Pages 在大陸常被牆，不建議。綁自有網域指向大陸節點需 ICP 備案。
  若要連後端 AI，需把後端也部署到可公開存取處，並在頁面注入 `window.OPTIBAR_API_BASE = "https://你的後端"`。

---

## 專案結構

```
optibar/
├─ index.html  vite.config.ts  tailwind.config.js
├─ src/
│  ├─ main.tsx  App.tsx        # 殼層 + 三頁籤 + 後端狀態徽章 + Toaster
│  ├─ store.tsx                # 共用即時狀態：料單/合約/上傳/持久化/提示（跨畫面連動核心）
│  ├─ types.ts                 # 領域型別（對應 PRD 3.1 / 3.2 Schema）
│  ├─ data/mock.ts             # 示範專案合約 / BBS 料單 / 植筋 / 裁切計畫
│  ├─ lib/
│  │  ├─ optimizer.ts          # ★ 一維下料裝箱最佳化（傳統 vs OptiBar）→ 真實 ROI / 裁切圖
│  │  ├─ qr.ts                 # 真實可掃 QR 模組 + 掃描深連結解析
│  │  ├─ calc.ts               # 植筋藥劑衍生指標、規則衝突引擎
│  │  ├─ constants.ts          # 單價、單位重、樓層色碼系統
│  │  ├─ format.ts             # 數字 / 金額 / 單位格式化
│  │  ├─ api.ts                # 後端 client（解析合約 / 持久化，含離線 fallback）
│  │  └─ export.ts             # 匯出 CSV/Excel/報價單、列印、匯入解析、SVG 標籤→PNG
│  ├─ components/ui.tsx        # 設計系統元件庫（Panel/Slider/StatTile/CompareBars/PseudoQR/PhoneFrame/Toaster…）
│  └─ screens/                 # Dashboard.tsx / BbsReport.tsx / SiteMobile.tsx
└─ server/                     # 可選後端：index.js（health / parse-contract / projects）
   ├─ package.json  .env.example  README.md
   └─ data/                    # 專案持久化 JSON（gitignored）
```

---

## 已完成 vs 後續

**已是真功能**：裁切最佳化求解器（`optimizer.ts`，真實 ROI/裁切圖）、可掃 QR + 掃描深連結、合約 PDF→AI 解析、匯入/匯出/列印、儲存/載入。

**後續可深化（企業化階段）**：
- **混合母材排料**：目前每號數選單一母材長度；可進一步允許「每支母材各自選 12M/15M」再壓低廢料。
- **真實可掃描標籤的部署 URL**：QR 編碼當前頁面位置；部署後即為公開可掃網址（現場手機掃描直接開料項）。
- **AI 解析強化**：加掃描圖檔 PDF 的 OCR（需 tesseract 等原生依賴）、抽取信心分數、人工校正流程。
- **多人協作 / 帳號 / 資料庫**：`server/` 目前為單機檔案式持久化，可換 Postgres + 認證做多租戶。
