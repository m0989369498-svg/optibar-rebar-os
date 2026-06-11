// ============================================================================
// 後端 API client — 真實 AI 解析合約 / 資料持久化
// 設計原則：後端可用就走後端；後端不可達 (例如雙擊 file:// 單檔展示) 時，
//          呼叫端自行 fallback 到本地模擬 / localStorage，UI 永遠不會壞。
// ============================================================================
/** 後端 base URL。
 *  - 開發：'/api'（由 vite dev proxy 轉到 :8787）
 *  - 部署：可在頁面注入 window.OPTIBAR_API_BASE 覆寫；否則同源 '/api'
 */
function apiBase(): string {
  const injected = (globalThis as any).OPTIBAR_API_BASE
  if (typeof injected === 'string' && injected) return injected.replace(/\/$/, '')
  return '/api'
}

/** AI 解析出的單一欄位 + 防幻覺中介資料 */
export type ParseFieldKey =
  | 'maxWastePercentage'
  | 'mandatoryCouplerSize'
  | 'noSpliceZone'
  | 'overlapMultiplier'
  | 'standard'
  | 'aiCongestionRate'

export interface ParseField {
  key: ParseFieldKey
  value: string | number
  /** 合約原文佐證 */
  snippet: string
  /** 信心分數 0~1 */
  confidence: number
  /** 雙來源(雙模型/雙次)是否一致 */
  agreement: boolean
}

export interface ParseContractResponse {
  source: 'mock' | 'dashscope' | 'openai' | 'dual'
  models: string[]
  filename: string
  extractedChars: number
  fields: ParseField[]
}

export interface HealthResponse {
  ok: boolean
  llm: 'mock' | 'dashscope' | 'openai' | 'dual'
  time: string
}

async function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout>
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('timeout')), ms)
  })
  try {
    return await Promise.race([p, timeout])
  } finally {
    clearTimeout(timer!)
  }
}

/** 後端是否在線 (用於 UI 顯示徽章) */
export async function getHealth(): Promise<HealthResponse | null> {
  try {
    const res = await withTimeout(fetch(`${apiBase()}/health`), 2500)
    if (!res.ok) return null
    return (await res.json()) as HealthResponse
  } catch {
    return null
  }
}

/** 上傳合約 PDF → 後端用 pdf-parse + LLM 解析出規則。失敗時 throw，由呼叫端 fallback。 */
export async function parseContract(file: File): Promise<ParseContractResponse> {
  const form = new FormData()
  form.append('file', file)
  const res = await withTimeout(
    fetch(`${apiBase()}/parse-contract`, { method: 'POST', body: form }),
    35000,
  )
  if (!res.ok) {
    const msg = await res.text().catch(() => '')
    // 帶上 status → 呼叫端可區分「後端拒絕(如非PDF)」vs「網路不可達」
    throw Object.assign(new Error(`parse-contract ${res.status} ${msg}`), { status: res.status })
  }
  return (await res.json()) as ParseContractResponse
}

export interface ProjectSnapshot {
  id: string
  config: unknown
  bbsRows: unknown
}

/** 儲存專案（後端不可達時，呼叫端可改用 localStorage） */
export async function saveProject(payload: ProjectSnapshot): Promise<{ ok: boolean; id: string }> {
  const res = await withTimeout(
    fetch(`${apiBase()}/projects`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),
    8000,
  )
  if (!res.ok) throw new Error(`saveProject ${res.status}`)
  return (await res.json()) as { ok: boolean; id: string }
}

export async function loadProject(id: string): Promise<ProjectSnapshot> {
  const res = await withTimeout(fetch(`${apiBase()}/projects/${encodeURIComponent(id)}`), 8000)
  if (!res.ok) throw new Error(`loadProject ${res.status}`)
  return (await res.json()) as ProjectSnapshot
}

export interface ProjectListItem {
  id: string
  savedAt: string
}

export async function listProjects(): Promise<ProjectListItem[]> {
  const res = await withTimeout(fetch(`${apiBase()}/projects`), 6000)
  if (!res.ok) throw new Error(`listProjects ${res.status}`)
  return (await res.json()) as ProjectListItem[]
}

// ---- 工地進度同步 (辦公室↔現場閉環) ----
export type ProgressMap = Record<string, boolean>

export async function getProgress(projectId: string): Promise<ProgressMap> {
  const res = await withTimeout(
    fetch(`${apiBase()}/progress/${encodeURIComponent(projectId)}`),
    6000,
  )
  if (!res.ok) throw new Error(`getProgress ${res.status}`)
  const json = (await res.json()) as { progress?: ProgressMap }
  return json.progress ?? {}
}

export async function putProgress(projectId: string, progress: ProgressMap): Promise<void> {
  const res = await withTimeout(
    fetch(`${apiBase()}/progress/${encodeURIComponent(projectId)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ progress }),
    }),
    8000,
  )
  if (!res.ok) throw new Error(`putProgress ${res.status}`)
}
