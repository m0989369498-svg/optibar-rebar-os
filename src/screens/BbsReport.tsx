import { useMemo, useRef, useState } from 'react'
import {
  Boxes,
  Check,
  Download,
  FileSpreadsheet,
  Hash,
  Layers,
  Pencil,
  Plus,
  Printer,
  QrCode,
  Search,
  ShieldCheck,
  Scissors,
  Droplets,
  Trash2,
  X,
  Upload,
  Loader2,
} from 'lucide-react'
import type { BbsRow, HookType, RebarSize } from '../types'
import { useOptibar } from '../store'
import {
  Badge,
  Button,
  ColorChip,
  cx,
  Panel,
  QrSvg,
  SectionLabel,
  SelectField,
} from '../components/ui'
import { itemDeepLink } from '../lib/qr'
import { SHAPES } from '../data/mock'
import { FLOOR_COLORS, floorColor, sizeNum, REBAR_UNIT_WEIGHT } from '../lib/constants'
import { fmt1, fmt2, fmtInt, fmtWeight, mmToM } from '../lib/format'
import {
  exportBbsCsv,
  printBbs,
  downloadLabel,
  printLabel,
  parseBbsImport,
  downloadImportTemplate,
} from '../lib/export'

// ============================================================================
// 畫面二：加工廠報表端 (BBS & QR Code Generator)
// Bar Bending Schedule 專業料單 + 現場防水 QR 標籤產生器
// ============================================================================

const ALL_FLOORS = '__all__'

// 行內編輯可選號數 (#3 ~ #11)
const REBAR_SIZES: RebarSize[] = ['#3', '#4', '#5', '#6', '#7', '#8', '#9', '#10', '#11']

// 彎鉤角度 → 簡易示意圖示 (純 SVG，定義於本檔)
function HookIcon({ hook, className }: { hook: HookType; className?: string }) {
  const stroke = 'currentColor'
  switch (hook) {
    case 'hook_135':
      return (
        <svg viewBox="0 0 24 16" fill="none" className={className} aria-hidden>
          <path
            d="M2 12h14l4-7"
            stroke={stroke}
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      )
    case 'hook_90':
      return (
        <svg viewBox="0 0 24 16" fill="none" className={className} aria-hidden>
          <path
            d="M3 14h16V3"
            stroke={stroke}
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      )
    case 'hook_180':
      return (
        <svg viewBox="0 0 24 16" fill="none" className={className} aria-hidden>
          <path
            d="M4 13h12a4 4 0 1 0 0-8H9"
            stroke={stroke}
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      )
    default:
      return (
        <svg viewBox="0 0 24 16" fill="none" className={className} aria-hidden>
          <path d="M2 8h20" stroke={stroke} strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      )
  }
}

function hookLabel(hook: HookType): string {
  switch (hook) {
    case 'hook_135':
      return '135° 彎鉤'
    case 'hook_90':
      return '90° 彎鉤'
    case 'hook_180':
      return '180° 彎鉤'
    default:
      return '無彎鉤'
  }
}

// 樓層色碼小圖例 (頂部摘要列用)
function FloorLegend() {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {FLOOR_COLORS.map((f) => (
        <ColorChip key={f.floor} hex={f.hex} textHex={f.textHex} label={`${f.floor} ${f.label}`} />
      ))}
    </div>
  )
}

// 摘要小卡
function SummaryCard({
  icon,
  label,
  value,
  sub,
}: {
  icon: React.ReactNode
  label: string
  value: React.ReactNode
  sub?: React.ReactNode
}) {
  return (
    <div className="flex items-center gap-3 rounded-xl border border-white/[0.06] bg-ink-800/60 px-4 py-3">
      <div className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-opti-500/15 text-opti-300">
        {icon}
      </div>
      <div className="min-w-0">
        <div className="text-[11px] font-medium uppercase tracking-wide text-ink-400">{label}</div>
        <div className="num text-lg font-bold leading-tight text-white">{value}</div>
        {sub && <div className="num text-[11px] text-ink-500">{sub}</div>}
      </div>
    </div>
  )
}

export function BbsReport() {
  const { config, bbsRows, importBbsRows, deleteBbsRow, notify } = useOptibar()

  const [query, setQuery] = useState('')
  const [floorFilter, setFloorFilter] = useState<string>(ALL_FLOORS)
  const [labelRow, setLabelRow] = useState<BbsRow | null>(null)
  // 行內編輯 Modal：null = 關閉；{ row: null } = 新增；{ row } = 編輯既有列
  const [editor, setEditor] = useState<{ row: BbsRow | null } | null>(null)
  const importInputRef = useRef<HTMLInputElement>(null)

  const onDeleteRow = (r: BbsRow) => {
    if (!window.confirm(`確定刪除料項 ${r.id}（${r.member}）？此動作無法復原。`)) return
    deleteBbsRow(r.id)
    notify(`已刪除料項 ${r.id}（${r.member}）`, 'neutral')
  }

  const onImportPicked = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    const { rows, skipped } = await parseBbsImport(file)
    importBbsRows(rows, skipped)
  }

  // 頂部摘要統計
  const totalCount = bbsRows.length
  const totalWeight = useMemo(
    () => bbsRows.reduce((s, r) => s + r.totalWeight_kg, 0),
    [bbsRows],
  )
  const totalQty = useMemo(() => bbsRows.reduce((s, r) => s + r.quantity, 0), [bbsRows])
  const sizeKinds = useMemo(() => {
    const set = new Set(bbsRows.map((r) => r.rebarSize))
    return [...set].sort((a, b) => sizeNum(a) - sizeNum(b))
  }, [bbsRows])
  const floorsPresent = useMemo(() => {
    const set = new Set(bbsRows.map((r) => r.floor))
    return FLOOR_COLORS.filter((f) => set.has(f.floor))
  }, [bbsRows])

  // 過濾後列
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return bbsRows.filter((r) => {
      if (floorFilter !== ALL_FLOORS && r.floor !== floorFilter) return false
      if (!q) return true
      return (
        r.member.toLowerCase().includes(q) ||
        r.rebarSize.toLowerCase().includes(q) ||
        r.shape.label.toLowerCase().includes(q)
      )
    })
  }, [bbsRows, query, floorFilter])

  const filteredWeight = useMemo(
    () => filtered.reduce((s, r) => s + r.totalWeight_kg, 0),
    [filtered],
  )
  const filteredQty = useMemo(() => filtered.reduce((s, r) => s + r.quantity, 0), [filtered])

  return (
    <div className="space-y-5 fade-up">
      {/* ── 頂部摘要列 ───────────────────────────────────────── */}
      <Panel
        title="鋼筋彎曲加工清單 (BBS)"
        subtitle={`${config.projectName} · ${config.projectId}`}
        icon={<FileSpreadsheet className="h-5 w-5" />}
        actions={
          <Badge tone="opti" icon={<Boxes className="h-3.5 w-3.5" />}>
            加工廠報表端
          </Badge>
        }
        bodyClassName="space-y-4"
      >
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <SummaryCard
            icon={<Layers className="h-5 w-5" />}
            label="總項數"
            value={fmtInt(totalCount)}
            sub={`${fmtInt(totalQty)} 支鋼筋`}
          />
          <SummaryCard
            icon={<Boxes className="h-5 w-5" />}
            label="鋼筋總重"
            value={fmtWeight(totalWeight)}
            sub={`${fmtInt(totalWeight)} kg 淨需求`}
          />
          <SummaryCard
            icon={<Hash className="h-5 w-5" />}
            label="母材號數種類"
            value={`${sizeKinds.length} 種`}
            sub={sizeKinds.join(' · ')}
          />
          <SummaryCard
            icon={<ShieldCheck className="h-5 w-5" />}
            label="樓層分區"
            value={`${floorsPresent.length} 區`}
            sub="色碼防呆管理"
          />
        </div>

        <div>
          <SectionLabel>樓層色碼圖例 (現場防呆)</SectionLabel>
          <FloorLegend />
        </div>
      </Panel>

      {/* ── BBS 表格 + 工具列 ───────────────────────────────── */}
      <Panel
        title="Bar Bending Schedule"
        subtitle="工程料單 · 點列右側可生成現場 QR 標籤"
        icon={<Scissors className="h-5 w-5" />}
        actions={
          <div className="flex items-center gap-2">
            <Button
              variant="primary"
              size="sm"
              icon={<Plus className="h-3.5 w-3.5" />}
              onClick={() => setEditor({ row: null })}
            >
              新增料項
            </Button>
            <Button
              variant="outline"
              size="sm"
              icon={<Upload className="h-3.5 w-3.5" />}
              onClick={() => importInputRef.current?.click()}
            >
              匯入
            </Button>
            <Button
              variant="outline"
              size="sm"
              icon={<Download className="h-3.5 w-3.5" />}
              onClick={() => exportBbsCsv(filtered, config)}
            >
              匯出 CSV
            </Button>
            <Button
              variant="ghost"
              size="sm"
              icon={<Printer className="h-3.5 w-3.5" />}
              onClick={() => printBbs(filtered, config)}
            >
              列印料單
            </Button>
            <input
              ref={importInputRef}
              type="file"
              accept=".csv,.xlsx,.xls"
              className="hidden"
              onChange={onImportPicked}
            />
          </div>
        }
        bodyClassName="space-y-4"
      >
        {/* 工具列：搜尋 + 樓層 chips */}
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="relative w-full lg:max-w-xs">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-500" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜尋構件 / 號數 / 形狀…"
              className="w-full rounded-lg border border-white/10 bg-ink-800 py-2 pl-9 pr-3 text-sm text-white outline-none transition placeholder:text-ink-500 focus:border-opti-400/60 focus:ring-2 focus:ring-opti-400/20"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <FloorChip
              active={floorFilter === ALL_FLOORS}
              onClick={() => setFloorFilter(ALL_FLOORS)}
              label="全部樓層"
            />
            {floorsPresent.map((f) => (
              <FloorChip
                key={f.floor}
                active={floorFilter === f.floor}
                onClick={() => setFloorFilter(f.floor)}
                label={f.floor}
                hex={f.hex}
                textHex={f.textHex}
              />
            ))}
          </div>
        </div>

        {/* 表格 */}
        <div className="overflow-hidden rounded-xl border border-white/[0.06]">
          <div className="max-h-[560px] overflow-auto">
            <table className="w-full border-collapse text-sm">
              <thead className="sticky top-0 z-10">
                <tr className="bg-ink-900/95 text-[11px] uppercase tracking-wide text-ink-400 backdrop-blur">
                  <Th className="w-12 text-center">項次</Th>
                  <Th>構件 Member</Th>
                  <Th className="w-20">樓層</Th>
                  <Th className="w-16 text-center">號數</Th>
                  <Th>形狀 Shape</Th>
                  <Th className="text-right">單支長度</Th>
                  <Th className="text-right">支數</Th>
                  <Th className="text-right">單位重</Th>
                  <Th className="text-right">總重 (kg)</Th>
                  <Th className="w-36 text-center">QR / 操作</Th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((r, i) => {
                  const fc = floorColor(r.floor)
                  return (
                    <tr
                      key={r.id}
                      className={cx(
                        'border-t border-white/[0.04] transition-colors',
                        i % 2 === 1 ? 'bg-white/[0.015]' : 'bg-transparent',
                        'hover:bg-opti-500/[0.06]',
                      )}
                    >
                      <Td className="text-center">
                        <span className="num text-ink-500">{String(i + 1).padStart(2, '0')}</span>
                      </Td>
                      <Td>
                        <div className="font-semibold text-white">{r.member}</div>
                        <div className="text-[11px] text-ink-500">{r.id}</div>
                      </Td>
                      <Td>
                        <ColorChip hex={fc.hex} textHex={fc.textHex} label={r.floor} />
                      </Td>
                      <Td className="text-center">
                        <span className="num font-bold text-steel-300">{r.rebarSize}</span>
                      </Td>
                      <Td>
                        <div className="flex items-center gap-2">
                          <span className="grid h-7 w-9 shrink-0 place-items-center rounded-md border border-white/[0.06] bg-ink-800 text-opti-300">
                            <HookIcon hook={r.shape.hook} className="h-4 w-6" />
                          </span>
                          <div className="min-w-0">
                            <div className="truncate text-ink-200">{r.shape.label}</div>
                            <div className="text-[11px] text-ink-500">
                              {r.shape.code} · {hookLabel(r.shape.hook)}
                            </div>
                          </div>
                        </div>
                      </Td>
                      <Td className="text-right">
                        <span className="num font-medium text-white">{mmToM(r.cutLength_mm)}</span>
                        <span className="ml-1 text-[11px] text-ink-500">m</span>
                      </Td>
                      <Td className="text-right">
                        <span className="num font-medium text-white">{fmtInt(r.quantity)}</span>
                      </Td>
                      <Td className="text-right">
                        <span className="num text-ink-300">{fmt2(r.unitWeight_kg_per_m)}</span>
                      </Td>
                      <Td className="text-right">
                        <span className="num font-bold text-white">{fmt1(r.totalWeight_kg)}</span>
                      </Td>
                      <Td className="text-center">
                        <div className="flex items-center justify-center gap-1">
                          <Button
                            variant="outline"
                            size="sm"
                            icon={<QrCode className="h-3.5 w-3.5" />}
                            onClick={() => setLabelRow(r)}
                          >
                            生成
                          </Button>
                          <button
                            type="button"
                            title="編輯料項"
                            aria-label={`編輯料項 ${r.id}`}
                            onClick={() => setEditor({ row: r })}
                            className="grid h-7 w-7 shrink-0 place-items-center rounded-lg border border-white/10 text-ink-300 transition hover:border-opti-400/50 hover:bg-opti-500/10 hover:text-opti-200"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            title="刪除料項"
                            aria-label={`刪除料項 ${r.id}`}
                            onClick={() => onDeleteRow(r)}
                            className="grid h-7 w-7 shrink-0 place-items-center rounded-lg border border-white/10 text-ink-300 transition hover:border-danger-400/50 hover:bg-danger-500/10 hover:text-danger-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </Td>
                    </tr>
                  )
                })}

                {filtered.length === 0 && (
                  <tr>
                    <Td className="py-10 text-center text-ink-500" colSpan={10}>
                      查無符合條件的料項，請調整搜尋或樓層篩選。
                    </Td>
                  </tr>
                )}
              </tbody>

              {filtered.length > 0 && (
                <tfoot className="sticky bottom-0">
                  <tr className="border-t-2 border-opti-500/30 bg-ink-900/95 backdrop-blur">
                    <Td className="text-center" colSpan={6}>
                      <span className="text-[11px] font-semibold uppercase tracking-wide text-ink-400">
                        合計 (
                        {floorFilter === ALL_FLOORS ? '全部' : floorFilter}
                        {query ? ' · 篩選後' : ''} {filtered.length} 項)
                      </span>
                    </Td>
                    <Td className="text-right">
                      <span className="num font-bold text-white">{fmtInt(filteredQty)}</span>
                    </Td>
                    <Td />
                    <Td className="text-right">
                      <span className="num text-base font-extrabold text-opti-300">
                        {fmt1(filteredWeight)}
                      </span>
                    </Td>
                    <Td />
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </div>

        <p className="text-[11px] text-ink-500">
          BBS = Bar Bending Schedule。單位重依 CNS 竹節鋼筋近似值，總重 = 單支長度 (m) × 單位重 (kg/m) × 支數。
          匯出 CSV / 列印料單 依目前篩選結果輸出；匯入支援 CSV / Excel（
          <button
            type="button"
            onClick={downloadImportTemplate}
            className="font-semibold text-opti-300 underline underline-offset-2 hover:text-opti-200"
          >
            下載範本
          </button>
          ）。
        </p>
      </Panel>

      {/* ── 防水 QR 標籤 Modal ──────────────────────────────── */}
      {labelRow && <QrLabelModal row={labelRow} projectId={config.projectId} onClose={() => setLabelRow(null)} />}

      {/* ── 料項新增 / 編輯 Modal ───────────────────────────── */}
      {editor && <BbsEditModal row={editor.row} onClose={() => setEditor(null)} />}
    </div>
  )
}

// ── 表格 cell 小元件 ─────────────────────────────────────────
function Th({ children, className }: { children?: React.ReactNode; className?: string }) {
  return (
    <th className={cx('px-3 py-2.5 text-left font-semibold first:pl-4 last:pr-4', className)}>
      {children}
    </th>
  )
}

function Td({
  children,
  className,
  colSpan,
}: {
  children?: React.ReactNode
  className?: string
  colSpan?: number
}) {
  return (
    <td colSpan={colSpan} className={cx('px-3 py-2.5 align-middle first:pl-4 last:pr-4', className)}>
      {children}
    </td>
  )
}

// ── 樓層篩選 chip ────────────────────────────────────────────
function FloorChip({
  active,
  onClick,
  label,
  hex,
  textHex,
}: {
  active: boolean
  onClick: () => void
  label: string
  hex?: string
  textHex?: string
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cx(
        'inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition',
        active
          ? 'bg-opti-500/20 text-opti-200 ring-1 ring-inset ring-opti-400/40'
          : 'bg-white/5 text-ink-300 ring-1 ring-inset ring-white/5 hover:bg-white/10',
      )}
    >
      {hex && (
        <span
          className="h-2.5 w-2.5 rounded-full ring-1 ring-inset ring-black/20"
          style={{ background: hex, color: textHex }}
        />
      )}
      {label}
    </button>
  )
}

// ============================================================================
// 現場防水 QR Code 標籤 Mockup (Modal)
// 大面積樓層底色 + 防呆色碼 + PseudoQR + 裁切線/掛孔示意
// ============================================================================
function QrLabelModal({
  row,
  projectId,
  onClose,
}: {
  row: BbsRow
  projectId: string
  onClose: () => void
}) {
  const fc = floorColor(row.floor)
  const { notify } = useOptibar()
  const [busy, setBusy] = useState<'png' | 'print' | null>(null)

  const handleDownload = async () => {
    if (busy) return
    setBusy('png')
    try {
      await downloadLabel(row, projectId)
      notify('標籤 PNG 已下載', 'good')
    } catch {
      notify('標籤 PNG 產生失敗，請重試', 'danger')
    } finally {
      setBusy(null)
    }
  }
  const handlePrint = () => {
    if (busy) return
    try {
      printLabel(row, projectId)
    } catch {
      notify('標籤列印準備失敗，請重試', 'danger')
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink-950/80 p-4 backdrop-blur-sm fade-up"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md overflow-hidden rounded-2xl border border-white/[0.08] bg-ink-850 shadow-glow"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal header */}
        <div className="flex items-center justify-between border-b border-white/[0.06] px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <span className="text-opti-300">
              <QrCode className="h-5 w-5" />
            </span>
            <div>
              <div className="text-sm font-bold text-white">現場防水 QR Code 標籤</div>
              <div className="text-[11px] text-ink-400">耐候標籤 · 掃碼進入現場端</div>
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

        {/* Modal body — 實體標籤質感 */}
        <div className="p-5">
          {/* 掛孔 + 裁切線外框 */}
          <div className="relative rounded-xl bg-white p-1.5 shadow-[0_20px_40px_-12px_rgba(0,0,0,0.7)]">
            {/* 裁切線 (虛線外框) */}
            <div className="pointer-events-none absolute inset-1 rounded-lg border-2 border-dashed border-[#cbd5e1]" />

            <div className="relative overflow-hidden rounded-lg bg-white">
              {/* 樓層大面積底色頂條 */}
              <div
                className="relative flex items-center justify-between px-4 py-3"
                style={{ background: fc.hex, color: fc.textHex }}
              >
                {/* 掛孔示意 */}
                <span
                  className="absolute left-1/2 top-1.5 h-2.5 w-7 -translate-x-1/2 rounded-full ring-2"
                  style={{ background: 'rgba(255,255,255,0.55)', borderColor: fc.textHex }}
                />
                <div className="mt-1">
                  <div className="text-2xl font-black leading-none tracking-tight">{row.floor}</div>
                  <div className="text-[11px] font-bold uppercase tracking-[0.2em] opacity-90">
                    {fc.label}
                  </div>
                </div>
                <div className="mt-1 flex items-center gap-1.5 rounded-full bg-black/15 px-2.5 py-1 text-[10px] font-bold">
                  <Droplets className="h-3 w-3" />
                  防水耐候標籤
                </div>
              </div>

              {/* 標籤主體 */}
              <div className="flex gap-3 p-4">
                {/* QR */}
                <div className="shrink-0">
                  <div className="rounded-lg border-2 border-ink-900/10 bg-white p-1">
                    <QrSvg text={itemDeepLink(projectId, row.id)} size={108} />
                  </div>
                  <div className="mt-1 text-center font-mono text-[9px] font-bold tracking-tight text-ink-900/70">
                    {projectId}-{row.id}
                  </div>
                </div>

                {/* 料項資訊 */}
                <div className="min-w-0 flex-1 space-y-1.5">
                  <LabelRow k="專案" v={projectId} />
                  <LabelRow k="構件" v={row.member} strong />
                  <LabelRow k="號數" v={row.rebarSize} strong />
                  <LabelRow
                    k="形狀"
                    v={
                      <span className="inline-flex items-center gap-1">
                        <HookIcon hook={row.shape.hook} className="h-3 w-5 text-ink-900" />
                        {row.shape.label}
                      </span>
                    }
                  />
                  <LabelRow k="單支長度" v={`${mmToM(row.cutLength_mm)} m`} />
                  <LabelRow k="支數" v={`${fmtInt(row.quantity)} 支`} />
                  <LabelRow k="總重" v={`${fmt1(row.totalWeight_kg)} kg`} strong />
                </div>
              </div>

              {/* 標籤底部掃碼說明條 */}
              <div className="flex items-center justify-between border-t-2 border-dashed border-[#e2e8f0] bg-[#f1f5f9] px-4 py-2">
                <div className="flex items-center gap-1.5 text-[10px] font-bold text-ink-900/80">
                  <QrCode className="h-3.5 w-3.5" />
                  掃碼進入現場端 · 即時對位與藥劑核算
                </div>
                <span className="font-mono text-[9px] font-semibold text-ink-900/50">
                  OptiBar
                </span>
              </div>
            </div>
          </div>

          {/* 操作鈕 */}
          <div className="mt-4 flex items-center justify-between gap-2">
            <div className="text-[11px] text-ink-500">
              標籤尺寸 100 × 60 mm · PET 耐候底材 · 可貼於鋼筋束
            </div>
            <div className="flex items-center gap-2">
              <Button
                variant="ghost"
                size="sm"
                icon={
                  busy === 'png' ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Download className="h-3.5 w-3.5" />
                  )
                }
                onClick={handleDownload}
              >
                下載 PNG
              </Button>
              <Button
                variant="primary"
                size="sm"
                icon={
                  busy === 'print' ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Printer className="h-3.5 w-3.5" />
                  )
                }
                onClick={handlePrint}
              >
                列印標籤
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

// ============================================================================
// 料項新增 / 編輯 Modal — row 為 null 時是「新增」，否則預填「編輯」
// 單位重 / 總重 / 色碼 / 編號由 store 的 upsertBbsRow 自動補
// ============================================================================
function BbsEditModal({ row, onClose }: { row: BbsRow | null; onClose: () => void }) {
  const { upsertBbsRow, notify } = useOptibar()

  const [member, setMember] = useState(row?.member ?? '')
  const [floor, setFloor] = useState(row?.floor ?? FLOOR_COLORS[0].floor)
  const [rebarSize, setRebarSize] = useState<RebarSize>(row?.rebarSize ?? '#4')
  const [shapeKey, setShapeKey] = useState<string>(() => {
    if (!row) return 'straight'
    return (
      Object.entries(SHAPES).find(([, s]) => s.code === row.shape.code)?.[0] ?? 'straight'
    )
  })
  const [cutLength, setCutLength] = useState(row ? String(row.cutLength_mm) : '')
  const [quantity, setQuantity] = useState(row ? String(row.quantity) : '')

  const fc = floorColor(floor)

  // 即時總重預覽 (與 store 同公式：長度 m × 單位重 kg/m × 支數)
  const len = Number(cutLength)
  const qty = Number(quantity)
  const previewWeight =
    Number.isFinite(len) && len > 0 && Number.isFinite(qty) && qty > 0
      ? Math.round((len / 1000) * REBAR_UNIT_WEIGHT[rebarSize] * qty * 10) / 10
      : null

  const handleSubmit = () => {
    const m = member.trim()
    if (!m) {
      notify('構件名稱不可為空，請輸入構件 (例如 B1 大樑)', 'danger')
      return
    }
    if (!Number.isFinite(len) || len < 100 || len > 30000) {
      notify('單支長度需介於 100 ~ 30,000 mm', 'danger')
      return
    }
    if (!Number.isInteger(qty) || qty < 1) {
      notify('支數需為 ≥ 1 的整數', 'danger')
      return
    }
    upsertBbsRow({
      id: row?.id,
      member: m,
      floor,
      rebarSize,
      shape: SHAPES[shapeKey] ?? SHAPES.straight,
      cutLength_mm: Math.round(len),
      quantity: qty,
    })
    notify(row ? `已更新料項 ${row.id}（${m}）` : `已新增料項（${m}）`, 'good')
    onClose()
  }

  const inputCls =
    'w-full rounded-lg border border-white/10 bg-ink-800 px-3 py-2 text-sm text-white outline-none transition placeholder:text-ink-500 focus:border-opti-400/60 focus:ring-2 focus:ring-opti-400/20'

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink-950/80 p-4 backdrop-blur-sm fade-up"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md overflow-hidden rounded-2xl border border-white/[0.08] bg-ink-850 shadow-glow"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal header */}
        <div className="flex items-center justify-between border-b border-white/[0.06] px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <span className="text-opti-300">
              {row ? <Pencil className="h-5 w-5" /> : <Plus className="h-5 w-5" />}
            </span>
            <div>
              <div className="text-sm font-bold text-white">
                {row ? '編輯料項' : '新增料項'}
              </div>
              <div className="text-[11px] text-ink-400">
                {row ? `${row.id} · 單位重與總重自動重算` : '編號自動產生 · 單位重與總重自動計算'}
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

        {/* Modal body — 表單 */}
        <div className="space-y-4 p-5">
          <label className="block">
            <div className="mb-1.5 text-xs font-medium text-ink-400">構件 Member</div>
            <input
              type="text"
              value={member}
              onChange={(e) => setMember(e.target.value)}
              placeholder="例如：B1 大樑"
              autoFocus
              className={inputCls}
            />
          </label>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <SelectField
                label="樓層"
                value={floor}
                options={FLOOR_COLORS.map((f) => ({
                  value: f.floor,
                  label: `${f.floor} ${f.label}`,
                }))}
                onChange={setFloor}
              />
              <div className="mt-1.5 flex items-center gap-1.5 text-[11px] text-ink-500">
                <span
                  className="h-2.5 w-2.5 rounded-full ring-1 ring-inset ring-black/20"
                  style={{ background: fc.hex }}
                />
                防呆色碼自動套用
              </div>
            </div>
            <SelectField<RebarSize>
              label="號數"
              value={rebarSize}
              options={REBAR_SIZES.map((s) => ({ value: s, label: s }))}
              onChange={setRebarSize}
            />
          </div>

          <SelectField
            label="形狀 Shape"
            value={shapeKey}
            options={Object.entries(SHAPES).map(([key, s]) => ({
              value: key,
              label: `${s.label}（${s.code}）`,
            }))}
            onChange={setShapeKey}
          />

          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <div className="mb-1.5 text-xs font-medium text-ink-400">單支長度 (mm)</div>
              <input
                type="number"
                value={cutLength}
                onChange={(e) => setCutLength(e.target.value)}
                min={100}
                max={30000}
                step={50}
                inputMode="numeric"
                placeholder="100 ~ 30000"
                className={cx(inputCls, 'num')}
              />
            </label>
            <label className="block">
              <div className="mb-1.5 text-xs font-medium text-ink-400">支數</div>
              <input
                type="number"
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                min={1}
                step={1}
                inputMode="numeric"
                placeholder="≥ 1"
                className={cx(inputCls, 'num')}
              />
            </label>
          </div>

          {/* 即時試算 + 操作鈕 */}
          <div className="flex items-center justify-between gap-2 border-t border-white/[0.06] pt-4">
            <div className="text-[11px] text-ink-500">
              {previewWeight !== null ? (
                <>
                  預估總重{' '}
                  <span className="num font-bold text-opti-300">{fmt1(previewWeight)}</span> kg ·
                  單位重 <span className="num">{fmt2(REBAR_UNIT_WEIGHT[rebarSize])}</span> kg/m
                </>
              ) : (
                '填入長度與支數後自動試算總重'
              )}
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <Button variant="ghost" size="sm" onClick={onClose}>
                取消
              </Button>
              <Button
                variant="primary"
                size="sm"
                icon={<Check className="h-3.5 w-3.5" />}
                onClick={handleSubmit}
              >
                {row ? '儲存變更' : '新增料項'}
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

// 標籤上的 key-value 行 (深色文字印在白底)
function LabelRow({
  k,
  v,
  strong,
}: {
  k: string
  v: React.ReactNode
  strong?: boolean
}) {
  return (
    <div className="flex items-baseline justify-between gap-2 border-b border-ink-900/5 pb-1 last:border-0">
      <span className="text-[10px] font-semibold uppercase tracking-wide text-ink-900/45">{k}</span>
      <span
        className={cx(
          'truncate text-right',
          strong ? 'text-[13px] font-extrabold text-ink-900' : 'text-[12px] font-medium text-ink-900/80',
        )}
      >
        {v}
      </span>
    </div>
  )
}
