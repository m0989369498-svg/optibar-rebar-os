import type { FloorColor, PriceBook, RebarSize, StockLength } from '../types'

// 單位價格 (NT$) — pitch 估值
export const PRICE_BOOK: PriceBook = {
  rebarPerKg: 28, // 鋼筋 NT$/kg
  chemicalCartridgePrice: 480, // 植筋膠 NT$/支
  chemicalCartridgeVolume_ml: 330, // 每支膠管容量 ml
}

export const STOCK_LENGTHS: StockLength[] = [12, 15]

// 各號數鋼筋單位重 (kg/m)，台灣 CNS 竹節鋼筋近似值
export const REBAR_UNIT_WEIGHT: Record<RebarSize, number> = {
  '#3': 0.56,
  '#4': 0.994,
  '#5': 1.552,
  '#6': 2.235,
  '#7': 3.042,
  '#8': 3.973,
  '#9': 5.06,
  '#10': 6.404,
  '#11': 7.907,
}

// 各號數鋼筋直徑 (mm) — 搭接長度 (xd) 計算用
export const REBAR_DIAMETER_MM: Record<RebarSize, number> = {
  '#3': 9.53,
  '#4': 12.7,
  '#5': 15.88,
  '#6': 19.05,
  '#7': 22.22,
  '#8': 25.4,
  '#9': 28.65,
  '#10': 32.26,
  '#11': 35.81,
}

// 樓層防呆色碼系統 — 現場端 / QR 標籤大面積底色
export const FLOOR_COLORS: FloorColor[] = [
  { floor: 'B1', label: '地下一層', hex: '#475569', textHex: '#ffffff' },
  { floor: '1F', label: '一樓', hex: '#0aa3bf', textHex: '#04181d' },
  { floor: '2F', label: '二樓', hex: '#e11d48', textHex: '#ffffff' },
  { floor: '3F', label: '三樓', hex: '#f47e0a', textHex: '#1a0e00' },
  { floor: '4F', label: '四樓', hex: '#10b981', textHex: '#04140d' },
  { floor: '5F', label: '五樓', hex: '#7c3aed', textHex: '#ffffff' },
]

export const FLOOR_COLOR_MAP: Record<string, FloorColor> = Object.fromEntries(
  FLOOR_COLORS.map((f) => [f.floor, f]),
)

export function floorColor(floor: string): FloorColor {
  return FLOOR_COLOR_MAP[floor] ?? { floor, label: floor, hex: '#3b4859', textHex: '#ffffff' }
}

// 號數排序用 (字串 '#8' → 8)
export function sizeNum(size: RebarSize): number {
  return Number(size.replace('#', ''))
}
