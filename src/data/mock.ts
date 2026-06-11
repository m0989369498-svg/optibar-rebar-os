import type {
  BbsRow,
  CuttingPlan,
  PostInstalledItem,
  ProjectConfig,
  RebarSize,
  BarShape,
} from '../types'
import { REBAR_UNIT_WEIGHT, floorColor } from '../lib/constants'

// ---------------------------------------------------------------------------
// 預設專案合約 (對應 PRD 3.1)
// ---------------------------------------------------------------------------
export const DEFAULT_CONFIG: ProjectConfig = {
  projectId: 'PRJ-2026-001',
  projectName: '市政都更 A7 街廓新建統包工程',
  contractRules: {
    maxWastePercentage: 5.0,
    mandatoryCouplerSize: '#8',
    noSpliceZone: 'middle_third',
    overlapMultiplier: 40,
  },
  postInstalledRules: {
    standard: 'Hilti HIT-RE 500 V4',
    aiCongestionRate: 8.0,
    userOverrideRate: 5.0,
  },
}

// ---------------------------------------------------------------------------
// 形狀庫
// ---------------------------------------------------------------------------
export const SHAPES: Record<string, BarShape> = {
  straight: { code: 'S01', label: '直料', hook: 'none' },
  stirrup135: { code: 'T03', label: '箍筋 (135° 彎鉤)', hook: 'hook_135' },
  lhook90: { code: 'L02', label: 'L 形 (90° 彎鉤)', hook: 'hook_90' },
  uhook: { code: 'U04', label: 'U 形補強', hook: 'hook_180' },
}

// ---------------------------------------------------------------------------
// BBS 料單 (對應 BBS 報表端)
// ---------------------------------------------------------------------------
function bbs(
  id: string,
  member: string,
  floor: string,
  rebarSize: RebarSize,
  shape: BarShape,
  cutLength_mm: number,
  quantity: number,
): BbsRow {
  const unit = REBAR_UNIT_WEIGHT[rebarSize]
  const totalWeight_kg = (cutLength_mm / 1000) * unit * quantity
  return {
    id,
    member,
    floor,
    rebarSize,
    shape,
    cutLength_mm,
    quantity,
    unitWeight_kg_per_m: unit,
    totalWeight_kg: Math.round(totalWeight_kg * 10) / 10,
    colorCode: floorColor(floor).hex,
  }
}

export const BBS_ROWS: BbsRow[] = [
  bbs('R01', 'B1 大樑', '2F', '#8', SHAPES.straight, 11800, 64),
  bbs('R02', 'B1 大樑', '2F', '#8', SHAPES.lhook90, 8650, 48),
  bbs('R03', 'B1 大樑', '2F', '#4', SHAPES.stirrup135, 1850, 420),
  bbs('R04', 'C3 柱', '1F', '#10', SHAPES.straight, 14200, 32),
  bbs('R05', 'C3 柱', '1F', '#4', SHAPES.stirrup135, 2050, 360),
  bbs('R06', 'W1 剪力牆', '3F', '#6', SHAPES.straight, 9200, 88),
  bbs('R07', 'W1 剪力牆', '3F', '#5', SHAPES.lhook90, 4200, 120),
  bbs('R08', 'S2 樓板', '4F', '#5', SHAPES.straight, 6400, 156),
  bbs('R09', 'FB1 基礎樑', 'B1', '#9', SHAPES.straight, 12000, 40),
  bbs('R10', 'FB1 基礎樑', 'B1', '#4', SHAPES.stirrup135, 2400, 280),
  // 超長料 (>15M 母材)：必須拆段續接 — 展示「合約規則驅動裁切」
  // R11 #10 ≥ 強制續接號數 → 機械續接器 (不加搭接)；R12 #6 → 搭接 (加 40d)
  bbs('R11', 'B2 轉換大樑', '3F', '#10', SHAPES.straight, 18000, 24),
  bbs('R12', 'W2 外牆水平筋', '5F', '#6', SHAPES.straight, 16800, 96),
]

// ---------------------------------------------------------------------------
// 植筋資料模型 (對應 PRD 3.2 + 現場端植筋剖面圖)
// ---------------------------------------------------------------------------
export const POST_INSTALLED_ITEMS: PostInstalledItem[] = [
  {
    id: 'PI01',
    rebarSize: '#6',
    concreteStrength: 280,
    calculatedDrillDepth_mm: 240,
    exposedLength_mm: 600,
    requiredChemical_ml: 45.5,
    visualColorCode: floorColor('2F').hex,
    floor: '2F',
    holeCount: 320,
    zone: '2F 既有梁 — 新增懸臂版植筋',
  },
  {
    id: 'PI02',
    rebarSize: '#5',
    concreteStrength: 280,
    calculatedDrillDepth_mm: 190,
    exposedLength_mm: 480,
    requiredChemical_ml: 32.0,
    visualColorCode: floorColor('3F').hex,
    floor: '3F',
    holeCount: 410,
    zone: '3F 剪力牆 — 牆柱介面補強',
  },
  {
    id: 'PI03',
    rebarSize: '#8',
    concreteStrength: 350,
    calculatedDrillDepth_mm: 320,
    exposedLength_mm: 760,
    requiredChemical_ml: 78.0,
    visualColorCode: floorColor('1F').hex,
    floor: '1F',
    holeCount: 96,
    zone: '1F 柱 — 續接植筋',
  },
  {
    id: 'PI04',
    rebarSize: '#4',
    concreteStrength: 280,
    calculatedDrillDepth_mm: 130,
    exposedLength_mm: 350,
    requiredChemical_ml: 18.5,
    visualColorCode: floorColor('4F').hex,
    floor: '4F',
    holeCount: 520,
    zone: '4F 樓板 — 開口補強箍',
  },
]

// 取 PRD 範例那筆做「主示範孔」(現場端植筋剖面圖預設)
export const FEATURED_HOLE = POST_INSTALLED_ITEMS[0]

// ---------------------------------------------------------------------------
// 鋼筋裁切計畫 (現場端彩色裁切圖)
// ---------------------------------------------------------------------------
function plan(
  id: string,
  rebarSize: RebarSize,
  stockLength_mm: number,
  member: string,
  floor: string,
  pieces: { length_mm: number; label: string; isOffcut?: boolean; hook?: CuttingPlan['pieces'][number]['hook'] }[],
): CuttingPlan {
  const color = floorColor(floor).hex
  const built = pieces.map((p) => ({
    length_mm: p.length_mm,
    label: p.label,
    isOffcut: p.isOffcut ?? false,
    hook: p.hook ?? ('none' as const),
    colorCode: p.isOffcut ? '#f59e0b' : color,
  }))
  const used = built.reduce((s, p) => s + p.length_mm, 0)
  const offcut = Math.max(0, stockLength_mm - used)
  const productive = built.filter((p) => !p.isOffcut).reduce((s, p) => s + p.length_mm, 0)
  return {
    id,
    rebarSize,
    stockLength_mm,
    member,
    floor,
    pieces: built,
    offcut_mm: offcut,
    utilization: Math.round((productive / stockLength_mm) * 1000) / 10,
  }
}

export const CUTTING_PLANS: CuttingPlan[] = [
  // 場景 A：一般彩色裁切 — 15M 母材切兩段 + 黃色剩料
  plan('CP01', '#8', 15000, 'B1 大樑', '2F', [
    { length_mm: 6500, label: '主筋 a', hook: 'hook_90' },
    { length_mm: 6500, label: '主筋 b', hook: 'hook_90' },
    { length_mm: 1800, label: '剩料 (可再利用)', isOffcut: true },
  ]),
  // 含 135° 彎鉤的箍筋 (紅圈防呆)
  plan('CP02', '#4', 12000, 'B1 大樑', '2F', [
    { length_mm: 1850, label: '箍筋 ×6', hook: 'hook_135' },
    { length_mm: 1850, label: '箍筋 ×6', hook: 'hook_135' },
    { length_mm: 1850, label: '箍筋 ×6', hook: 'hook_135' },
    { length_mm: 1850, label: '箍筋 ×6', hook: 'hook_135' },
    { length_mm: 1850, label: '箍筋 ×6', hook: 'hook_135' },
    { length_mm: 1850, label: '箍筋 ×6', hook: 'hook_135' },
    { length_mm: 900, label: '剩料', isOffcut: true },
  ]),
  // 柱主筋 15M 高利用率
  plan('CP03', '#10', 15000, 'C3 柱', '1F', [
    { length_mm: 14200, label: '柱主筋', hook: 'none' },
    { length_mm: 760, label: '剩料', isOffcut: true },
  ]),
]

export const FEATURED_CUT = CUTTING_PLANS[0]
