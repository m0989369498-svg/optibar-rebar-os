import React from 'react'
import { qrModules } from '../lib/qr'

// ============================================================================
// OptiBar 共用 UI 元件庫 (Design System Primitives)
// 三畫面共用，確保視覺一致。配色 token 見 tailwind.config.js。
// ============================================================================

export function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(' ')
}

// ---------------------------------------------------------------------------
// 品牌字標
// ---------------------------------------------------------------------------
export function Wordmark({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-2.5 select-none">
      <div className="relative grid h-9 w-9 place-items-center rounded-xl bg-gradient-to-br from-opti-400 to-opti-700 shadow-glow">
        <RebarGlyph className="h-5 w-5 text-ink-950" />
      </div>
      {!compact && (
        <div className="leading-none">
          <div className="text-[15px] font-extrabold tracking-tight text-white">
            OptiBar <span className="text-opti-300">智鋼精算</span>
          </div>
          <div className="mt-1 text-[10px] font-medium uppercase tracking-[0.2em] text-ink-400">
            Rebar Optimization OS
          </div>
        </div>
      )}
    </div>
  )
}

export function RebarGlyph({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden>
      <path
        d="M3 7h18M3 12h18M3 17h18"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeDasharray="0.1 4.2"
      />
    </svg>
  )
}

// ---------------------------------------------------------------------------
// Panel / Card
// ---------------------------------------------------------------------------
export function Panel({
  title,
  subtitle,
  icon,
  actions,
  children,
  className,
  bodyClassName,
}: {
  title?: React.ReactNode
  subtitle?: React.ReactNode
  icon?: React.ReactNode
  actions?: React.ReactNode
  children: React.ReactNode
  className?: string
  bodyClassName?: string
}) {
  return (
    <section
      className={cx(
        'rounded-2xl border border-white/[0.06] bg-ink-850/80 shadow-panel backdrop-blur-sm',
        className,
      )}
    >
      {(title || actions) && (
        <header className="flex items-center justify-between gap-3 border-b border-white/[0.05] px-5 py-3.5">
          <div className="flex items-center gap-2.5 min-w-0">
            {icon && <span className="text-opti-300">{icon}</span>}
            <div className="min-w-0">
              {title && <h3 className="truncate text-sm font-bold text-white">{title}</h3>}
              {subtitle && <p className="truncate text-xs text-ink-400">{subtitle}</p>}
            </div>
          </div>
          {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
        </header>
      )}
      <div className={cx('p-5', bodyClassName)}>{children}</div>
    </section>
  )
}

export function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <div className="mb-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-ink-400">
      {children}
    </div>
  )
}

export function Divider({ className }: { className?: string }) {
  return <div className={cx('h-px w-full bg-white/[0.06]', className)} />
}

// ---------------------------------------------------------------------------
// Badge / Pill
// ---------------------------------------------------------------------------
type Tone = 'opti' | 'steel' | 'danger' | 'good' | 'neutral'

const TONE_BADGE: Record<Tone, string> = {
  opti: 'bg-opti-500/15 text-opti-200 ring-opti-400/30',
  steel: 'bg-steel-500/15 text-steel-300 ring-steel-400/30',
  danger: 'bg-danger-500/15 text-danger-400 ring-danger-400/30',
  good: 'bg-good-500/15 text-good-400 ring-good-400/30',
  neutral: 'bg-white/5 text-ink-400 ring-white/10',
}

export function Badge({
  children,
  tone = 'neutral',
  icon,
  className,
}: {
  children: React.ReactNode
  tone?: Tone
  icon?: React.ReactNode
  className?: string
}) {
  return (
    <span
      className={cx(
        'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ring-1 ring-inset',
        TONE_BADGE[tone],
        className,
      )}
    >
      {icon}
      {children}
    </span>
  )
}

// ---------------------------------------------------------------------------
// StatTile — 大數字儀表
// ---------------------------------------------------------------------------
export function StatTile({
  label,
  value,
  unit,
  hint,
  tone = 'neutral',
  icon,
  trend,
}: {
  label: React.ReactNode
  value: React.ReactNode
  unit?: React.ReactNode
  hint?: React.ReactNode
  tone?: Tone
  icon?: React.ReactNode
  trend?: React.ReactNode
}) {
  const accent: Record<Tone, string> = {
    opti: 'text-opti-300',
    steel: 'text-steel-400',
    danger: 'text-danger-400',
    good: 'text-good-400',
    neutral: 'text-white',
  }
  return (
    <div className="rounded-xl border border-white/[0.06] bg-ink-800/60 p-4">
      <div className="flex items-center justify-between">
        <div className="text-xs font-medium text-ink-400">{label}</div>
        {icon && <div className={accent[tone]}>{icon}</div>}
      </div>
      <div className="mt-2 flex items-baseline gap-1.5">
        <span className={cx('num text-2xl font-bold tracking-tight', accent[tone])}>{value}</span>
        {unit && <span className="text-xs font-medium text-ink-400">{unit}</span>}
      </div>
      {(hint || trend) && (
        <div className="mt-1.5 flex items-center gap-2 text-[11px] text-ink-400">
          {trend}
          {hint}
        </div>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Slider
// ---------------------------------------------------------------------------
export function Slider({
  value,
  min,
  max,
  step = 1,
  onChange,
  label,
  valueLabel,
  marks,
  tone = 'opti',
}: {
  value: number
  min: number
  max: number
  step?: number
  onChange: (v: number) => void
  label?: React.ReactNode
  valueLabel?: React.ReactNode
  marks?: { value: number; label: string }[]
  tone?: Tone
}) {
  const pct = ((value - min) / (max - min)) * 100
  const fill: Record<Tone, string> = {
    opti: 'rgba(34,189,214,0.9)',
    steel: 'rgba(255,157,31,0.9)',
    danger: 'rgba(244,63,94,0.9)',
    good: 'rgba(16,185,129,0.9)',
    neutral: 'rgba(148,163,184,0.9)',
  }
  return (
    <div>
      {(label || valueLabel) && (
        <div className="mb-2 flex items-center justify-between">
          <span className="text-xs font-medium text-ink-400">{label}</span>
          <span className="num text-sm font-bold text-white">{valueLabel}</span>
        </div>
      )}
      <input
        type="range"
        className="optibar-range"
        value={value}
        min={min}
        max={max}
        step={step}
        onChange={(e) => onChange(Number(e.target.value))}
        style={{
          background: `linear-gradient(90deg, ${fill[tone]} 0%, ${fill[tone]} ${pct}%, #212a38 ${pct}%, #212a38 100%)`,
        }}
      />
      {marks && (
        <div className="mt-1.5 flex justify-between text-[10px] text-ink-500">
          {marks.map((m) => (
            <span key={m.value}>{m.label}</span>
          ))}
        </div>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Select
// ---------------------------------------------------------------------------
export function SelectField<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label?: React.ReactNode
  value: T
  options: { value: T; label: string }[]
  onChange: (v: T) => void
}) {
  return (
    <label className="block">
      {label && <div className="mb-1.5 text-xs font-medium text-ink-400">{label}</div>}
      <div className="relative">
        <select
          value={value}
          onChange={(e) => onChange(e.target.value as T)}
          className="w-full appearance-none rounded-lg border border-white/10 bg-ink-800 px-3 py-2 text-sm font-medium text-white outline-none transition focus:border-opti-400/60 focus:ring-2 focus:ring-opti-400/20"
        >
          {options.map((o) => (
            <option key={o.value} value={o.value} className="bg-ink-800">
              {o.label}
            </option>
          ))}
        </select>
        <svg
          viewBox="0 0 20 20"
          className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400"
          fill="currentColor"
        >
          <path d="M5.5 7.5 10 12l4.5-4.5" stroke="currentColor" strokeWidth="1.5" fill="none" />
        </svg>
      </div>
    </label>
  )
}

// ---------------------------------------------------------------------------
// Toggle
// ---------------------------------------------------------------------------
export function Toggle({
  checked,
  onChange,
  label,
}: {
  checked: boolean
  onChange: (v: boolean) => void
  label?: React.ReactNode
}) {
  return (
    <button
      type="button"
      onClick={() => onChange(!checked)}
      className="flex items-center gap-2.5"
    >
      <span
        className={cx(
          'relative h-6 w-11 rounded-full transition-colors',
          checked ? 'bg-opti-500' : 'bg-ink-700',
        )}
      >
        <span
          className={cx(
            'absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform',
            checked ? 'translate-x-[22px]' : 'translate-x-0.5',
          )}
        />
      </span>
      {label && <span className="text-sm text-ink-300">{label}</span>}
    </button>
  )
}

// ---------------------------------------------------------------------------
// Button
// ---------------------------------------------------------------------------
export function Button({
  children,
  onClick,
  variant = 'primary',
  size = 'md',
  icon,
  className,
  type = 'button',
}: {
  children: React.ReactNode
  onClick?: () => void
  variant?: 'primary' | 'ghost' | 'danger' | 'steel' | 'outline'
  size?: 'sm' | 'md' | 'lg'
  icon?: React.ReactNode
  className?: string
  type?: 'button' | 'submit'
}) {
  const variants: Record<string, string> = {
    primary:
      'bg-gradient-to-b from-opti-400 to-opti-600 text-ink-950 font-bold hover:from-opti-300 hover:to-opti-500 shadow-glow',
    steel:
      'bg-gradient-to-b from-steel-400 to-steel-600 text-ink-950 font-bold hover:from-steel-300 hover:to-steel-500',
    danger: 'bg-danger-500 text-white font-semibold hover:bg-danger-600',
    ghost: 'bg-white/5 text-ink-200 hover:bg-white/10 font-medium',
    outline:
      'border border-white/15 text-ink-200 hover:bg-white/5 hover:border-white/25 font-medium',
  }
  const sizes: Record<string, string> = {
    sm: 'px-2.5 py-1.5 text-xs gap-1.5 rounded-lg',
    md: 'px-3.5 py-2 text-sm gap-2 rounded-lg',
    lg: 'px-5 py-2.5 text-sm gap-2 rounded-xl',
  }
  return (
    <button
      type={type}
      onClick={onClick}
      className={cx(
        'inline-flex items-center justify-center transition active:scale-[0.98]',
        variants[variant],
        sizes[size],
        className,
      )}
    >
      {icon}
      {children}
    </button>
  )
}

// ---------------------------------------------------------------------------
// 比較長條圖 (傳統 vs OptiBar) — 純 SVG，無外部依賴
// ---------------------------------------------------------------------------
export function CompareBars({
  data,
  unitLabel = 'kg',
  height = 240,
}: {
  data: { label: string; a: number; b: number }[]
  unitLabel?: string
  height?: number
}) {
  const max = Math.max(1, ...data.flatMap((d) => [d.a, d.b]))
  return (
    <div className="space-y-3" style={{ minHeight: height }}>
      {data.map((d) => (
        <div key={d.label}>
          <div className="mb-1 flex items-center justify-between text-[11px]">
            <span className="font-medium text-ink-300">{d.label}</span>
            <span className="num text-ink-500">
              省 {Math.round(((d.a - d.b) / d.a) * 100)}%
            </span>
          </div>
          <div className="space-y-1">
            <BarRow value={d.a} max={max} tone="trad" unitLabel={unitLabel} />
            <BarRow value={d.b} max={max} tone="opti" unitLabel={unitLabel} />
          </div>
        </div>
      ))}
      <div className="flex items-center gap-4 pt-1 text-[11px] text-ink-400">
        <LegendDot className="bg-ink-500" label="傳統工法" />
        <LegendDot className="bg-opti-400" label="OptiBar 最佳化" />
      </div>
    </div>
  )
}

function BarRow({
  value,
  max,
  tone,
  unitLabel,
}: {
  value: number
  max: number
  tone: 'trad' | 'opti'
  unitLabel: string
}) {
  const pct = (value / max) * 100
  return (
    <div className="flex items-center gap-2">
      <div className="h-5 flex-1 overflow-hidden rounded-md bg-ink-800">
        <div
          className={cx(
            'flex h-full items-center justify-end rounded-md px-2 transition-all duration-700',
            tone === 'opti'
              ? 'bg-gradient-to-r from-opti-600 to-opti-400'
              : 'bg-gradient-to-r from-ink-600 to-ink-500',
          )}
          style={{ width: `${Math.max(pct, 8)}%` }}
        >
          <span className="num text-[10px] font-bold text-white/90">
            {value.toLocaleString()} {unitLabel}
          </span>
        </div>
      </div>
    </div>
  )
}

function LegendDot({ className, label }: { className: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className={cx('h-2.5 w-2.5 rounded-full', className)} />
      {label}
    </span>
  )
}

// ---------------------------------------------------------------------------
// 偽 QR Code — 由字串決定性產生方塊圖案 (Mockup 用，非真實可掃)
// ---------------------------------------------------------------------------
export function PseudoQR({
  seed,
  size = 116,
  fg = '#0b0f16',
  bg = '#ffffff',
}: {
  seed: string
  size?: number
  fg?: string
  bg?: string
}) {
  const N = 21
  // 簡單雜湊 → 位元圖案
  const cells: boolean[] = []
  let h = 2166136261
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  for (let i = 0; i < N * N; i++) {
    h ^= h << 13
    h ^= h >>> 17
    h ^= h << 5
    cells.push((h & 7) < 3)
  }
  const isFinder = (r: number, c: number) => {
    const inBox = (br: number, bc: number) =>
      r >= br && r < br + 7 && c >= bc && c < bc + 7
    return inBox(0, 0) || inBox(0, N - 7) || inBox(N - 7, 0)
  }
  const finderCell = (r: number, c: number) => {
    const local = (br: number, bc: number) => {
      const rr = r - br
      const cc = c - bc
      if (rr === 0 || rr === 6 || cc === 0 || cc === 6) return true
      if (rr >= 2 && rr <= 4 && cc >= 2 && cc <= 4) return true
      return false
    }
    if (r < 7 && c < 7) return local(0, 0)
    if (r < 7 && c >= N - 7) return local(0, N - 7)
    if (r >= N - 7 && c < 7) return local(N - 7, 0)
    return false
  }
  const px = size / N
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="rounded-md">
      <rect width={size} height={size} fill={bg} />
      {Array.from({ length: N * N }).map((_, i) => {
        const r = Math.floor(i / N)
        const c = i % N
        const on = isFinder(r, c) ? finderCell(r, c) : cells[i]
        if (!on) return null
        return <rect key={i} x={c * px} y={r * px} width={px} height={px} fill={fg} />
      })}
    </svg>
  )
}

// ---------------------------------------------------------------------------
// 真實可掃 QR Code (用 qrcode 套件產生模組矩陣，自繪 SVG)
// ---------------------------------------------------------------------------
export function QrSvg({
  text,
  size = 116,
  fg = '#0b0f16',
  bg = '#ffffff',
}: {
  text: string
  size?: number
  fg?: string
  bg?: string
}) {
  const { size: n, dark } = React.useMemo(() => qrModules(text), [text])
  const quiet = 4
  const total = n + quiet * 2
  const px = size / total
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="rounded-md" shapeRendering="crispEdges">
      <rect width={size} height={size} fill={bg} />
      {dark.map((on, i) =>
        on ? (
          <rect
            key={i}
            x={((i % n) + quiet) * px}
            y={(Math.floor(i / n) + quiet) * px}
            width={px + 0.3}
            height={px + 0.3}
            fill={fg}
          />
        ) : null,
      )}
    </svg>
  )
}

// ---------------------------------------------------------------------------
// 手機外框 (現場端在 Web 中以手機殼呈現)
// ---------------------------------------------------------------------------
export function PhoneFrame({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative mx-auto w-[390px] max-w-full">
      <div className="relative rounded-[2.6rem] border-[10px] border-ink-700 bg-ink-950 p-0 shadow-[0_40px_80px_-20px_rgba(0,0,0,0.8)]">
        <div className="absolute left-1/2 top-2 z-20 h-6 w-32 -translate-x-1/2 rounded-full bg-ink-700" />
        <div className="relative h-[760px] overflow-y-auto overflow-x-hidden rounded-[2rem] bg-ink-900">
          {children}
        </div>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// 色碼晶片 (樓層防呆)
// ---------------------------------------------------------------------------
export function ColorChip({
  hex,
  label,
  textHex,
}: {
  hex: string
  label?: React.ReactNode
  textHex?: string
}) {
  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-[11px] font-bold"
      style={{ background: hex, color: textHex ?? '#fff' }}
    >
      {label}
    </span>
  )
}

// ---------------------------------------------------------------------------
// Toaster — 右下角浮動提示 (純元件，資料由外部注入)
// ---------------------------------------------------------------------------
const TOAST_TONE: Record<Tone, string> = {
  opti: 'border-opti-400/40 bg-opti-500/15 text-opti-100',
  steel: 'border-steel-400/40 bg-steel-500/15 text-steel-200',
  danger: 'border-danger-500/40 bg-danger-500/15 text-danger-200',
  good: 'border-good-400/40 bg-good-500/15 text-good-200',
  neutral: 'border-white/15 bg-ink-800 text-ink-100',
}

export function Toaster({
  toasts,
  onDismiss,
}: {
  toasts: { id: number; msg: string; tone: Tone }[]
  onDismiss: (id: number) => void
}) {
  return (
    <div className="pointer-events-none fixed bottom-5 right-5 z-[100] flex w-[min(92vw,360px)] flex-col gap-2">
      {toasts.map((t) => (
        <button
          key={t.id}
          type="button"
          onClick={() => onDismiss(t.id)}
          className={cx(
            'pointer-events-auto flex items-start gap-2 rounded-xl border px-4 py-3 text-left text-sm font-medium shadow-panel backdrop-blur-md fade-up',
            TOAST_TONE[t.tone],
          )}
        >
          <span className="mt-0.5 h-2 w-2 shrink-0 rounded-full bg-current opacity-80" />
          <span className="flex-1">{t.msg}</span>
        </button>
      ))}
    </div>
  )
}
