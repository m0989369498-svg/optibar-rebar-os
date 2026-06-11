// ============================================================================
// calc.test.ts — 植筋藥劑數學 (computeChemical) 與規則衝突分級 (detectConflicts)
// ============================================================================

import { describe, expect, it } from 'vitest'
import { computeChemical, detectConflicts, lapLength_mm } from './calc'
import { BBS_ROWS, DEFAULT_CONFIG, POST_INSTALLED_ITEMS } from '../data/mock'
import type { PostInstalledItem, ProjectConfig } from '../types'

/** 測試用 PostInstalledItem 工廠 (只有 holeCount / requiredChemical_ml 參與計算)。 */
function item(holeCount: number, requiredChemical_ml: number): PostInstalledItem {
  return {
    id: 'T01',
    rebarSize: '#6',
    concreteStrength: 280,
    calculatedDrillDepth_mm: 240,
    exposedLength_mm: 600,
    requiredChemical_ml,
    visualColorCode: '#fff',
    floor: '2F',
    holeCount,
    zone: '測試區',
  }
}

/** 深拷貝 DEFAULT_CONFIG 後局部覆寫 (避免測試間互相污染)。 */
function configWith(over: {
  contractRules?: Partial<ProjectConfig['contractRules']>
  postInstalledRules?: Partial<ProjectConfig['postInstalledRules']>
}): ProjectConfig {
  return {
    ...DEFAULT_CONFIG,
    contractRules: { ...DEFAULT_CONFIG.contractRules, ...over.contractRules },
    postInstalledRules: { ...DEFAULT_CONFIG.postInstalledRules, ...over.postInstalledRules },
  }
}

// ----------------------------------------------------------------------------
// computeChemical
// ----------------------------------------------------------------------------
describe('computeChemical — 藥劑數學', () => {
  it('totalHoles = Σ holeCount；base = Σ holes×ml', () => {
    const { totalHoles, baseChemical_ml } = computeChemical([item(10, 45.5), item(4, 32)], 0)
    expect(totalHoles).toBe(14)
    expect(baseChemical_ml).toBeCloseTo(10 * 45.5 + 4 * 32, 6) // 583
  })

  it('耗損率 r% → total = base × (1 + r/100)', () => {
    const { baseChemical_ml, totalChemical_ml } = computeChemical([item(10, 45.5), item(4, 32)], 10)
    expect(totalChemical_ml).toBeCloseTo(baseChemical_ml * 1.1, 6)
  })

  it('耗損率 0% → total == base', () => {
    const { baseChemical_ml, totalChemical_ml } = computeChemical([item(100, 78)], 0)
    expect(totalChemical_ml).toBeCloseTo(baseChemical_ml, 6)
    expect(baseChemical_ml).toBeCloseTo(7800, 6)
  })

  it('空清單 → 全 0', () => {
    const { totalHoles, baseChemical_ml, totalChemical_ml } = computeChemical([], 8)
    expect(totalHoles).toBe(0)
    expect(baseChemical_ml).toBe(0)
    expect(totalChemical_ml).toBe(0)
  })

  it('mock 植筋資料：總孔數 1346', () => {
    const { totalHoles } = computeChemical(POST_INSTALLED_ITEMS, 5)
    expect(totalHoles).toBe(320 + 410 + 96 + 520)
  })
})

// ----------------------------------------------------------------------------
// lapLength_mm
// ----------------------------------------------------------------------------
describe('lapLength_mm — 搭接長度', () => {
  it('#6 40d = round(19.05×40) = 762；#10 40d = round(32.26×40) = 1290', () => {
    expect(lapLength_mm('#6', 40)).toBe(762)
    expect(lapLength_mm('#10', 40)).toBe(1290)
  })
})

// ----------------------------------------------------------------------------
// detectConflicts — error / warn / ok 分級
// ----------------------------------------------------------------------------
describe('detectConflicts — 規則衝突分級', () => {
  it('預設合約 + mock BBS：禁接區內 ≥#8 採搭接 → error (coupler-zone)', () => {
    const out = detectConflicts(DEFAULT_CONFIG, BBS_ROWS)
    const couplerZone = out.find((c) => c.id === 'coupler-zone')
    expect(couplerZone).toBeDefined()
    expect(couplerZone!.level).toBe('error')
  })

  it("禁接區 'none' → 不報 coupler-zone", () => {
    const cfg = configWith({ contractRules: { noSpliceZone: 'none' } })
    const out = detectConflicts(cfg, BBS_ROWS)
    expect(out.find((c) => c.id === 'coupler-zone')).toBeUndefined()
  })

  it('沒有 ≥ 強制續接號數的料 → 不報 coupler-zone', () => {
    const smallBars = BBS_ROWS.filter((r) => ['#3', '#4', '#5'].includes(r.rebarSize))
    const out = detectConflicts(DEFAULT_CONFIG, smallBars)
    expect(out.find((c) => c.id === 'coupler-zone')).toBeUndefined()
  })

  it('搭接乘數 < 35d → warn (overlap-low)；≥ 35d 不報', () => {
    const low = detectConflicts(configWith({ contractRules: { overlapMultiplier: 30 } }), BBS_ROWS)
    const overlapLow = low.find((c) => c.id === 'overlap-low')
    expect(overlapLow).toBeDefined()
    expect(overlapLow!.level).toBe('warn')

    const ok = detectConflicts(configWith({ contractRules: { overlapMultiplier: 40 } }), BBS_ROWS)
    expect(ok.find((c) => c.id === 'overlap-low')).toBeUndefined()
  })

  it('覆寫碰筋耗損 < AI 預判 → warn (congestion-underrate)', () => {
    // DEFAULT_CONFIG: override 5% < AI 8%
    const out = detectConflicts(DEFAULT_CONFIG, BBS_ROWS)
    const underrate = out.find((c) => c.id === 'congestion-underrate')
    expect(underrate).toBeDefined()
    expect(underrate!.level).toBe('warn')
    expect(out.find((c) => c.id === 'congestion-ok')).toBeUndefined()
  })

  it('覆寫 ≥ AI 預判 → ok (congestion-ok)', () => {
    const cfg = configWith({ postInstalledRules: { userOverrideRate: 8.0 } })
    const out = detectConflicts(cfg, BBS_ROWS)
    const okItem = out.find((c) => c.id === 'congestion-ok')
    expect(okItem).toBeDefined()
    expect(okItem!.level).toBe('ok')
    expect(out.find((c) => c.id === 'congestion-underrate')).toBeUndefined()
  })

  it("常態項 optimizer-ok 永遠存在且為 'ok'", () => {
    const out = detectConflicts(DEFAULT_CONFIG, BBS_ROWS)
    const opt = out.find((c) => c.id === 'optimizer-ok')
    expect(opt).toBeDefined()
    expect(opt!.level).toBe('ok')
  })

  it("所有輸出 level 僅限 'error' | 'warn' | 'ok'", () => {
    const out = detectConflicts(DEFAULT_CONFIG, BBS_ROWS)
    expect(out.length).toBeGreaterThan(0)
    for (const c of out) expect(['error', 'warn', 'ok']).toContain(c.level)
  })
})
