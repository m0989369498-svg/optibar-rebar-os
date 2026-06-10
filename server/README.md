# OptiBar 智鋼精算 — 後端服務

為「OptiBar 智鋼精算」前端原型提供獨立後端：

- **真實 AI 解析合約 PDF（防幻覺）**：用 `pdf-parse` 取出 PDF 文字，再交給 LLM（DashScope / OpenAI，OpenAI 相容介面）抽取鋼筋與植筋規則。回傳「逐欄」結果，每欄都附上**原文佐證 (snippet)**、**信心分數 (confidence)** 與**雙來源是否一致 (agreement)**，讓前端可逐欄人工複核。
- **資料持久化**：以檔案方式存放專案設定與 BBS 資料（`data/projects.json`）。

不設任何金鑰時，預設以 **mock 模式** 運作（用關鍵字 / regex 規則從合約文字找佐證），免金鑰即可開發、測試。

---

## 快速啟動

```bash
cd server
npm install
npm start          # 預設 mock 模式，免金鑰
```

開發模式（檔案變更自動重啟）：

```bash
npm run dev
```

啟動後 console 會印出 port 與目前 LLM 模式，例如：

```
OptiBar server 已啟動：http://localhost:8787
LLM 模式：mock
```

---

## 啟用「真 AI 解析」

設定下列環境變數再啟動即可：

| 環境變數 | base | model |
| --- | --- | --- |
| `DASHSCOPE_API_KEY` | `https://dashscope.aliyuncs.com/compatible-mode/v1` | `qwen-plus` |
| `OPENAI_API_KEY` | `https://api.openai.com/v1` | `gpt-4o-mini` |

依「設了幾把金鑰」決定**防幻覺**驗證策略：

| 設定 | 模式 | 驗證方式 |
| --- | --- | --- |
| 兩把都有 | `dual` | DashScope 與 OpenAI **各跑一次**，互相驗證（`agreement` = 兩者是否一致） |
| 只有一把 | 該 provider | **同一模型跑兩次**自我交叉驗證：pass A `temperature 0`、pass B `temperature 0.4` |
| 都沒有 | `mock` | 用關鍵字 / regex 從合約文字找佐證，免金鑰 |

PowerShell：

```powershell
$env:DASHSCOPE_API_KEY = "你的金鑰"
npm start
```

bash：

```bash
DASHSCOPE_API_KEY=你的金鑰 npm start
```

或複製 `.env.example` 為 `.env` 後填入（亦可直接用系統環境變數）。

> 金鑰只從 `process.env` 讀取，不會寫死於程式碼，也不會從其他檔案讀取。
> 任一次 LLM 呼叫失敗（網路 / 金鑰 / 回應格式錯誤），**整個模式**會自動退回 mock 結果並回 200，`source` 標記為 `mock`，不會讓整個請求失敗。
> LLM 回應會先去除 ` ```json ` 圍欄再 parse。送進模型的合約文字截斷為前 ~8000 字。

LLM 模式判定（`GET /api/health` 的 `llm` 欄位亦同）：

1. 兩把金鑰都有 → `dual`
2. 只有 `DASHSCOPE_API_KEY` → `dashscope`
3. 只有 `OPENAI_API_KEY` → `openai`
4. 都沒有 → `mock`

---

## 端點清單

| Method | Path | 說明 |
| --- | --- | --- |
| GET | `/api/health` | 健康檢查，回 `{ ok, llm, time }`，`llm` 為 `mock` / `dashscope` / `openai` / `dual` |
| POST | `/api/parse-contract` | `multipart/form-data`，欄位名 `file`（PDF）。回「逐欄」防幻覺結果 |
| POST | `/api/projects` | body `{ id, config, bbsRows }`，存檔，回 `{ ok:true, id }` |
| GET | `/api/projects` | 列出所有專案 `[{ id, savedAt }]` |
| GET | `/api/projects/:id` | 取單一專案；不存在回 404 `{ error }` |

### POST /api/parse-contract 回應格式（防幻覺逐欄複核）

```json
{
  "source": "mock" ,
  "models": ["mock"],
  "filename": "原始檔名.pdf",
  "extractedChars": 1234,
  "fields": [
    { "key": "maxWastePercentage",   "value": 5,              "snippet": "鋼筋耗損率上限為 5% …", "confidence": 0.88, "agreement": true },
    { "key": "mandatoryCouplerSize", "value": "#8",           "snippet": "#8 號以上採用機械式續接器 …", "confidence": 0.88, "agreement": true },
    { "key": "noSpliceZone",         "value": "middle_third", "snippet": "禁接區設於構件中央三分之一 …", "confidence": 0.85, "agreement": true },
    { "key": "overlapMultiplier",    "value": 40,             "snippet": "搭接長度採 40db …", "confidence": 0.85, "agreement": true },
    { "key": "standard",             "value": "Hilti HIT-RE 500 V4", "snippet": "植筋採用 Hilti HIT-RE 500 V4 …", "confidence": 0.88, "agreement": true },
    { "key": "aiCongestionRate",     "value": 8,              "snippet": "(未在合約文字中找到，採用預設值)", "confidence": 0.25, "agreement": true }
  ]
}
```

- `source`：`mock` / `dashscope` / `openai` / `dual`。
- `models`：本次用到的模型來源，依模式為 `["mock"]` / `["dashscope#1","dashscope#2"]`（或 openai）/ `["dashscope","openai"]`。
- `fields`：**固定這 6 個 key、固定此順序、永遠都回**（找不到就給合理預設 + 低信心）。每欄：
  - `value`：抽取值（已過範圍夾限）。
  - `snippet`：支持該值的「合約原文片段」（約 40~80 字，盡量是抽取文字裡的真實子字串）；找不到出處填 `"(未在合約文字中找到，採用預設值)"`。
  - `confidence`：`0~1` 信心分數。
  - `agreement`：雙來源（兩次 pass / 兩模型）是否一致。

**逐欄合併規則（single / dual 模式）**：`agreement = (A.value === B.value)`；`value` 取 A；`snippet` 取 A 的 quote（空則取 B）；`confidence = agreement ? max(A,B) : min(A,B)*0.5`（不一致就壓低信心）。single 模式 A=`temperature 0`、B=`temperature 0.4`；dual 模式 A=DashScope、B=OpenAI。

數值範圍：`maxWastePercentage` 1~10、`overlapMultiplier` 30~50、`aiCongestionRate` 5~12、`mandatoryCouplerSize` 為 `#3`~`#11`、`noSpliceZone` 為 `middle_third` / `support_face` / `none`。

非 PDF 或解析失敗會回 `400 { error }`，不會崩潰。

---

## 跨來源 (CORS)

已啟用 `cors()`（允許所有來源），前端不論從 `file://` 或 `http://localhost:5173` 都能呼叫。

## 持久化說明

- 存於 `data/projects.json`，物件以 `id` 為 key，每次寫整包。
- 讀不到或檔案損壞時，視為空物件，不會中斷服務。
- `savedAt` 使用 `new Date().toISOString()`。
- `.gitignore` 已忽略 `node_modules`、`.env`、`data/*.json`。
