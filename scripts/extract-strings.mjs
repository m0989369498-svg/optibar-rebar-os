// 抽取 src/ 內所有「可能渲染到畫面」的中文字串片段 (JSX 文字 + 字串常值)
// 輸出去重清單，供翻譯字典使用。
import { readFileSync, readdirSync, statSync, writeFileSync } from 'fs'
import path from 'path'

const ROOT = path.resolve(process.cwd(), 'src')
const CJK = /[一-鿿]/

const files = []
;(function walk(dir) {
  for (const f of readdirSync(dir)) {
    const p = path.join(dir, f)
    if (statSync(p).isDirectory()) walk(p)
    else if (/\.(tsx?|ts)$/.test(f) && !/\.test\.|\.d\.ts/.test(f)) files.push(p)
  }
})(ROOT)

const found = new Set()

for (const file of files) {
  let src = readFileSync(file, 'utf8')
  // 去掉註解 (block + line)，避免抽到註解中文
  src = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

  // 1) 字串常值 '...' "..."（含 notify 樣板、label 等）
  for (const m of src.matchAll(/'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)"/g)) {
    const s = (m[1] ?? m[2] ?? '').trim()
    if (CJK.test(s)) found.add(s)
  }
  // 2) 模板字串 `...` — 拆成 ${} 之間的靜態片段
  for (const m of src.matchAll(/`((?:[^`\\]|\\.)*)`/g)) {
    for (const part of m[1].split(/\$\{[^}]*\}/)) {
      const s = part.trim()
      if (CJK.test(s)) found.add(s)
    }
  }
  // 3) JSX 文字節點：>文字<，並拆掉 {expr} 之間的片段
  for (const m of src.matchAll(/>([^<>{}]+)</g)) {
    const s = m[1].replace(/\s+/g, ' ').trim()
    if (CJK.test(s)) found.add(s)
  }
  // 4) JSX 混合內容：{expr} 與文字交錯，抽相鄰文字片段
  for (const m of src.matchAll(/\}([^<>{}]+)\{|\>([^<>{}]*)\{|\}([^<>{}]*)</g)) {
    const s = (m[1] ?? m[2] ?? m[3] ?? '').replace(/\s+/g, ' ').trim()
    if (CJK.test(s)) found.add(s)
  }
}

const list = [...found].sort((a, b) => a.localeCompare(b, 'zh-Hant'))
writeFileSync('scripts/strings-zh.json', JSON.stringify(list, null, 2))
console.log(`files: ${files.length}, unique CJK fragments: ${list.length}`)
