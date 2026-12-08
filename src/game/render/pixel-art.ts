export interface BakedSprite {
  canvas: HTMLCanvasElement
  flipped: HTMLCanvasElement
  flash: HTMLCanvasElement
  flashFlipped: HTMLCanvasElement
  width: number
  height: number
  anchorX: number
  anchorY: number
}

function createPixelCanvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('无法创建离屏像素画布')
  ctx.imageSmoothingEnabled = false
  return [canvas, ctx]
}

export function bakeSprite(
  rows: readonly string[],
  colors: Readonly<Record<string, string>>,
  anchorX: number,
  anchorY: number,
  flashColor = '#fff4fb',
): BakedSprite {
  const height = rows.length
  const width = rows.reduce((max, row) => Math.max(max, row.length), 0)
  const [canvas, ctx] = createPixelCanvas(width, height)
  const [flipped, flipCtx] = createPixelCanvas(width, height)
  const [flash, flashCtx] = createPixelCanvas(width, height)
  const [flashFlipped, flashFlipCtx] = createPixelCanvas(width, height)

  flashCtx.fillStyle = flashColor
  flashFlipCtx.fillStyle = flashColor

  for (let y = 0; y < height; y++) {
    const row = rows[y]
    for (let x = 0; x < row.length; x++) {
      const ch = row[x]
      if (ch === '.' || ch === ' ') continue
      const color = colors[ch]
      if (!color) continue
      const fx = width - 1 - x
      ctx.fillStyle = color
      ctx.fillRect(x, y, 1, 1)
      flipCtx.fillStyle = color
      flipCtx.fillRect(fx, y, 1, 1)
      flashCtx.fillRect(x, y, 1, 1)
      flashFlipCtx.fillRect(fx, y, 1, 1)
    }
  }

  return { canvas, flipped, flash, flashFlipped, width, height, anchorX, anchorY }
}

export function tintSprite(source: HTMLCanvasElement, color: string): HTMLCanvasElement {
  const [canvas, ctx] = createPixelCanvas(source.width, source.height)
  ctx.drawImage(source, 0, 0)
  ctx.globalCompositeOperation = 'source-in'
  ctx.fillStyle = color
  ctx.fillRect(0, 0, source.width, source.height)
  ctx.globalCompositeOperation = 'source-over'
  return canvas
}

export function stampSprite(
  ctx: CanvasRenderingContext2D,
  sprite: BakedSprite,
  x: number,
  y: number,
  flipX = false,
  useFlash = false,
  alpha = 1,
): void {
  const image = useFlash ? (flipX ? sprite.flashFlipped : sprite.flash) : (flipX ? sprite.flipped : sprite.canvas)
  const drawX = Math.round(x) - (flipX ? sprite.width - 1 - sprite.anchorX : sprite.anchorX)
  const drawY = Math.round(y) - sprite.anchorY
  if (alpha < 1) {
    ctx.save()
    ctx.globalAlpha = alpha
    ctx.drawImage(image, drawX, drawY)
    ctx.restore()
  } else {
    ctx.drawImage(image, drawX, drawY)
  }
}

export function drawPixelEllipseShadow(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  rx: number,
  ry: number,
  color = '#09070f',
  alpha = 0.65,
): void {
  const cx = Math.round(x)
  const cy = Math.round(y)
  ctx.save()
  ctx.globalAlpha = alpha
  ctx.fillStyle = color
  for (let dy = -ry; dy <= ry; dy++) {
    const ratio = dy / (ry + 0.4)
    const span = Math.round(rx * Math.sqrt(Math.max(0, 1 - ratio * ratio)))
    if (span > 0) ctx.fillRect(cx - span, cy + dy, span * 2, 1)
  }
  ctx.restore()
}

export function drawPixelSpark(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  color: string,
  coreColor?: string,
): void {
  const px = Math.round(x)
  const py = Math.round(y)
  ctx.fillStyle = color
  ctx.fillRect(px - size, py, size * 2 + 1, 1)
  ctx.fillRect(px, py - size, 1, size * 2 + 1)
  if (coreColor) {
    ctx.fillStyle = coreColor
    ctx.fillRect(px, py, 1, 1)
  }
}

export function drawPixelDiamond(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  color: string,
  coreColor?: string,
): void {
  const cx = Math.round(x)
  const cy = Math.round(y)
  ctx.fillStyle = color
  for (let dy = -radius; dy <= radius; dy++) {
    const w = radius - Math.abs(dy)
    ctx.fillRect(cx - w, cy + dy, w * 2 + 1, 1)
  }
  if (coreColor && radius >= 2) {
    ctx.fillStyle = coreColor
    ctx.fillRect(cx, cy, 1, 1)
  }
}

export function drawPixelLine(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  color: string,
  thickness = 1,
): void {
  let ix0 = Math.round(x0)
  let iy0 = Math.round(y0)
  const ix1 = Math.round(x1)
  const iy1 = Math.round(y1)
  const dx = Math.abs(ix1 - ix0)
  const dy = Math.abs(iy1 - iy0)
  const sx = ix0 < ix1 ? 1 : -1
  const sy = iy0 < iy1 ? 1 : -1
  let err = dx - dy
  const half = Math.floor(thickness / 2)
  ctx.fillStyle = color
  while (true) {
    ctx.fillRect(ix0 - half, iy0 - half, thickness, thickness)
    if (ix0 === ix1 && iy0 === iy1) break
    const e2 = err * 2
    if (e2 > -dy) {
      err -= dy
      ix0 += sx
    }
    if (e2 < dx) {
      err += dx
      iy0 += sy
    }
  }
}

export function drawPixelRing(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  color: string,
  alpha = 1,
  dashed = false,
): void {
  const r = Math.max(1, Math.round(radius))
  const cx = Math.round(x)
  const cy = Math.round(y)
  ctx.save()
  ctx.globalAlpha = alpha
  ctx.fillStyle = color
  let px = r
  let py = 0
  let d = 1 - r
  let step = 0
  while (px >= py) {
    if (!dashed || ((step >> 1) & 1) === 0) {
      ctx.fillRect(cx + px, cy + py, 1, 1)
      ctx.fillRect(cx + py, cy + px, 1, 1)
      ctx.fillRect(cx - py, cy + px, 1, 1)
      ctx.fillRect(cx - px, cy + py, 1, 1)
      ctx.fillRect(cx - px, cy - py, 1, 1)
      ctx.fillRect(cx - py, cy - px, 1, 1)
      ctx.fillRect(cx + py, cy - px, 1, 1)
      ctx.fillRect(cx + px, cy - py, 1, 1)
    }
    py++
    step++
    if (d < 0) {
      d += 2 * py + 1
    } else {
      px--
      d += 2 * (py - px) + 1
    }
  }
  ctx.restore()
}
