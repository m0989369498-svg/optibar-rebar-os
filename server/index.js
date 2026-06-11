// ============================================================================
// OptiBar 智鋼精算 — 後端服務
//   * POST /api/parse-contract  : 用 pdf-parse 取文字，再用 LLM(或 mock) 抽取鋼筋規則
//                                 並附「防幻覺」佐證：每欄回原文片段、信心分數、雙來源是否一致
//   * /api/projects             : 檔案式持久化 (data/projects.json)
//   * GET  /api/health          : 健康檢查 + 目前 LLM 模式
//
// LLM 模式判定（防幻覺）：
//   - 兩把金鑰都有  → 'dual'      : DashScope 與 OpenAI 各跑一次互相驗證
//   - 只有其中一把  → 該 provider : 同一模型跑兩次 (temp 0 / temp 0.4) 自我交叉驗證
//   - 都沒有        → 'mock'      : 用關鍵字 / regex 從合約文字找佐證
// 金鑰「只」從 process.env 讀，絕不寫死、絕不從其他檔案讀。
// ============================================================================

import express from 'express'
import cors from 'cors'
import multer from 'multer'
import { extractText, getDocumentProxy } from 'unpdf'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import fs from 'node:fs/promises'

// 用 unpdf（封裝當前 Mozilla pdf.js，ESM/Node 原生）做 PDF 文字抽取。
// 取代老舊的 pdf-parse@1.1.x（其 2018 版 pdf.js 在 Node 24 對多數 PDF 會丟 XRef/flate 錯）。

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const DATA_DIR = path.join(__dirname, 'data')
const PROJECTS_FILE = path.join(DATA_DIR, 'projects.json')
const PROGRESS_FILE = path.join(DATA_DIR, 'progress.json')

const PORT = process.env.PORT || 8787

// ---------------------------------------------------------------------------
// LLM 模式 / 設定
// ---------------------------------------------------------------------------
function hasDashscope() {
  return !!process.env.DASHSCOPE_API_KEY
}
function hasOpenai() {
  return !!process.env.OPENAI_API_KEY
}

// 解析的「模式」：dual（雙模型）/ dashscope / openai（單模型自我交叉）/ mock。
// 注意：GET /api/health 的 llm 欄位也沿用此判定。
function llmMode() {
  if (hasDashscope() && hasOpenai()) return 'dual'
  if (hasDashscope()) return 'dashscope'
  if (hasOpenai()) return 'openai'
  return 'mock'
}

// 單一 provider 的呼叫設定（只接受 'dashscope' / 'openai'）。
function llmConfig(provider) {
  if (provider === 'dashscope') {
    return {
      base: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
      model: 'qwen-plus',
      key: process.env.DASHSCOPE_API_KEY,
    }
  }
  if (provider === 'openai') {
    return {
      base: 'https://api.openai.com/v1',
      model: 'gpt-4o-mini',
      key: process.env.OPENAI_API_KEY,
    }
  }
  return null
}

// ---------------------------------------------------------------------------
// 數值正規化 / 預設值
// ---------------------------------------------------------------------------
const REBAR_SIZES = ['#3', '#4', '#5', '#6', '#7', '#8', '#9', '#10', '#11']
const NO_SPLICE_ZONES = ['middle_third', 'support_face', 'none']

export function clamp(n, min, max, fallback) {
  const v = Number(n)
  if (!Number.isFinite(v)) return fallback
  return Math.min(max, Math.max(min, v))
}

export function normalizeRules(raw) {
  const r = raw && typeof raw === 'object' ? raw : {}
  const c = r.contractRules && typeof r.contractRules === 'object' ? r.contractRules : {}
  const p = r.postInstalledRules && typeof r.postInstalledRules === 'object' ? r.postInstalledRules : {}

  const couplerSize = REBAR_SIZES.includes(c.mandatoryCouplerSize) ? c.mandatoryCouplerSize : '#8'
  const zone = NO_SPLICE_ZONES.includes(c.noSpliceZone) ? c.noSpliceZone : 'middle_third'
  const standard = typeof p.standard === 'string' && p.standard.trim() ? p.standard.trim() : 'Hilti HIT-RE 500 V4'

  return {
    contractRules: {
      maxWastePercentage: clamp(c.maxWastePercentage, 1, 10, 5),
      mandatoryCouplerSize: couplerSize,
      noSpliceZone: zone,
      overlapMultiplier: clamp(c.overlapMultiplier, 30, 50, 40),
    },
    postInstalledRules: {
      standard,
      aiCongestionRate: clamp(p.aiCongestionRate, 5, 12, 8),
    },
  }
}

// ---------------------------------------------------------------------------
// 「防幻覺」六大欄位定義
//   固定 key、固定順序、永遠都回。每個欄位提供：
//     - default        : 找不到時的預設值
//     - coerce(v)      : 把任意輸入夾限 / 收斂到合法值（無效則回 default）
//   前端會嚴格依 FIELD_KEYS 的順序渲染人工複核畫面。
// ---------------------------------------------------------------------------
const NOT_FOUND_SNIPPET = '(未在合約文字中找到，採用預設值)'

function coerceNumber(v, min, max, fallback) {
  return clamp(v, min, max, fallback)
}
function coerceCoupler(v) {
  if (typeof v !== 'string') return '#8'
  const m = v.match(/#?\s*(\d{1,2})/)
  const cand = m ? `#${m[1]}` : v.trim()
  return REBAR_SIZES.includes(cand) ? cand : '#8'
}
function coerceZone(v) {
  return NO_SPLICE_ZONES.includes(v) ? v : 'middle_third'
}
function coerceStandard(v) {
  return typeof v === 'string' && v.trim() ? v.trim() : 'Hilti HIT-RE 500 V4'
}

const FIELD_DEFS = [
  { key: 'maxWastePercentage', default: 5, coerce: (v) => coerceNumber(v, 1, 10, 5) },
  { key: 'mandatoryCouplerSize', default: '#8', coerce: coerceCoupler },
  { key: 'noSpliceZone', default: 'middle_third', coerce: coerceZone },
  { key: 'overlapMultiplier', default: 40, coerce: (v) => coerceNumber(v, 30, 50, 40) },
  { key: 'standard', default: 'Hilti HIT-RE 500 V4', coerce: coerceStandard },
  { key: 'aiCongestionRate', default: 8, coerce: (v) => coerceNumber(v, 5, 12, 8) },
]

export const FIELD_KEYS = FIELD_DEFS.map((f) => f.key)

// 取一段「真實原文子字串」當佐證：以 index 為中心、向兩側補到 ~40~80 字。
function snippetAround(text, index, matchLen, target = 60) {
  const t = (text || '').toString()
  if (index == null || index < 0) return ''
  const pad = Math.max(0, Math.floor((target - matchLen) / 2))
  let start = Math.max(0, index - pad)
  let end = Math.min(t.length, index + matchLen + pad)
  // 盡量補到至少 ~40 字
  while (end - start < 40 && (start > 0 || end < t.length)) {
    if (start > 0) start--
    if (end < t.length) end++
  }
  return t.slice(start, end).replace(/\s+/g, ' ').trim()
}

// ---------------------------------------------------------------------------
// Mock 解析（防幻覺）：用關鍵字 / regex 在「抽取文字」裡找每個欄位的佐證。
//   找到 → value 取命中數值、snippet 取命中處前後文(真實子字串)、confidence 0.8~0.9、agreement true
//   沒找到 → value 用預設、snippet 標示採用預設、confidence 0.25、agreement true
// 回傳：固定 6 個 key、固定順序的 fields 陣列。
// ---------------------------------------------------------------------------
function foundField(key, value, text, index, matchLen, confidence = 0.85) {
  const def = FIELD_DEFS.find((f) => f.key === key)
  const snippet = snippetAround(text, index, matchLen)
  return {
    key,
    value: def.coerce(value),
    snippet: snippet || NOT_FOUND_SNIPPET,
    confidence: snippet ? confidence : 0.25,
    agreement: true,
  }
}

function defaultField(key) {
  const def = FIELD_DEFS.find((f) => f.key === key)
  return { key, value: def.default, snippet: NOT_FOUND_SNIPPET, confidence: 0.25, agreement: true }
}

export function mockExtractFields(text) {
  const t = (text || '').toString()
  const lower = t.toLowerCase()
  const out = {}

  // 1) 耗損上限 maxWastePercentage：抓「耗損 / 損耗 / waste」附近百分比，否則第一個 1~10% 數字
  {
    let m = t.match(/(?:耗損|損耗|waste)[^%\d]{0,12}(\d+(?:\.\d+)?)\s*%/i)
    if (m) {
      out.maxWastePercentage = foundField('maxWastePercentage', m[1], t, m.index, m[0].length, 0.88)
    } else {
      const re = /(\d+(?:\.\d+)?)\s*%/g
      let hit = null
      for (const mm of t.matchAll(re)) {
        const n = Number(mm[1])
        if (n >= 1 && n <= 10) { hit = mm; break }
      }
      out.maxWastePercentage = hit
        ? foundField('maxWastePercentage', hit[1], t, hit.index, hit[0].length, 0.8)
        : defaultField('maxWastePercentage')
    }
  }

  // 2) 續接器號數 mandatoryCouplerSize：含「續接器 / coupler / 機械式」→ 抓 #N
  {
    const kw = t.match(/續接器|coupler|機械式接頭|mechanical splice/i)
    let f = null
    if (kw) {
      const sizeMatch = t.match(/#\s*(\d{1,2})/)
      if (sizeMatch && REBAR_SIZES.includes(`#${sizeMatch[1]}`)) {
        f = foundField('mandatoryCouplerSize', `#${sizeMatch[1]}`, t, sizeMatch.index, sizeMatch[0].length, 0.88)
      } else {
        // 有續接器關鍵字但無明確號數 → 採預設但以關鍵字處為佐證、信心略高於純預設
        f = { key: 'mandatoryCouplerSize', value: '#8', snippet: snippetAround(t, kw.index, kw[0].length), confidence: 0.55, agreement: true }
        if (!f.snippet) f = defaultField('mandatoryCouplerSize')
      }
    }
    out.mandatoryCouplerSize = f || defaultField('mandatoryCouplerSize')
  }

  // 3) 禁接區 noSpliceZone
  {
    let m =
      t.match(/中央三分之一|middle\s*third|中段/i) ? { v: 'middle_third', m: t.match(/中央三分之一|middle\s*third|中段/i) } :
      t.match(/支承面|柱面|梁端|support\s*face/i) ? { v: 'support_face', m: t.match(/支承面|柱面|梁端|support\s*face/i) } :
      t.match(/不限制|無禁接|no\s*restriction/i) ? { v: 'none', m: t.match(/不限制|無禁接|no\s*restriction/i) } :
      null
    out.noSpliceZone = m
      ? foundField('noSpliceZone', m.v, t, m.m.index, m.m[0].length, 0.85)
      : defaultField('noSpliceZone')
  }

  // 4) 搭接乘數 overlapMultiplier：抓「40d / 40 db / 搭接…倍」
  {
    const m = t.match(/(\d{2})\s*d(?:b)?\b/i) || t.match(/搭接[^0-9]{0,8}(\d{2})/)
    out.overlapMultiplier = m
      ? foundField('overlapMultiplier', m[1], t, m.index, m[0].length, 0.85)
      : defaultField('overlapMultiplier')
  }

  // 5) 植筋標準 standard：抓常見品牌 / 標準關鍵字
  {
    let f = null
    if (/hilti/i.test(lower)) {
      const hm = t.match(/Hilti[A-Za-z0-9 \-]{0,30}/i)
      const val = hm ? hm[0].replace(/\s*(?:congestion|waste|coupler).*$/i, '').trim() : 'Hilti HIT-RE 500 V4'
      f = foundField('standard', val, t, hm ? hm.index : -1, hm ? hm[0].length : 0, 0.88)
    } else if (/fischer/i.test(lower)) {
      const m = t.match(/fischer[A-Za-z0-9 \-]{0,20}/i)
      f = foundField('standard', 'Fischer FIS V', t, m ? m.index : -1, m ? m[0].length : 0, 0.85)
    } else {
      const m = t.match(/植筋|post[-\s]?installed|epoxy|環氧/i)
      if (m) f = foundField('standard', '植筋膠錨固系統 (依合約)', t, m.index, m[0].length, 0.6)
    }
    out.standard = f || defaultField('standard')
  }

  // 6) AI 碰筋耗損率 aiCongestionRate：抓「碰筋 / 干涉 / congestion」附近百分比，否則由禁接嚴格度推估
  {
    const m = t.match(/(?:碰筋|干涉|擁擠|congestion)[^%\d]{0,12}(\d+(?:\.\d+)?)\s*%/i)
    if (m) {
      out.aiCongestionRate = foundField('aiCongestionRate', m[1], t, m.index, m[0].length, 0.85)
    } else {
      out.aiCongestionRate = defaultField('aiCongestionRate')
    }
  }

  // 固定 key / 固定順序輸出
  return FIELD_KEYS.map((k) => out[k] || defaultField(k))
}

// ---------------------------------------------------------------------------
// 真 LLM 解析 (OpenAI 相容 /chat/completions) — 防幻覺版
//   * 每欄要求模型回 {value, quote(合約原文逐字片段), confidence(0-1)}。
//   * system prompt 嚴禁臆造；找不到出處 → quote 空字串、confidence 給低分。
//   * 任一次呼叫失敗 → 整個模式退回 mock，並仍回 200。
// ---------------------------------------------------------------------------
const SYSTEM_PROMPT = `你是一位嚴謹的台灣鋼筋工程合約分析師，任務是「防幻覺」地抽取規則。
你只能依據使用者提供的「合約文字」抽取，嚴禁臆造、嚴禁引用合約以外的常識數值。

請輸出「單一 JSON 物件」(不得有任何說明文字或 markdown 圍欄)，固定包含這 6 個 key：
{
  "maxWastePercentage":   { "value": 數字(1~10，合約允許最大鋼筋耗損率%), "quote": "...", "confidence": 0~1 },
  "mandatoryCouplerSize": { "value": "#3"~"#11" 之一(大於等於此號數須用續接器), "quote": "...", "confidence": 0~1 },
  "noSpliceZone":         { "value": "middle_third"|"support_face"|"none", "quote": "...", "confidence": 0~1 },
  "overlapMultiplier":    { "value": 數字(30~50，搭接長度乘數，如 40 代表 40d), "quote": "...", "confidence": 0~1 },
  "standard":             { "value": 字串(植筋採用的標準或品牌型號), "quote": "...", "confidence": 0~1 },
  "aiCongestionRate":     { "value": 數字(5~12，預判碰筋造成的耗損率%), "quote": "...", "confidence": 0~1 }
}

規則：
1. "quote" 必須是「合約文字中的逐字片段」(原文子字串)，用來佐證該 value 從何而來。
2. 若合約文字中找不到某欄位的依據：value 請給台灣常規合理預設值、quote 給空字串 ""、confidence 給低分(<=0.3)。
3. 若有明確依據：confidence 才能給高分。confidence 反映你對「該值確實來自合約文字」的把握。
4. 只回 JSON，不要多餘文字。`

function stripJsonFences(s) {
  if (typeof s !== 'string') return ''
  return s
    .replace(/^\s*```(?:json)?\s*/i, '')
    .replace(/\s*```\s*$/i, '')
    .trim()
}

// 把 LLM 回的單欄 {value, quote, confidence} 正規化成內部表示。
function normalizeLlmField(key, raw) {
  const def = FIELD_DEFS.find((f) => f.key === key)
  const obj = raw && typeof raw === 'object' ? raw : {}
  const value = def.coerce(obj.value)
  const quote = typeof obj.quote === 'string' ? obj.quote.trim() : ''
  let confidence = Number(obj.confidence)
  if (!Number.isFinite(confidence)) confidence = quote ? 0.6 : 0.25
  confidence = Math.min(1, Math.max(0, confidence))
  return { value, quote, confidence }
}

// 對「單一 provider」跑一次抽取，回 { [key]: {value, quote, confidence} }。
// 失敗則 throw，由呼叫端決定退回 mock。
async function llmPass(provider, text, temperature) {
  const cfg = llmConfig(provider)
  if (!cfg) throw new Error(`未設定 ${provider} 金鑰`)

  const content = (text || '').toString().slice(0, 8000)
  const resp = await fetch(`${cfg.base}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${cfg.key}`,
    },
    body: JSON.stringify({
      model: cfg.model,
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: `以下為合約文字，請依規則抽取：\n\n${content}` },
      ],
      temperature,
      response_format: { type: 'json_object' },
    }),
  })

  if (!resp.ok) throw new Error(`HTTP ${resp.status}`)

  const data = await resp.json()
  const parsed = JSON.parse(stripJsonFences(data?.choices?.[0]?.message?.content))
  const out = {}
  for (const key of FIELD_KEYS) out[key] = normalizeLlmField(key, parsed?.[key])
  return out
}

// 合併兩次 pass（A 優先）成最終 fields：
//   agreement = (A.value === B.value)
//   value     = A.value
//   snippet   = A.quote 非空則用之，否則 B.quote，皆空則「採用預設值」
//   confidence= agreement ? max(A,B) : min(A,B)*0.5（不一致就壓低信心）
function mergeTwoPasses(A, B) {
  return FIELD_KEYS.map((key) => {
    const a = A[key]
    const b = B[key]
    const agreement = a.value === b.value
    const quote = a.quote || b.quote
    const confidence = agreement
      ? Math.max(a.confidence, b.confidence)
      : Math.min(a.confidence, b.confidence) * 0.5
    return {
      key,
      value: a.value,
      snippet: quote || NOT_FOUND_SNIPPET,
      confidence: Math.min(1, Math.max(0, Number(confidence.toFixed(3)))),
      agreement,
    }
  })
}

// 依模式抽取，回 { source, models, fields }。任何 LLM 失敗 → 退回 mock。
async function extractFields(mode, text) {
  if (mode === 'mock') {
    return { source: 'mock', models: ['mock'], fields: mockExtractFields(text) }
  }

  try {
    if (mode === 'dual') {
      // DashScope 與 OpenAI 各跑一次互相驗證（A = dashscope, B = openai）
      const [A, B] = await Promise.all([
        llmPass('dashscope', text, 0),
        llmPass('openai', text, 0),
      ])
      return { source: 'dual', models: ['dashscope', 'openai'], fields: mergeTwoPasses(A, B) }
    }
    // 單一模型自我交叉驗證：同一 provider 跑兩次（temp 0 / temp 0.4）
    const provider = mode // 'dashscope' | 'openai'
    const [A, B] = await Promise.all([
      llmPass(provider, text, 0),
      llmPass(provider, text, 0.4),
    ])
    return { source: provider, models: [`${provider}#1`, `${provider}#2`], fields: mergeTwoPasses(A, B) }
  } catch (err) {
    console.warn(`[llm] ${mode} 解析失敗，退回 mock：${err?.message || err}`)
    return { source: 'mock', models: ['mock'], fields: mockExtractFields(text) }
  }
}

// ---------------------------------------------------------------------------
// 持久化：data/projects.json（物件以 id 為 key）
// ---------------------------------------------------------------------------
async function readStore() {
  try {
    const buf = await fs.readFile(PROJECTS_FILE, 'utf8')
    const obj = JSON.parse(buf)
    return obj && typeof obj === 'object' && !Array.isArray(obj) ? obj : {}
  } catch {
    // 檔案不存在 / 壞檔 → 視為空物件
    return {}
  }
}

async function writeStore(store) {
  await fs.mkdir(DATA_DIR, { recursive: true })
  await fs.writeFile(PROJECTS_FILE, JSON.stringify(store, null, 2), 'utf8')
}

// ---------------------------------------------------------------------------
// 持久化：data/progress.json（工地進度，{ [projectId]: { progress, savedAt } }）
//   讀寫模式與 projects.json 完全一致：壞檔 / 不存在 → 空物件。
// ---------------------------------------------------------------------------
async function readProgressStore() {
  try {
    const buf = await fs.readFile(PROGRESS_FILE, 'utf8')
    const obj = JSON.parse(buf)
    return obj && typeof obj === 'object' && !Array.isArray(obj) ? obj : {}
  } catch {
    // 檔案不存在 / 壞檔 → 視為空物件
    return {}
  }
}

async function writeProgressStore(store) {
  await fs.mkdir(DATA_DIR, { recursive: true })
  await fs.writeFile(PROGRESS_FILE, JSON.stringify(store, null, 2), 'utf8')
}

// ---------------------------------------------------------------------------
// App
// ---------------------------------------------------------------------------
const app = express()
app.use(cors())
app.use(express.json({ limit: '2mb' }))

const upload = multer({ storage: multer.memoryStorage() })

// 1) 健康檢查
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, llm: llmMode(), time: new Date().toISOString() })
})

// 2) 解析合約 PDF
app.post('/api/parse-contract', upload.single('file'), async (req, res) => {
  const file = req.file
  if (!file) {
    return res.status(400).json({ error: '缺少上傳檔案（欄位名應為 file）' })
  }

  // 取文字（unpdf）；非 PDF 或解析失敗 → 400
  let text
  try {
    const pdf = await getDocumentProxy(new Uint8Array(file.buffer))
    const out = await extractText(pdf, { mergePages: true })
    text = (typeof out?.text === 'string' ? out.text : Array.isArray(out?.text) ? out.text.join('\n') : '') || ''
  } catch {
    return res.status(400).json({ error: '無法解析 PDF，請確認上傳的是有效的 PDF 檔。' })
  }

  const mode = llmMode()
  const { source, models, fields } = await extractFields(mode, text)

  res.json({
    source,
    models,
    filename: file.originalname,
    extractedChars: text.length,
    fields,
  })
})

// 3a) 存專案
app.post('/api/projects', async (req, res) => {
  const { id, config, bbsRows } = req.body || {}
  if (!id || typeof id !== 'string') {
    return res.status(400).json({ error: '缺少有效的 id' })
  }
  const store = await readStore()
  store[id] = {
    id,
    config: config ?? null,
    bbsRows: bbsRows ?? [],
    savedAt: new Date().toISOString(),
  }
  await writeStore(store)
  res.json({ ok: true, id })
})

// 3b) 列出所有專案 id（注意：要放在 :id 路由之前）
app.get('/api/projects', async (_req, res) => {
  const store = await readStore()
  const list = Object.values(store).map((p) => ({ id: p.id, savedAt: p.savedAt }))
  res.json(list)
})

// 3c) 取單一專案
app.get('/api/projects/:id', async (req, res) => {
  const store = await readStore()
  const proj = store[req.params.id]
  if (!proj) return res.status(404).json({ error: '找不到該專案' })
  res.json(proj)
})

// 4a) 取工地進度 — 查無該專案也回 200 + 空 progress（前端簡化，不用 404）
app.get('/api/progress/:projectId', async (req, res) => {
  const { projectId } = req.params
  const store = await readProgressStore()
  const entry = store[projectId]
  const progress = entry && typeof entry.progress === 'object' && entry.progress !== null && !Array.isArray(entry.progress)
    ? entry.progress
    : {}
  res.json({ projectId, progress })
})

// 4b) 寫工地進度 — body 須為 { progress: <物件，value 為 boolean> }
app.put('/api/progress/:projectId', async (req, res) => {
  const { projectId } = req.params
  const { progress } = req.body || {}
  if (!progress || typeof progress !== 'object' || Array.isArray(progress)) {
    return res.status(400).json({ error: 'progress 必須是物件（{ [itemId]: boolean }）' })
  }
  // 只保留 value 為 boolean 的項目，避免寫入髒資料
  const clean = {}
  for (const [k, v] of Object.entries(progress)) {
    if (typeof v === 'boolean') clean[k] = v
  }
  const store = await readProgressStore()
  store[projectId] = { progress: clean, savedAt: new Date().toISOString() }
  await writeProgressStore(store)
  res.json({ ok: true, projectId })
})

// 僅在「直接執行」此檔時啟動伺服器；被 import 時（例如測試）不自動 listen。
const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
if (isMain) {
  app.listen(PORT, () => {
    console.log(`OptiBar server 已啟動：http://localhost:${PORT}`)
    console.log(`LLM 模式：${llmMode()}`)
  })
}

export { app }
