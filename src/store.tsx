import React, {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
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
  BarShape,
} from './types'
import { PRICE_BOOK, REBAR_UNIT_WEIGHT, floorColor } from './lib/constants'
import { computeDerived, detectConflicts } from './lib/calc'
import { BBS_ROWS, DEFAULT_CONFIG, POST_INSTALLED_ITEMS } from './data/mock'
import * as api from './lib/api'
import type { ParseField, ParseFieldKey, ProgressMap } from './lib/api'
import { parseItemParam } from './lib/qr'
import {
  compareOptimization,
  optimizedToCuttingPlans,
} from './lib/optimizer'
import type { OptiComparison, OptimizeOptions } from './lib/optimizer'
import OptimizerWorker from './lib/optimizer.worker?worker&inline'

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

/** 各樓層工地進度 (辦公室↔現場閉環的衍生指標) */
export interface FloorProgress {
  floor: string
  done: number
  total: number
  pct: number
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

/** BBS 列的可編輯欄位 — upsert 時自動補 單位重/總重/色碼/id */
export interface BbsRowDraft {
  id?: string
  member: string
  floor: string
  rebarSize: RebarSize
  shape: BarShape
  cutLength_mm: number
  quantity: number
}

interface OptibarContextValue {
  config: ProjectConfig
  price: PriceBook
  bbsRows: BbsRow[]
  postItems: PostInstalledItem[]
  cuttingPlans: CuttingPlan[]
  metrics: DerivedMetrics
  conflicts: RuleConflict[]
  /** 真實裁切最佳化 (Web Worker 非同步求解；合約規則驅動) */
  optimization: OptiComparison
  /** worker 計算中 (大料單時 UI 顯示計算指示) */
  optimizing: boolean
  // 導覽
  tab: TabKey
  setTab: (t: TabKey) => void
  // 掃 QR 深連結
  scannedItemId: string | null
  scannedScene: 'cut' | 'post'
  clearScanned: () => void
  // 後端
  health: api.HealthResponse | null
  // 合約解析 (防幻覺複核流)
  contract: ContractState
  parseContractFile: (file: File) => Promise<void>
  pendingParse: PendingParse | null
  applyParse: (keys: ParseFieldKey[]) => void
  dismissParse: () => void
  // BBS 料單 (可編輯)
  setBbsRows: (rows: BbsRow[]) => void
  importBbsRows: (rows: BbsRow[], skipped: number) => void
  upsertBbsRow: (draft: BbsRowDraft) => void
  deleteBbsRow: (id: string) => void
  // 植筋 (可編輯)
  upsertPostItem: (item: Omit<PostInstalledItem, 'visualColorCode'> & { visualColorCode?: string }) => void
  deletePostItem: (id: string) => void
  // 工地進度 (現場回報 → 辦公室)
  progress: ProgressMap
  markDone: (ids: string[], done: boolean) => void
  toggleDone: (id: string) => void
  progressByFloor: FloorProgress[]
  // 合約規則
  setContractRule: <K extends keyof ContractRules>(key: K, value: ContractRules[K]) => void
  setOverrideRate: (rate: number) => void
  setAiRate: (rate: number) => void
  resetConfig: () => void
  // 多專案
  projectsList: api.ProjectListItem[]
  refreshProjects: () => Promise<void>
  switchProject: (id: string) => Promise<void>
  saveProjectAs: (id: string) => Promise<void>
  saveProject: () => Promise<void>
  loadProject: () => Promise<void>
  // 提示
  toasts: Toast[]
  notify: (msg: string, tone?: Tone) => void
  dismissToast: (id: number) => void
}

const OptibarContext = createContext<OptibarContextValue | null>(null)

const delay = (ms: number) => new Promise((r) => setTimeout(r, ms))
const KERF_MM = 3 // 每刀切口損耗 (mm)

const lsProjectKey = (id: string) => `optibar:project:${id}`
const lsProgressKey = (id: string) => `optibar:progress:${id}`

function rulesOf(config: ProjectConfig): OptimizeOptions {
  return {
    rules: {
      overlapMultiplier: config.contractRules.overlapMultiplier,
      mandatoryCouplerSize: config.contractRules.mandatoryCouplerSize,
      noSpliceZone: config.contractRules.noSpliceZone,
    },
    kerf_mm: KERF_MM,
  }
}

export function OptibarProvider({ children }: { children: React.ReactNode }) {
  const [config, setConfig] = useState<ProjectConfig>(DEFAULT_CONFIG)
  const [bbsRows, setBbsRowsState] = useState<BbsRow[]>(BBS_ROWS)
  const [postItems, setPostItems] = useState<PostInstalledItem[]>(POST_INSTALLED_ITEMS)
  const [progress, setProgress] = useState<ProgressMap>({})
  const [tab, setTab] = useState<TabKey>('dashboard')
  const [scannedItemId, setScannedItemId] = useState<string | null>(null)
  const [scannedScene, setScannedScene] = useState<'cut' | 'post'>('cut')
  const [health, setHealth] = useState<api.HealthResponse | null>(null)
  const [projectsList, setProjectsList] = useState<api.ProjectListItem[]>([])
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

  // ---- 提示 ----
  const notify = (msg: string, tone: Tone = 'neutral') => {
    const id = ++toastId.current
    setToasts((t) => [...t, { id, msg, tone }])
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3800)
  }
  const dismissToast = (id: number) => setToasts((t) => t.filter((x) => x.id !== id))

  // ==========================================================================
  // 裁切最佳化 — Web Worker 非同步求解 (合約規則驅動；sync fallback)
  // ==========================================================================
  const [optimization, setOptimization] = useState<OptiComparison>(() =>
    compareOptimization(BBS_ROWS, PRICE_BOOK.rebarPerKg, rulesOf(DEFAULT_CONFIG)),
  )
  const [optimizing, setOptimizing] = useState(false)
  const workerRef = useRef<Worker | null>(null)
  const reqIdRef = useRef(0)

  const optsKey = `${config.contractRules.overlapMultiplier}|${config.contractRules.mandatoryCouplerSize}|${config.contractRules.noSpliceZone}`

  useEffect(() => {
    // debounce：滑桿拖曳時不轟炸 worker
    const timer = setTimeout(() => {
      const reqId = ++reqIdRef.current
      const opts = rulesOf(config)
      try {
        if (!workerRef.current) workerRef.current = new OptimizerWorker()
        const w = workerRef.current
        setOptimizing(true)
        const onMsg = (e: MessageEvent) => {
          if (e.data?.reqId !== reqId) return // stale
          w.removeEventListener('message', onMsg)
          setOptimizing(false)
          if (e.data.ok) setOptimization(e.data.result)
          else setOptimization(compareOptimization(bbsRows, price.rebarPerKg, opts))
        }
        w.addEventListener('message', onMsg)
        w.postMessage({ reqId, rows: bbsRows, pricePerKg: price.rebarPerKg, opts })
      } catch {
        // worker 不可用 (極舊瀏覽器) → 主執行緒同步算
        setOptimizing(false)
        setOptimization(compareOptimization(bbsRows, price.rebarPerKg, rulesOf(config)))
      }
    }, 200)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bbsRows, optsKey, price.rebarPerKg])

  useEffect(() => () => workerRef.current?.terminate(), [])

  const cuttingPlans = useMemo(
    () => optimizedToCuttingPlans(optimization.optimized, 6),
    [optimization],
  )

  const metrics = useMemo(
    () => computeDerived(config, bbsRows, postItems, price),
    [config, bbsRows, postItems, price],
  )
  const conflicts = useMemo(() => detectConflicts(config, bbsRows), [config, bbsRows])

  // ==========================================================================
  // 後端健康輪詢 (15s + 視窗聚焦)；offline→online 時補推進度
  // ==========================================================================
  const healthRef = useRef<api.HealthResponse | null>(null)
  const progressRef = useRef<ProgressMap>({})
  const configRef = useRef(config)
  useEffect(() => {
    progressRef.current = progress
  }, [progress])
  useEffect(() => {
    configRef.current = config
  }, [config])

  useEffect(() => {
    let alive = true
    const check = async () => {
      const h = await api.getHealth()
      if (!alive) return
      const wasOffline = !healthRef.current
      healthRef.current = h
      setHealth(h)
      if (h && wasOffline) {
        // 剛恢復連線：把本地進度補推上去、刷新專案清單
        api.putProgress(configRef.current.projectId, progressRef.current).catch(() => {})
        api.listProjects().then((l) => alive && setProjectsList(l)).catch(() => {})
      }
    }
    void check()
    const iv = setInterval(check, 15000)
    const onFocus = () => void check()
    window.addEventListener('focus', onFocus)
    return () => {
      alive = false
      clearInterval(iv)
      window.removeEventListener('focus', onFocus)
    }
  }, [])

  // 掃 QR 深連結進場
  useEffect(() => {
    const parsed = parseItemParam(typeof location !== 'undefined' ? location.search : '')
    if (parsed) {
      setScannedItemId(parsed.rowId)
      setScannedScene(parsed.scene === 'post' ? 'post' : 'cut')
      setTab('mobile')
    }
  }, [])

  // ==========================================================================
  // 工地進度 — localStorage 永存 + 後端 debounced 同步 (離線排隊)
  // ==========================================================================
  // 初載：先 localStorage，再嘗試後端覆蓋
  useEffect(() => {
    const id = config.projectId
    try {
      const raw = localStorage.getItem(lsProgressKey(id))
      if (raw) setProgress(JSON.parse(raw))
    } catch {
      /* noop */
    }
    api
      .getProgress(id)
      .then((p) => {
        if (Object.keys(p).length > 0) setProgress(p)
      })
      .catch(() => {})
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const pushTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const persistProgress = (next: ProgressMap) => {
    const id = configRef.current.projectId
    try {
      localStorage.setItem(lsProgressKey(id), JSON.stringify(next))
    } catch {
      /* noop */
    }
    if (pushTimer.current) clearTimeout(pushTimer.current)
    pushTimer.current = setTimeout(() => {
      api.putProgress(id, next).catch(() => {
        /* 離線：localStorage 已存，恢復連線時由健康輪詢補推 */
      })
    }, 800)
  }

  const markDone = (ids: string[], done: boolean) => {
    setProgress((p) => {
      const next = { ...p }
      for (const id of ids) {
        if (done) next[id] = true
        else delete next[id]
      }
      persistProgress(next)
      return next
    })
  }
  const toggleDone = (id: string) => markDone([id], !progress[id])

  const progressByFloor = useMemo<FloorProgress[]>(() => {
    const tally = new Map<string, { done: number; total: number }>()
    const add = (floor: string, done: boolean) => {
      const t = tally.get(floor) ?? { done: 0, total: 0 }
      t.total += 1
      if (done) t.done += 1
      tally.set(floor, t)
    }
    for (const r of bbsRows) add(r.floor, !!progress[r.id])
    for (const it of postItems) add(it.floor, !!progress[it.id])
    return [...tally.entries()]
      .map(([floor, t]) => ({
        floor,
        done: t.done,
        total: t.total,
        pct: t.total > 0 ? Math.round((t.done / t.total) * 100) : 0,
      }))
      .sort((a, b) => a.floor.localeCompare(b.floor))
  }, [bbsRows, postItems, progress])

  // ==========================================================================
  // 合約解析 (防幻覺：解析→待複核→人工套用)
  // ==========================================================================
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
        setContract({ name: file.name, status: 'error', source: '', extractedChars: 0 })
        notify('解析失敗：請上傳有效的合約 PDF 檔', 'danger')
      } else {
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

  // ==========================================================================
  // BBS 料單編輯
  // ==========================================================================
  const setBbsRows = (rows: BbsRow[]) => setBbsRowsState(rows)
  const importBbsRows = (rows: BbsRow[], skipped: number) => {
    if (rows.length === 0) {
      notify('匯入失敗：未讀到有效料項，請檢查欄位 (構件/號數/支數)', 'danger')
      return
    }
    setBbsRowsState(rows)
    notify(`已匯入 ${rows.length} 筆料項${skipped ? ` (略過 ${skipped} 筆)` : ''}`, 'good')
  }

  const upsertBbsRow = (draft: BbsRowDraft) => {
    setBbsRowsState((rows) => {
      const unit = REBAR_UNIT_WEIGHT[draft.rebarSize]
      const totalWeight_kg =
        Math.round((draft.cutLength_mm / 1000) * unit * draft.quantity * 10) / 10
      const full: BbsRow = {
        id: draft.id ?? nextRowId(rows),
        member: draft.member,
        floor: draft.floor,
        rebarSize: draft.rebarSize,
        shape: draft.shape,
        cutLength_mm: draft.cutLength_mm,
        quantity: draft.quantity,
        unitWeight_kg_per_m: unit,
        totalWeight_kg,
        colorCode: floorColor(draft.floor).hex,
      }
      const idx = rows.findIndex((r) => r.id === full.id)
      if (idx >= 0) {
        const next = rows.slice()
        next[idx] = full
        return next
      }
      return [...rows, full]
    })
  }

  const deleteBbsRow = (id: string) => {
    setBbsRowsState((rows) => rows.filter((r) => r.id !== id))
    // 同步清掉進度紀錄
    setProgress((p) => {
      if (!(id in p)) return p
      const next = { ...p }
      delete next[id]
      persistProgress(next)
      return next
    })
  }

  // ==========================================================================
  // 植筋編輯
  // ==========================================================================
  const upsertPostItem: OptibarContextValue['upsertPostItem'] = (item) => {
    setPostItems((items) => {
      const full: PostInstalledItem = {
        ...item,
        visualColorCode: item.visualColorCode ?? floorColor(item.floor).hex,
      }
      const idx = items.findIndex((x) => x.id === full.id)
      if (idx >= 0) {
        const next = items.slice()
        next[idx] = full
        return next
      }
      return [...items, full]
    })
  }
  const deletePostItem = (id: string) => {
    setPostItems((items) => items.filter((x) => x.id !== id))
    setProgress((p) => {
      if (!(id in p)) return p
      const next = { ...p }
      delete next[id]
      persistProgress(next)
      return next
    })
  }

  // ==========================================================================
  // 多專案 — 後端優先、localStorage fallback
  // ==========================================================================
  const snapshot = () => ({
    id: configRef.current.projectId,
    config: configRef.current,
    bbsRows,
    postItems,
    progress: progressRef.current,
  })

  const refreshProjects = async () => {
    try {
      setProjectsList(await api.listProjects())
    } catch {
      // 離線：掃 localStorage
      const list: api.ProjectListItem[] = []
      try {
        for (let i = 0; i < localStorage.length; i++) {
          const k = localStorage.key(i)
          if (k?.startsWith('optibar:project:'))
            list.push({ id: k.slice('optibar:project:'.length), savedAt: '' })
        }
      } catch {
        /* noop */
      }
      setProjectsList(list)
    }
  }
  useEffect(() => {
    void refreshProjects()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const applySnapshot = (snap: {
    config?: unknown
    bbsRows?: unknown
    postItems?: unknown
    progress?: unknown
  }) => {
    if (snap.config) setConfig(snap.config as ProjectConfig)
    if (Array.isArray(snap.bbsRows)) setBbsRowsState(snap.bbsRows as BbsRow[])
    if (Array.isArray(snap.postItems)) setPostItems(snap.postItems as PostInstalledItem[])
    if (snap.progress && typeof snap.progress === 'object')
      setProgress(snap.progress as ProgressMap)
  }

  const saveProject = async () => {
    const payload = snapshot()
    try {
      await api.saveProject(payload)
      notify('專案已儲存到後端', 'good')
      void refreshProjects()
    } catch {
      try {
        localStorage.setItem(lsProjectKey(payload.id), JSON.stringify(payload))
        notify('後端離線，已儲存到本機瀏覽器', 'steel')
        void refreshProjects()
      } catch {
        notify('儲存失敗', 'danger')
      }
    }
  }

  const loadProject = async () => switchProject(config.projectId)

  const switchProject = async (id: string) => {
    try {
      const snap = await api.loadProject(id)
      applySnapshot(snap as unknown as Record<string, unknown>)
      // 進度另存於 progress store，優先取
      api.getProgress(id).then((p) => {
        if (Object.keys(p).length > 0) setProgress(p)
      }).catch(() => {})
      notify(`已載入專案 ${id}`, 'good')
      return
    } catch {
      const raw = localStorage.getItem(lsProjectKey(id))
      if (raw) {
        try {
          applySnapshot(JSON.parse(raw))
          notify(`已從本機載入專案 ${id}`, 'good')
          return
        } catch {
          /* fallthrough */
        }
      }
      notify(`查無專案 ${id} 的存檔`, 'neutral')
    }
  }

  const saveProjectAs = async (id: string) => {
    const trimmed = id.trim()
    if (!trimmed) {
      notify('專案編號不可為空', 'danger')
      return
    }
    setConfig((c) => ({ ...c, projectId: trimmed }))
    // 等 state 更新後存檔 (用覆寫過的 snapshot)
    await delay(0)
    const payload = { ...snapshot(), id: trimmed, config: { ...configRef.current, projectId: trimmed } }
    try {
      await api.saveProject(payload)
      notify(`已另存為專案 ${trimmed}`, 'good')
    } catch {
      try {
        localStorage.setItem(lsProjectKey(trimmed), JSON.stringify(payload))
        notify(`後端離線，已另存到本機：${trimmed}`, 'steel')
      } catch {
        notify('另存失敗', 'danger')
      }
    }
    void refreshProjects()
  }

  const value: OptibarContextValue = {
    config,
    price,
    bbsRows,
    postItems,
    cuttingPlans,
    metrics,
    conflicts,
    optimization,
    optimizing,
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
    upsertBbsRow,
    deleteBbsRow,
    upsertPostItem,
    deletePostItem,
    progress,
    markDone,
    toggleDone,
    progressByFloor,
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
    projectsList,
    refreshProjects,
    switchProject,
    saveProjectAs,
    saveProject,
    loadProject,
    toasts,
    notify,
    dismissToast,
  }

  return <OptibarContext.Provider value={value}>{children}</OptibarContext.Provider>
}

function nextRowId(rows: BbsRow[]): string {
  let max = 0
  for (const r of rows) {
    const m = /^M(\d+)$/.exec(r.id)
    if (m) max = Math.max(max, Number(m[1]))
  }
  return `M${String(max + 1).padStart(2, '0')}`
}

export function useOptibar(): OptibarContextValue {
  const ctx = useContext(OptibarContext)
  if (!ctx) throw new Error('useOptibar 必須在 <OptibarProvider> 內使用')
  return ctx
}
