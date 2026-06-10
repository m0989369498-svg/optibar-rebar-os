// 數字 / 金額 / 單位 格式化工具

const nf0 = new Intl.NumberFormat('zh-Hant-TW', { maximumFractionDigits: 0 })
const nf1 = new Intl.NumberFormat('zh-Hant-TW', {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
})
const nf2 = new Intl.NumberFormat('zh-Hant-TW', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

export const fmtInt = (n: number) => nf0.format(Math.round(n))
export const fmt1 = (n: number) => nf1.format(n)
export const fmt2 = (n: number) => nf2.format(n)

/** NT$ 金額，整數 */
export const fmtNTD = (n: number) => `NT$ ${nf0.format(Math.round(n))}`

/** 百分比 */
export const fmtPct = (n: number, d = 1) => `${n.toFixed(d)}%`

/** 公釐 → 公尺字串 (給長度標示) */
export const mmToM = (mm: number) => (mm / 1000).toFixed(mm % 1000 === 0 ? 0 : 2)

/** 重量 kg → 噸 (大數字儀表板用) */
export function fmtWeight(kg: number): string {
  if (kg >= 1000) return `${nf2.format(kg / 1000)} 噸`
  return `${nf0.format(kg)} kg`
}

/** 大金額縮寫 (例如 1,234,567 → 123.5萬) — pitch 長條圖標籤用 */
export function fmtWan(n: number): string {
  if (Math.abs(n) >= 10000) return `${nf1.format(n / 10000)} 萬`
  return nf0.format(n)
}
