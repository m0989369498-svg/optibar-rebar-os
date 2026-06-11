// ============================================================================
// 簡繁切換 (zh-TW ↔ zh-CN) — 零侵入式
// 做法：術語對照表(營造業詞彙，先做片語級替換) → OpenCC 字級繁轉簡，
//       由 MutationObserver 對 #root 文字節點即時套用；React 重渲染的新節點
//       也會被攔截轉換。切回繁體時從 WeakMap 還原原文。
// 為何不逐字串抽 i18n key：原型三畫面數百字串，觀察器方案零迴歸風險、
// 一次覆蓋全部（含未來新增文案），且 OpenCC 是業界標準轉換器。
// ============================================================================
import React, { createContext, useContext, useEffect, useState } from 'react'
import * as OpenCC from 'opencc-js'

export type Locale = 'zh-TW' | 'zh-CN'
const LS_KEY = 'optibar:locale'

// 台灣營造術語 → 大陸慣用語（在繁體階段先替換，再交給 OpenCC 轉簡體字形）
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

let _conv: ((s: string) => string) | null = null
function convertText(twText: string): string {
  if (!_conv) _conv = OpenCC.Converter({ from: 'tw', to: 'cn' })
  let s = twText
  for (const [from, to] of TERMS) s = s.split(from).join(to)
  return _conv(s)
}

const originals = new WeakMap<Text, string>()
const origAttrs = new WeakMap<Element, string>()

function walkTextNodes(root: Node, fn: (t: Text) => void) {
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  let n: Node | null
  while ((n = w.nextNode())) fn(n as Text)
}

function applyCn(root: Node) {
  walkTextNodes(root, (t) => {
    const cur = t.data
    if (!cur.trim()) return
    if (!originals.has(t)) originals.set(t, cur)
    const converted = convertText(originals.get(t) ?? cur)
    if (cur !== converted) t.data = converted
  })
  // placeholder 屬性 (搜尋框等)
  const scope = root instanceof Element || root instanceof Document ? root : null
  if (scope) {
    scope.querySelectorAll?.('[placeholder]').forEach((el) => {
      const cur = el.getAttribute('placeholder') ?? ''
      if (!origAttrs.has(el)) origAttrs.set(el, cur)
      const converted = convertText(origAttrs.get(el) ?? cur)
      if (cur !== converted) el.setAttribute('placeholder', converted)
    })
  }
}

function restoreTw(root: Node) {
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

export function LocaleProvider({ children }: { children: React.ReactNode }) {
  const [locale, setLocale] = useState<Locale>(() => {
    try {
      return (localStorage.getItem(LS_KEY) as Locale) || 'zh-TW'
    } catch {
      return 'zh-TW'
    }
  })

  useEffect(() => {
    try {
      localStorage.setItem(LS_KEY, locale)
    } catch {
      /* noop */
    }
    const root = document.getElementById('root')
    if (!root) return

    const origTitle = document.title
    if (locale === 'zh-CN') {
      applyCn(root)
      document.title = convertText(origTitle)
      const obs = new MutationObserver((muts) => {
        for (const m of muts) {
          if (m.type === 'characterData' && m.target instanceof Text) {
            const t = m.target
            if (t.data.trim()) {
              // React 重渲染寫入了新的繁體原文 → 更新原文快取再轉換
              const converted = convertText(t.data)
              if (t.data !== converted) {
                originals.set(t, t.data)
                t.data = converted
              }
            }
          } else if (m.type === 'childList') {
            m.addedNodes.forEach((n) => applyCn(n))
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
