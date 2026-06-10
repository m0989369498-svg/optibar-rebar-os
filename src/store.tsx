import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react'
import type {
  BbsRow,
  ContractRules,
  CuttingPlan,
  DerivedMetrics,
  NoSpliceZone,
  PostInstalledItem,
  PriceBook,
  ProjectConfig,
  RebarSize,
  RuleConflict,
} from './types'
import { PRICE_BOOK } from './lib/constants'
import { computeDerived, detectConflicts } from './lib/calc'
import { BBS_ROWS, DEFAULT_CONFIG, POST_INSTALLED_ITEMS } from './data/mock'
import * as api from './lib/api'
import type { ParseField, ParseFieldKey } from './lib/api'
import { parseItemParam } from './lib/qr'
import { compareOptimization, optimizedToCuttingPlans } from './lib/optimizer'
import type { OptiComparison } from './lib/optimizer'

export type TabKey = 'dashboard' | 'bbs' | 'mobile'
export type Tone = 'opti' | 'steel' | 'danger' | 'good' | 'neutral'

export interface Toast {
  id: number
  msg: string
  tone: Tone
}

export type ContractStatus = 'idle' | 'parsing' | 'done' | 'error'
export interface ContractState {
  name: string
  status: ContractStatus
  /** 解析來源：dashscope/openai/mock(後端) 或 simulated-local(離線模擬) */
  source: string
  extractedChars: number
}

/** 待人工複核的解析結果 (尚未套用到 config) */
export interface PendingParse {
  filename: string
  source: string
  models: string[]
  fields: ParseField[]
}

/** 後端不可達時，本地模擬解析出的欄位 (低信心，仍需人複核) */
const SIMULATED_FIELDS: ParseField[] = [
  { key: 'maxWastePercentage', value: 4.5, snippet: '(後端離線，本地推估)', confidence: 0.4, agreement: true },
  { key: 'mandatoryCouplerSize', value: '#8', snippet: '(後端離線，本地推估)', confidence: 0.4, agreement: true },
  { key: 'noSpliceZone', value: 'support_face', snippet: '(後端離線，本地推估)', confidence: 0.4, agreement: true },
  { key: 'overlapMultiplier', value: 40, snippet: '(後端離線，本地推估)', confidence: 0.4, agreement: true },
  { key: 'standard', value: 'Hilti HIT-RE 500 V4', snippet: '(後端離線，本地推估)', confidence: 0.4, agreement: true },
  { key: 'aiCongestionRate', value: 8.0, snippet: '(後端離線，本地推估)', confidence: 0.4, agreement: true },
]

interface OptibarContextValue {
  config: ProjectConfig
  price: PriceBook
  bbsRows: BbsRow[]
  postItems: PostInstalledItem[]
  cuttingPlans: CuttingPlan[]
  metrics: DerivedMetrics
  conflicts: RuleConflict[]
  optimization: OptiComparison
  // 導覽
  tab: TabKey
  setTab: (t: TabKey) => void
  // 掃 QR 深連結進場：聚焦的料項 id 與場景
  scannedItemId: string | null
  scannedScene: 'cut' | 'post'
  clearScanned: () => void
  // 後端狀態
  health: api.HealthResponse | null
  // 合約上傳/解析 (防幻覺：解析→待複核→人工套用)
  contract: ContractState
  parseContractFile: (file: File) => Promise<void>
  pendingParse: PendingParse | null
  applyParse: (keys: ParseFieldKey[]) => void
  dismissParse: () => void
  // 料單
  setBbsRows: (rows: BbsRow[]) => void
  importBbsRows: (rows: BbsRow[], skipped: number) => void
  // 合約規則編輯
  setContractRule: <K extends keyof ContractRules>(key: K, value: ContractRules[K]) => void
  setOverrideRate: (rate: number) => void
  setAiRate: (rate: number) => void
  resetConfig: () => void
  // 持久化
  saveProject: () => Promise<void>
  loadProject: () => Promise<void>
  // 提示
  toasts: Toast[]
  notify: (msg: string, tone?: Tone) => void
  dismissToast: (id: number) => void
}

const OptibarContext = createContext<OptibarContextValue | null>(null)

const delay = (ms: number) => new Promise((r) => setTimeout(r, ms))

export function OptibarProvider({ children }: { children: React.ReactNode }) {
  const [config, setConfig] = useState<ProjectConfig>(DEFAULT_CONFIG)
  const [bbsRows, setBbsRowsState] = useState<BbsRow[]>(BBS_ROWS)
  const [tab, setTab] = useState<TabKey>('dashboard')
  const [scannedItemId, setScannedItemId] = useState<string | null>(null)
  const [scannedScene, setScannedScene] = useState<'cut' | 'post'>('cut')
  const [health, setHealth] = useState<api.HealthResponse | null>(null)
  const [contract, setContract] = useState<ContractState>({
    name: '',
    status: 'idle',
    source: '',
    extractedChars: 0,
  })
  const [pendingParse, setPendingParse] = useState<PendingParse | null>(null)
  const [toasts, setToasts] = useState<Toast[]>([])
  const toastId = useRef(0)
  const price = PRICE_BOOK

  // 後端健康檢查 (決定徽章顯示)
  useEffect(() => {
    let alive = true
    api.getHealth().then((h) => alive && setHealth(h))
    return () => {
      alive = false
    }
  }, [])

  // 掃 QR 進場：解析 ?item= → 跳到現場端並聚焦該料項
  useEffect(() => {
    const parsed = parseItemParam(typeof location !== 'undefined' ? location.search : '')
    if (parsed) {
      setScannedItemId(parsed.rowId)
      setScannedScene(parsed.scene === 'post' ? 'post' : 'cut')
      setTab('mobile')
    }
  }, [])

  const metrics = useMemo(
    () => computeDerived(config, bbsRows, POST_INSTALLED_ITEMS, price),
    [config, bbsRows, price],
  )
  const conflicts = useMemo(() => detectConflicts(config, bbsRows), [config, bbsRows])

  // 真實裁切最佳化：由 BBS 料單即時求解 (傳統 vs OptiBar)
  const optimization = useMemo(
    () => compareOptimization(bbsRows, price.rebarPerKg),
    [bbsRows, price],
  )
  // 現場端裁切圖直接用最佳化結果的母材
  const cuttingPlans = useMemo(
    () => optimizedToCuttingPlans(optimization.optimized, 6),
    [optimization],
  )

  // ---- 提示 ----
  const notify = (msg: string, tone: Tone = 'neutral') => {
    const id = ++toastId.current
    setToasts((t) => [...t, { id, msg, tone }])
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3800)
  }
  const dismissToast = (id: number) => setToasts((t) => t.filter((x) => x.id !== id))

  // ---- 合約規則：把「人工複核後勾選的欄位」寫入 config (防幻覺關鍵：不自動套用) ----
  const applyFields = (fields: ParseField[]) =>
    setConfig((c) => {
      const cr = { ...c.contractRules }
      const pr = { ...c.postInstalledRules }
      for (const f of fields) {
        switch (f.key) {
          case 'maxWastePercentage':
            cr.maxWastePercentage = Number(f.value)
            break
          case 'overlapMultiplier':
            cr.overlapMultiplier = Number(f.value)
            break
          case 'mandatoryCouplerSize':
            cr.mandatoryCouplerSize = f.value as RebarSize
            break
          case 'noSpliceZone':
            cr.noSpliceZone = f.value as NoSpliceZone
            break
          case 'standard':
            pr.standard = String(f.value)
            break
          case 'aiCongestionRate':
            pr.aiCongestionRate = Number(f.value)
            break
        }
      }
      return { ...c, contractRules: cr, postInstalledRules: pr }
    })

  const applyParse = (keys: ParseFieldKey[]) => {
    if (!pendingParse) return
    const chosen = pendingParse.fields.filter((f) => keys.includes(f.key))
    if (chosen.length === 0) {
      notify('未勾選任何欄位', 'neutral')
      return
    }
    applyFields(chosen)
    setPendingParse(null)
    notify(`已複核並套用 ${chosen.length} 項規則`, 'good')
  }
  const dismissParse = () => {
    setPendingParse(null)
    notify('已取消，未套用任何解析結果', 'neutral')
  }

  // ---- 上傳並解析合約 (解析→待人工複核，不自動套用) ----
  const parseContractFile = async (file: File) => {
    setContract({ name: file.name, status: 'parsing', source: '', extractedChars: 0 })
    setPendingParse(null)
    try {
      const res = await api.parseContract(file)
      setContract({
        name: res.filename || file.name,
        status: 'done',
        source: res.source,
        extractedChars: res.extractedChars,
      })
      setPendingParse({
        filename: res.filename || file.name,
        source: res.source,
        models: res.models,
        fields: res.fields,
      })
      notify('合約解析完成，請複核佐證與信心後再套用', 'opti')
    } catch (e) {
      const status = (e as { status?: number })?.status
      if (status === 400 || status === 413 || status === 415) {
        // 後端明確拒絕檔案（非 PDF / 太大 / 格式不符）→ 明確錯誤，不假裝成功
        setContract({ name: file.name, status: 'error', source: '', extractedChars: 0 })
        notify('解析失敗：請上傳有效的合約 PDF 檔', 'danger')
      } else {
        // 網路不可達（例如雙擊 file:// 無後端）→ 本地模擬，仍需人複核
        await delay(1000)
        setContract({ name: file.name, status: 'done', source: 'simulated-local', extractedChars: 0 })
        setPendingParse({
          filename: file.name,
          source: 'simulated-local',
          models: ['本地模擬'],
          fields: SIMULATED_FIELDS,
        })
        notify('後端離線：已用本地推估，請務必複核後再套用', 'steel')
      }
    }
  }

  const setBbsRows = (rows: BbsRow[]) => setBbsRowsState(rows)
  const importBbsRows = (rows: BbsRow[], skipped: number) => {
    if (rows.length === 0) {
      notify('匯入失敗：未讀到有效料項，請檢查欄位 (構件/號數/支數)', 'danger')
      return
    }
    setBbsRowsState(rows)
    notify(`已匯入 ${rows.length} 筆料項${skipped ? ` (略過 ${skipped} 筆)` : ''}`, 'good')
  }

  // ---- 持久化 (後端優先，退回 localStorage) ----
  const lsKey = (id: string) => `optibar:project:${id}`
  const saveProject = async () => {
    const payload = { id: config.projectId, config, bbsRows }
    try {
      await api.saveProject(payload)
      notify('專案已儲存到後端', 'good')
    } catch {
      try {
        localStorage.setItem(lsKey(config.projectId), JSON.stringify(payload))
        notify('後端離線，已儲存到本機瀏覽器', 'steel')
      } catch {
        notify('儲存失敗', 'danger')
      }
    }
  }
  const loadProject = async () => {
    try {
      const snap = await api.loadProject(config.projectId)
      if (snap.config) setConfig(snap.config as ProjectConfig)
      if (Array.isArray(snap.bbsRows)) setBbsRowsState(snap.bbsRows as BbsRow[])
      notify('已從後端載入專案', 'good')
    } catch {
      const raw = localStorage.getItem(lsKey(config.projectId))
      if (!raw) {
        notify('查無已儲存的專案', 'neutral')
        return
      }
      try {
        const snap = JSON.parse(raw)
        if (snap.config) setConfig(snap.config)
        if (Array.isArray(snap.bbsRows)) setBbsRowsState(snap.bbsRows)
        notify('已從本機瀏覽器載入專案', 'good')
      } catch {
        notify('載入失敗：資料毀損', 'danger')
      }
    }
  }

  const value: OptibarContextValue = {
    config,
    price,
    bbsRows,
    postItems: POST_INSTALLED_ITEMS,
    cuttingPlans,
    metrics,
    conflicts,
    optimization,
    tab,
    setTab,
    scannedItemId,
    scannedScene,
    clearScanned: () => setScannedItemId(null),
    health,
    contract,
    parseContractFile,
    pendingParse,
    applyParse,
    dismissParse,
    setBbsRows,
    importBbsRows,
    setContractRule: (key, val) =>
      setConfig((c) => ({ ...c, contractRules: { ...c.contractRules, [key]: val } })),
    setOverrideRate: (rate) =>
      setConfig((c) => ({
        ...c,
        postInstalledRules: { ...c.postInstalledRules, userOverrideRate: rate },
      })),
    setAiRate: (rate) =>
      setConfig((c) => ({
        ...c,
        postInstalledRules: { ...c.postInstalledRules, aiCongestionRate: rate },
      })),
    resetConfig: () => setConfig(DEFAULT_CONFIG),
    saveProject,
    loadProject,
    toasts,
    notify,
    dismissToast,
  }

  return <OptibarContext.Provider value={value}>{children}</OptibarContext.Provider>
}

export function useOptibar(): OptibarContextValue {
  const ctx = useContext(OptibarContext)
  if (!ctx) throw new Error('useOptibar 必須在 <OptibarProvider> 內使用')
  return ctx
}
