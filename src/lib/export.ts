// ============================================================================
// 匯出 / 列印 / 匯入 工具 — 全部純前端，無需後端
// ============================================================================
import * as XLSX from 'xlsx'
import type { BbsRow, DerivedMetrics, PriceBook, ProjectConfig, RebarSize } from '../types'
import { REBAR_UNIT_WEIGHT, floorColor } from './constants'
import { SHAPES } from '../data/mock'
import { fmt1, fmt2, fmtInt, mmToM } from './format'
import { qrRectsSvg, itemDeepLink } from './qr'

// ---------------------------------------------------------------------------
// 下載 helper
// ---------------------------------------------------------------------------
export function downloadBlob(filename: string, blob: Blob) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/** CSV 文字（加 UTF-8 BOM，Excel 開繁中不亂碼） */
function downloadCsv(filename: string, rows: (string | number)[][]) {
  const esc = (v: string | number) => {
    const s = String(v)
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  const csv = rows.map((r) => r.map(esc).join(',')).join('\r\n')
  downloadBlob(filename, new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8;' }))
}

const stamp = (config: ProjectConfig) => `${config.projectId}`

// ---------------------------------------------------------------------------
// 匯出 BBS 料單
// ---------------------------------------------------------------------------
const BBS_HEADERS = [
  '項次',
  '構件',
  '樓層',
  '號數',
  '形狀',
  '彎鉤',
  '單支長度(mm)',
  '支數',
  '單位重(kg/m)',
  '總重(kg)',
]

function bbsMatrix(rows: BbsRow[]): (string | number)[][] {
  const body = rows.map((r, i) => [
    i + 1,
    r.member,
    r.floor,
    r.rebarSize,
    r.shape.label,
    hookText(r.shape.hook),
    r.cutLength_mm,
    r.quantity,
    r.unitWeight_kg_per_m,
    Math.round(r.totalWeight_kg * 10) / 10,
  ])
  const total = rows.reduce((s, r) => s + r.totalWeight_kg, 0)
  const qty = rows.reduce((s, r) => s + r.quantity, 0)
  body.push(['合計', '', '', '', '', '', '', qty, '', Math.round(total * 10) / 10])
  return [BBS_HEADERS, ...body]
}

function hookText(h: BbsRow['shape']['hook']): string {
  return h === 'hook_135' ? '135°' : h === 'hook_90' ? '90°' : h === 'hook_180' ? '180°' : '無'
}

export function exportBbsCsv(rows: BbsRow[], config: ProjectConfig) {
  downloadCsv(`OptiBar_BBS料單_${stamp(config)}.csv`, bbsMatrix(rows))
}

export function exportBbsXlsx(rows: BbsRow[], config: ProjectConfig) {
  const ws = XLSX.utils.aoa_to_sheet(bbsMatrix(rows))
  ws['!cols'] = [
    { wch: 6 }, { wch: 14 }, { wch: 8 }, { wch: 8 }, { wch: 18 },
    { wch: 8 }, { wch: 14 }, { wch: 8 }, { wch: 12 }, { wch: 12 },
  ]
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, 'BBS')
  XLSX.writeFile(wb, `OptiBar_BBS料單_${stamp(config)}.xlsx`)
}

// ---------------------------------------------------------------------------
// 匯出報價單
// ---------------------------------------------------------------------------
export function exportQuotationCsv(
  config: ProjectConfig,
  metrics: DerivedMetrics,
  price: PriceBook,
) {
  const rebarAmount = Math.round(metrics.optibarWeight_kg * price.rebarPerKg)
  const chemAmount = metrics.chemicalCost
  const subtotal = rebarAmount + chemAmount
  const rows: (string | number)[][] = [
    ['OptiBar 智鋼精算 — 估價單'],
    ['專案', config.projectName],
    ['案號', config.projectId],
    [],
    ['項目', '數量', '單位', '單價(NT$)', '金額(NT$)', '備註'],
    [
      '鋼筋 (OptiBar 最佳化用量)',
      Math.round(metrics.optibarWeight_kg),
      'kg',
      price.rebarPerKg,
      rebarAmount,
      `耗損率 ${fmt1(metrics.optibarWastePct)}%`,
    ],
    [
      '化學植筋藥劑',
      metrics.cartridges,
      '支',
      price.chemicalCartridgePrice,
      chemAmount,
      `${fmtInt(metrics.totalHoles)} 孔 · ${fmt1(metrics.totalChemical_ml)} ml`,
    ],
    [],
    ['小計', '', '', '', subtotal, ''],
    [
      '對比傳統工法節省',
      '',
      '',
      '',
      Math.round(metrics.savedRebarCost),
      `傳統耗損 ${fmt1(metrics.traditionalWastePct)}% → 省 ${fmtInt(
        metrics.savedWeight_kg,
      )} kg`,
    ],
  ]
  downloadCsv(`OptiBar_估價單_${stamp(config)}.csv`, rows)
}

// ---------------------------------------------------------------------------
// 列印 — 開新視窗、套乾淨的列印版型 (淺色)
// ---------------------------------------------------------------------------
function openPrintWindow(title: string, bodyHtml: string, extraCss = '') {
  const w = window.open('', '_blank', 'width=980,height=720')
  if (!w) {
    alert('瀏覽器阻擋了彈出視窗，請允許後再試一次列印。')
    return
  }
  w.document.open()
  w.document.write(`<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8" />
<title>${title}</title>
<style>
  *{box-sizing:border-box;}
  body{font-family:system-ui,-apple-system,"Segoe UI","Microsoft JhengHei","PingFang TC",sans-serif;color:#0b0f16;margin:28px;}
  h1{font-size:18px;margin:0 0 2px;}
  .sub{color:#64748b;font-size:12px;margin-bottom:16px;}
  table{width:100%;border-collapse:collapse;font-size:12px;}
  th,td{border:1px solid #cbd5e1;padding:6px 8px;text-align:left;}
  th{background:#f1f5f9;font-weight:700;}
  td.num,th.num{text-align:right;font-variant-numeric:tabular-nums;}
  tfoot td{font-weight:800;background:#f8fafc;}
  .chip{display:inline-block;padding:1px 8px;border-radius:6px;font-weight:700;font-size:11px;}
  ${extraCss}
  @media print{body{margin:12mm;} button{display:none;}}
</style></head><body>${bodyHtml}</body></html>`)
  w.document.close()
  w.focus()
  setTimeout(() => w.print(), 350)
}

export function printBbs(rows: BbsRow[], config: ProjectConfig) {
  const total = rows.reduce((s, r) => s + r.totalWeight_kg, 0)
  const qty = rows.reduce((s, r) => s + r.quantity, 0)
  const body = rows
    .map((r, i) => {
      const fc = floorColor(r.floor)
      return `<tr>
        <td class="num">${String(i + 1).padStart(2, '0')}</td>
        <td>${r.member}</td>
        <td><span class="chip" style="background:${fc.hex};color:${fc.textHex}">${r.floor}</span></td>
        <td>${r.rebarSize}</td>
        <td>${r.shape.label} (${hookText(r.shape.hook)})</td>
        <td class="num">${mmToM(r.cutLength_mm)} m</td>
        <td class="num">${fmtInt(r.quantity)}</td>
        <td class="num">${fmt2(r.unitWeight_kg_per_m)}</td>
        <td class="num">${fmt1(r.totalWeight_kg)}</td>
      </tr>`
    })
    .join('')
  const html = `
    <h1>鋼筋彎曲加工清單 (BBS)</h1>
    <div class="sub">${config.projectName} · ${config.projectId} · 共 ${rows.length} 項</div>
    <table>
      <thead><tr>
        <th class="num">項次</th><th>構件</th><th>樓層</th><th>號數</th><th>形狀</th>
        <th class="num">單支長度</th><th class="num">支數</th><th class="num">單位重</th><th class="num">總重(kg)</th>
      </tr></thead>
      <tbody>${body}</tbody>
      <tfoot><tr>
        <td colspan="6">合計</td>
        <td class="num">${fmtInt(qty)}</td><td></td><td class="num">${fmt1(total)}</td>
      </tr></tfoot>
    </table>`
  openPrintWindow(`OptiBar BBS 料單 ${config.projectId}`, html)
}

// ---------------------------------------------------------------------------
// QR 標籤 — 由資料生成「純 SVG」標籤 (不走 html-to-image / foreignObject，穩定可靠)
// 下載 → SVG 光柵化成 PNG；列印 → 直接內嵌 SVG。
// ---------------------------------------------------------------------------
const xmlEsc = (s: string) =>
  String(s).replace(/[<>&"']/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&#39;' }[c]!))

function hookShort(h: BbsRow['shape']['hook']): string {
  return h === 'hook_135' ? '135°' : h === 'hook_90' ? '90°' : h === 'hook_180' ? '180°' : '直料'
}

/** 產生 100×60mm 比例 (500×300) 的純 SVG 防水標籤 */
export function buildLabelSvg(row: BbsRow, projectId: string): string {
  const fc = floorColor(row.floor)
  const W = 500
  const H = 300
  const headH = 78
  const footH = 34
  const rows: [string, string][] = [
    ['專案', projectId],
    ['構件', row.member],
    ['號數', row.rebarSize],
    ['形狀', `${row.shape.label} (${hookShort(row.shape.hook)})`],
    ['單支長度', `${mmToM(row.cutLength_mm)} m`],
    ['支數', `${fmtInt(row.quantity)} 支`],
    ['總重', `${fmt1(row.totalWeight_kg)} kg`],
  ]
  const infoX = 232
  const rowGap = 24
  const infoStartY = headH + 30
  const infoSvg = rows
    .map(([k, v], i) => {
      const y = infoStartY + i * rowGap
      return `<text x="${infoX}" y="${y}" font-size="13" fill="#475569" font-family="system-ui,'Microsoft JhengHei',sans-serif">${xmlEsc(
        k,
      )}</text><text x="${W - 24}" y="${y}" font-size="14" text-anchor="end" font-weight="700" fill="#0b0f16" font-family="system-ui,'Microsoft JhengHei',sans-serif">${xmlEsc(
        v,
      )}</text><line x1="${infoX}" y1="${y + 7}" x2="${W - 24}" y2="${y + 7}" stroke="#e2e8f0" stroke-width="1"/>`
    })
    .join('')

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="system-ui,'Microsoft JhengHei','PingFang TC',sans-serif">
  <rect width="${W}" height="${H}" rx="14" fill="#ffffff"/>
  <rect x="6" y="6" width="${W - 12}" height="${H - 12}" rx="10" fill="none" stroke="#cbd5e1" stroke-width="2" stroke-dasharray="6 5"/>
  <!-- 樓層大面積底色 -->
  <path d="M14 ${headH} V24 a10 10 0 0 1 10 -10 H${W - 24} a10 10 0 0 1 10 10 V${headH} Z" fill="${fc.hex}"/>
  <text x="30" y="46" font-size="34" font-weight="800" fill="${fc.textHex}">${xmlEsc(row.floor)}</text>
  <text x="84" y="46" font-size="16" font-weight="700" fill="${fc.textHex}" opacity="0.9">${xmlEsc(fc.label)}</text>
  <text x="30" y="66" font-size="11" letter-spacing="2" fill="${fc.textHex}" opacity="0.85">OPTIBAR 智鋼精算 · 掃碼進入現場端</text>
  <rect x="${W - 150}" y="24" width="126" height="26" rx="13" fill="rgba(0,0,0,0.18)"/>
  <text x="${W - 87}" y="41" font-size="12" font-weight="700" fill="${fc.textHex}" text-anchor="middle">防水耐候標籤</text>
  <!-- QR -->
  <rect x="24" y="${headH + 16}" width="150" height="150" rx="8" fill="#ffffff" stroke="#e2e8f0" stroke-width="2"/>
  ${qrRectsSvg(itemDeepLink(projectId, row.id), 36, headH + 28, 126)}
  <text x="99" y="${headH + 184}" font-size="10" fill="#64748b" text-anchor="middle" font-family="monospace">${xmlEsc(
    projectId,
  )}-${xmlEsc(row.id)}</text>
  <!-- 料項資訊 -->
  ${infoSvg}
  <!-- footer -->
  <rect x="14" y="${H - footH - 8}" width="${W - 28}" height="${footH}" rx="8" fill="#f1f5f9"/>
  <text x="28" y="${H - footH + 9}" font-size="11" font-weight="700" fill="#334155">掃碼進入現場端 · 即時對位與藥劑核算</text>
  <text x="${W - 28}" y="${H - footH + 9}" font-size="11" font-weight="700" fill="#94a3b8" text-anchor="end" font-family="monospace">OptiBar</text>
</svg>`
}

/** 純 SVG → PNG Blob (Image+canvas，無 foreignObject，穩定) */
function svgToPngBlob(svg: string, scale = 3): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }))
    const img = new Image()
    const fail = (msg: string) => {
      URL.revokeObjectURL(url)
      reject(new Error(msg))
    }
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas')
        canvas.width = img.naturalWidth * scale
        canvas.height = img.naturalHeight * scale
        const ctx = canvas.getContext('2d')!
        ctx.scale(scale, scale)
        ctx.drawImage(img, 0, 0)
        URL.revokeObjectURL(url)
        canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('toBlob null'))), 'image/png')
      } catch (e) {
        fail(String(e))
      }
    }
    img.onerror = () => fail('SVG 載入失敗')
    img.src = url
  })
}

export async function downloadLabel(row: BbsRow, projectId: string) {
  const blob = await svgToPngBlob(buildLabelSvg(row, projectId), 3)
  downloadBlob(`OptiBar_標籤_${projectId}_${row.id}.png`, blob)
}

export function printLabel(row: BbsRow, projectId: string) {
  openPrintWindow(
    `OptiBar 標籤 ${projectId}-${row.id}`,
    `<div style="display:flex;justify-content:center;padding:24px">${buildLabelSvg(row, projectId)}</div>`,
  )
}

// ---------------------------------------------------------------------------
// 匯入資料 — 解析 CSV / Excel → BbsRow[]
// 期望欄位 (大小寫/順序不拘，盡量寬鬆對應)：構件 樓層 號數 形狀 單支長度(mm) 支數
// ---------------------------------------------------------------------------
const VALID_SIZES = new Set(Object.keys(REBAR_UNIT_WEIGHT))

function pick(obj: Record<string, unknown>, keys: string[]): string {
  for (const k of Object.keys(obj)) {
    const norm = k.replace(/\s|\(.*?\)|（.*?）/g, '')
    if (keys.some((want) => norm.includes(want))) return String(obj[k] ?? '').trim()
  }
  return ''
}

function shapeFromText(t: string): BbsRow['shape'] {
  if (/135/.test(t)) return SHAPES.stirrup135
  if (/90/.test(t)) return SHAPES.lhook90
  if (/180/.test(t)) return SHAPES.uhook
  return SHAPES.straight
}

export interface ImportResult {
  rows: BbsRow[]
  skipped: number
}

export async function parseBbsImport(file: File): Promise<ImportResult> {
  const bytes = new Uint8Array(await file.arrayBuffer())
  // CSV/純文字：先以 UTF-8 正確解碼成字串 (避免無 BOM 中文表頭被當預設 codepage → 亂碼)
  // Excel 二進位 (.xlsx/.xls)：用位元組陣列。
  const isText = /\.csv$/i.test(file.name) || /csv|text/.test(file.type)
  const wb = isText
    ? XLSX.read(new TextDecoder('utf-8').decode(bytes), { type: 'string' })
    : XLSX.read(bytes, { type: 'array' })
  const ws = wb.Sheets[wb.SheetNames[0]]
  const records = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, { defval: '' })

  const rows: BbsRow[] = []
  let skipped = 0
  records.forEach((rec, idx) => {
    const member = pick(rec, ['構件', '構建', 'member', 'Member'])
    const sizeRaw = pick(rec, ['號數', 'size', 'Size', 'bar'])
    const qtyRaw = pick(rec, ['支數', '數量', 'qty', 'Qty', 'quantity'])
    const lenRaw = pick(rec, ['單支長度', '長度', 'length', 'Length', 'cut'])
    if (member === '' || sizeRaw === '' || member === '合計') {
      skipped++
      return
    }
    let size = sizeRaw.startsWith('#') ? sizeRaw : `#${sizeRaw.replace(/[^0-9]/g, '')}`
    if (!VALID_SIZES.has(size)) {
      skipped++
      return
    }
    const floor = pick(rec, ['樓層', 'floor', 'Floor']) || '1F'
    const quantity = Math.max(1, Math.round(Number(qtyRaw.replace(/[^0-9.]/g, '')) || 0))
    let len = Number(lenRaw.replace(/[^0-9.]/g, '')) || 0
    if (len > 0 && len < 100) len = len * 1000 // 看似以公尺輸入 → 轉 mm
    const cutLength_mm = Math.round(len) || 6000
    const unit = REBAR_UNIT_WEIGHT[size as RebarSize]
    rows.push({
      id: `IMP${String(idx + 1).padStart(2, '0')}`,
      member,
      floor,
      rebarSize: size as RebarSize,
      shape: shapeFromText(pick(rec, ['形狀', 'shape', 'Shape'])),
      cutLength_mm,
      quantity,
      unitWeight_kg_per_m: unit,
      totalWeight_kg: Math.round((cutLength_mm / 1000) * unit * quantity * 10) / 10,
      colorCode: floorColor(floor).hex,
    })
  })
  return { rows, skipped }
}

/** 下載一份「匯入範本」，讓使用者照填 */
export function downloadImportTemplate() {
  const sample: (string | number)[][] = [
    ['構件', '樓層', '號數', '形狀', '單支長度(mm)', '支數'],
    ['B1 大樑', '2F', '#8', '直料', 11800, 64],
    ['C3 柱', '1F', '#10', '直料', 14200, 32],
    ['B1 大樑', '2F', '#4', '箍筋 135°', 1850, 420],
  ]
  const ws = XLSX.utils.aoa_to_sheet(sample)
  ws['!cols'] = [{ wch: 14 }, { wch: 8 }, { wch: 8 }, { wch: 16 }, { wch: 14 }, { wch: 8 }]
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, 'BBS匯入範本')
  XLSX.writeFile(wb, 'OptiBar_匯入範本.xlsx')
}
