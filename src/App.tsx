import React, { Component, useState, type ReactNode } from 'react'
import {
  LayoutDashboard,
  Table2,
  Smartphone,
  Server,
  CloudOff,
  Languages,
  FolderKanban,
  Plus,
  RotateCcw,
  Loader2,
} from 'lucide-react'
import { OptibarProvider, useOptibar, type TabKey } from './store'
import { LocaleProvider, useLocale } from './lib/i18n'
import { Wordmark, cx, Badge, Toaster } from './components/ui'
import { WelcomeModal, DemoBadge, DemoFooter, isFirstVisit } from './components/Demo'
import { Dashboard } from './screens/Dashboard'
import { BbsReport } from './screens/BbsReport'
import { SiteMobile } from './screens/SiteMobile'

const TABS: { key: TabKey; label: string; icon: React.ReactNode }[] = [
  { key: 'dashboard', label: '辦公室控制台', icon: <LayoutDashboard className="h-4 w-4" /> },
  { key: 'bbs', label: 'BBS · QR 報表端', icon: <Table2 className="h-4 w-4" /> },
  { key: 'mobile', label: '現場師傅掃碼端', icon: <Smartphone className="h-4 w-4" /> },
]

// ---------------------------------------------------------------------------
// Error Boundary — 渲染錯誤不再整頁白屏
// ---------------------------------------------------------------------------
class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null }
  static getDerivedStateFromError(error: Error) {
    return { error }
  }
  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('[ErrorBoundary]', error, info.componentStack)
  }
  render() {
    if (this.state.error) {
      return (
        <div className="grid min-h-screen place-items-center bg-ink-950 p-6">
          <div className="w-full max-w-md rounded-2xl border border-danger-500/30 bg-ink-850 p-6 text-center shadow-panel">
            <div className="text-lg font-bold text-danger-400">畫面發生錯誤</div>
            <p className="mt-2 break-all text-xs leading-relaxed text-ink-400">
              {String(this.state.error)}
            </p>
            <button
              type="button"
              onClick={() => location.reload()}
              className="mt-5 inline-flex items-center gap-2 rounded-lg bg-gradient-to-b from-opti-400 to-opti-600 px-4 py-2 text-sm font-bold text-ink-950"
            >
              <RotateCcw className="h-4 w-4" />
              重新載入
            </button>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}

function BackendBadge() {
  const { health, optimizing } = useOptibar()
  if (optimizing) {
    return (
      <Badge tone="opti" icon={<Loader2 className="h-3 w-3 animate-spin" />}>
        最佳化求解中
      </Badge>
    )
  }
  if (!health) {
    return (
      <Badge tone="neutral" icon={<CloudOff className="h-3 w-3" />}>
        後端離線 · 本地模式
      </Badge>
    )
  }
  const llmLabel =
    health.llm === 'mock'
      ? 'AI: mock'
      : health.llm === 'dashscope'
        ? 'AI: 通義千問'
        : health.llm === 'dual'
          ? 'AI: 雙模型'
          : 'AI: OpenAI'
  return (
    <Badge tone="good" icon={<Server className="h-3 w-3" />}>
      後端在線 · {llmLabel}
    </Badge>
  )
}

// 語言切換 (繁 / 简 / EN / 日)
const LOCALE_OPTIONS: { value: ReturnType<typeof useLocale>['locale']; label: string }[] = [
  { value: 'zh-TW', label: '繁中' },
  { value: 'zh-CN', label: '简中' },
  { value: 'en', label: 'EN' },
  { value: 'ja', label: '日本語' },
]

function LocaleToggle() {
  const { locale, setLocale } = useLocale()
  return (
    <div className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-ink-850 px-2 py-1.5">
      <Languages className="h-3.5 w-3.5 shrink-0 text-opti-300" />
      <select
        value={locale}
        onChange={(e) => setLocale(e.target.value as typeof locale)}
        className="appearance-none bg-transparent text-xs font-bold text-ink-200 outline-none [&>option]:bg-ink-850"
        title="繁體 / 简体 切換"
        translate="no"
      >
        {LOCALE_OPTIONS.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  )
}

// 專案切換器
function ProjectSwitcher() {
  const { config, projectsList, switchProject, saveProjectAs } = useOptibar()
  const ids = [...new Set([config.projectId, ...projectsList.map((p) => p.id)])]
  return (
    <div className="hidden items-center gap-1 lg:flex">
      <FolderKanban className="h-4 w-4 text-ink-500" />
      <select
        value={config.projectId}
        onChange={(e) => void switchProject(e.target.value)}
        className="max-w-[150px] appearance-none rounded-lg border border-white/10 bg-ink-850 px-2 py-1.5 text-xs font-semibold text-ink-200 outline-none transition focus:border-opti-400/50"
        title="切換專案"
      >
        {ids.map((id) => (
          <option key={id} value={id} className="bg-ink-850">
            {id}
          </option>
        ))}
      </select>
      <button
        type="button"
        onClick={() => {
          const id = window.prompt('另存為新專案編號：', `PRJ-${new Date().getFullYear()}-NEW`)
          if (id) void saveProjectAs(id)
        }}
        className="grid h-7 w-7 place-items-center rounded-lg border border-white/10 bg-ink-850 text-ink-400 transition hover:border-opti-400/40 hover:text-white"
        title="另存新專案"
      >
        <Plus className="h-3.5 w-3.5" />
      </button>
    </div>
  )
}

function Shell() {
  const { config, tab, setTab, toasts, dismissToast } = useOptibar()
  const [showIntro, setShowIntro] = useState(isFirstVisit)

  return (
    <div className="flex min-h-screen flex-col bg-ink-950 bg-grid-faint [background-size:32px_32px]">
      <WelcomeModal open={showIntro} onClose={() => setShowIntro(false)} />
      <header className="sticky top-0 z-30 border-b border-white/[0.06] bg-ink-950/85 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-[1400px] items-center justify-between gap-3 px-5">
          <div className="flex items-center gap-3">
            <Wordmark />
            <DemoBadge />
            <div className="hidden h-8 w-px bg-white/10 xl:block" />
            <div className="hidden flex-col xl:flex">
              <span className="max-w-[180px] truncate text-xs font-semibold text-ink-200">
                {config.projectName}
              </span>
              <span className="num text-[10px] text-ink-500">{config.projectId}</span>
            </div>
          </div>

          <nav className="flex items-center gap-1 rounded-xl border border-white/[0.06] bg-ink-850 p-1">
            {TABS.map((t) => (
              <button
                key={t.key}
                onClick={() => setTab(t.key)}
                className={cx(
                  'flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-semibold transition',
                  tab === t.key
                    ? 'bg-opti-500/20 text-opti-100 ring-1 ring-opti-400/30'
                    : 'text-ink-400 hover:text-ink-200',
                )}
              >
                {t.icon}
                <span className="hidden sm:inline">{t.label}</span>
              </button>
            ))}
          </nav>

          <div className="flex items-center gap-2">
            <ProjectSwitcher />
            <LocaleToggle />
            <div className="hidden xl:block">
              <BackendBadge />
            </div>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1400px] flex-1 px-5 py-6">
        {tab === 'dashboard' && <Dashboard />}
        {tab === 'bbs' && <BbsReport />}
        {tab === 'mobile' && (
          <div className="flex flex-col items-center gap-6 py-4">
            <div className="text-center">
              <h2 className="text-lg font-bold text-white">現場師傅掃碼端</h2>
              <p className="mt-1 text-sm text-ink-400">
                掃描 QR 進入 · 零學習成本 · 彩色裁切圖與植筋防呆剖面
              </p>
            </div>
            <SiteMobile />
          </div>
        )}
      </main>

      <DemoFooter onShowIntro={() => setShowIntro(true)} />
      <Toaster toasts={toasts} onDismiss={dismissToast} />
    </div>
  )
}

export default function App() {
  return (
    <ErrorBoundary>
      <LocaleProvider>
        <OptibarProvider>
          <Shell />
        </OptibarProvider>
      </LocaleProvider>
    </ErrorBoundary>
  )
}
