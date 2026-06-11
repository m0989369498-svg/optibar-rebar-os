// ============================================================================
// OptiBar 智鋼精算 — 合約規則驅動的鋼筋一維下料引擎 (1D Cutting Stock Solver)
// ----------------------------------------------------------------------------
// 核心：一維裝箱 (bin packing)。母材 = bin，需求件 = item。
//   - 拆段 (splice)：超過 15M 母材的超長料「物理上必拆」。兩種模式
//     (optimize / naive) 都套同一套合約規則拆段，對比才公平：
//       * 號數 ≥ 強制續接號數 → 機械續接器 (coupler)，不加搭接長。
//       * 否則 → 搭接 (lap)，每個接頭加 round(直徑 × 搭接乘數) mm。
//       * 接點避開禁接區 (跨中 1/3 / 支承面)，不可行時退回等分 (決定性)。
//   - kerf：裝箱時段與段之間每道切口消耗 kerf_mm (預設 3)。
//   - optimizeCutting：同號數「跨構件」FFD(First-Fit-Decreasing)，每號數於
//     STOCK_LENGTHS_MM 中選「總廢料最少」的母材長度，之後跑 shrink pass：
//     15M 母材若實際用量 ≤ 12M → 改派 12M (混合母材)。
//   - naiveCutting：同號數但「不跨構件」(每 member 各自裝箱)，不排序
//     first-fit，母材用能容納最長件的最短規格 → 廢料較多，當對照組。
//
// 純 TypeScript，瀏覽器 / Web Worker / node 測試皆可用，零外部相依。
// ============================================================================

import type {
  BbsRow,
  CuttingPlan,
  CutPiece,
  HookType,
  NoSpliceZone,
  RebarSize,
} from '../types'
import {
  REBAR_DIAMETER_MM,
  REBAR_UNIT_WEIGHT,
  floorColor,
  sizeNum,
} from './constants'

// ----------------------------------------------------------------------------
// 常數
// ----------------------------------------------------------------------------

/** 可選母材長度 (mm)。台灣常見 12M / 15M。 */
export const STOCK_LENGTHS_MM: number[] = [12000, 15000]

/** 最長母材 (mm) — 超過此長度的料必拆段。 */
const MAX_STOCK_MM = 15000

/** shrink pass：15M 母材實際用量 ≤ 此值 → 改派 12M。 */
const SHRINK_TO_MM = 12000

/** 預設切口損耗 (kerf, mm)。段與段之間每道切口消耗。 */
const DEFAULT_KERF_MM = 3

/** 剩料補繪門檻 (mm)：CuttingPlan 尾端 offcut 超過此值才補一段可再利用剩料。 */
const OFFCUT_DRAW_THRESHOLD_MM = 200

// ----------------------------------------------------------------------------
// 公開型別 (下游 store / worker 依此接，簽名固定)
// ----------------------------------------------------------------------------

/** 合約拆段規則 (續接/搭接/禁接區) — 由 ProjectConfig.contractRules 餵入。 */
export interface SpliceRules {
  /** 搭接長度乘數 (xd)，例如 40 代表 40d */
  overlapMultiplier: number
  /** 大於等於此號數強制使用續接器 (coupler) */
  mandatoryCouplerSize: RebarSize
  /** 禁接區域 */
  noSpliceZone: NoSpliceZone
}

export interface OptimizeOptions {
  rules?: SpliceRules
  /** 切口損耗 (mm)，預設 3 */
  kerf_mm?: number
}

/** 無 rules 時的預設：超長料仍必拆 (物理約束)，採 40d / #8 / 無禁接區。 */
const DEFAULT_RULES: SpliceRules = {
  overlapMultiplier: 40,
  mandatoryCouplerSize: '#8',
  noSpliceZone: 'none',
}

export interface PackedPiece {
  length_mm: number
  member: string
  floor: string
  hook: HookType
  rebarSize: RebarSize
  /** 拆段接頭型式 (僅拆段段落有值) */
  jointType?: 'lap' | 'coupler'
  /** 拆段段序 (1-based，僅拆段段落有值) */
  segIndex?: number
  /** 拆段總段數 (僅拆段段落有值) */
  segCount?: number
}

export interface OptiBar {
  rebarSize: RebarSize
  stockLength_mm: number
  pieces: PackedPiece[]
  used_mm: number // = sum(pieces.length_mm) + 段間 kerf
  offcut_mm: number // = stockLength_mm - used_mm
  utilization: number // = used_mm / stockLength_mm * 100，四捨五入到 0.1
}

export interface SizeSummary {
  rebarSize: RebarSize
  stockLength_mm: number // 該號數「最多支數」採用的母材長度 (shrink 後可能混長)
  barsUsed: number
  stock_mm: number // = Σ 每支母材自己的 stockLength_mm
  net_mm: number // = 該號數原始需求總長 (Σ L×qty，不含搭接)
  offcut_mm: number // = stock_mm - net_mm - 搭接額外長
  utilization: number // (net_mm + 搭接額外長) / stock_mm * 100 (0.1)
  net_kg: number // net_mm/1000 * 單位重，四捨五入 0.1
  stock_kg: number // stock_mm/1000 * 單位重，四捨五入 0.1
}

export interface OptimizeResult {
  bars: OptiBar[]
  bySize: SizeSummary[]
  net_kg: number // 全部號數淨重總和 (0.1，不含搭接)
  stock_kg: number // 全部號數母材重總和 (0.1)
  barsUsed: number
  wastePct: number // (stock - net - lapExtra)/stock*100 夾限 0..100 (0.1)
  /** 搭接額外鋼料 (kg, 0.1) — 物理必要、非浪費，但要備料 */
  lapExtra_kg: number
  /** 機械續接器顆數 */
  couplerCount: number
}

export interface OptiComparison {
  optimized: OptimizeResult
  traditional: OptimizeResult
  savedWeight_kg: number // traditional.stock_kg - optimized.stock_kg (0.1)
  savedCost: number // savedWeight_kg * rebarPricePerKg，整數
  savedPct: number // savedWeight_kg / traditional.stock_kg * 100 (0.1)
}

// ----------------------------------------------------------------------------
// 數值 helper
// ----------------------------------------------------------------------------

/** 四捨五入到 0.1。 */
function round1(n: number): number {
  return Math.round(n * 10) / 10
}

/** 夾限到 [0, 100]。 */
function clampPct(n: number): number {
  if (!Number.isFinite(n)) return 0
  if (n < 0) return 0
  if (n > 100) return 100
  return n
}

/** 利用率 (%)，四捨五入 0.1 並夾限 0~100。 */
function utilPct(used: number, total: number): number {
  if (total <= 0) return 0
  return clampPct(round1((used / total) * 100))
}

// ----------------------------------------------------------------------------
// 拆段 (splice) — 合約規則驅動
// ----------------------------------------------------------------------------

interface SplicePlan {
  /** 各段長度 (mm，第 2 段起含搭接長) */
  segs: number[]
  jointType: 'lap' | 'coupler'
  /** 每個接頭的搭接長 (mm)；coupler 模式為 0 */
  lap_mm: number
}

/** 禁接區 (開區間) 列表。 */
function forbiddenZones(L: number, zone: NoSpliceZone): Array<[number, number]> {
  switch (zone) {
    case 'middle_third':
      return [[L / 3, (2 * L) / 3]]
    case 'support_face':
      return [
        [0, 0.15 * L],
        [0.85 * L, L],
      ]
    default:
      return []
  }
}

/** 把落在禁接區 (開區間) 的接點推到最近的禁區邊界；等距時取較低邊界 (決定性)。 */
function adjustJoints(joints: number[], L: number, zone: NoSpliceZone): number[] {
  const zones = forbiddenZones(L, zone)
  if (zones.length === 0) return joints
  return joints.map((p) => {
    for (const [lo, hi] of zones) {
      if (p > lo && p < hi) return p - lo <= hi - p ? lo : hi
    }
    return p
  })
}

/**
 * 超長料拆段計畫。L ≤ 15M 不拆 (回傳 null)。
 * - n = 最小整數使 n*15000 ≥ L + (n-1)*lap。
 * - 接點先等分 p_i = i*L/n，再依禁接區推到最近邊界；
 *   推完若任一段 ≤ 0 或 > 15000 → 放棄調整、退回等分 (可行性優先，決定性)。
 * - 第 i 段長 = (p_i - p_{i-1}) + (i>1 ? lap : 0)。
 */
function planSplice(L: number, size: RebarSize, rules: SpliceRules): SplicePlan | null {
  if (L <= MAX_STOCK_MM) return null

  const useCoupler = sizeNum(size) >= sizeNum(rules.mandatoryCouplerSize)
  const lap_mm = useCoupler
    ? 0
    : Math.round(REBAR_DIAMETER_MM[size] * rules.overlapMultiplier)

  // n：最小整數使 n*maxStock >= L + (n-1)*lap (從 2 起算，超長料至少兩段)
  let n = 2
  while (n * MAX_STOCK_MM < L + (n - 1) * lap_mm && n < 1000) n++

  // 接點：先等分，再避禁接區
  const equal: number[] = []
  for (let i = 1; i < n; i++) equal.push((i * L) / n)
  const adjusted = adjustJoints(equal, L, rules.noSpliceZone)

  const segsFrom = (joints: number[]): number[] => {
    const segs: number[] = []
    let prev = 0
    for (let i = 1; i <= n; i++) {
      const p = i < n ? joints[i - 1] : L
      segs.push(p - prev + (i > 1 ? lap_mm : 0))
      prev = p
    }
    return segs
  }

  let segs = segsFrom(adjusted)
  if (segs.some((s) => s <= 0 || s > MAX_STOCK_MM)) segs = segsFrom(equal)

  return { segs, jointType: useCoupler ? 'coupler' : 'lap', lap_mm }
}

// ----------------------------------------------------------------------------
// BBS → 逐支需求 (含拆段展開與搭接/續接器計量)
// ----------------------------------------------------------------------------

interface ExpandedDemands {
  pieces: PackedPiece[]
  /** 各號數原始需求總長 (Σ L×qty, mm，不含搭接) */
  netBySize: Map<RebarSize, number>
  /** 各號數搭接額外長 (Σ (n-1)*lap*qty, mm) */
  lapBySize: Map<RebarSize, number>
  /** 續接器總顆數 (Σ (n-1)*qty) */
  couplerCount: number
}

/**
 * 由 BBS 料單展開成「逐支 (逐段)」需求：依 quantity 展開、
 * 超長料 (>15M) 依合約規則拆段並計量搭接鋼料 / 續接器顆數。
 */
function expandDemands(rows: BbsRow[], rules: SpliceRules): ExpandedDemands {
  const pieces: PackedPiece[] = []
  const netBySize = new Map<RebarSize, number>()
  const lapBySize = new Map<RebarSize, number>()
  let couplerCount = 0

  for (const row of rows) {
    const qty = Math.max(0, Math.floor(row.quantity))
    if (qty === 0) continue
    const size = row.rebarSize
    const L = row.cutLength_mm
    netBySize.set(size, (netBySize.get(size) ?? 0) + L * qty)

    const plan = planSplice(L, size, rules)
    if (!plan) {
      for (let i = 0; i < qty; i++) {
        pieces.push({
          length_mm: L,
          member: row.member,
          floor: row.floor,
          hook: row.shape.hook,
          rebarSize: size,
        })
      }
      continue
    }

    const n = plan.segs.length
    if (plan.jointType === 'coupler') {
      couplerCount += (n - 1) * qty
    } else {
      lapBySize.set(size, (lapBySize.get(size) ?? 0) + plan.lap_mm * (n - 1) * qty)
    }
    for (let i = 0; i < qty; i++) {
      for (let s = 0; s < n; s++) {
        pieces.push({
          length_mm: plan.segs[s],
          member: row.member,
          floor: row.floor,
          hook: s === n - 1 ? row.shape.hook : 'none', // 彎鉤在末段
          rebarSize: size,
          jointType: plan.jointType,
          segIndex: s + 1,
          segCount: n,
        })
      }
    }
  }

  return { pieces, netBySize, lapBySize, couplerCount }
}

// ----------------------------------------------------------------------------
// 一維裝箱核心 (First-Fit，含 kerf)
// ----------------------------------------------------------------------------

/** 裝箱進行中的母材 (含剩餘容量)，最後轉成 OptiBar。 */
interface Bin {
  rebarSize: RebarSize
  stockLength_mm: number
  pieces: PackedPiece[]
  remaining_mm: number
}

function newBin(rebarSize: RebarSize, stockLength_mm: number): Bin {
  return { rebarSize, stockLength_mm, pieces: [], remaining_mm: stockLength_mm }
}

/**
 * First-Fit：把 pieces 逐件放入第一個容量足夠的母材，否則開新母材。
 * 已有件時放入需額外一道切口 (kerf)。
 * 件長 > 母材長度時，該件單獨成一支 (offcut 為負，但呈現時夾限)。
 */
function firstFitPack(
  pieces: PackedPiece[],
  rebarSize: RebarSize,
  stockLength_mm: number,
  kerf_mm: number,
): Bin[] {
  const bins: Bin[] = []
  for (const piece of pieces) {
    let placed = false
    for (const bin of bins) {
      const kerf = bin.pieces.length > 0 ? kerf_mm : 0
      if (bin.remaining_mm >= piece.length_mm + kerf) {
        bin.pieces.push(piece)
        bin.remaining_mm -= piece.length_mm + kerf
        placed = true
        break
      }
    }
    if (!placed) {
      const bin = newBin(rebarSize, stockLength_mm)
      bin.pieces.push(piece)
      bin.remaining_mm -= piece.length_mm
      bins.push(bin)
    }
  }
  return bins
}

/** Bin → OptiBar (計算 used/offcut/utilization；used 含段間 kerf)。 */
function binToOptiBar(bin: Bin, kerf_mm: number): OptiBar {
  const netLen = bin.pieces.reduce((s, p) => s + p.length_mm, 0)
  const used_mm = netLen + Math.max(0, bin.pieces.length - 1) * kerf_mm
  return {
    rebarSize: bin.rebarSize,
    stockLength_mm: bin.stockLength_mm,
    pieces: bin.pieces,
    used_mm,
    offcut_mm: bin.stockLength_mm - used_mm,
    utilization: utilPct(used_mm, bin.stockLength_mm),
  }
}

// ----------------------------------------------------------------------------
// 號數 / 構件分組
// ----------------------------------------------------------------------------

function groupBySize(pieces: PackedPiece[]): Map<RebarSize, PackedPiece[]> {
  const map = new Map<RebarSize, PackedPiece[]>()
  for (const p of pieces) {
    const arr = map.get(p.rebarSize)
    if (arr) arr.push(p)
    else map.set(p.rebarSize, [p])
  }
  return map
}

function groupByMember(pieces: PackedPiece[]): Map<string, PackedPiece[]> {
  const map = new Map<string, PackedPiece[]>()
  for (const p of pieces) {
    const arr = map.get(p.member)
    if (arr) arr.push(p)
    else map.set(p.member, [p])
  }
  return map
}

// ----------------------------------------------------------------------------
// 結果彙整
// ----------------------------------------------------------------------------

/** 該號數「最多支數」採用的母材長度 (平手取較長者，決定性)。 */
function dominantStockLength(bars: OptiBar[]): number {
  const counts = new Map<number, number>()
  for (const b of bars) counts.set(b.stockLength_mm, (counts.get(b.stockLength_mm) ?? 0) + 1)
  let best = 0
  let bestCount = -1
  for (const [len, c] of counts) {
    if (c > bestCount || (c === bestCount && len > best)) {
      best = len
      bestCount = c
    }
  }
  return best
}

/** 由各號數的母材集合 (bins) 與需求計量，組裝完整 OptimizeResult。 */
function buildResult(
  barsBySize: Map<RebarSize, OptiBar[]>,
  demands: ExpandedDemands,
): OptimizeResult {
  const bars: OptiBar[] = []
  const bySize: SizeSummary[] = []
  let totalNetKg = 0
  let totalStockKg = 0
  let totalLapKg = 0
  let totalBars = 0

  // 依號數數字排序，輸出穩定
  const sizes = [...barsBySize.keys()].sort((a, b) => sizeNum(a) - sizeNum(b))

  for (const size of sizes) {
    const sizeBars = barsBySize.get(size)!
    if (sizeBars.length === 0) continue
    const unit = REBAR_UNIT_WEIGHT[size]
    const barsUsed = sizeBars.length
    // 混合母材：stock 為 Σ 每支母材自己的長度；stockLength_mm 取最多支數者
    const stock_mm = sizeBars.reduce((s, b) => s + b.stockLength_mm, 0)
    const stockLength_mm = dominantStockLength(sizeBars)
    const net_mm = demands.netBySize.get(size) ?? 0
    const lap_mm = demands.lapBySize.get(size) ?? 0
    const net_kg = round1((net_mm / 1000) * unit)
    const stock_kg = round1((stock_mm / 1000) * unit)

    bySize.push({
      rebarSize: size,
      stockLength_mm,
      barsUsed,
      stock_mm,
      net_mm,
      offcut_mm: Math.max(0, stock_mm - net_mm - lap_mm),
      utilization: utilPct(net_mm + lap_mm, stock_mm),
      net_kg,
      stock_kg,
    })

    for (const b of sizeBars) bars.push(b)
    totalNetKg += net_kg
    totalStockKg += stock_kg
    totalLapKg += (lap_mm / 1000) * unit
    totalBars += barsUsed
  }

  const net_kg = round1(totalNetKg)
  const stock_kg = round1(totalStockKg)
  const lapExtra_kg = round1(totalLapKg)
  const wastePct =
    stock_kg > 0
      ? clampPct(round1(((stock_kg - net_kg - lapExtra_kg) / stock_kg) * 100))
      : 0

  return {
    bars,
    bySize,
    net_kg,
    stock_kg,
    barsUsed: totalBars,
    wastePct,
    lapExtra_kg,
    couplerCount: demands.couplerCount,
  }
}

// ----------------------------------------------------------------------------
// OptiBar 最佳化 (跨構件 FFD + 最佳母材長度 + 混合母材 shrink pass)
// ----------------------------------------------------------------------------

/**
 * 對單一號數的所有需求件，於 candidateStocks 中各跑一次 FFD，
 * 選「總廢料 (Σ|stock-used|) 最少」的母材長度方案。
 * 平手時選母材較短者 (庫存彈性較佳)。
 */
function bestStockPackForSize(
  pieces: PackedPiece[],
  rebarSize: RebarSize,
  candidateStocks: number[],
  kerf_mm: number,
): OptiBar[] {
  // FFD：件長由大到小
  const sorted = [...pieces].sort((a, b) => b.length_mm - a.length_mm)
  const longest = sorted.length > 0 ? sorted[0].length_mm : 0

  // 可行性硬約束：能容下最長件的母材才算可行。若沒有任一可行
  // (件比所有母材都長)，仍允許 fallback (該件單獨成一支，照 spec 不崩潰)。
  const feasibleStocks = candidateStocks.filter((s) => s >= longest)
  const usable = feasibleStocks.length > 0 ? feasibleStocks : candidateStocks

  let best: { bars: OptiBar[]; waste_mm: number; stock: number } | null = null
  for (const stock of usable) {
    const bins = firstFitPack(sorted, rebarSize, stock, kerf_mm)
    const optiBars = bins.map((b) => binToOptiBar(b, kerf_mm))
    // 總廢料以絕對差計：剩料(stock-used>0) 與 超長(used-stock>0) 都算浪費，
    // 確保「真的裝得下」的母材長度永遠優於會爆出母材的長度。
    const waste_mm = optiBars.reduce((s, b) => s + Math.abs(b.stockLength_mm - b.used_mm), 0)
    if (
      best === null ||
      waste_mm < best.waste_mm ||
      (waste_mm === best.waste_mm && stock < best.stock) // 平手選較短母材 (庫存彈性佳)
    ) {
      best = { bars: optiBars, waste_mm, stock }
    }
  }
  return best ? best.bars : []
}

/** 混合母材 shrink pass：15M 母材若實際用量 ≤ 12M → 改派 12M (重算 offcut/utilization)。 */
function shrinkPass(bars: OptiBar[]): OptiBar[] {
  return bars.map((b) => {
    if (b.stockLength_mm !== MAX_STOCK_MM || b.used_mm > SHRINK_TO_MM) return b
    return {
      ...b,
      stockLength_mm: SHRINK_TO_MM,
      offcut_mm: SHRINK_TO_MM - b.used_mm,
      utilization: utilPct(b.used_mm, SHRINK_TO_MM),
    }
  })
}

/**
 * OptiBar 最佳化：合約規則拆段 → 同號數「跨構件」FFD 套裁；
 * 每號數於 STOCK_LENGTHS_MM 中選「總廢料最少」的母材長度，
 * 再以 shrink pass 把用量 ≤ 12M 的 15M 母材改派 12M (混合母材)。
 */
export function optimizeCutting(rows: BbsRow[], opts?: OptimizeOptions): OptimizeResult {
  const rules = opts?.rules ?? DEFAULT_RULES
  const kerf = opts?.kerf_mm ?? DEFAULT_KERF_MM
  const demands = expandDemands(rows, rules)
  const grouped = groupBySize(demands.pieces)

  const barsBySize = new Map<RebarSize, OptiBar[]>()
  for (const [size, pieces] of grouped) {
    const packed = bestStockPackForSize(pieces, size, STOCK_LENGTHS_MM, kerf)
    barsBySize.set(size, shrinkPass(packed))
  }
  return buildResult(barsBySize, demands)
}

// ----------------------------------------------------------------------------
// 傳統工法基準 (不跨構件、不排序、固定單一母材)
// ----------------------------------------------------------------------------

/**
 * 傳統工法基準：同一套合約規則拆段 (對比才公平)，但「不跨構件套裁」
 * (每個 member 各自裝箱)；不排序 (依到料順序 first-fit)；
 * 母材用「能容納最長件的最短規格」(預設 12000，超長件才升 15000)。
 * → 廢料較多，當對照組。
 */
export function naiveCutting(rows: BbsRow[], opts?: OptimizeOptions): OptimizeResult {
  const rules = opts?.rules ?? DEFAULT_RULES
  const kerf = opts?.kerf_mm ?? DEFAULT_KERF_MM
  const demands = expandDemands(rows, rules)
  const grouped = groupBySize(demands.pieces)

  const barsBySize = new Map<RebarSize, OptiBar[]>()
  for (const [size, pieces] of grouped) {
    const byMember = groupByMember(pieces)
    const sizeBars: OptiBar[] = []
    for (const [, memberPieces] of byMember) {
      // 不排序：保持到料順序 first-fit；組間不共用剩料。
      const longest = memberPieces.reduce((m, p) => Math.max(m, p.length_mm), 0)
      const feasible = STOCK_LENGTHS_MM.filter((s) => s >= longest).sort((a, b) => a - b)
      const stock = feasible[0] ?? Math.max(...STOCK_LENGTHS_MM)
      const bins = firstFitPack(memberPieces, size, stock, kerf)
      for (const bin of bins) sizeBars.push(binToOptiBar(bin, kerf))
    }
    barsBySize.set(size, sizeBars)
  }
  return buildResult(barsBySize, demands)
}

// ----------------------------------------------------------------------------
// 對照計算
// ----------------------------------------------------------------------------

export function compareOptimization(
  rows: BbsRow[],
  rebarPricePerKg: number,
  opts?: OptimizeOptions,
): OptiComparison {
  const optimized = optimizeCutting(rows, opts)
  const traditional = naiveCutting(rows, opts)

  const savedWeight_kg = round1(traditional.stock_kg - optimized.stock_kg)
  const savedCost = Math.round(savedWeight_kg * rebarPricePerKg)
  const savedPct =
    traditional.stock_kg > 0
      ? clampPct(round1((savedWeight_kg / traditional.stock_kg) * 100))
      : 0

  return { optimized, traditional, savedWeight_kg, savedCost, savedPct }
}

// ----------------------------------------------------------------------------
// 最佳化結果 → 現場端 CuttingPlan[]
// ----------------------------------------------------------------------------

/**
 * 把最佳化結果的「母材」轉成現場端可顯示的 CuttingPlan[]。
 * 取前 N 個有代表性的母材：優先含 135° 彎鉤的，再依利用率高者。
 * 生產段用 floorColor(floor).hex；拆段段落標示段序與接頭型式
 * (例：「B2 轉換大樑 1/2 ⊕續接」「W2 外牆水平筋 2/2 ⌁搭接」)；
 * 尾端剩料若 offcut>200 補一段 isOffcut:true (色 #f59e0b)。
 * id 用 'OPT01'..，member/floor/rebarSize 取該母材第一支 piece。
 */
export function optimizedToCuttingPlans(result: OptimizeResult, limit = 6): CuttingPlan[] {
  // 只取有 piece 的母材
  const candidates = result.bars.filter((b) => b.pieces.length > 0)

  // 代表性排序：含 135° 彎鉤者優先，其次利用率高者。
  const ranked = [...candidates].sort((a, b) => {
    const aHook = a.pieces.some((p) => p.hook === 'hook_135') ? 1 : 0
    const bHook = b.pieces.some((p) => p.hook === 'hook_135') ? 1 : 0
    if (aHook !== bHook) return bHook - aHook
    return b.utilization - a.utilization
  })

  // 去重：很多母材的裝法完全相同 (同號數/同構件/同利用率)，現場端不必重複展示。
  // 以 (號數 + 構件 + 利用率) 為簽名挑代表，讓畫面呈現多樣的套裁情境
  // (含高利用率與帶剩料可再利用的母材)。
  const max = Math.max(0, limit)
  const seen = new Set<string>()
  const chosen: OptiBar[] = []
  for (const bar of ranked) {
    const sig = `${bar.rebarSize}|${bar.pieces[0].member}|${bar.utilization}`
    if (seen.has(sig)) continue
    seen.add(sig)
    chosen.push(bar)
    if (chosen.length >= max) break
  }
  // 若去重後不足 limit，補回剩餘的母材 (維持排序、避免少於應有數量)。
  if (chosen.length < max) {
    for (const bar of ranked) {
      if (chosen.includes(bar)) continue
      chosen.push(bar)
      if (chosen.length >= max) break
    }
  }

  const plans: CuttingPlan[] = []
  chosen.forEach((bar, idx) => {
    const first = bar.pieces[0]
    const member = first.member
    const floor = first.floor
    const color = floorColor(floor).hex

    const pieces: CutPiece[] = bar.pieces.map((p) => ({
      length_mm: p.length_mm,
      label: cutLabel(p),
      isOffcut: false,
      hook: p.hook,
      colorCode: color,
    }))

    // 尾端剩料：以實際 offcut (夾限不為負) 判斷是否補繪
    const offcut = Math.max(0, bar.offcut_mm)
    if (offcut > OFFCUT_DRAW_THRESHOLD_MM) {
      pieces.push({
        length_mm: offcut,
        label: '剩料 可再利用',
        isOffcut: true,
        hook: 'none',
        colorCode: '#f59e0b',
      })
    }

    plans.push({
      id: `OPT${String(idx + 1).padStart(2, '0')}`,
      rebarSize: bar.rebarSize,
      stockLength_mm: bar.stockLength_mm,
      member,
      floor,
      pieces,
      offcut_mm: offcut,
      utilization: bar.utilization,
    })
  })

  return plans
}

/** 生產段標籤：拆段段落標段序+接頭型式；其餘依彎鉤類型給友善描述。 */
function cutLabel(p: PackedPiece): string {
  if (p.jointType && p.segIndex && p.segCount) {
    const joint = p.jointType === 'coupler' ? '⊕續接' : '⌁搭接'
    return `${p.member} ${p.segIndex}/${p.segCount} ${joint}`
  }
  switch (p.hook) {
    case 'hook_135':
      return `${p.member} 箍筋 (135°)`
    case 'hook_90':
      return `${p.member} 主筋 (90°)`
    case 'hook_180':
      return `${p.member} 補強 (180°)`
    default:
      return `${p.member} 直料`
  }
}
