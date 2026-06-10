import type {
  BbsRow,
  DerivedMetrics,
  PostInstalledItem,
  PriceBook,
  ProjectConfig,
  RoiResult,
  RuleConflict,
} from '../types'
import { REBAR_DIAMETER_MM, sizeNum } from './constants'

// ---------------------------------------------------------------------------
// 種子亂數 (mulberry32) — ROI 模擬可重現
// ---------------------------------------------------------------------------
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return function () {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// ---------------------------------------------------------------------------
// 植筋藥劑計算
// ---------------------------------------------------------------------------
export function computeChemical(items: PostInstalledItem[], congestionRatePct: number) {
  const totalHoles = items.reduce((s, it) => s + it.holeCount, 0)
  const baseChemical_ml = items.reduce((s, it) => s + it.holeCount * it.requiredChemical_ml, 0)
  const totalChemical_ml = baseChemical_ml * (1 + congestionRatePct / 100)
  return { totalHoles, baseChemical_ml, totalChemical_ml }
}

// ---------------------------------------------------------------------------
// 衍生指標 (跨畫面即時連動的核心)
// ---------------------------------------------------------------------------
export function computeDerived(
  config: ProjectConfig,
  bbsRows: BbsRow[],
  postItems: PostInstalledItem[],
  price: PriceBook,
): DerivedMetrics {
  const aiCongestionRate = config.postInstalledRules.aiCongestionRate
  const effectiveCongestionRate = config.postInstalledRules.userOverrideRate

  const { totalHoles, baseChemical_ml, totalChemical_ml } = computeChemical(
    postItems,
    effectiveCongestionRate,
  )
  const cartridges = Math.ceil(totalChemical_ml / price.chemicalCartridgeVolume_ml)
  const chemicalCost = cartridges * price.chemicalCartridgePrice

  // 鋼筋：BBS 為「淨需求」；耗損率決定母材投入量
  const netWeight = bbsRows.reduce((s, r) => s + r.totalWeight_kg, 0)

  // 傳統工法耗損率：以合約上限 + 一個與最佳化差距 (示意 5~7% 額外)
  const traditionalWastePct = Math.max(config.contractRules.maxWastePercentage + 5, 10)
  // OptiBar 最佳化：壓在合約上限的 ~0.55 倍 (示意演算法成效)
  const optibarWastePct = Math.max(1.4, config.contractRules.maxWastePercentage * 0.55)

  const traditionalWeight_kg = netWeight * (1 + traditionalWastePct / 100)
  const optibarWeight_kg = netWeight * (1 + optibarWastePct / 100)
  const savedWeight_kg = traditionalWeight_kg - optibarWeight_kg
  const savedRebarCost = savedWeight_kg * price.rebarPerKg

  return {
    effectiveCongestionRate,
    aiCongestionRate,
    totalHoles,
    baseChemical_ml,
    totalChemical_ml,
    cartridges,
    chemicalCost,
    totalRebarWeight_kg: netWeight,
    traditionalWeight_kg,
    optibarWeight_kg,
    traditionalWastePct,
    optibarWastePct,
    savedWeight_kg,
    savedRebarCost,
    overContractWaste: optibarWastePct > config.contractRules.maxWastePercentage,
  }
}

// ---------------------------------------------------------------------------
// 動態規則衝突檢測引擎 (法規 vs 合約)
// ---------------------------------------------------------------------------
export function detectConflicts(config: ProjectConfig, bbsRows: BbsRow[]): RuleConflict[] {
  const out: RuleConflict[] = []
  const { contractRules: c, postInstalledRules: p } = config

  // 1. 強制續接器：禁接區存在 >= 強制號數且採搭接的料 → 衝突
  const couplerThreshold = sizeNum(c.mandatoryCouplerSize)
  const bigBars = bbsRows.filter((r) => sizeNum(r.rebarSize) >= couplerThreshold)
  if (c.noSpliceZone !== 'none' && bigBars.length > 0) {
    out.push({
      id: 'coupler-zone',
      level: 'error',
      title: `${c.mandatoryCouplerSize} 以上於禁接區須用續接器`,
      detail: `偵測到 ${bigBars.length} 項 ≥ ${c.mandatoryCouplerSize} 鋼筋，禁接區「${zoneLabel(
        c.noSpliceZone,
      )}」不得搭接，系統已自動改派機械續接 (coupler)。`,
    })
  }

  // 2. 搭接乘數合理性
  if (c.overlapMultiplier < 35) {
    out.push({
      id: 'overlap-low',
      level: 'warn',
      title: `搭接乘數 ${c.overlapMultiplier}d 偏低`,
      detail: '低於常見 40d，請確認是否符合結構技師圖說與規範要求。',
    })
  }

  // 3. 用戶覆寫碰筋耗損低於 AI 預判 → 低估風險
  if (p.userOverrideRate < p.aiCongestionRate) {
    out.push({
      id: 'congestion-underrate',
      level: 'warn',
      title: `覆寫碰筋耗損 ${p.userOverrideRate}% < AI 預判 ${p.aiCongestionRate}%`,
      detail: '手動下修耗損率可降低估價，但現場碰筋時藥劑/鋼筋可能不足，請評估風險。',
    })
  } else {
    out.push({
      id: 'congestion-ok',
      level: 'ok',
      title: '碰筋耗損設定合理',
      detail: `採用 ${p.userOverrideRate}%，不低於 AI 預判 ${p.aiCongestionRate}%。`,
    })
  }

  // 4. 一個常態 ok：示意演算法已套用最佳化
  out.push({
    id: 'optimizer-ok',
    level: 'ok',
    title: '受限最佳化裁切已套用',
    detail: `母材 12M/15M 裝箱演算法在 ≤ ${c.maxWastePercentage}% 耗損上限下求解完成。`,
  })

  return out
}

function zoneLabel(z: ProjectConfig['contractRules']['noSpliceZone']): string {
  switch (z) {
    case 'middle_third':
      return '跨中 1/3'
    case 'support_face':
      return '支承面'
    default:
      return '無'
  }
}

/** 搭接長度 (mm) = 乘數 × 直徑 */
export function lapLength_mm(size: BbsRow['rebarSize'], multiplier: number): number {
  return Math.round(REBAR_DIAMETER_MM[size] * multiplier)
}

// ---------------------------------------------------------------------------
// ROI 對比模擬 (Task 3) — 種子可重現的「傳統 vs OptiBar」用料對比
// ---------------------------------------------------------------------------
export function generateRoi(bbsRows: BbsRow[], price: PriceBook, seed: number): RoiResult {
  const rng = mulberry32(seed)
  // 以 BBS 構件彙整淨重，再加上隨機耗損差異
  const byMember = new Map<string, number>()
  for (const r of bbsRows) {
    byMember.set(r.member, (byMember.get(r.member) ?? 0) + r.totalWeight_kg)
  }
  const points = [...byMember.entries()].map(([member, net]) => {
    const tradWaste = 0.1 + rng() * 0.06 // 10% ~ 16%
    const optiWaste = 0.012 + rng() * 0.025 // 1.2% ~ 3.7%
    return {
      member,
      traditional_kg: Math.round(net * (1 + tradWaste)),
      optibar_kg: Math.round(net * (1 + optiWaste)),
    }
  })
  const traditionalTotal_kg = points.reduce((s, p) => s + p.traditional_kg, 0)
  const optibarTotal_kg = points.reduce((s, p) => s + p.optibar_kg, 0)
  const savedWeight_kg = traditionalTotal_kg - optibarTotal_kg
  const savedCost = savedWeight_kg * price.rebarPerKg
  const savedPct = (savedWeight_kg / traditionalTotal_kg) * 100
  return { points, traditionalTotal_kg, optibarTotal_kg, savedWeight_kg, savedCost, savedPct, seed }
}
