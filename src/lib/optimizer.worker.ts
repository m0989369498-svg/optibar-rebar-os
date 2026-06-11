// 裁切最佳化 Web Worker — 大料單求解不卡主執行緒。
// 由 store 以 `?worker&inline` 載入（內嵌 blob，單檔 dist 仍可雙擊執行）。
import { compareOptimization } from './optimizer'
import type { OptimizeOptions } from './optimizer'
import type { BbsRow } from '../types'

interface ReqMsg {
  reqId: number
  rows: BbsRow[]
  pricePerKg: number
  opts: OptimizeOptions
}

self.onmessage = (e: MessageEvent<ReqMsg>) => {
  const { reqId, rows, pricePerKg, opts } = e.data
  try {
    const result = compareOptimization(rows, pricePerKg, opts)
    ;(self as unknown as Worker).postMessage({ reqId, ok: true, result })
  } catch (err) {
    ;(self as unknown as Worker).postMessage({ reqId, ok: false, error: String(err) })
  }
}
