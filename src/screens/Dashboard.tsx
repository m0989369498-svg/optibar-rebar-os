import { useMemo, useRef, useState } from 'react'
import {
  Gauge,
  Coins,
  Droplets,
  Activity,
  Recycle,
  FileUp,
  ScanLine,
  Wand2,
  CheckCircle2,
  Sliders,
  AlertTriangle,
  CircleAlert,
  CircleCheck,
  ShieldAlert,
  RefreshCw,
  TrendingDown,
  QrCode,
  FileSpreadsheet,
  Receipt,
  Sparkles,
  Loader2,
  Upload,
  Save,
  FolderOpen,
  X,
  FileSearch,
  ShieldCheck,
  Quote,
  HardHat,
  Syringe,
  Pencil,
  Trash2,
  Plus,
} from 'lucide-react'
import { useOptibar } from '../store'
import {
  Panel,
  StatTile,
  Slider,
  SelectField,
  Button,
  Badge,
  CompareBars,
  SectionLabel,
  Divider,
  ColorChip,
  cx,
} from '../components/ui'
import {
  fmtInt,
  fmt1,
  fmtNTD,
  fmtPct,
  fmtWeight,
} from '../lib/format'
import { exportBbsXlsx, exportQuotationCsv, parseBbsImport } from '../lib/export'
import { sizeNum, floorColor, FLOOR_COLORS } from '../lib/constants'
import type { ConflictLevel, NoSpliceZone, PostInstalledItem, RebarSize } from '../types'
import type { ParseFieldKey } from '../lib/api'

// ============================================================================
// 畫面一：辦公室控制台 (OptiBar Dashboard)
// 主內容區 — KPI 總覽 / 合約設定 / 雙軌損耗覆寫 / 規則衝突 / ROI 模擬 / 匯出
// ============================================================================

// ---------------------------------------------------------------------------
// 本檔自用小元件 / helper
// ---------------------------------------------------------------------------

/** 衝突等級 → 視覺 token */
const CONFLICT_VIS: Record<
  ConflictLevel,
  { icon: typeof CircleCheck; ring: string; bg: string; text: string; tag: string }
> = {
  error: {
    icon: CircleAlert,
    ring: 'ring-danger-400/30',
    bg: 'bg-danger-500/10',
    text: 'text-danger-400',
    tag: '衝突',
  },
  warn: {
    icon: AlertTriangle,
    ring: 'ring-steel-400/30',
    bg: 'bg-steel-500/10',
    text: 'text-steel-300',
    tag: '提醒',
  },
  ok: {
    icon: CircleCheck,
    ring: 'ring-good-400/30',
    bg: 'bg-good-500/10',
    text: 'text-good-400',
    tag: '通過',
  },
}

/** 含閃動的活躍數字 — key 變動時觸發 fade-up，營造即時跳動感 */
function LiveValue({
  value,
  tone = 'opti',
  flashKey,
}: {
  value: React.ReactNode
  tone?: 'opti' | 'steel' | 'danger' | 'good' | 'neutral'
  flashKey: string | number
}) {
  const color: Record<string, string> = {
    opti: 'text-opti-300',
    steel: 'text-steel-300',
    danger: 'text-danger-400',
    good: 'text-good-400',
    neutral: 'text-white',
  }
  return (
    <span key={flashKey} className={cx('num fade-up text-lg font-bold tracking-tight', color[tone])}>
      {value}
    </span>
  )
}

/** 即時讀數列 (滑動覆寫時右側跳動) */
function ReadoutRow({
  label,
  children,
}: {
  label: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <div className="flex items-baseline justify-between border-b border-white/[0.05] py-2 last:border-0">
      <span className="text-xs text-ink-400">{label}</span>
      {children}
    </div>
  )
}

const COUPLER_OPTIONS: { value: RebarSize; label: string }[] = [
  { value: '#6', label: '#6 (D19) 以上' },
  { value: '#7', label: '#7 (D22) 以上' },
  { value: '#8', label: '#8 (D25) 以上' },
  { value: '#9', label: '#9 (D29) 以上' },
  { value: '#10', label: '#10 (D32) 以上' },
  { value: '#11', label: '#11 (D36) 以上' },
]

const ZONE_OPTIONS: { value: NoSpliceZone; label: string }[] = [
  { value: 'middle_third', label: '跨中 1/3 (梁)' },
  { value: 'support_face', label: '支承面 (柱梁接頭)' },
  { value: 'none', label: '無限制' },
]

export function Dashboard() {
  const {
    config,
    price,
    bbsRows,
    metrics,
    conflicts,
    optimization,
    optimizing,
    contract,
    parseContractFile,
    pendingParse,
    importBbsRows,
    setContractRule,
    setOverrideRate,
    resetConfig,
    setTab,
    saveProject,
    loadProject,
  } = useOptibar()

  const { contractRules: c, postInstalledRules: p } = config

  // --- 合約 PDF：真實選檔 → 後端解析 (後端離線時自動退回本地模擬) ---
  const contractInputRef = useRef<HTMLInputElement>(null)
  const importInputRef = useRef<HTMLInputElement>(null)
  const parsing = contract.status === 'parsing'
  const parsed = contract.status === 'done'

  const onContractPicked = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (file) void parseContractFile(file)
  }
  const onImportPicked = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    const { rows, skipped } = await parseBbsImport(file)
    importBbsRows(rows, skipped)
  }

  const sourceLabel =
    contract.source === 'simulated-local'
      ? '本地模擬'
      : contract.source === 'mock'
        ? '後端 mock'
        : contract.source === 'dashscope'
          ? 'DashScope 通義千問'
          : contract.source === 'openai'
            ? 'OpenAI'
            : contract.source === 'dual'
              ? '雙模型交叉驗證'
              : ''

  // --- ROI：依「真實裁切最佳化」結果，各號數母材重對比 (傳統 vs OptiBar) ---
  const roiBars = useMemo(() => {
    const tradBySize = new Map(
      optimization.traditional.bySize.map((s) => [s.rebarSize, s.stock_kg]),
    )
    return optimization.optimized.bySize
      .slice()
      .sort((a, b) => sizeNum(b.rebarSize) - sizeNum(a.rebarSize))
      .map((s) => ({
        label: s.rebarSize,
        a: Math.round(tradBySize.get(s.rebarSize) ?? s.stock_kg),
        b: Math.round(s.stock_kg),
      }))
  }, [optimization])

  // --- 雙軌損耗覆寫狀態判定 ---
  const underAi = p.userOverrideRate < p.aiCongestionRate
  const overrideKey = `${p.userOverrideRate}`

  // --- 最佳化新欄位：續接器顆數 / 搭接增料 (掛在 optimized 結果上) ---
  const lapExtraKg = optimization.optimized.lapExtra_kg
  const couplerCount = optimization.optimized.couplerCount

  return (
    <div className="space-y-5 pb-10 fade-up">
      {pendingParse && <ParseReviewModal />}
      {/* ===== 頁首 ===== */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-extrabold tracking-tight text-white">辦公室控制台</h1>
            <Badge tone="opti" icon={<Sparkles className="h-3 w-3" />}>
              Live 即時連動
            </Badge>
          </div>
          <p className="mt-1 text-sm text-ink-400">
            {config.projectName} · 案號 {config.projectId}
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2">
          <Button
            variant="ghost"
            size="sm"
            icon={<FileSpreadsheet className="h-4 w-4" />}
            onClick={() => exportBbsXlsx(bbsRows, config)}
          >
            匯出 BBS 料單
          </Button>
          <Button
            variant="outline"
            size="sm"
            icon={<QrCode className="h-4 w-4" />}
            onClick={() => setTab('bbs')}
          >
            生成 QR 標籤
          </Button>
          <Button
            variant="outline"
            size="sm"
            icon={<Receipt className="h-4 w-4" />}
            onClick={() => exportQuotationCsv(config, metrics, price)}
          >
            匯出報價單
          </Button>
          <Button
            variant="outline"
            size="sm"
            icon={<Upload className="h-4 w-4" />}
            onClick={() => importInputRef.current?.click()}
          >
            匯入資料
          </Button>
          <Button
            variant="ghost"
            size="sm"
            icon={<Save className="h-4 w-4" />}
            onClick={() => void saveProject()}
          >
            儲存
          </Button>
          <Button
            variant="ghost"
            size="sm"
            icon={<FolderOpen className="h-4 w-4" />}
            onClick={() => void loadProject()}
          >
            載入
          </Button>
          <input
            ref={importInputRef}
            type="file"
            accept=".csv,.xlsx,.xls"
            className="hidden"
            onChange={onImportPicked}
          />
        </div>
      </div>

      {/* ===== 1) KPI 總覽列 ===== */}
      <div className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-5">
        <StatTile
          label="鋼筋總重 (淨需求)"
          value={fmtWeight(optimization.optimized.net_kg)}
          tone="steel"
          icon={<Gauge className="h-4 w-4" />}
          hint={`最佳化用 ${fmtInt(optimization.optimized.barsUsed)} 支母材`}
        />
        <StatTile
          label="本案預估節省金額"
          value={fmtNTD(optimization.savedCost)}
          tone="good"
          icon={<Coins className="h-4 w-4" />}
          trend={<TrendingDown className="h-3.5 w-3.5 text-good-400" />}
          hint={`省 ${fmtPct(optimization.savedPct)} vs 傳統工法`}
        />
        <StatTile
          label="植筋總藥劑"
          value={fmt1(metrics.totalChemical_ml)}
          unit="ml"
          tone="opti"
          icon={<Droplets className="h-4 w-4" />}
          hint={`≈ ${fmtInt(metrics.cartridges)} 支膠管`}
        />
        <StatTile
          label="植筋總孔數"
          value={fmtInt(metrics.totalHoles)}
          unit="孔"
          tone="neutral"
          icon={<Activity className="h-4 w-4" />}
          hint="含 4 型植筋"
        />
        <StatTile
          label="OptiBar 母材耗損率"
          value={fmtPct(optimization.optimized.wastePct)}
          tone="good"
          icon={<Recycle className="h-4 w-4" />}
          hint={`傳統工法 ${fmtPct(optimization.traditional.wastePct)}`}
        />
      </div>

      {/* ===== 主內容 12 欄 grid ===== */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* --- 2) 動態合約設定 --- */}
        <Panel
          className="lg:col-span-6"
          icon={<Sliders className="h-4 w-4" />}
          title="動態合約設定"
          subtitle="Contract Rule Builder — 規則即時驅動全案演算"
          actions={
            <Button variant="ghost" size="sm" onClick={resetConfig}>
              重設
            </Button>
          }
        >
          <div className="space-y-5">
            {/* AI PDF 解析 */}
            <div className="rounded-xl border border-steel-400/20 bg-steel-500/[0.06] p-4">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-sm font-bold text-steel-300">
                    <ScanLine className="h-4 w-4" />
                    AI PDF 智能解析
                  </div>
                  <p className="mt-1 text-xs text-ink-400">
                    上傳合約 PDF，後端 AI 讀取規範並回填下列欄位（後端離線時自動退回本地模擬）。
                  </p>
                </div>
                <Button
                  variant="steel"
                  size="md"
                  onClick={() => contractInputRef.current?.click()}
                  icon={
                    parsing ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <FileUp className="h-4 w-4" />
                    )
                  }
                >
                  {parsing ? '解析中…' : '上傳合約 PDF'}
                </Button>
                <input
                  ref={contractInputRef}
                  type="file"
                  accept="application/pdf,.pdf"
                  className="hidden"
                  onChange={onContractPicked}
                />
              </div>
              {parsing && (
                <div className="mt-3 space-y-2 fade-up">
                  <div className="flex items-center gap-2 text-xs font-medium text-steel-300">
                    <span className="truncate">解析「{contract.name}」中…</span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-ink-800">
                    <div className="h-full w-1/3 animate-pulse rounded-full bg-gradient-to-r from-steel-400 to-steel-600" />
                  </div>
                  <div className="grid grid-cols-2 gap-1 text-[10px] text-ink-500">
                    <span>抽取合約文字…</span>
                    <span>偵測續接器號數…</span>
                    <span>偵測禁接區域…</span>
                    <span>偵測耗損上限…</span>
                  </div>
                </div>
              )}
              {parsed && (
                <div
                  className={cx(
                    'mt-3 rounded-lg border px-3 py-2 fade-up',
                    pendingParse
                      ? 'border-opti-400/25 bg-opti-500/10'
                      : 'border-good-400/20 bg-good-500/10',
                  )}
                >
                  <div
                    className={cx(
                      'flex items-center gap-2 text-xs font-medium',
                      pendingParse ? 'text-opti-200' : 'text-good-400',
                    )}
                  >
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    <span className="truncate">解析完成：{contract.name || '合約'}</span>
                    {sourceLabel && (
                      <Badge tone={contract.source === 'simulated-local' ? 'steel' : 'opti'}>
                        {sourceLabel}
                      </Badge>
                    )}
                  </div>
                  <p className="mt-1.5 pl-6 text-[11px] text-ink-400">
                    {pendingParse
                      ? `共 ${pendingParse.fields.length} 欄待人工複核 — 防幻覺：確認原文佐證與信心後才套用`
                      : '已完成人工複核並套用至合約規則。'}
                    {contract.extractedChars > 0 && ` · 擷取 ${fmtInt(contract.extractedChars)} 字`}
                  </p>
                </div>
              )}
            </div>

            <Divider />

            {/* 合約欄位 */}
            <Slider
              label="合約允許耗損上限"
              value={c.maxWastePercentage}
              min={1}
              max={10}
              step={0.5}
              onChange={(v) => setContractRule('maxWastePercentage', v)}
              valueLabel={`${fmt1(c.maxWastePercentage)} %`}
              tone="opti"
              marks={[
                { value: 1, label: '1%' },
                { value: 5, label: '5%' },
                { value: 10, label: '10%' },
              ]}
            />

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <SelectField<RebarSize>
                label="強制續接 (Coupler) 號數"
                value={c.mandatoryCouplerSize}
                options={COUPLER_OPTIONS}
                onChange={(v) => setContractRule('mandatoryCouplerSize', v)}
              />
              <SelectField<NoSpliceZone>
                label="禁接區域"
                value={c.noSpliceZone}
                options={ZONE_OPTIONS}
                onChange={(v) => setContractRule('noSpliceZone', v)}
              />
            </div>

            <Slider
              label="搭接長度乘數"
              value={c.overlapMultiplier}
              min={30}
              max={50}
              step={1}
              onChange={(v) => setContractRule('overlapMultiplier', v)}
              valueLabel={`${fmtInt(c.overlapMultiplier)}d`}
              tone="steel"
              marks={[
                { value: 30, label: '30d' },
                { value: 40, label: '40d' },
                { value: 50, label: '50d' },
              ]}
            />
          </div>
        </Panel>

        {/* --- 3) 雙軌碰筋損耗調整 (主秀) --- */}
        <Panel
          className="lg:col-span-6 ring-1 ring-opti-400/15"
          icon={<Wand2 className="h-4 w-4" />}
          title="雙軌碰筋損耗調整"
          subtitle="Damage Override — AI 預判 vs 現場經驗，即時連動藥劑量"
          actions={
            <Badge tone="opti" icon={<Sparkles className="h-3 w-3" />}>
              AI 建議 {fmt1(p.aiCongestionRate)}%
            </Badge>
          }
        >
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            {/* 左：覆寫滑桿 */}
            <div className="space-y-4">
              <SectionLabel>採用碰筋耗損率 (可手動覆寫)</SectionLabel>
              <div className="flex items-end gap-2">
                <span
                  className={cx(
                    'num text-4xl font-extrabold tracking-tight transition-colors',
                    underAi ? 'text-danger-400' : 'text-good-400',
                  )}
                >
                  {fmt1(p.userOverrideRate)}
                </span>
                <span className="pb-1 text-lg font-bold text-ink-400">%</span>
              </div>
              <Slider
                value={p.userOverrideRate}
                min={0}
                max={15}
                step={0.5}
                onChange={(v) => setOverrideRate(v)}
                tone={underAi ? 'danger' : 'good'}
                marks={[
                  { value: 0, label: '0' },
                  { value: 5, label: '5' },
                  { value: 8, label: '8' },
                  { value: 10, label: '10' },
                  { value: 15, label: '15' },
                ]}
              />

              {underAi ? (
                <div className="flex items-start gap-2 rounded-lg border border-danger-500/30 bg-danger-500/10 px-3 py-2.5 pulse-danger">
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-danger-400" />
                  <p className="text-xs font-medium text-danger-400">
                    低於 AI 預判 ({fmt1(p.aiCongestionRate)}%)，現場碰筋時恐料量不足，請評估缺料風險。
                  </p>
                </div>
              ) : (
                <div className="flex items-start gap-2 rounded-lg border border-good-400/25 bg-good-500/10 px-3 py-2.5">
                  <CircleCheck className="mt-0.5 h-4 w-4 shrink-0 text-good-400" />
                  <p className="text-xs font-medium text-good-400">
                    不低於 AI 預判，備料充足且符合保守估算。
                  </p>
                </div>
              )}
            </div>

            {/* 右：即時讀數 */}
            <div className="rounded-xl border border-white/[0.06] bg-ink-800/50 p-4">
              <SectionLabel>即時試算 (隨滑桿跳動)</SectionLabel>
              <div className="mt-1">
                <ReadoutRow label="採用耗損率">
                  <LiveValue
                    value={`${fmt1(p.userOverrideRate)} %`}
                    tone={underAi ? 'danger' : 'good'}
                    flashKey={overrideKey}
                  />
                </ReadoutRow>
                <ReadoutRow label="預估總藥劑量">
                  <LiveValue
                    value={`${fmt1(metrics.totalChemical_ml)} ml`}
                    tone="opti"
                    flashKey={overrideKey}
                  />
                </ReadoutRow>
                <ReadoutRow label="所需膠管數">
                  <LiveValue
                    value={`${fmtInt(metrics.cartridges)} 支`}
                    tone="steel"
                    flashKey={overrideKey}
                  />
                </ReadoutRow>
                <ReadoutRow label="藥劑成本">
                  <LiveValue
                    value={fmtNTD(metrics.chemicalCost)}
                    tone="neutral"
                    flashKey={overrideKey}
                  />
                </ReadoutRow>
              </div>
              <p className="mt-3 text-[10px] leading-relaxed text-ink-500">
                以 {fmtInt(metrics.totalHoles)} 孔、{price.chemicalCartridgeVolume_ml}ml/支、
                {fmtNTD(price.chemicalCartridgePrice)}/支 估算。
              </p>
            </div>
          </div>
        </Panel>

        {/* --- 5) ROI 投資效益 (真實最佳化，寬佔 8 欄) --- */}
        <Panel
          className="lg:col-span-8"
          icon={<TrendingDown className="h-4 w-4" />}
          title="ROI 投資效益（真實裁切最佳化）"
          subtitle="傳統工法 vs OptiBar 跨構件套裁 — 各號數母材用料對比"
          actions={
            <div className="flex items-center gap-2">
              {optimizing && (
                <Badge tone="steel" icon={<Loader2 className="h-3 w-3 animate-spin" />}>
                  求解中…
                </Badge>
              )}
              <Badge tone="opti" icon={<Sparkles className="h-3 w-3" />}>
                {fmtInt(optimization.optimized.barsUsed)} 支母材 · 即時求解
              </Badge>
            </div>
          }
        >
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-5">
            {/* 大數字 */}
            <div className="lg:col-span-2">
              <SectionLabel>預估節省材料費</SectionLabel>
              <div className="num text-3xl font-extrabold leading-none tracking-tight text-good-400 xl:text-4xl">
                {fmtNTD(optimization.savedCost)}
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                <Badge tone="good" icon={<TrendingDown className="h-3 w-3" />}>
                  省 {fmt1(optimization.savedPct)}%
                </Badge>
                <Badge tone="steel">{fmtWeight(optimization.savedWeight_kg)}</Badge>
                <Badge tone="neutral">
                  傳統 {fmtInt(optimization.traditional.barsUsed)} → 最佳化{' '}
                  {fmtInt(optimization.optimized.barsUsed)} 支
                </Badge>
                <Badge tone="opti">續接器 {fmtInt(couplerCount)} 顆</Badge>
                <Badge tone="steel">搭接增料 {fmtWeight(lapExtraKg)}</Badge>
              </div>

              <Divider className="my-4" />

              <div className="space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-ink-400">傳統工法母材投入</span>
                  <span className="num font-semibold text-ink-200">
                    {fmtWeight(optimization.traditional.stock_kg)}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-ink-400">OptiBar 最佳化母材</span>
                  <span className="num font-semibold text-opti-300">
                    {fmtWeight(optimization.optimized.stock_kg)}
                  </span>
                </div>
                <div className="flex items-center justify-between border-t border-white/[0.06] pt-2">
                  <span className="text-ink-400">節省鋼筋重量</span>
                  <span className="num font-bold text-good-400">
                    {fmtWeight(optimization.savedWeight_kg)}
                  </span>
                </div>
              </div>
              <p className="mt-3 text-[10px] leading-relaxed text-ink-500">
                以 {fmtNTD(price.rebarPerKg)}/kg 估算。FFD 跨構件套裁 + 12M/15M 母材最佳選擇，依 BBS 料單即時求解。
              </p>
            </div>

            {/* 各號數母材重對比 */}
            <div className="lg:col-span-3">
              <CompareBars data={roiBars} unitLabel="kg" height={240} />
            </div>
          </div>
        </Panel>

        {/* --- 4) 規則衝突檢測 --- */}
        <Panel
          className="lg:col-span-4"
          icon={<ShieldAlert className="h-4 w-4" />}
          title="規則衝突檢測"
          subtitle={`法規 × 合約即時校驗 (${conflicts.length})`}
        >
          <div className="space-y-2.5">
            {conflicts.map((cf) => {
              const vis = CONFLICT_VIS[cf.level]
              const Icon = vis.icon
              return (
                <div
                  key={cf.id}
                  className={cx(
                    'rounded-xl px-3 py-2.5 ring-1 ring-inset',
                    vis.bg,
                    vis.ring,
                  )}
                >
                  <div className="flex items-start gap-2.5">
                    <Icon className={cx('mt-0.5 h-4 w-4 shrink-0', vis.text)} />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-white">{cf.title}</span>
                        <span
                          className={cx(
                            'shrink-0 rounded px-1.5 py-px text-[9px] font-bold uppercase tracking-wider',
                            vis.text,
                            'bg-white/5',
                          )}
                        >
                          {vis.tag}
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] leading-relaxed text-ink-400">{cf.detail}</p>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        </Panel>

        {/* --- 6) 工地進度回報 (現場掃碼端 → 辦公室閉環) --- */}
        <SiteProgressPanel />

        {/* --- 7) 植筋管理 (CRUD) --- */}
        <PostInstallPanel />
      </div>
    </div>
  )
}

// ============================================================================
// 工地進度回報 — 各樓層完工狀態 (現場掃碼端回報，即時同步)
// ============================================================================
function SiteProgressPanel() {
  const { progressByFloor } = useOptibar()

  const totalDone = progressByFloor.reduce((s, f) => s + f.done, 0)
  const totalAll = progressByFloor.reduce((s, f) => s + f.total, 0)
  const totalPct = totalAll > 0 ? Math.round((totalDone / totalAll) * 100) : 0

  return (
    <Panel
      className="lg:col-span-6"
      icon={<HardHat className="h-4 w-4" />}
      title="工地進度回報"
      subtitle="Site Progress — 各樓層裁切/植筋完工率"
      actions={
        <Badge tone={totalPct >= 100 && totalAll > 0 ? 'good' : 'opti'}>
          {fmtInt(totalDone)} / {fmtInt(totalAll)} 項
        </Badge>
      }
    >
      {/* 總完成率大數字 */}
      <div className="flex items-end gap-2">
        <span
          className={cx(
            'num text-4xl font-extrabold leading-none tracking-tight',
            totalPct >= 100 && totalAll > 0 ? 'text-good-400' : 'text-opti-300',
          )}
        >
          {fmtInt(totalPct)}
        </span>
        <span className="pb-0.5 text-lg font-bold text-ink-400">%</span>
        <span className="num pb-1 text-xs text-ink-400">
          {fmtInt(totalDone)} / {fmtInt(totalAll)} 項完工
        </span>
      </div>

      <Divider className="my-4" />

      {progressByFloor.length === 0 ? (
        <div className="rounded-xl border border-dashed border-white/10 px-4 py-6 text-center text-xs text-ink-500">
          現場尚未回報
        </div>
      ) : (
        <div className="space-y-2.5">
          {progressByFloor.map((f) => {
            const fc = floorColor(f.floor)
            return (
              <div key={f.floor} className="flex items-center gap-3">
                <span className="w-12 shrink-0">
                  <ColorChip hex={fc.hex} textHex={fc.textHex} label={f.floor} />
                </span>
                <div className="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-ink-800">
                  <div
                    className="h-full rounded-full transition-all duration-500"
                    style={{ width: `${f.pct}%`, background: fc.hex }}
                  />
                </div>
                <span className="num w-14 shrink-0 text-right text-[11px] text-ink-300">
                  {fmtInt(f.done)}/{fmtInt(f.total)}
                </span>
                <span className="num w-10 shrink-0 text-right text-xs font-bold text-white">
                  {f.pct}%
                </span>
              </div>
            )
          })}
        </div>
      )}

      <p className="mt-3 text-[10px] text-ink-500">現場掃碼端回報 · 即時同步</p>
    </Panel>
  )
}

// ============================================================================
// 植筋管理 — postItems CRUD (列表 + 新增/編輯 Modal)
// ============================================================================

/** 新植筋項 id：'PI' + 既有最大流水號 + 1 (沿用 mock 的 PI01 格式) */
function nextPostItemId(items: PostInstalledItem[]): string {
  let max = 0
  for (const it of items) {
    const m = /^PI(\d+)$/.exec(it.id)
    if (m) max = Math.max(max, Number(m[1]))
  }
  return `PI${String(max + 1).padStart(2, '0')}`
}

function PostInstallPanel() {
  const { postItems, deletePostItem, notify } = useOptibar()
  // null = 關閉；{ item: null } = 新增；{ item } = 編輯
  const [modal, setModal] = useState<{ item: PostInstalledItem | null } | null>(null)

  const onDelete = (it: PostInstalledItem) => {
    deletePostItem(it.id)
    notify(`已刪除植筋項 ${it.id}（${it.zone}）`, 'neutral')
  }

  return (
    <Panel
      className="lg:col-span-6"
      icon={<Syringe className="h-4 w-4" />}
      title="植筋管理"
      subtitle={`Post-Installed Rebar — 共 ${fmtInt(postItems.length)} 型，連動藥劑試算`}
      actions={
        <Button
          variant="outline"
          size="sm"
          icon={<Plus className="h-4 w-4" />}
          onClick={() => setModal({ item: null })}
        >
          新增植筋項
        </Button>
      }
    >
      {modal && <PostItemModal item={modal.item} onClose={() => setModal(null)} />}

      {postItems.length === 0 ? (
        <div className="rounded-xl border border-dashed border-white/10 px-4 py-6 text-center text-xs text-ink-500">
          尚無植筋項 — 點右上「新增植筋項」建立
        </div>
      ) : (
        <div className="space-y-2">
          {postItems.map((it) => {
            const fc = floorColor(it.floor)
            return (
              <div
                key={it.id}
                className="rounded-xl border border-white/[0.06] bg-ink-800/50 px-3 py-2.5"
              >
                <div className="flex items-center gap-2">
                  <ColorChip hex={fc.hex} textHex={fc.textHex} label={it.floor} />
                  <span className="min-w-0 flex-1 truncate text-xs font-semibold text-white">
                    {it.zone}
                  </span>
                  <Badge tone="steel" className="num shrink-0">
                    {it.rebarSize}
                  </Badge>
                  <button
                    type="button"
                    onClick={() => setModal({ item: it })}
                    className="grid h-7 w-7 shrink-0 place-items-center rounded-lg text-ink-400 transition hover:bg-white/10 hover:text-white"
                    aria-label={`編輯 ${it.id}`}
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDelete(it)}
                    className="grid h-7 w-7 shrink-0 place-items-center rounded-lg text-ink-400 transition hover:bg-danger-500/15 hover:text-danger-400"
                    aria-label={`刪除 ${it.id}`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
                <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-ink-400">
                  <span>
                    孔深 <span className="num font-semibold text-ink-200">{fmtInt(it.calculatedDrillDepth_mm)}</span> mm
                  </span>
                  <span>
                    單孔 <span className="num font-semibold text-opti-200">{fmt1(it.requiredChemical_ml)}</span> ml
                  </span>
                  <span>
                    孔數 <span className="num font-semibold text-ink-200">{fmtInt(it.holeCount)}</span> 孔
                  </span>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </Panel>
  )
}

// ---------------------------------------------------------------------------
// 植筋項 新增/編輯 Modal (風格仿 ParseReviewModal)
// ---------------------------------------------------------------------------
const REBAR_SIZE_OPTIONS: { value: RebarSize; label: string }[] = (
  ['#3', '#4', '#5', '#6', '#7', '#8', '#9', '#10', '#11'] as RebarSize[]
).map((s) => ({ value: s, label: s }))

const FLOOR_OPTIONS: { value: string; label: string }[] = FLOOR_COLORS.map((f) => ({
  value: f.floor,
  label: `${f.floor} ${f.label}`,
}))

/** Modal 文字/數字欄位 (樣式對齊 SelectField) */
function FormInput({
  label,
  value,
  onChange,
  unit,
  type = 'text',
  placeholder,
}: {
  label: React.ReactNode
  value: string
  onChange: (v: string) => void
  unit?: string
  type?: 'text' | 'number'
  placeholder?: string
}) {
  return (
    <label className="block">
      <div className="mb-1.5 text-xs font-medium text-ink-400">{label}</div>
      <div className="relative">
        <input
          type={type}
          value={value}
          placeholder={placeholder}
          onChange={(e) => onChange(e.target.value)}
          className={cx(
            'w-full rounded-lg border border-white/10 bg-ink-800 px-3 py-2 text-sm font-medium text-white outline-none transition placeholder:text-ink-600 focus:border-opti-400/60 focus:ring-2 focus:ring-opti-400/20',
            type === 'number' && 'num',
            unit ? 'pr-12' : undefined,
          )}
        />
        {unit && (
          <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[11px] font-medium text-ink-500">
            {unit}
          </span>
        )}
      </div>
    </label>
  )
}

function PostItemModal({
  item,
  onClose,
}: {
  item: PostInstalledItem | null
  onClose: () => void
}) {
  const { postItems, upsertPostItem, notify } = useOptibar()
  const isEdit = item !== null

  const [floor, setFloor] = useState<string>(item?.floor ?? FLOOR_OPTIONS[0]?.value ?? '1F')
  const [zone, setZone] = useState(item?.zone ?? '')
  const [rebarSize, setRebarSize] = useState<RebarSize>(item?.rebarSize ?? '#6')
  const [concreteStrength, setConcreteStrength] = useState(
    item ? String(item.concreteStrength) : '280',
  )
  const [drillDepth, setDrillDepth] = useState(
    item ? String(item.calculatedDrillDepth_mm) : '240',
  )
  const [exposedLength, setExposedLength] = useState(
    item ? String(item.exposedLength_mm) : '600',
  )
  const [chemicalMl, setChemicalMl] = useState(
    item ? String(item.requiredChemical_ml) : '45.5',
  )
  const [holeCount, setHoleCount] = useState(item ? String(item.holeCount) : '100')

  const onSave = () => {
    const zoneTrim = zone.trim()
    if (!zoneTrim) {
      notify('請填寫區域/構件描述', 'danger')
      return
    }
    const nums = {
      concreteStrength: Number(concreteStrength),
      calculatedDrillDepth_mm: Number(drillDepth),
      exposedLength_mm: Number(exposedLength),
      requiredChemical_ml: Number(chemicalMl),
      holeCount: Number(holeCount),
    }
    if (Object.values(nums).some((n) => !Number.isFinite(n) || n <= 0)) {
      notify('數值欄位需為大於 0 的數字', 'danger')
      return
    }
    const id = item?.id ?? nextPostItemId(postItems)
    upsertPostItem({
      id,
      floor,
      zone: zoneTrim,
      rebarSize,
      ...nums,
    })
    notify(isEdit ? `已更新植筋項 ${id}` : `已新增植筋項 ${id}`, 'good')
    onClose()
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink-950/80 p-4 backdrop-blur-sm fade-up"
      onClick={onClose}
    >
      <div
        className="flex max-h-[88vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-white/[0.08] bg-ink-850 shadow-glow"
        onClick={(e) => e.stopPropagation()}
      >
        {/* header */}
        <div className="flex items-center justify-between border-b border-white/[0.06] px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <span className="text-opti-300">
              <Syringe className="h-5 w-5" />
            </span>
            <div>
              <div className="text-sm font-bold text-white">
                {isEdit ? `編輯植筋項 ${item.id}` : '新增植筋項'}
              </div>
              <div className="text-[11px] text-ink-400">
                儲存後即時連動藥劑量/膠管數/成本試算
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="grid h-8 w-8 place-items-center rounded-lg text-ink-400 transition hover:bg-white/10 hover:text-white"
            aria-label="關閉"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* 表單 */}
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <SelectField<string>
              label="樓層"
              value={floor}
              options={FLOOR_OPTIONS}
              onChange={setFloor}
            />
            <SelectField<RebarSize>
              label="鋼筋號數"
              value={rebarSize}
              options={REBAR_SIZE_OPTIONS}
              onChange={setRebarSize}
            />
          </div>

          <FormInput
            label="區域 / 構件描述"
            value={zone}
            onChange={setZone}
            placeholder="例：2F 既有梁 — 新增懸臂版植筋"
          />

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormInput
              label="混凝土強度"
              type="number"
              value={concreteStrength}
              onChange={setConcreteStrength}
              unit="kgf/cm²"
            />
            <FormInput
              label="鑽孔深度"
              type="number"
              value={drillDepth}
              onChange={setDrillDepth}
              unit="mm"
            />
            <FormInput
              label="外露搭接長度"
              type="number"
              value={exposedLength}
              onChange={setExposedLength}
              unit="mm"
            />
            <FormInput
              label="單孔藥劑量"
              type="number"
              value={chemicalMl}
              onChange={setChemicalMl}
              unit="ml"
            />
            <FormInput
              label="孔數"
              type="number"
              value={holeCount}
              onChange={setHoleCount}
              unit="孔"
            />
          </div>
        </div>

        {/* footer */}
        <div className="flex items-center justify-end gap-2 border-t border-white/[0.06] px-5 py-3.5">
          <Button variant="ghost" size="md" onClick={onClose}>
            取消
          </Button>
          <Button
            variant="primary"
            size="md"
            icon={<CheckCircle2 className="h-4 w-4" />}
            onClick={onSave}
          >
            {isEdit ? '儲存變更' : '新增'}
          </Button>
        </div>
      </div>
    </div>
  )
}

// ============================================================================
// AI 合約解析 — 人工複核彈窗 (防幻覺：原文佐證 + 信心 + 與現值 diff + 勾選才套用)
// ============================================================================
const FIELD_LABEL: Record<ParseFieldKey, string> = {
  maxWastePercentage: '合約耗損上限',
  mandatoryCouplerSize: '強制續接號數',
  noSpliceZone: '禁接區域',
  overlapMultiplier: '搭接乘數',
  standard: '植筋標準',
  aiCongestionRate: 'AI 碰筋耗損率',
}
const ZONE_LABEL: Record<string, string> = {
  middle_third: '跨中 1/3 (梁)',
  support_face: '支承面',
  none: '無限制',
}
function fmtFieldValue(key: ParseFieldKey, value: string | number): string {
  switch (key) {
    case 'maxWastePercentage':
    case 'aiCongestionRate':
      return `${value}%`
    case 'overlapMultiplier':
      return `${value}d`
    case 'noSpliceZone':
      return ZONE_LABEL[String(value)] ?? String(value)
    default:
      return String(value)
  }
}
function confTone(c: number): 'good' | 'steel' | 'danger' {
  return c >= 0.75 ? 'good' : c >= 0.5 ? 'steel' : 'danger'
}

function ParseReviewModal() {
  const { pendingParse, applyParse, dismissParse, config } = useOptibar()
  const [selected, setSelected] = useState<Set<ParseFieldKey>>(
    () => new Set(pendingParse?.fields.map((f) => f.key) ?? []),
  )
  if (!pendingParse) return null

  const current = (key: ParseFieldKey): string | number => {
    switch (key) {
      case 'maxWastePercentage':
        return config.contractRules.maxWastePercentage
      case 'overlapMultiplier':
        return config.contractRules.overlapMultiplier
      case 'mandatoryCouplerSize':
        return config.contractRules.mandatoryCouplerSize
      case 'noSpliceZone':
        return config.contractRules.noSpliceZone
      case 'standard':
        return config.postInstalledRules.standard
      case 'aiCongestionRate':
        return config.postInstalledRules.aiCongestionRate
    }
  }
  const toggle = (k: ParseFieldKey) =>
    setSelected((s) => {
      const n = new Set(s)
      n.has(k) ? n.delete(k) : n.add(k)
      return n
    })

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink-950/80 p-4 backdrop-blur-sm fade-up"
      onClick={dismissParse}
    >
      <div
        className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-white/[0.08] bg-ink-850 shadow-glow"
        onClick={(e) => e.stopPropagation()}
      >
        {/* header */}
        <div className="flex items-center justify-between border-b border-white/[0.06] px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <span className="text-opti-300">
              <FileSearch className="h-5 w-5" />
            </span>
            <div>
              <div className="text-sm font-bold text-white">AI 合約解析 — 人工複核</div>
              <div className="text-[11px] text-ink-400">
                {pendingParse.filename} · 來源 {pendingParse.models.join(' + ')}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={dismissParse}
            className="grid h-8 w-8 place-items-center rounded-lg text-ink-400 transition hover:bg-white/10 hover:text-white"
            aria-label="關閉"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* 防幻覺警語 */}
        <div className="flex items-start gap-2 border-b border-white/[0.06] bg-steel-500/[0.07] px-5 py-2.5">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-steel-300" />
          <p className="text-[11px] leading-relaxed text-steel-200">
            AI 解析可能有誤。請逐欄對照「合約原文佐證」與「信心分數」，僅勾選確認無誤的欄位套用；
            低信心或雙模型不一致者已標紅，建議人工核對原文。
          </p>
        </div>

        {/* 欄位清單 */}
        <div className="flex-1 space-y-2.5 overflow-y-auto px-5 py-4">
          {pendingParse.fields.map((f) => {
            const cur = current(f.key)
            const changed = String(cur) !== String(f.value)
            const risky = f.confidence < 0.5 || !f.agreement
            const checked = selected.has(f.key)
            return (
              <div
                key={f.key}
                className={cx(
                  'rounded-xl border p-3 transition',
                  risky
                    ? 'border-danger-500/40 bg-danger-500/[0.06]'
                    : 'border-white/[0.07] bg-ink-800/50',
                )}
              >
                <div className="flex items-start gap-3">
                  <button
                    type="button"
                    onClick={() => toggle(f.key)}
                    className={cx(
                      'mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-md border transition',
                      checked
                        ? 'border-opti-400 bg-opti-500/80 text-ink-950'
                        : 'border-white/20 bg-transparent text-transparent hover:border-white/40',
                    )}
                    aria-label="選取此欄位"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                  </button>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-bold text-white">{FIELD_LABEL[f.key]}</span>
                      <div className="flex items-center gap-1.5">
                        <Badge tone={confTone(f.confidence)}>
                          信心 {Math.round(f.confidence * 100)}%
                        </Badge>
                        {!f.agreement && <Badge tone="danger">雙模型不一致</Badge>}
                      </div>
                    </div>

                    <div className="mt-1 flex flex-wrap items-baseline gap-2">
                      <span className="num text-base font-bold text-opti-200">
                        {fmtFieldValue(f.key, f.value)}
                      </span>
                      {changed ? (
                        <span className="text-[11px] text-steel-300">
                          變更：{fmtFieldValue(f.key, cur)} → {fmtFieldValue(f.key, f.value)}
                        </span>
                      ) : (
                        <span className="text-[11px] text-ink-500">與現值相同</span>
                      )}
                    </div>

                    <div className="mt-2 rounded-md border border-white/[0.05] bg-ink-900/60 px-2.5 py-1.5">
                      <div className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-ink-500">
                        <Quote className="h-3 w-3" />
                        合約原文佐證
                      </div>
                      <p className="mt-0.5 text-[11px] italic leading-relaxed text-ink-300">
                        {f.snippet}
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            )
          })}
        </div>

        {/* footer */}
        <div className="flex items-center justify-between gap-3 border-t border-white/[0.06] px-5 py-3.5">
          <button
            type="button"
            onClick={() => setSelected(new Set(pendingParse.fields.map((f) => f.key)))}
            className="text-[11px] font-medium text-ink-400 underline-offset-2 hover:text-ink-200 hover:underline"
          >
            全選
          </button>
          <div className="flex items-center gap-2">
            <Button variant="ghost" size="md" onClick={dismissParse}>
              取消
            </Button>
            <Button
              variant="primary"
              size="md"
              icon={<CheckCircle2 className="h-4 w-4" />}
              onClick={() => applyParse([...selected])}
            >
              套用所選 ({selected.size})
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}
