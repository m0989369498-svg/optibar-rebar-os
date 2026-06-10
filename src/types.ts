// ============================================================================
// OptiBar 智鋼精算 — 核心領域型別 (Domain Types)
// 三個畫面（Dashboard / BBS / SiteMobile）共用此契約。
// ============================================================================

export type RebarSize = '#3' | '#4' | '#5' | '#6' | '#7' | '#8' | '#9' | '#10' | '#11'

/** 母材長度 (公尺)。台灣常見 12M / 15M。 */
export type StockLength = 12 | 15

export type NoSpliceZone = 'middle_third' | 'support_face' | 'none'

// ---------------------------------------------------------------------------
// 3.1 專案合約與法規約束 (Contract & Rule Schema)
// ---------------------------------------------------------------------------
export interface ContractRules {
  /** 合約允許最大耗損率 (%) */
  maxWastePercentage: number
  /** 大於等於此號數強制使用續接器 (coupler) */
  mandatoryCouplerSize: RebarSize
  /** 禁接區域 */
  noSpliceZone: NoSpliceZone
  /** 搭接長度乘數 (xd)，例如 40 代表 40d */
  overlapMultiplier: number
}

export interface PostInstalledRules {
  /** 植筋標準 (公會或品牌) */
  standard: string
  /** AI 預判碰筋耗損率 (%) */
  aiCongestionRate: number
  /** 用戶手動覆寫碰筋耗損率 (%) */
  userOverrideRate: number
}

export interface ProjectConfig {
  projectId: string
  projectName: string
  contractRules: ContractRules
  postInstalledRules: PostInstalledRules
}

// ---------------------------------------------------------------------------
// 3.2 植筋專屬計算數據 (Post-Installed Data Model)
// ---------------------------------------------------------------------------
export interface PostInstalledItem {
  id: string
  rebarSize: RebarSize
  /** 混凝土強度 (kgf/cm² 或 MPa，依專案，本 mock 以數字呈現) */
  concreteStrength: number
  /** 系統推算鑽孔深度 (mm) */
  calculatedDrillDepth_mm: number
  /** 外露搭接長度 (mm) */
  exposedLength_mm: number
  /** 單孔藥劑需求量 (ml) */
  requiredChemical_ml: number
  /** 樓層/區域防呆色碼 */
  visualColorCode: string
  /** 樓層標籤 (例如 2F) */
  floor: string
  /** 此型別總孔數 */
  holeCount: number
  /** 區域/構件描述 */
  zone: string
}

// ---------------------------------------------------------------------------
// 鋼筋裁切 / BBS (Bar Bending Schedule)
// ---------------------------------------------------------------------------
export type HookType = 'none' | 'hook_90' | 'hook_135' | 'hook_180'

export interface BarShape {
  /** 形狀代碼 (例如 S01) */
  code: string
  /** 形狀文字描述 */
  label: string
  /** 是否含彎鉤 */
  hook: HookType
  /** 簡易示意 SVG path 友善的折點 (相對) — 供現場端繪製 */
  segments?: number[]
}

export interface BbsRow {
  id: string
  /** 構件 (例如 B1 大樑) */
  member: string
  floor: string
  rebarSize: RebarSize
  shape: BarShape
  /** 單支長度 (mm) */
  cutLength_mm: number
  /** 支數 */
  quantity: number
  /** 單位重 (kg/m) */
  unitWeight_kg_per_m: number
  /** 總重 (kg) — 衍生 */
  totalWeight_kg: number
  /** 防呆色碼 (依樓層) */
  colorCode: string
}

/** 單一母材的裁切結果 (裝箱) — 現場端彩色裁切圖用 */
export interface CutPiece {
  length_mm: number
  /** 此段用途標籤 */
  label: string
  /** 是否為剩料 */
  isOffcut: boolean
  /** 段末彎鉤 */
  hook: HookType
  colorCode: string
}

export interface CuttingPlan {
  id: string
  rebarSize: RebarSize
  /** 母材長度 (mm) */
  stockLength_mm: number
  member: string
  floor: string
  pieces: CutPiece[]
  /** 此母材剩料長度 (mm) */
  offcut_mm: number
  /** 此母材利用率 (%) */
  utilization: number
}

// ---------------------------------------------------------------------------
// 樓層色碼系統 (Floor color-coding for 防呆)
// ---------------------------------------------------------------------------
export interface FloorColor {
  floor: string
  label: string
  /** 主底色 */
  hex: string
  /** 文字顏色 (對比) */
  textHex: string
}

// ---------------------------------------------------------------------------
// 衍生指標 (Derived metrics) — store 即時計算，跨畫面連動
// ---------------------------------------------------------------------------
export interface DerivedMetrics {
  /** 採用的碰筋耗損率 (%)：override 優先 */
  effectiveCongestionRate: number
  /** AI 建議率 (%) */
  aiCongestionRate: number
  /** 植筋總孔數 */
  totalHoles: number
  /** 理論總藥劑 (ml) — 未含耗損 */
  baseChemical_ml: number
  /** 含耗損後總藥劑 (ml) */
  totalChemical_ml: number
  /** 藥劑膠管數 (支) — 以 330ml/支 估 */
  cartridges: number
  /** 藥劑成本 (NT$) */
  chemicalCost: number
  /** 鋼筋總重 (kg) */
  totalRebarWeight_kg: number
  /** 傳統工法估算用料 (kg) */
  traditionalWeight_kg: number
  /** OptiBar 最佳化後用料 (kg) */
  optibarWeight_kg: number
  /** 傳統耗損率 (%) */
  traditionalWastePct: number
  /** OptiBar 耗損率 (%) */
  optibarWastePct: number
  /** 鋼筋節省重量 (kg) */
  savedWeight_kg: number
  /** 鋼筋節省金額 (NT$) */
  savedRebarCost: number
  /** 是否超出合約耗損上限 */
  overContractWaste: boolean
}

// ---------------------------------------------------------------------------
// 規則衝突檢測 (Rule conflict engine output)
// ---------------------------------------------------------------------------
export type ConflictLevel = 'error' | 'warn' | 'ok'
export interface RuleConflict {
  id: string
  level: ConflictLevel
  title: string
  detail: string
}

// ---------------------------------------------------------------------------
// ROI 對比資料 (Task 3 — 隨機演算腳本輸出)
// ---------------------------------------------------------------------------
export interface RoiComparisonPoint {
  member: string
  traditional_kg: number
  optibar_kg: number
}
export interface RoiResult {
  points: RoiComparisonPoint[]
  traditionalTotal_kg: number
  optibarTotal_kg: number
  savedWeight_kg: number
  savedCost: number
  savedPct: number
  seed: number
}

/** 單位價格常數 (NT$) — pitch 用估值 */
export interface PriceBook {
  rebarPerKg: number
  chemicalCartridgePrice: number
  chemicalCartridgeVolume_ml: number
}
