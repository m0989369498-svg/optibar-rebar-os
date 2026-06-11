import { useMemo, useState } from 'react'
import {
  Scissors,
  Drill,
  AlertTriangle,
  CheckCircle2,
  ChevronRight,
  QrCode,
  Layers,
  Gauge,
  Recycle,
  Ruler,
  Droplet,
  Wifi,
  BatteryFull,
  ShieldAlert,
} from 'lucide-react'
import { useOptibar } from '../store'
import { PhoneFrame, Badge, cx } from '../components/ui'
import { floorColor } from '../lib/constants'
import { mmToM, fmt1, fmtInt } from '../lib/format'
import type { CuttingPlan, CutPiece, PostInstalledItem } from '../types'

// ============================================================================
// 畫面三：現場師傅掃碼端 (Site Mobile App)
// 零學習成本、字大、對比強、色碼防呆。整支 UI 包在 <PhoneFrame> 內。
// ============================================================================

type Scene = 'cut' | 'post'

export function SiteMobile() {
  const { cuttingPlans, postItems, config, bbsRows, scannedItemId, scannedScene } = useOptibar()

  const [scene, setScene] = useState<Scene>(scannedScene)

  // 掃 QR 進場的料項 (深連結 ?item=)
  const scannedRow = scannedItemId ? bbsRows.find((r) => r.id === scannedItemId) : undefined

  // 主示範裁切計畫 (場景 A)：掃描者 → 優先「同構件+同號數」精準聚焦，再退回同構件、含 135° 彎鉤、第一筆
  const featuredCut: CuttingPlan =
    (scannedRow &&
      cuttingPlans.find(
        (p) => p.member === scannedRow.member && p.rebarSize === scannedRow.rebarSize,
      )) ||
    (scannedRow && cuttingPlans.find((p) => p.member === scannedRow.member)) ||
    cuttingPlans.find((p) => p.pieces.some((pc) => pc.hook === 'hook_135')) ||
    cuttingPlans[0]
  // 主示範植筋孔 (場景 B)
  const featuredHole: PostInstalledItem = postItems[0]

  // context bar：用裁切計畫所在樓層做大面積底色 (剛掃完 QR 進場)
  const ctxFloor = scene === 'cut' ? featuredCut.floor : featuredHole.floor
  const ctxMember = scene === 'cut' ? featuredCut.member : featuredHole.zone
  const ctxSize = scene === 'cut' ? featuredCut.rebarSize : featuredHole.rebarSize
  const fc = floorColor(ctxFloor)

  // 同構件的其他裁切計畫卡片 (場景 A 下方列表)
  const relatedCuts = useMemo(
    () => cuttingPlans.filter((p) => p.id !== featuredCut.id),
    [cuttingPlans, featuredCut.id],
  )

  return (
    <PhoneFrame>
      <div className="flex min-h-full flex-col bg-ink-900">
        <StatusBar />
        <ContextBar floorHex={fc.hex} floorTextHex={fc.textHex} floorLabel={fc.label} floor={fc.floor}
          member={ctxMember} size={ctxSize} scene={scene} scannedId={scannedRow?.id} />
        <SceneSwitch scene={scene} onChange={setScene} />

        <div className="flex-1 px-4 pb-8 pt-4">
          {scene === 'cut' ? (
            <CutScene plan={featuredCut} related={relatedCuts} />
          ) : (
            <PostScene item={featuredHole} standard={config.postInstalledRules.standard} />
          )}
        </div>
      </div>
    </PhoneFrame>
  )
}

// ---------------------------------------------------------------------------
// 假狀態列 (時間 / 訊號) — 提升 App 擬真度
// ---------------------------------------------------------------------------
function StatusBar() {
  return (
    <div className="flex items-center justify-between px-5 pb-1 pt-3 text-[11px] font-semibold text-ink-400">
      <span className="num">09:41</span>
      <span className="flex items-center gap-1.5">
        <Wifi className="h-3.5 w-3.5" />
        <span className="num">5G</span>
        <BatteryFull className="h-3.5 w-3.5" />
      </span>
    </div>
  )
}

// ---------------------------------------------------------------------------
// 頂部 context bar：剛掃完 QR、大面積樓層底色、大字樓層 + 構件
// ---------------------------------------------------------------------------
function ContextBar({
  floorHex,
  floorTextHex,
  floorLabel,
  floor,
  member,
  size,
  scene,
  scannedId,
}: {
  floorHex: string
  floorTextHex: string
  floorLabel: string
  floor: string
  member: string
  size: string
  scene: Scene
  scannedId?: string
}) {
  return (
    <div
      className="relative overflow-hidden px-4 pb-4 pt-3"
      style={{ background: floorHex, color: floorTextHex }}
    >
      {/* 大面積樓層代號浮水印 */}
      <div
        className="pointer-events-none absolute -right-3 -top-5 select-none text-[120px] font-black leading-none opacity-15"
        style={{ color: floorTextHex }}
      >
        {floor}
      </div>

      <div className="relative flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.18em] opacity-90">
        <QrCode className="h-3.5 w-3.5" />
        已掃描 · OptiBar 智鋼精算{scannedId ? ` · 料項 ${scannedId}` : ''}
      </div>

      <div className="relative mt-2 flex items-end justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-baseline gap-2">
            <span className="num text-5xl font-black leading-none tracking-tight">{floor}</span>
            <span className="text-base font-bold opacity-90">{floorLabel}</span>
          </div>
          <div className="mt-2 truncate text-lg font-extrabold">{member}</div>
        </div>
        <div className="shrink-0 text-right">
          <div
            className="rounded-lg px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider"
            style={{ background: 'rgba(0,0,0,0.22)' }}
          >
            {scene === 'cut' ? '鋼筋裁切' : '植筋作業'}
          </div>
          <div className="num mt-1.5 text-2xl font-black">{size}</div>
        </div>
      </div>

      {/* 色碼防呆條 */}
      <div className="relative mt-3 flex items-center gap-1.5 text-[11px] font-semibold opacity-90">
        <span
          className="inline-block h-3 w-3 rounded-sm ring-1 ring-black/20"
          style={{ background: floorTextHex }}
        />
        本層作業色碼 — 請核對料牌底色一致
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// 大觸控 二選一 segmented：鋼筋裁切圖 / 植筋剖面圖
// ---------------------------------------------------------------------------
function SceneSwitch({ scene, onChange }: { scene: Scene; onChange: (s: Scene) => void }) {
  const tabs: { key: Scene; label: string; icon: React.ReactNode }[] = [
    { key: 'cut', label: '鋼筋裁切圖', icon: <Scissors className="h-5 w-5" /> },
    { key: 'post', label: '植筋剖面圖', icon: <Drill className="h-5 w-5" /> },
  ]
  return (
    <div className="px-4 pt-4">
      <div className="grid grid-cols-2 gap-2 rounded-2xl border border-white/[0.06] bg-ink-850/80 p-1.5">
        {tabs.map((t) => {
          const active = scene === t.key
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => onChange(t.key)}
              className={cx(
                'flex items-center justify-center gap-2 rounded-xl py-3.5 text-[15px] font-extrabold transition active:scale-[0.98]',
                active
                  ? 'bg-gradient-to-b from-opti-400 to-opti-600 text-ink-950 shadow-glow'
                  : 'text-ink-400 hover:bg-white/5',
              )}
            >
              {t.icon}
              {t.label}
            </button>
          )
        })}
      </div>
    </div>
  )
}

// ===========================================================================
// 場景 A — 一般鋼筋彩色裁切圖
// ===========================================================================
function CutScene({ plan, related }: { plan: CuttingPlan; related: CuttingPlan[] }) {
  const { bbsRows, progress, markDone, notify } = useOptibar()
  const hasHook135 = plan.pieces.some((p) => p.hook === 'hook_135')

  // 本批 = 料單中「同構件 + 同號數」的所有料列；最佳化計畫若對不到料列則隱藏回報鈕
  const batchIds = useMemo(
    () =>
      bbsRows
        .filter((r) => r.member === plan.member && r.rebarSize === plan.rebarSize)
        .map((r) => r.id),
    [bbsRows, plan.member, plan.rebarSize],
  )
  const batchDone = batchIds.length > 0 && batchIds.every((id) => !!progress[id])

  const reportBatch = () => {
    markDone(batchIds, !batchDone)
    if (!batchDone) notify(`已回報完成：本批裁切 (${batchIds.length} 項料件)`, 'good')
    else notify('已取消回報：本批裁切', 'neutral')
  }

  return (
    <div className="fade-up space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Layers className="h-4 w-4 text-opti-300" />
          <span className="text-sm font-bold text-white">
            母材裁切圖 · {mmToM(plan.stockLength_mm)}M 原條
          </span>
        </div>
        <Badge tone="opti">{plan.rebarSize}</Badge>
      </div>

      {hasHook135 && (
        <div className="flex items-center gap-2 rounded-xl border border-danger-500/40 bg-danger-500/10 px-3 py-2.5">
          <ShieldAlert className="h-5 w-5 shrink-0 text-danger-400" />
          <p className="text-[13px] font-bold leading-snug text-danger-300">
            本批含 135° 彎鉤箍筋 — 紅圈處務必照圖加工，嚴禁拉直！
          </p>
        </div>
      )}

      <StockBarDiagram plan={plan} />
      <CutPieceLegend plan={plan} />
      <UtilizationStrip plan={plan} />

      {/* 本批裁切完成回報 (現場 → 辦公室閉環) */}
      {batchIds.length > 0 && (
        <button
          type="button"
          onClick={reportBatch}
          className={cx(
            'flex w-full items-center justify-center gap-2.5 rounded-2xl py-4 text-lg font-black transition active:scale-[0.99]',
            batchDone
              ? 'bg-good-400 text-ink-950 ring-2 ring-good-300 shadow-glow'
              : 'bg-gradient-to-b from-good-500 to-good-600 text-white shadow-glow',
          )}
        >
          <CheckCircle2 className="h-6 w-6" />
          {batchDone ? '本批已完成 ✓ — 已回報' : '本批裁切完成 ✓'}
        </button>
      )}

      <div className="pt-1">
        <div className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-400">
          <Scissors className="h-3.5 w-3.5" />
          同工區其他裁切計畫
        </div>
        <div className="space-y-2">
          {related.map((p) => (
            <RelatedCutCard key={p.id} plan={p} />
          ))}
        </div>
      </div>
    </div>
  )
}

// 統一剩料計算：mock 的 plan() 會同時把 isOffcut 段放進 pieces，又另算 offcut_mm
// (母材未用盡的尾段)。為避免「兩段黃色剩料 + 數字不一致」，此處將兩者合併為單一剩料來源：
//   生產段 = pieces 中 !isOffcut 者
//   剩料總長 = pieces 內 isOffcut 段長度 + plan.offcut_mm
// 大圖黃塊、UtilizationStrip 剩料數字、利用率% 三者皆以此為準，確保一致。
function planOffcut(plan: CuttingPlan): number {
  const offcutInPieces = plan.pieces
    .filter((p) => p.isOffcut)
    .reduce((s, p) => s + p.length_mm, 0)
  return offcutInPieces + plan.offcut_mm
}

// 母材長條：依長度比例切分彩色區塊，135° 彎鉤段加紅色閃爍圈防呆
function StockBarDiagram({ plan }: { plan: CuttingPlan }) {
  const total = plan.stockLength_mm
  // 生產段：排除 isOffcut，避免與尾端統一剩料黃塊重複渲染
  const prodPieces = plan.pieces.filter((p) => !p.isOffcut)
  const segs: { piece: CutPiece; pct: number }[] = prodPieces.map((p) => ({
    piece: p,
    pct: (p.length_mm / total) * 100,
  }))
  const offcut = planOffcut(plan)
  const offcutPct = (offcut / total) * 100

  return (
    <div className="rounded-2xl border border-white/[0.06] bg-ink-850/80 p-4 shadow-panel">
      <div className="mb-2 flex items-center justify-between text-[11px] font-semibold text-ink-400">
        <span className="num">0 M</span>
        <span className="flex items-center gap-1">
          <Ruler className="h-3.5 w-3.5" />
          母材全長 {mmToM(total)} M
        </span>
        <span className="num">{mmToM(total)} M</span>
      </div>

      {/* 母材本體 */}
      <div className="relative flex h-[68px] w-full overflow-hidden rounded-lg ring-1 ring-black/40">
        {segs.map((s, i) => {
          const isHook135 = s.piece.hook === 'hook_135'
          return (
            <div
              key={i}
              className="relative flex items-center justify-center border-r border-ink-950/60 last:border-r-0"
              style={{
                width: `${s.pct}%`,
                background: s.piece.colorCode,
                color: pickText(s.piece.colorCode),
              }}
            >
              {/* 135° 彎鉤防呆紅圈 */}
              {isHook135 && (
                <span className="pulse-danger pointer-events-none absolute inset-1 rounded-md ring-2 ring-danger-500" />
              )}
              <span className="num px-1 text-center text-[12px] font-black leading-tight drop-shadow">
                {mmToM(s.piece.length_mm)}M
                {isHook135 && (
                  <span className="mt-0.5 block text-[9px] font-black tracking-wide">135°↩</span>
                )}
              </span>
            </div>
          )
        })}
        {/* 統一剩料尾段 (黃色) — 單一來源，長度與下方數字一致 */}
        {offcut > 0 && (
          <div
            className="relative flex items-center justify-center border-l border-ink-950/60"
            style={{ width: `${offcutPct}%`, background: '#f59e0b', color: '#1a0e00' }}
          >
            <span className="num px-1 text-center text-[11px] font-black leading-tight">
              {mmToM(offcut)}M
            </span>
          </div>
        )}
      </div>

      {/* 區塊用途標籤 (下方) */}
      <div className="mt-2 flex w-full">
        {segs.map((s, i) => (
          <div
            key={i}
            className="truncate px-0.5 text-center text-[10px] font-semibold text-ink-400"
            style={{ width: `${s.pct}%` }}
          >
            {s.piece.label}
          </div>
        ))}
        {offcut > 0 && (
          <div
            className="truncate px-0.5 text-center text-[10px] font-bold text-steel-300"
            style={{ width: `${offcutPct}%` }}
          >
            剩料·可再利用
          </div>
        )}
      </div>
    </div>
  )
}

// 圖例 (生產段 / 剩料 / 彎鉤)
function CutPieceLegend({ plan }: { plan: CuttingPlan }) {
  const prodColor = plan.pieces.find((p) => !p.isOffcut)?.colorCode ?? floorColor(plan.floor).hex
  const hasHook135 = plan.pieces.some((p) => p.hook === 'hook_135')
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl bg-ink-850/50 px-3 py-2.5 text-[12px] font-semibold text-ink-400">
      <span className="inline-flex items-center gap-1.5">
        <span className="h-3 w-4 rounded-sm" style={{ background: prodColor }} />
        生產段 (本層色)
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span className="h-3 w-4 rounded-sm" style={{ background: '#f59e0b' }} />
        剩料 可再利用
      </span>
      {hasHook135 && (
        <span className="inline-flex items-center gap-1.5 text-danger-400">
          <AlertTriangle className="h-3.5 w-3.5" />
          135° 彎鉤防呆
        </span>
      )}
    </div>
  )
}

// 利用率 + 剩料長度
function UtilizationStrip({ plan }: { plan: CuttingPlan }) {
  const offcut = planOffcut(plan)
  return (
    <div className="grid grid-cols-2 gap-3">
      <div className="rounded-xl border border-white/[0.06] bg-ink-800/60 p-3.5">
        <div className="flex items-center gap-1.5 text-[11px] font-medium text-ink-400">
          <Gauge className="h-3.5 w-3.5" />
          母材利用率
        </div>
        <div className="mt-1.5 flex items-baseline gap-1">
          <span className="num text-3xl font-black text-good-400">{fmt1(plan.utilization)}</span>
          <span className="text-sm font-bold text-ink-400">%</span>
        </div>
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-ink-700">
          <div
            className="h-full rounded-full bg-gradient-to-r from-good-600 to-good-400"
            style={{ width: `${plan.utilization}%` }}
          />
        </div>
      </div>
      <div className="rounded-xl border border-white/[0.06] bg-ink-800/60 p-3.5">
        <div className="flex items-center gap-1.5 text-[11px] font-medium text-ink-400">
          <Recycle className="h-3.5 w-3.5" />
          剩料長度
        </div>
        <div className="mt-1.5 flex items-baseline gap-1">
          <span className="num text-3xl font-black text-steel-400">{fmtInt(offcut)}</span>
          <span className="text-sm font-bold text-ink-400">mm</span>
        </div>
        <div className="mt-2 text-[11px] font-semibold text-steel-300">≈ {mmToM(offcut)} M 回收再利用</div>
      </div>
    </div>
  )
}

// 同構件其他裁切計畫卡片
function RelatedCutCard({ plan }: { plan: CuttingPlan }) {
  const { bbsRows, progress } = useOptibar()
  const fc = floorColor(plan.floor)
  const hasHook135 = plan.pieces.some((p) => p.hook === 'hook_135')
  // 該卡對應料列 (同構件+同號數) 全完成 → 顯示「已完成」徽章
  const ids = useMemo(
    () =>
      bbsRows
        .filter((r) => r.member === plan.member && r.rebarSize === plan.rebarSize)
        .map((r) => r.id),
    [bbsRows, plan.member, plan.rebarSize],
  )
  const cardDone = ids.length > 0 && ids.every((id) => !!progress[id])
  return (
    <div className="flex items-center gap-3 rounded-xl border border-white/[0.06] bg-ink-850/70 px-3 py-3">
      <span
        className="grid h-10 w-10 shrink-0 place-items-center rounded-lg text-[12px] font-black"
        style={{ background: fc.hex, color: fc.textHex }}
      >
        {plan.floor}
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="truncate text-sm font-bold text-white">{plan.member}</span>
          <Badge tone="opti">{plan.rebarSize}</Badge>
          {cardDone && <Badge tone="good">已完成</Badge>}
          {hasHook135 && (
            <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-danger-400">
              <AlertTriangle className="h-3 w-3" />
              135°
            </span>
          )}
        </div>
        <div className="num mt-0.5 text-[11px] text-ink-400">
          {mmToM(plan.stockLength_mm)}M 母材 · {plan.pieces.filter((p) => !p.isOffcut).length} 段 · 利用率 {fmt1(plan.utilization)}%
        </div>
      </div>
      <ChevronRight className="h-5 w-5 shrink-0 text-ink-500" />
    </div>
  )
}

// ===========================================================================
// 場景 B — 植筋專用剖面圖
// ===========================================================================
function PostScene({ item, standard }: { item: PostInstalledItem; standard: string }) {
  const { progress, toggleDone, notify } = useOptibar()
  const done = !!progress[item.id]
  const fc = floorColor(item.floor)

  const reportHole = () => {
    toggleDone(item.id)
    if (!done) notify('已回報完成：本孔植筋', 'good')
    else notify('已取消回報：本孔植筋', 'neutral')
  }

  return (
    <div className="fade-up space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Drill className="h-4 w-4 text-opti-300" />
          <span className="text-sm font-bold text-white">化學植筋剖面圖</span>
        </div>
        <Badge tone="steel">{item.rebarSize}</Badge>
      </div>

      {/* SVG 牆面剖面圖 */}
      <DrillSectionSvg item={item} floorHex={fc.hex} />

      {/* 最關鍵：本孔需注膠 (超大字) */}
      <ChemicalCallout ml={item.requiredChemical_ml} />

      {/* 規格資訊格 */}
      <div className="grid grid-cols-2 gap-3">
        <SpecTile label="鑽孔深度" value={fmtInt(item.calculatedDrillDepth_mm)} unit="mm" icon={<Drill className="h-3.5 w-3.5" />} />
        <SpecTile label="鋼筋外露" value={fmtInt(item.exposedLength_mm)} unit="mm" icon={<Ruler className="h-3.5 w-3.5" />} />
        <SpecTile label="鋼筋號數" value={item.rebarSize} icon={<Layers className="h-3.5 w-3.5" />} />
        <SpecTile label="混凝土強度" value={fmtInt(item.concreteStrength)} unit="kgf/cm²" icon={<Gauge className="h-3.5 w-3.5" />} />
      </div>

      {/* 植筋標準 + 樓層色碼 */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[0.06] bg-ink-850/70 px-3.5 py-3">
        <div className="min-w-0">
          <div className="text-[11px] font-medium text-ink-400">植筋標準</div>
          <div className="truncate text-sm font-bold text-white">{standard}</div>
        </div>
        <span
          className="shrink-0 rounded-md px-2.5 py-1 text-[12px] font-black"
          style={{ background: fc.hex, color: fc.textHex }}
        >
          {item.floor} 色碼
        </span>
      </div>

      {/* 完成本孔 (現場回報感) */}
      <button
        type="button"
        onClick={reportHole}
        className={cx(
          'flex w-full items-center justify-center gap-2.5 rounded-2xl py-4 text-lg font-black transition active:scale-[0.99]',
          done
            ? 'bg-good-400 text-ink-950 ring-2 ring-good-300 shadow-glow'
            : 'bg-gradient-to-b from-good-500 to-good-600 text-white shadow-glow',
        )}
      >
        <CheckCircle2 className="h-6 w-6" />
        {done ? '本孔已完成 ✓ — 已回報' : '完成本孔'}
      </button>
      {done && (
        <p className="text-center text-[12px] font-semibold text-good-400">
          已記錄 1 孔 · 本區尚餘 {fmtInt(item.holeCount - 1)} 孔
        </p>
      )}
    </div>
  )
}

// 混凝土牆剖面 SVG — 灰色混凝土塊(斜線 hatch) + 鑽孔 + 鋼筋插入外露 + 標註線
function DrillSectionSvg({ item, floorHex }: { item: PostInstalledItem; floorHex: string }) {
  // viewBox 座標系 (與真實 mm 不等比，純示意但比例感正確)
  const W = 340
  const H = 230
  const wallX = 30 // 混凝土左緣
  const wallRight = 168 // 混凝土右緣 (牆面)
  const holeY = 120 // 鑽孔中心線 y
  const holeR = 13 // 鑽孔半徑
  const rebarTipX = 56 // 鋼筋孔內末端
  const rebarOutX = 300 // 鋼筋外露末端

  return (
    <div className="overflow-hidden rounded-2xl border border-white/[0.06] bg-ink-850/80 p-3 shadow-panel">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="化學植筋剖面示意圖">
        <defs>
          <pattern id="concreteHatch" width="9" height="9" patternTransform="rotate(45)" patternUnits="userSpaceOnUse">
            <rect width="9" height="9" fill="#2a3340" />
            <line x1="0" y1="0" x2="0" y2="9" stroke="#3a4654" strokeWidth="1.6" />
          </pattern>
          <linearGradient id="rebarGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#ffb347" />
            <stop offset="1" stopColor="#d97706" />
          </linearGradient>
        </defs>

        {/* 混凝土塊 (左側、斜線質感) */}
        <rect x={wallX} y="20" width={wallRight - wallX} height={H - 40} fill="url(#concreteHatch)" stroke="#475569" strokeWidth="2" rx="3" />
        {/* 牆面線 (右緣) */}
        <line x1={wallRight} y1="20" x2={wallRight} y2={H - 20} stroke="#94a3b8" strokeWidth="2.5" />
        <text x={(wallX + wallRight) / 2} y="40" textAnchor="middle" fill="#cbd5e1" fontSize="11" fontWeight="700">
          既有混凝土
        </text>

        {/* 鑽孔 (混凝土內挖空，深色) */}
        <rect x={rebarTipX} y={holeY - holeR} width={wallRight - rebarTipX} height={holeR * 2} fill="#0b0f16" />

        {/* 化學藥劑 (孔內填充環) */}
        <rect x={rebarTipX} y={holeY - holeR} width={wallRight - rebarTipX} height={holeR * 2} fill={floorHex} opacity="0.18" />

        {/* 鋼筋 (插入孔內 + 外露)，竹節示意 */}
        <rect x={rebarTipX} y={holeY - 6} width={rebarOutX - rebarTipX} height="12" fill="url(#rebarGrad)" rx="2" />
        {Array.from({ length: 16 }).map((_, i) => {
          const x = rebarTipX + 8 + i * 15
          if (x > rebarOutX - 4) return null
          return <line key={i} x1={x} y1={holeY - 6} x2={x + 4} y2={holeY + 6} stroke="#7c4a02" strokeWidth="2" opacity="0.7" />
        })}

        {/* === 標註：鑽孔深度 (孔內) === */}
        <line x1={rebarTipX} y1={holeY + 30} x2={wallRight} y2={holeY + 30} stroke="#22bdd6" strokeWidth="1.5" />
        <line x1={rebarTipX} y1={holeY + 25} x2={rebarTipX} y2={holeY + 35} stroke="#22bdd6" strokeWidth="1.5" />
        <line x1={wallRight} y1={holeY + 25} x2={wallRight} y2={holeY + 35} stroke="#22bdd6" strokeWidth="1.5" />
        <text x={(rebarTipX + wallRight) / 2} y={holeY + 48} textAnchor="middle" fill="#7fe3f0" fontSize="12" fontWeight="800">
          鑽孔深度 {fmtInt(item.calculatedDrillDepth_mm)} mm
        </text>

        {/* === 標註：鋼筋外露 (牆外) === */}
        <line x1={wallRight} y1={holeY - 34} x2={rebarOutX} y2={holeY - 34} stroke="#f59e0b" strokeWidth="1.5" />
        <line x1={wallRight} y1={holeY - 39} x2={wallRight} y2={holeY - 29} stroke="#f59e0b" strokeWidth="1.5" />
        <line x1={rebarOutX} y1={holeY - 39} x2={rebarOutX} y2={holeY - 29} stroke="#f59e0b" strokeWidth="1.5" />
        <text x={(wallRight + rebarOutX) / 2} y={holeY - 42} textAnchor="middle" fill="#fcd34d" fontSize="12" fontWeight="800">
          鋼筋外露 {fmtInt(item.exposedLength_mm)} mm
        </text>

        {/* 鋼筋號數標籤 */}
        <text x={rebarOutX - 4} y={holeY + 26} textAnchor="end" fill="#fde68a" fontSize="11" fontWeight="700">
          {item.rebarSize} 竹節鋼筋
        </text>
      </svg>
    </div>
  )
}

// 最關鍵資訊：本孔需注膠 (超大字 + steel/opti 高亮)
function ChemicalCallout({ ml }: { ml: number }) {
  return (
    <div className="relative overflow-hidden rounded-2xl border border-steel-400/40 bg-gradient-to-br from-steel-500/20 to-opti-500/10 p-4 shadow-glow">
      <div className="flex items-center gap-1.5 text-[12px] font-bold uppercase tracking-[0.16em] text-steel-300">
        <Droplet className="h-4 w-4" />
        本孔需注膠
      </div>
      <div className="mt-1 flex items-baseline gap-2">
        <span className="num text-6xl font-black leading-none text-steel-300">{fmt1(ml)}</span>
        <span className="text-2xl font-black text-steel-400">ml</span>
      </div>
      <div className="mt-2 text-[12px] font-semibold text-ink-400">
        注膠至孔深 2/3 後插入鋼筋並旋轉，溢膠即足量 — 寧多勿少
      </div>
    </div>
  )
}

function SpecTile({
  label,
  value,
  unit,
  icon,
}: {
  label: string
  value: string
  unit?: string
  icon: React.ReactNode
}) {
  return (
    <div className="rounded-xl border border-white/[0.06] bg-ink-800/60 p-3.5">
      <div className="flex items-center gap-1.5 text-[11px] font-medium text-ink-400">
        {icon}
        {label}
      </div>
      <div className="mt-1.5 flex items-baseline gap-1">
        <span className="num text-2xl font-black text-white">{value}</span>
        {unit && <span className="text-xs font-bold text-ink-400">{unit}</span>}
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// helper：依背景色挑高對比文字色 (區塊內長度數字)
// ---------------------------------------------------------------------------
function pickText(hex: string): string {
  const h = hex.replace('#', '')
  if (h.length < 6) return '#ffffff'
  const r = parseInt(h.slice(0, 2), 16)
  const g = parseInt(h.slice(2, 4), 16)
  const b = parseInt(h.slice(4, 6), 16)
  // YIQ 亮度
  const yiq = (r * 299 + g * 587 + b * 114) / 1000
  return yiq >= 150 ? '#0b0f16' : '#ffffff'
}
