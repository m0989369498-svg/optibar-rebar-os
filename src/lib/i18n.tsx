// ============================================================================
// 多語系 (zh-TW / zh-CN / en / ja) — 零侵入式
// 做法：MutationObserver 對 #root 文字節點即時轉換；React 重渲染的新節點也會被
//       攔截。切回繁體時從 WeakMap 還原原文。
//   - zh-CN：營造術語對照表(片語級) → OpenCC 字級繁轉簡
//   - en/ja：完整翻譯字典(精確片段比對) + 動態字串樣板規則 (translations.ts)
//            無命中的片段優雅保留原文。
// 為何不逐字串抽 i18n key：原型三畫面數百字串，觀察器方案零迴歸風險、
// 一次覆蓋全部（含未來新增文案）。
// ============================================================================
import React, { createContext, useContext, useEffect, useState } from 'react'
import * as OpenCC from 'opencc-js'
import { translate, type DictLocale } from './translations'

export type Locale = 'zh-TW' | 'zh-CN' | 'en' | 'ja'
const LS_KEY = 'optibar:locale'
const LOCALES: Locale[] = ['zh-TW', 'zh-CN', 'en', 'ja']

// 台灣營造術語 → 大陸慣用語（zh-CN 專用，在繁體階段先替換，再交給 OpenCC）
const TERMS: [string, string][] = [
  ['母材', '定尺原材'],
  ['剩料', '餘料'],
  ['續接器', '機械連接套筒'],
  ['續接', '機械連接'],
  ['防呆', '防錯'],
  ['裁切', '下料'],
  ['號數', '規格'],
  ['匯出', '導出'],
  ['匯入', '導入'],
  ['專案', '項目'],
]

const CJK_RE = /[一-鿿]/

let _cnConv: ((s: string) => string) | null = null
function toCn(twText: string): string {
  if (!_cnConv) _cnConv = OpenCC.Converter({ from: 'tw', to: 'cn' })
  let s = twText
  for (const [from, to] of TERMS) s = s.split(from).join(to)
  return _cnConv(s)
}

/** 依語系轉換一段文字（保留前後空白；無法翻譯時原樣返回） */
function convertText(locale: Locale, twText: string): string {
  if (locale === 'zh-TW') return twText
  if (!CJK_RE.test(twText)) return twText
  if (locale === 'zh-CN') return toCn(twText)
  // en / ja：修剪後查字典 + 樣板規則
  const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(twText)
  const lead = m?.[1] ?? ''
  const core = (m?.[2] ?? twText).replace(/\s+/g, ' ')
  const trail = m?.[3] ?? ''
  const hit = translate(locale as DictLocale, core)
  return hit === null ? twText : lead + hit + trail
}

const originals = new WeakMap<Text, string>()
const origAttrs = new WeakMap<Element, string>()

function walkTextNodes(root: Node, fn: (t: Text) => void) {
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  let n: Node | null
  while ((n = w.nextNode())) fn(n as Text)
}

function convertNode(t: Text, locale: Locale) {
  const cur = t.data
  if (!cur.trim()) return
  if (!originals.has(t)) originals.set(t, cur)
  const converted = convertText(locale, originals.get(t) ?? cur)
  if (cur !== converted) t.data = converted
}

function applyLocale(root: Node, locale: Locale) {
  // TreeWalker 不含 root 本身 — React 常以「裸 Text 節點」新增內容，必須直接處理
  if (root.nodeType === Node.TEXT_NODE) {
    convertNode(root as Text, locale)
    return
  }
  walkTextNodes(root, (t) => convertNode(t, locale))
  const scope = root instanceof Element || root instanceof Document ? root : null
  if (scope) {
    scope.querySelectorAll?.('[placeholder]').forEach((el) => {
      const cur = el.getAttribute('placeholder') ?? ''
      if (!origAttrs.has(el)) origAttrs.set(el, cur)
      const converted = convertText(locale, origAttrs.get(el) ?? cur)
      if (cur !== converted) el.setAttribute('placeholder', converted)
    })
  }
}

function restoreTw(root: Node) {
  if (root.nodeType === Node.TEXT_NODE) {
    const orig = originals.get(root as Text)
    if (orig !== undefined && (root as Text).data !== orig) (root as Text).data = orig
    return
  }
  walkTextNodes(root, (t) => {
    const orig = originals.get(t)
    if (orig !== undefined && t.data !== orig) t.data = orig
  })
  const scope = root instanceof Element || root instanceof Document ? root : null
  scope?.querySelectorAll?.('[placeholder]').forEach((el) => {
    const orig = origAttrs.get(el)
    if (orig !== undefined) el.setAttribute('placeholder', orig)
  })
}

interface LocaleCtx {
  locale: Locale
  setLocale: (l: Locale) => void
}
const Ctx = createContext<LocaleCtx>({ locale: 'zh-TW', setLocale: () => {} })
export const useLocale = () => useContext(Ctx)

const HTML_LANG: Record<Locale, string> = {
  'zh-TW': 'zh-Hant',
  'zh-CN': 'zh-Hans',
  en: 'en',
  ja: 'ja',
}

/** 首訪：無存檔時依瀏覽器語言判定（國際 demo 友善）；非中日英訪客預設英文 */
function detectLocale(): Locale {
  try {
    const saved = localStorage.getItem(LS_KEY) as Locale | null
    if (saved && LOCALES.includes(saved)) return saved
  } catch {
    /* noop */
  }
  try {
    const n = (navigator.language || '').toLowerCase()
    if (n.startsWith('ja')) return 'ja'
    if (n.startsWith('zh')) return /cn|hans|sg|hk|mo/.test(n) ? 'zh-CN' : 'zh-TW'
    if (n.startsWith('en')) return 'en'
    return 'en'
  } catch {
    return 'zh-TW'
  }
}

export function LocaleProvider({ children }: { children: React.ReactNode }) {
  const [locale, setLocale] = useState<Locale>(detectLocale)

  useEffect(() => {
    try {
      localStorage.setItem(LS_KEY, locale)
    } catch {
      /* noop */
    }
    document.documentElement.lang = HTML_LANG[locale]
    const root = document.getElementById('root')
    if (!root) return

    const origTitle = document.title
    if (locale !== 'zh-TW') {
      applyLocale(root, locale)
      document.title = convertText(locale, origTitle)
      const obs = new MutationObserver((muts) => {
        for (const m of muts) {
          if (m.type === 'characterData' && m.target instanceof Text) {
            const t = m.target
            if (t.data.trim()) {
              // React 重渲染寫入了新的繁體原文 → 更新原文快取再轉換
              const converted = convertText(locale, t.data)
              if (t.data !== converted) {
                originals.set(t, t.data)
                t.data = converted
              }
            }
          } else if (m.type === 'childList') {
            m.addedNodes.forEach((n) => applyLocale(n, locale))
          }
        }
      })
      obs.observe(root, { subtree: true, childList: true, characterData: true })
      return () => {
        obs.disconnect()
        restoreTw(root)
        document.title = origTitle
      }
    }
    return undefined
  }, [locale])

  return <Ctx.Provider value={{ locale, setLocale }}>{children}</Ctx.Provider>
}
