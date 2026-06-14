// ============================================================================
// 開源體驗版專用元件：首訪導覽 / DEMO 徽章 / 開源頁尾 / 重置範例資料
// 這些是「新內容」，自帶四語系字典 (不經 i18n 觀察器)，確保任何語言即時正確。
// ============================================================================
import { useState } from 'react'
import { Github, RotateCcw, Sparkles, X, HelpCircle } from 'lucide-react'
import { useLocale, type Locale } from '../lib/i18n'
import { cx } from './ui'

// owner 由部署前的指令碼替換 (見 README)；本機 demo 連到 repo 首頁
export const REPO_URL = 'https://github.com/m0989369498-svg/optibar-rebar-os'
const WELCOMED_KEY = 'optibar:welcomed'

export function resetDemoData() {
  try {
    const keys: string[] = []
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)
      if (k && k.startsWith('optibar:')) keys.push(k)
    }
    keys.forEach((k) => localStorage.removeItem(k))
  } catch {
    /* noop */
  }
}

/** 首訪判定 (尚未看過導覽) */
export function isFirstVisit(): boolean {
  try {
    return localStorage.getItem(WELCOMED_KEY) !== '1'
  } catch {
    return true
  }
}
export function markWelcomed() {
  try {
    localStorage.setItem(WELCOMED_KEY, '1')
  } catch {
    /* noop */
  }
}

// ---------------------------------------------------------------------------
// 文案 (四語系)
// ---------------------------------------------------------------------------
interface WelcomeText {
  badge: string
  title: string
  intro: string
  tries: string[]
  note: string
  start: string
}

const WELCOME: Record<Locale, WelcomeText> = {
  'zh-TW': {
    badge: '開源體驗版',
    title: '歡迎體驗 OptiBar 智鋼精算',
    intro: 'AI 鋼筋／植筋精算與現場防呆系統。幾個值得一試的亮點：',
    tries: [
      '在「辦公室控制台」拉動雙軌損耗滑桿、改合約規則 → 裁切方案與 ROI 即時重算',
      '上傳合約 PDF → AI 解析 → 逐欄人工複核（防幻覺）才套用',
      '到「現場師傅掃碼端」看彩色裁切圖、植筋剖面與可掃 QR',
      '右上角可切換 繁中／简中／English／日本語',
    ],
    note: '這是純前端體驗版，所有資料皆為範例；AI 解析走本地推估、儲存於瀏覽器。',
    start: '開始體驗',
  },
  'zh-CN': {
    badge: '开源体验版',
    title: '欢迎体验 OptiBar 智钢精算',
    intro: 'AI 钢筋／植筋精算与现场防错系统。几个值得一试的亮点：',
    tries: [
      '在「办公室控制台」拖动双轨损耗滑块、改合同规则 → 下料方案与 ROI 实时重算',
      '上传合同 PDF → AI 解析 → 逐栏人工复核（防幻觉）后应用',
      '到「现场扫码端」查看彩色下料图、植筋剖面与可扫 QR',
      '右上角可切换 繁中／简中／English／日本語',
    ],
    note: '这是纯前端体验版，所有数据均为示例；AI 解析走本地推估、保存于浏览器。',
    start: '开始体验',
  },
  en: {
    badge: 'Open-Source Demo',
    title: 'Welcome to OptiBar',
    intro: 'AI rebar & post-installed anchor estimating with on-site error-proofing. A few things to try:',
    tries: [
      'On the Office Console, drag the clash-waste slider or change contract rules — cutting plans & ROI recompute live',
      'Upload a contract PDF → AI parses it → review each field (anti-hallucination) before applying',
      'Open the Site Crew App for color cutting maps, anchor sections and scannable QR labels',
      'Switch 繁中 / 简中 / English / 日本語 from the top-right',
    ],
    note: 'This is a front-end-only demo — all data is sample data; AI parsing uses a local estimate and state lives in your browser.',
    start: 'Start exploring',
  },
  ja: {
    badge: 'オープンソース体験版',
    title: 'OptiBar へようこそ',
    intro: 'AI鉄筋・あと施工アンカー積算と現場ポカヨケ。おすすめの操作：',
    tries: [
      'オフィスコンソールで干渉ロスのスライダーや契約ルールを変更 → 切断計画とROIがライブ再計算',
      '契約PDFをアップ → AIが解析 → 各欄を人による確認（ハルシネーション対策）後に適用',
      '現場アプリでカラー切断図・アンカー断面・スキャン可能なQRを確認',
      '右上で 繁中／简中／English／日本語 を切替',
    ],
    note: 'これはフロントエンドのみの体験版です。データは全てサンプル、AI解析はローカル推定、状態はブラウザに保存されます。',
    start: '体験をはじめる',
  },
}

interface FooterText {
  source: string
  reset: string
  intro: string
  builtWith: string
}
const FOOTER: Record<Locale, FooterText> = {
  'zh-TW': { source: '原始碼', reset: '重置範例資料', intro: '導覽', builtWith: '開源體驗版 · MIT 授權 · AI 解析為本地模擬' },
  'zh-CN': { source: '源代码', reset: '重置示例数据', intro: '导览', builtWith: '开源体验版 · MIT 许可 · AI 解析为本地模拟' },
  en: { source: 'Source', reset: 'Reset demo data', intro: 'Intro', builtWith: 'Open-source demo · MIT · AI parsing is simulated' },
  ja: { source: 'ソース', reset: 'データをリセット', intro: 'ガイド', builtWith: 'オープンソース体験版 · MIT · AI解析はローカル模擬' },
}

// ---------------------------------------------------------------------------
// DEMO 徽章 (header)
// ---------------------------------------------------------------------------
export function DemoBadge() {
  const { locale } = useLocale()
  return (
    <span
      translate="no"
      className="hidden items-center gap-1 rounded-full bg-steel-500/15 px-2.5 py-0.5 text-[11px] font-bold text-steel-300 ring-1 ring-inset ring-steel-400/30 sm:inline-flex"
      title={WELCOME[locale].badge}
    >
      <Sparkles className="h-3 w-3" />
      DEMO
    </span>
  )
}

// ---------------------------------------------------------------------------
// 首訪導覽 Modal
// ---------------------------------------------------------------------------
export function WelcomeModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { locale } = useLocale()
  if (!open) return null
  const t = WELCOME[locale]
  const close = () => {
    markWelcomed()
    onClose()
  }
  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center bg-ink-950/85 p-4 backdrop-blur-sm fade-up"
      onClick={close}
    >
      <div
        className="w-full max-w-lg overflow-hidden rounded-2xl border border-white/[0.08] bg-ink-850 shadow-glow"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="relative bg-gradient-to-br from-opti-500/20 to-transparent px-6 pb-5 pt-6">
          <button
            type="button"
            onClick={close}
            className="absolute right-3 top-3 grid h-8 w-8 place-items-center rounded-lg text-ink-400 transition hover:bg-white/10 hover:text-white"
            aria-label="close"
          >
            <X className="h-4 w-4" />
          </button>
          <span
            translate="no"
            className="inline-flex items-center gap-1 rounded-full bg-steel-500/20 px-2.5 py-0.5 text-[11px] font-bold text-steel-300 ring-1 ring-inset ring-steel-400/30"
          >
            <Sparkles className="h-3 w-3" />
            {t.badge}
          </span>
          <h2 className="mt-3 text-2xl font-extrabold tracking-tight text-white">{t.title}</h2>
          <p className="mt-1.5 text-sm leading-relaxed text-ink-300">{t.intro}</p>
        </div>

        <div className="space-y-2.5 px-6 py-5">
          {t.tries.map((line, i) => (
            <div key={i} className="flex items-start gap-3">
              <span className="num mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-md bg-opti-500/20 text-[11px] font-bold text-opti-200">
                {i + 1}
              </span>
              <span className="text-sm leading-relaxed text-ink-200">{line}</span>
            </div>
          ))}
          <p className="!mt-4 rounded-lg border border-white/[0.06] bg-ink-800/60 px-3 py-2 text-[11px] leading-relaxed text-ink-400">
            {t.note}
          </p>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-white/[0.06] px-6 py-4">
          <button
            type="button"
            onClick={close}
            className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-b from-opti-400 to-opti-600 px-5 py-2.5 text-sm font-bold text-ink-950 shadow-glow transition hover:from-opti-300 hover:to-opti-500"
          >
            {t.start}
          </button>
        </div>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// 開源頁尾
// ---------------------------------------------------------------------------
export function DemoFooter({ onShowIntro }: { onShowIntro: () => void }) {
  const { locale } = useLocale()
  const t = FOOTER[locale]
  return (
    <footer className="mx-auto mt-2 max-w-[1400px] px-5 pb-8">
      <div className="flex flex-col items-center justify-between gap-3 border-t border-white/[0.06] pt-5 text-xs text-ink-500 sm:flex-row">
        <span>{t.builtWith}</span>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onShowIntro}
            className="inline-flex items-center gap-1.5 transition hover:text-ink-200"
          >
            <HelpCircle className="h-3.5 w-3.5" />
            {t.intro}
          </button>
          <button
            type="button"
            onClick={() => resetDemoData()}
            className="inline-flex items-center gap-1.5 transition hover:text-ink-200"
            title={t.reset}
          >
            <RotateCcw className="h-3.5 w-3.5" />
            {t.reset}
          </button>
          <a
            href={REPO_URL}
            target="_blank"
            rel="noreferrer noopener"
            className="inline-flex items-center gap-1.5 font-semibold text-ink-300 transition hover:text-opti-300"
          >
            <Github className="h-3.5 w-3.5" />
            <span translate="no">{t.source}</span>
          </a>
        </div>
      </div>
    </footer>
  )
}
