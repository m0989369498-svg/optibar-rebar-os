import React from 'react'
import { LayoutDashboard, Table2, Smartphone, Server, CloudOff } from 'lucide-react'
import { OptibarProvider, useOptibar, type TabKey } from './store'
import { Wordmark, cx, Badge, Toaster } from './components/ui'
import { Dashboard } from './screens/Dashboard'
import { BbsReport } from './screens/BbsReport'
import { SiteMobile } from './screens/SiteMobile'

const TABS: { key: TabKey; label: string; icon: React.ReactNode }[] = [
  { key: 'dashboard', label: '辦公室控制台', icon: <LayoutDashboard className="h-4 w-4" /> },
  { key: 'bbs', label: 'BBS · QR 報表端', icon: <Table2 className="h-4 w-4" /> },
  { key: 'mobile', label: '現場師傅掃碼端', icon: <Smartphone className="h-4 w-4" /> },
]

function BackendBadge() {
  const { health } = useOptibar()
  if (!health) {
    return (
      <Badge tone="neutral" icon={<CloudOff className="h-3 w-3" />}>
        後端離線 · 本地模式
      </Badge>
    )
  }
  const llmLabel =
    health.llm === 'mock' ? 'AI: mock' : health.llm === 'dashscope' ? 'AI: 通義千問' : 'AI: OpenAI'
  return (
    <Badge tone="good" icon={<Server className="h-3 w-3" />}>
      後端在線 · {llmLabel}
    </Badge>
  )
}

function Shell() {
  const { config, tab, setTab, toasts, dismissToast } = useOptibar()

  return (
    <div className="min-h-screen bg-ink-950 bg-grid-faint [background-size:32px_32px]">
      <header className="sticky top-0 z-30 border-b border-white/[0.06] bg-ink-950/85 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-[1400px] items-center justify-between gap-4 px-5">
          <div className="flex items-center gap-5">
            <Wordmark />
            <div className="hidden h-8 w-px bg-white/10 lg:block" />
            <div className="hidden flex-col lg:flex">
              <span className="text-xs font-semibold text-ink-200">{config.projectName}</span>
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

          <div className="hidden items-center gap-2 xl:flex">
            <BackendBadge />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1400px] px-5 py-6">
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

      <Toaster toasts={toasts} onDismiss={dismissToast} />
    </div>
  )
}

export default function App() {
  return (
    <OptibarProvider>
      <Shell />
    </OptibarProvider>
  )
}
