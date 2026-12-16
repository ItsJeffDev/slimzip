import { formatBytes, type Report } from '../core'

/** Draw a shareable before/after card (1200x630 PNG). The project name is only drawn when `name` is given. */
export async function renderSummaryCard(r: Report, opts: { name?: string } = {}): Promise<Blob> {
  const W = 1200, H = 630
  const c = document.createElement('canvas'); c.width = W; c.height = H
  const g = c.getContext('2d')!
  const font = (w: number, s: number) => `${w} ${s}px ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif`
  const mono = (s: number) => `600 ${s}px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`

  const bg = g.createLinearGradient(0, 0, W, H); bg.addColorStop(0, '#12141C'); bg.addColorStop(1, '#1D2132')
  g.fillStyle = bg; g.fillRect(0, 0, W, H)

  // brand
  g.fillStyle = '#7C8CFF'; g.beginPath(); g.roundRect(64, 56, 44, 44, 11); g.fill()
  g.strokeStyle = '#12141C'; g.lineWidth = 4; g.lineCap = 'round'
  ;[[76, 70, 96, 70], [76, 78, 96, 78], [76, 86, 88, 86]].forEach(([a, b, x, y]) => { g.beginPath(); g.moveTo(a, b); g.lineTo(x, y); g.stroke() })
  g.fillStyle = '#E8EAF2'; g.font = font(700, 28); g.textBaseline = 'middle'; g.fillText('SlimZip', 124, 79)
  if (opts.name) { g.fillStyle = '#8C93A8'; g.font = font(500, 22); g.textAlign = 'right'; g.fillText(opts.name.slice(0, 40), W - 64, 79); g.textAlign = 'left' }

  // headline
  g.textBaseline = 'alphabetic'
  const pct = `${Math.round(r.savedPct)}%`
  g.fillStyle = '#7C8CFF'; g.font = font(800, 128); g.fillText(pct, 64, 270)
  const pctW = g.measureText(pct).width
  g.fillStyle = '#E8EAF2'; g.font = font(600, 44); g.fillText('smaller', 64 + pctW + 20, 270)

  // before / after bars
  const bx = 64, bw = W - 128
  const bar = (y: number, label: string, size: string, frac: number, color: string) => {
    g.fillStyle = '#8C93A8'; g.font = font(500, 22); g.fillText(label, bx, y - 14)
    g.fillStyle = '#2C3142'; g.beginPath(); g.roundRect(bx, y, bw, 28, 14); g.fill()
    g.fillStyle = color; g.beginPath(); g.roundRect(bx, y, Math.max(28, bw * frac), 28, 14); g.fill()
    g.fillStyle = '#E8EAF2'; g.font = mono(26); g.textAlign = 'right'; g.fillText(size, W - 64, y - 14); g.textAlign = 'left'
  }
  bar(350, 'Before', `${r.originalApprox ? '≥ ' : ''}${formatBytes(r.originalSize)}`, 1, '#4A5170')
  bar(430, 'After', formatBytes(r.finalSize), r.originalSize ? r.finalSize / r.originalSize : 0, '#7C8CFF')

  // top savings
  let x = 64
  g.font = font(500, 22)
  for (const p of r.parts.slice(0, 3)) {
    const t = `${p.label}  −${formatBytes(p.bytes)}`
    const w = g.measureText(t).width + 36
    g.fillStyle = '#242839'; g.beginPath(); g.roundRect(x, 478, w, 44, 22); g.fill()
    g.fillStyle = '#E8EAF2'; g.fillText(t, x + 18, 507); x += w + 12
  }
  g.fillStyle = '#8C93A8'; g.font = font(500, 22)
  g.fillText(`${r.filesIn.toLocaleString()} files kept · ${r.filesOut.toLocaleString()} left out`, 64, 566)
  g.textAlign = 'right'; g.fillText('100% local. Your code never left the browser.', W - 64, 566)

  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('Could not draw the card'))), 'image/png'))
}
