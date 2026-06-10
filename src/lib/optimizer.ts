// ============================================================================
// OptiBar 智鋼精算 — 鋼筋一維下料裝箱最佳化求解器 (1D Cutting Stock Solver)
// ----------------------------------------------------------------------------
// 取代亂數 ROI，提供真實的「跨構件套裁」最佳化與「傳統工法」對照基準。
//
// 核心：一維裝箱 (bin packing)。母材 = bin，需求件 = item。
//   - optimizeCutting：同號數「跨構件」FFD(First-Fit-Decreasing)，
//                      每號數於 STOCK_LENGTHS_MM 中選「總廢料最少」的母材長度。
//   - naiveCutting   ：同號數但「不跨構件」(每 member 各自裝箱)，不排序 first-fit，
//                      母材固定 12000 → 廢料較多，當對照組。
//
// 純 TypeScript，瀏覽器可用，零外部相依。
// ============================================================================

import type { BbsRow, CuttingPlan, CutPiece, HookType, RebarSize } from '../types'
import { REBAR_UNIT_WEIGHT, floorColor } from './constants'

// ----------------------------------------------------------------------------
// 常數
// ----------------------------------------------------------------------------

/** 可選母材長度 (mm)。台灣常見 12M / 15M。 */
export const STOCK_LENGTHS_MM: number[] = [12000, 15000]

/** 傳統工法固定使用的母材長度 (mm)。 */
const NAIVE_STOCK_MM = 12000

/** 切口損耗 (kerf, mm)。簡化設 0。 */
const KERF_MM = 0

/** 剩料補繪門檻 (mm)：CuttingPlan 尾端 offcut 超過此值才補一段可再利用剩料。 */
const OFFCUT_DRAW_THRESHOLD_MM = 200

// ----------------------------------------------------------------------------
// 公開型別 (下游程式依此接，簽名固定)
// ----------------------------------------------------------------------------

export interface PackedPiece {
  length_mm: number
  member: string
  floor: string
  hook: HookType
  rebarSize: RebarSize
}

export interface OptiBar {
  rebarSize: RebarSize
  stockLength_mm: number
  pieces: PackedPiece[]
  used_mm: number // = sum(pieces.length_mm)
  offcut_mm: number // = stockLength_mm - used_mm
  utilization: number // = used_mm / stockLength_mm * 100，四捨五入到 0.1
}

export interface SizeSummary {
  rebarSize: RebarSize
  stockLength_mm: number // 該號數選用的母材長度
  barsUsed: number
  stock_mm: number // = barsUsed * stockLength_mm
  net_mm: number // = 該號數所有需求件總長
  offcut_mm: number // = stock_mm - net_mm
  utilization: number // net_mm / stock_mm * 100 (0.1)
  net_kg: number // net_mm/1000 * 單位重，四捨五入 0.1
  stock_kg: number // stock_mm/1000 * 單位重，四捨五入 0.1
}

export interface OptimizeResult {
  bars: OptiBar[]
  bySize: SizeSummary[]
  net_kg: number // 全部號數淨重總和 (0.1)
  stock_kg: number // 全部號數母材重總和 (0.1)
  barsUsed: number
  wastePct: number // (stock_kg-net_kg)/stock_kg*100 (0.1)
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
// BBS → 逐支需求
// ----------------------------------------------------------------------------

/**
 * 由 BBS 料單展開成「逐支」需求 (依 quantity 展開)。
 * 每一支都帶其號數、構件、樓層、彎鉤與長度，供後續裝箱。
 */
export function bbsToDemands(rows: BbsRow[]): PackedPiece[] {
  const out: PackedPiece[] = []
  for (const row of rows) {
    const qty = Math.max(0, Math.floor(row.quantity))
    for (let i = 0; i < qty; i++) {
      out.push({
        length_mm: row.cutLength_mm,
        member: row.member,
        floor: row.floor,
        hook: row.shape.hook,
        rebarSize: row.rebarSize,
      })
    }
  }
  return out
}

// ----------------------------------------------------------------------------
// 一維裝箱核心 (First-Fit)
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
 * 件長 > 母材長度時，該件單獨成一支 (offcut 為負，但 OptiBar 會夾限呈現)。
 * @param presorted 若 true 代表呼叫端已排序 (FFD)；本函式只負責 first-fit 放置。
 */
function firstFitPack(
  pieces: PackedPiece[],
  rebarSize: RebarSize,
  stockLength_mm: number,
): Bin[] {
  const bins: Bin[] = []
  for (const piece of pieces) {
    let placed = false
    for (const bin of bins) {
      // 已有件時放入需額外一道切口 (kerf)；KERF_MM=0 時無影響。
      const kerf = bin.pieces.length > 0 ? KERF_MM : 0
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

/** Bin → OptiBar (計算 used/offcut/utilization)。 */
function binToOptiBar(bin: Bin): OptiBar {
  const used_mm = bin.pieces.reduce((s, p) => s + p.length_mm, 0)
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
// 號數分組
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

/** 由各號數的母材集合 (bins) 與淨需求總長，組裝完整 OptimizeResult。 */
function buildResult(barsBySize: Map<RebarSize, OptiBar[]>): OptimizeResult {
  const bars: OptiBar[] = []
  const bySize: SizeSummary[] = []
  let totalNetKg = 0
  let totalStockKg = 0
  let totalBars = 0

  // 依號數數字排序，輸出穩定
  const sizes = [...barsBySize.keys()].sort(
    (a, b) => Number(a.replace('#', '')) - Number(b.replace('#', '')),
  )

  for (const size of sizes) {
    const sizeBars = barsBySize.get(size)!
    if (sizeBars.length === 0) continue
    const unit = REBAR_UNIT_WEIGHT[size]
    const stockLength_mm = sizeBars[0].stockLength_mm
    const barsUsed = sizeBars.length
    const net_mm = sizeBars.reduce((s, b) => s + b.used_mm, 0)
    const stock_mm = barsUsed * stockLength_mm
    const net_kg = round1((net_mm / 1000) * unit)
    const stock_kg = round1((stock_mm / 1000) * unit)

    bySize.push({
      rebarSize: size,
      stockLength_mm,
      barsUsed,
      stock_mm,
      net_mm,
      offcut_mm: stock_mm - net_mm,
      utilization: utilPct(net_mm, stock_mm),
      net_kg,
      stock_kg,
    })

    for (const b of sizeBars) bars.push(b)
    totalNetKg += net_kg
    totalStockKg += stock_kg
    totalBars += barsUsed
  }

  const net_kg = round1(totalNetKg)
  const stock_kg = round1(totalStockKg)
  const wastePct = stock_kg > 0 ? clampPct(round1(((stock_kg - net_kg) / stock_kg) * 100)) : 0

  return { bars, bySize, net_kg, stock_kg, barsUsed: totalBars, wastePct }
}

// ----------------------------------------------------------------------------
// OptiBar 最佳化 (跨構件 FFD + 最佳母材長度)
// ----------------------------------------------------------------------------

/**
 * 對單一號數的所有需求件，於 candidateStocks 中各跑一次 FFD，
 * 選「總廢料 (Σoffcut，夾限 0) 最少」的母材長度方案。
 * 平手時選母材較短者 (庫存彈性較佳)。
 */
function bestStockPackForSize(
  pieces: PackedPiece[],
  rebarSize: RebarSize,
  candidateStocks: number[],
): OptiBar[] {
  // FFD：件長由大到小
  const sorted = [...pieces].sort((a, b) => b.length_mm - a.length_mm)
  const longest = sorted.length > 0 ? sorted[0].length_mm : 0

  // 可行性：能容下最長件的母材才算可行。若沒有任一可行 (件比所有母材都長)，
  // 仍允許 fallback (該件單獨成一支，照 spec 不崩潰)。
  const feasibleStocks = candidateStocks.filter((s) => s >= longest)
  const usable = feasibleStocks.length > 0 ? feasibleStocks : candidateStocks

  let best: { bars: OptiBar[]; waste_mm: number; stock: number } | null = null
  for (const stock of usable) {
    const bins = firstFitPack(sorted, rebarSize, stock)
    const optiBars = bins.map(binToOptiBar)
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

/**
 * OptiBar 最佳化：同號數「跨構件」套裁，FFD(由長到短 First-Fit-Decreasing)；
 * 每個號數在 STOCK_LENGTHS_MM 中選「總廢料最少」的母材長度。
 */
export function optimizeCutting(rows: BbsRow[]): OptimizeResult {
  const demands = bbsToDemands(rows)
  const bySize = groupBySize(demands)

  const barsBySize = new Map<RebarSize, OptiBar[]>()
  for (const [size, pieces] of bySize) {
    barsBySize.set(size, bestStockPackForSize(pieces, size, STOCK_LENGTHS_MM))
  }
  return buildResult(barsBySize)
}

// ----------------------------------------------------------------------------
// 傳統工法基準 (不跨構件、不排序、母材固定 12000)
// ----------------------------------------------------------------------------

/**
 * 傳統工法基準：同號數但「不跨構件套裁」(每個 member 各自裝箱)；
 * 不排序 (依到料順序 first-fit)；母材固定用 12000。→ 廢料較多，當對照組。
 */
export function naiveCutting(rows: BbsRow[]): OptimizeResult {
  const demands = bbsToDemands(rows)
  const bySize = groupBySize(demands)

  const barsBySize = new Map<RebarSize, OptiBar[]>()
  for (const [size, pieces] of bySize) {
    const byMember = groupByMember(pieces)
    const sizeBars: OptiBar[] = []
    for (const [, memberPieces] of byMember) {
      // 不排序：保持到料順序 first-fit；組間不共用剩料。
      // 母材：用「能容納最長件的最短規格」(預設 12000，超長件才升 15000) → physically valid。
      const longest = memberPieces.reduce((m, p) => Math.max(m, p.length_mm), 0)
      const feasible = STOCK_LENGTHS_MM.filter((s) => s >= longest).sort((a, b) => a - b)
      const stock = feasible[0] ?? Math.max(...STOCK_LENGTHS_MM)
      const bins = firstFitPack(memberPieces, size, stock)
      for (const bin of bins) sizeBars.push(binToOptiBar(bin))
    }
    barsBySize.set(size, sizeBars)
  }
  return buildResult(barsBySize)
}

// ----------------------------------------------------------------------------
// 對照計算
// ----------------------------------------------------------------------------

export function compareOptimization(rows: BbsRow[], rebarPricePerKg: number): OptiComparison {
  const optimized = optimizeCutting(rows)
  const traditional = naiveCutting(rows)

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
 * 生產段用 floorColor(floor).hex；尾端剩料若 offcut>200 補一段
 * isOffcut:true (色 #f59e0b, label '剩料 可再利用')。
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

/** 生產段標籤：依彎鉤類型給友善描述。 */
function cutLabel(p: PackedPiece): string {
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
