// ============================================================================
// 真實可掃 QR Code 生成 + 深連結
// 用 `qrcode` 套件的 QRCode.create()（同步）取得模組矩陣，再自繪成 SVG。
// 掃描後開啟 App 並帶上 ?item= 參數 → 自動跳到現場端對應料項。
// ============================================================================
import QRCode from 'qrcode'

/** 由目前頁面位置 + 料項組出深連結 URL（部署後掃描即開該料項）。 */
export function itemDeepLink(projectId: string, rowId: string, scene: 'cut' | 'post' = 'cut'): string {
  let base = ''
  try {
    base = location.origin + location.pathname
  } catch {
    base = ''
  }
  const payload = encodeURIComponent(`${projectId}::${rowId}`)
  return `${base}?item=${payload}&scene=${scene}`
}

/** 解析深連結參數 → { projectId, rowId, scene } 或 null */
export function parseItemParam(search: string): { projectId: string; rowId: string; scene: string } | null {
  try {
    const p = new URLSearchParams(search)
    const raw = p.get('item')
    if (!raw) return null
    const [projectId, rowId] = decodeURIComponent(raw).split('::')
    if (!rowId) return null
    return { projectId, rowId, scene: p.get('scene') || 'cut' }
  } catch {
    return null
  }
}

export interface QrModules {
  size: number
  /** dark[r*size+c] = true 代表黑點 */
  dark: boolean[]
}

/** 取得 QR 模組矩陣（同步）。errorCorrectionLevel 'M' 平衡容錯與密度。 */
export function qrModules(text: string): QrModules {
  const qr = QRCode.create(text, { errorCorrectionLevel: 'M' })
  const size = qr.modules.size
  const dark: boolean[] = new Array(size * size)
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      dark[r * size + c] = !!qr.modules.get(r, c)
    }
  }
  return { size, dark }
}

/**
 * 產生「真 QR」的 SVG <rect> 字串，嵌入更大的 SVG（例如標籤）。
 * 會自帶 4 模組 quiet zone（白邊），確保可掃。
 * box = 含 quiet zone 的總邊長（px）。
 */
export function qrRectsSvg(text: string, x: number, y: number, box: number, fg = '#0b0f16'): string {
  const { size, dark } = qrModules(text)
  const quiet = 4
  const total = size + quiet * 2
  const px = box / total
  let out = ''
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (!dark[r * size + c]) continue
      const px0 = x + (c + quiet) * px
      const py0 = y + (r + quiet) * px
      out += `<rect x="${px0.toFixed(2)}" y="${py0.toFixed(2)}" width="${(px + 0.4).toFixed(
        2,
      )}" height="${(px + 0.4).toFixed(2)}" fill="${fg}"/>`
    }
  }
  return out
}
