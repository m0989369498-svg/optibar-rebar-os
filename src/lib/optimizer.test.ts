// ============================================================================
// optimizer.test.ts — 合約規則驅動裁切引擎單元測試
// 涵蓋：裝箱完整性 / 拆段守恆 / 續接器 / 禁接區 / 規則敏感度 / shrink / 對照不劣
// ============================================================================

import { describe, expect, it } from 'vitest'
import {
  compareOptimization,
  naiveCutting,
  optimizeCutting,
  optimizedToCuttingPlans,
} from './optimizer'
import type { OptimizeOptions, OptimizeResult, SpliceRules } from './optimizer'
import { BBS_ROWS } from '../data/mock'
import { REBAR_DIAMETER_MM, REBAR_UNIT_WEIGHT, sizeNum } from './constants'
import type { BbsRow, RebarSize } from '../types'

const MAX_STOCK = 15000
const KERF = 3

/** 與 DEFAULT_CONFIG.contractRules 對齊的預設規則。 */
const RULES: SpliceRules = {
  overlapMultiplier: 40,
  mandatoryCouplerSize: '#8',
  noSpliceZone: 'middle_third',
}
const OPTS: OptimizeOptions = { rules: RULES, kerf_mm: KERF }

const rulesWith = (over: Partial<SpliceRules>): OptimizeOptions => ({
  rules: { ...RULES, ...over },
  kerf_mm: KERF,
})

/** 測試用 BbsRow 工廠。 */
function row(over: Partial<BbsRow>): BbsRow {
  const base: BbsRow = {
    id: 'T01',
    member: '測試構件',
    floor: '1F',
    rebarSize: '#6',
    shape: { code: 'S01', label: '直料', hook: 'none' },
    cutLength_mm: 16800,
    quantity: 1,
    unitWeight_kg_per_m: REBAR_UNIT_WEIGHT['#6'],
    totalWeight_kg: 0,
    colorCode: '#ffffff',
  }
  return { ...base, ...over }
}

/** 依規格獨立重算每列應拆成幾段 (與引擎實作互相對照)。 */
function expectedSegments(r: BbsRow, rules: SpliceRules): number {
  const L = r.cutLength_mm
  if (L <= MAX_STOCK) return 1
  const useCoupler = sizeNum(r.rebarSize) >= sizeNum(rules.mandatoryCouplerSize)
  const lap = useCoupler ? 0 : Math.round(REBAR_DIAMETER_MM[r.rebarSize] * rules.overlapMultiplier)
  let n = 2
  while (n * MAX_STOCK < L + (n - 1) * lap) n++
  return n
}

function allPieces(result: OptimizeResult) {
  return result.bars.flatMap((b) => b.pieces)
}

const R11 = BBS_ROWS.find((r) => r.id === 'R11')! // #10 18000 ×24 (續接器)
const R12 = BBS_ROWS.find((r) => r.id === 'R12')! // #6 16800 ×96 (搭接)

// ----------------------------------------------------------------------------
// 1. 完整性
// ----------------------------------------------------------------------------
describe('裝箱完整性 (mock BBS_ROWS)', () => {
  const expectedCount = BBS_ROWS.reduce(
    (s, r) => s + Math.max(0, Math.floor(r.quantity)) * expectedSegments(r, RULES),
    0,
  )

  for (const [name, fn] of [
    ['optimizeCutting', optimizeCutting],
    ['naiveCutting', naiveCutting],
  ] as const) {
    it(`${name}：Σ 段數 == Σ quantity (含拆段)`, () => {
      const result = fn(BBS_ROWS, OPTS)
      expect(allPieces(result).length).toBe(expectedCount)
    })

    it(`${name}：任一母材 used_mm (含 kerf) <= stockLength`, () => {
      const result = fn(BBS_ROWS, OPTS)
      for (const bar of result.bars) {
        expect(bar.used_mm).toBeLessThanOrEqual(bar.stockLength_mm)
        // used_mm 口徑 = Σ 段長 + 段間 kerf
        const net = bar.pieces.reduce((s, p) => s + p.length_mm, 0)
        const expectUsed = net + Math.max(0, bar.pieces.length - 1) * KERF
        expect(bar.used_mm).toBeCloseTo(expectUsed, 6)
      }
    })
  }

  it('barsUsed == bars.length，bySize 依號數排序', () => {
    const result = optimizeCutting(BBS_ROWS, OPTS)
    expect(result.barsUsed).toBe(result.bars.length)
    const nums = result.bySize.map((s) => sizeNum(s.rebarSize))
    expect(nums).toEqual([...nums].sort((a, b) => a - b))
  })
})

// ----------------------------------------------------------------------------
// 2. 拆段守恆 (R12 搭接)
// ----------------------------------------------------------------------------
describe('拆段守恆 — R12 (#6 16800, 40d 搭接)', () => {
  const lap = Math.round(REBAR_DIAMETER_MM['#6'] * 40)

  it('lap == round(19.05 × 40) == 762', () => {
    expect(lap).toBe(762)
  })

  it('n=2，兩段和 == 16800 + lap (zone none 等分)', () => {
    const result = optimizeCutting([R12], rulesWith({ noSpliceZone: 'none' }))
    const pieces = allPieces(result)
    expect(pieces.length).toBe(R12.quantity * 2)
    for (const p of pieces) {
      expect(p.segCount).toBe(2)
      expect(p.jointType).toBe('lap')
    }
    const seg1 = pieces.find((p) => p.segIndex === 1)!
    const seg2 = pieces.find((p) => p.segIndex === 2)!
    expect(seg1.length_mm + seg2.length_mm).toBeCloseTo(16800 + lap, 6)
    expect(seg1.length_mm).toBeCloseTo(8400, 6) // 等分
    expect(seg2.length_mm).toBeCloseTo(8400 + lap, 6) // 第 2 段含搭接
  })

  it('lapExtra_kg == (n-1)×lap×qty 換算 kg (0.1)', () => {
    const result = optimizeCutting([R12], rulesWith({ noSpliceZone: 'none' }))
    const expected = Math.round(((lap * R12.quantity) / 1000) * REBAR_UNIT_WEIGHT['#6'] * 10) / 10
    expect(result.lapExtra_kg).toBeCloseTo(expected, 6)
    expect(result.couplerCount).toBe(0)
  })
})

// ----------------------------------------------------------------------------
// 3. 續接器 (R11)
// ----------------------------------------------------------------------------
describe('續接器 — R11 (#10 18000, 強制續接 ≥ #8)', () => {
  it("jointType 'coupler'、couplerCount == (n-1)×qty、不貢獻 lapExtra", () => {
    const result = optimizeCutting([R11], OPTS)
    const pieces = allPieces(result)
    expect(pieces.length).toBe(R11.quantity * 2)
    for (const p of pieces) {
      expect(p.jointType).toBe('coupler')
      expect(p.segCount).toBe(2)
    }
    expect(result.couplerCount).toBe(R11.quantity) // (2-1) × 24
    expect(result.couplerCount).toBeGreaterThan(0)
    expect(result.lapExtra_kg).toBe(0)
  })

  it('兩段和 == 原長 (續接器不加料)', () => {
    const result = optimizeCutting([R11], OPTS)
    const pieces = allPieces(result)
    const seg1 = pieces.find((p) => p.segIndex === 1)!
    const seg2 = pieces.find((p) => p.segIndex === 2)!
    expect(seg1.length_mm + seg2.length_mm).toBeCloseTo(18000, 6)
  })
})

// ----------------------------------------------------------------------------
// 4. 禁接區
// ----------------------------------------------------------------------------
describe('禁接區 (no-splice zone)', () => {
  const L = 16800

  it('middle_third：接點不落在 (L/3, 2L/3) 開區間內', () => {
    const result = optimizeCutting([row({ cutLength_mm: L })], rulesWith({ noSpliceZone: 'middle_third' }))
    const seg1 = allPieces(result).find((p) => p.segIndex === 1)!
    const joint = seg1.length_mm // 第 1 段長即接點位置
    const inZone = joint > L / 3 && joint < (2 * L) / 3
    expect(inZone).toBe(false)
    // 等分點 8400 在禁區，推到最近邊界 (等距取較低) = L/3 = 5600
    expect(joint).toBeCloseTo(L / 3, 6)
  })

  it('none：接點等分 (L/2)', () => {
    const result = optimizeCutting([row({ cutLength_mm: L })], rulesWith({ noSpliceZone: 'none' }))
    const seg1 = allPieces(result).find((p) => p.segIndex === 1)!
    expect(seg1.length_mm).toBeCloseTo(L / 2, 6)
  })

  it('support_face：接點不落在 (0,0.15L)/(0.85L,L) 內 (等分點本就合規)', () => {
    const result = optimizeCutting([row({ cutLength_mm: L })], rulesWith({ noSpliceZone: 'support_face' }))
    const seg1 = allPieces(result).find((p) => p.segIndex === 1)!
    const joint = seg1.length_mm
    expect(joint > 0 && joint < 0.15 * L).toBe(false)
    expect(joint > 0.85 * L && joint < L).toBe(false)
  })

  it('可行性優先：禁區調整後任一段不得 > 15M，且總長守恆', () => {
    // L=22000 #6 lap=762 → n=2。等分接點 11000 落在禁區 (7333.3, 14666.7) 內，
    // 推往禁區邊界；若推完任一段 > 15000 引擎須退回等分 — 無論走哪條路，
    // 產出段長都必須可行 (≤15M) 且兩段和 == L + lap。
    const L = 22000
    const lap = Math.round(REBAR_DIAMETER_MM['#6'] * 40)
    const result = optimizeCutting([row({ cutLength_mm: L })], rulesWith({ noSpliceZone: 'middle_third' }))
    const pieces = allPieces(result)
    const seg1 = pieces.find((p) => p.segIndex === 1)!
    const seg2 = pieces.find((p) => p.segIndex === 2)!
    expect(seg1.length_mm).toBeLessThanOrEqual(MAX_STOCK)
    expect(seg2.length_mm).toBeLessThanOrEqual(MAX_STOCK)
    expect(seg1.length_mm + seg2.length_mm).toBeCloseTo(L + lap, 6)
  })
})

// ----------------------------------------------------------------------------
// 5. 規則敏感度
// ----------------------------------------------------------------------------
describe('規則敏感度', () => {
  it('overlapMultiplier 30 vs 50 → optimized.stock_kg 不同', () => {
    const a = optimizeCutting(BBS_ROWS, rulesWith({ overlapMultiplier: 30 }))
    const b = optimizeCutting(BBS_ROWS, rulesWith({ overlapMultiplier: 50 }))
    expect(a.stock_kg).not.toBe(b.stock_kg)
    expect(a.lapExtra_kg).toBeLessThan(b.lapExtra_kg)
  })

  it("mandatoryCouplerSize '#8' vs '#11' → R11 從續接變搭接", () => {
    const coupler = optimizeCutting(BBS_ROWS, rulesWith({ mandatoryCouplerSize: '#8' }))
    const lap = optimizeCutting(BBS_ROWS, rulesWith({ mandatoryCouplerSize: '#11' }))

    expect(coupler.couplerCount).toBe(24) // R11 ×24，每支 1 個接頭
    expect(lap.couplerCount).toBe(0) // #10 < #11 → 改搭接
    expect(lap.lapExtra_kg).toBeGreaterThan(coupler.lapExtra_kg)

    const r11Pieces = (r: OptimizeResult) =>
      allPieces(r).filter((p) => p.member === R11.member)
    expect(r11Pieces(coupler).every((p) => p.jointType === 'coupler')).toBe(true)
    expect(r11Pieces(lap).every((p) => p.jointType === 'lap')).toBe(true)
  })
})

// ----------------------------------------------------------------------------
// 6. 混合母材 shrink pass
// ----------------------------------------------------------------------------
describe('混合母材 shrink pass (只在 optimizeCutting)', () => {
  const result = optimizeCutting(BBS_ROWS, OPTS)

  it('不存在「15M 母材但用量 ≤ 12M」(都該被改派 12M)', () => {
    const wasteful = result.bars.filter(
      (b) => b.stockLength_mm === 15000 && b.used_mm <= 12000,
    )
    expect(wasteful.length).toBe(0)
  })

  it('mock 資料下至少一個號數出現 12M/15M 混長 (shrink 發生)', () => {
    const bySizeLens = new Map<RebarSize, Set<number>>()
    for (const b of result.bars) {
      const set = bySizeLens.get(b.rebarSize) ?? new Set<number>()
      set.add(b.stockLength_mm)
      bySizeLens.set(b.rebarSize, set)
    }
    const mixed = [...bySizeLens.values()].filter((s) => s.size > 1)
    expect(mixed.length).toBeGreaterThanOrEqual(1)
  })

  it('SizeSummary.stock_mm == Σ 每支母材自己的 stockLength', () => {
    for (const s of result.bySize) {
      const sum = result.bars
        .filter((b) => b.rebarSize === s.rebarSize)
        .reduce((acc, b) => acc + b.stockLength_mm, 0)
      expect(s.stock_mm).toBe(sum)
    }
  })

  it('被 shrink 的母材 offcut/utilization 已重算', () => {
    for (const b of result.bars) {
      expect(b.offcut_mm).toBeCloseTo(b.stockLength_mm - b.used_mm, 6)
    }
  })
})

// ----------------------------------------------------------------------------
// 7. 最佳化不劣於傳統 + 對照口徑
// ----------------------------------------------------------------------------
describe('optimized vs traditional (同規則)', () => {
  const ruleVariants: OptimizeOptions[] = [
    OPTS,
    rulesWith({ noSpliceZone: 'none' }),
    rulesWith({ overlapMultiplier: 30 }),
    rulesWith({ overlapMultiplier: 50 }),
    rulesWith({ mandatoryCouplerSize: '#11' }),
    rulesWith({ noSpliceZone: 'support_face' }),
  ]

  it('optimized.stock_kg <= traditional.stock_kg', () => {
    for (const opts of ruleVariants) {
      const cmp = compareOptimization(BBS_ROWS, 28, opts)
      expect(cmp.optimized.stock_kg).toBeLessThanOrEqual(cmp.traditional.stock_kg)
    }
  })

  it('兩模式 net_kg / lapExtra_kg / couplerCount 同口徑 (拆段規則一致)', () => {
    const cmp = compareOptimization(BBS_ROWS, 28, OPTS)
    expect(cmp.optimized.net_kg).toBeCloseTo(cmp.traditional.net_kg, 6)
    expect(cmp.optimized.lapExtra_kg).toBeCloseTo(cmp.traditional.lapExtra_kg, 6)
    expect(cmp.optimized.couplerCount).toBe(cmp.traditional.couplerCount)
  })

  it('savedWeight/savedCost/savedPct 計算正確', () => {
    const cmp = compareOptimization(BBS_ROWS, 28, OPTS)
    const diff = Math.round((cmp.traditional.stock_kg - cmp.optimized.stock_kg) * 10) / 10
    expect(cmp.savedWeight_kg).toBeCloseTo(diff, 6)
    expect(cmp.savedCost).toBe(Math.round(diff * 28))
    expect(cmp.savedPct).toBeGreaterThanOrEqual(0)
  })

  it('wastePct = (stock - net - lapExtra)/stock，夾限 0..100', () => {
    for (const r of [optimizeCutting(BBS_ROWS, OPTS), naiveCutting(BBS_ROWS, OPTS)]) {
      const raw = ((r.stock_kg - r.net_kg - r.lapExtra_kg) / r.stock_kg) * 100
      expect(r.wastePct).toBeCloseTo(Math.min(100, Math.max(0, Math.round(raw * 10) / 10)), 6)
    }
  })
})

// ----------------------------------------------------------------------------
// 8. optimizedToCuttingPlans
// ----------------------------------------------------------------------------
describe('optimizedToCuttingPlans', () => {
  it('拆段段落標示段序與接頭型式 (⊕續接 / ⌁搭接)', () => {
    const result = optimizeCutting([R11, R12], OPTS)
    const plans = optimizedToCuttingPlans(result, 12)
    const labels = plans.flatMap((p) => p.pieces.map((x) => x.label))
    expect(labels.some((l) => /B2 轉換大樑 [12]\/2 ⊕續接/.test(l))).toBe(true)
    expect(labels.some((l) => /W2 外牆水平筋 [12]\/2 ⌁搭接/.test(l))).toBe(true)
  })

  it('含 135° 彎鉤的母材優先入選', () => {
    const plans = optimizedToCuttingPlans(optimizeCutting(BBS_ROWS, OPTS), 6)
    expect(plans.length).toBeGreaterThan(0)
    expect(plans[0].pieces.some((p) => p.hook === 'hook_135')).toBe(true)
  })

  it('剩料尾段：offcut > 200 補 isOffcut 段 (色 #f59e0b)', () => {
    const plans = optimizedToCuttingPlans(optimizeCutting(BBS_ROWS, OPTS), 6)
    for (const plan of plans) {
      const offcuts = plan.pieces.filter((p) => p.isOffcut)
      if (plan.offcut_mm > 200) {
        expect(offcuts.length).toBe(1)
        expect(offcuts[0].colorCode).toBe('#f59e0b')
        expect(offcuts[0].length_mm).toBeCloseTo(plan.offcut_mm, 6)
      } else {
        expect(offcuts.length).toBe(0)
      }
    }
  })

  it('limit 生效且 id 連號', () => {
    const plans = optimizedToCuttingPlans(optimizeCutting(BBS_ROWS, OPTS), 4)
    expect(plans.length).toBeLessThanOrEqual(4)
    plans.forEach((p, i) => expect(p.id).toBe(`OPT${String(i + 1).padStart(2, '0')}`))
  })
})
