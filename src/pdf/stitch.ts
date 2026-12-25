export interface FramePixels {
  width: number
  height: number
  data: Uint8ClampedArray | Uint8Array
}

export interface CropInsets {
  top: number
  bottom: number
}

export interface ScrollMatch {
  offset: number
  score: number
  stationary: boolean
}

const DEFAULT_TOP_RATIO = 0.14
const DEFAULT_BOTTOM_RATIO = 0.11

function pixelIndex(frame: FramePixels, x: number, y: number): number {
  return (y * frame.width + x) * 4
}

function luminance(frame: FramePixels, x: number, y: number): number {
  const i = pixelIndex(frame, x, y)
  return 0.2126 * frame.data[i] + 0.7152 * frame.data[i + 1] + 0.0722 * frame.data[i + 2]
}

function rowSignature(frame: FramePixels, y: number, top = 0, bottom = 0): number {
  const start = Math.max(0, top)
  const end = Math.min(frame.height, frame.height - bottom)
  if (y < start || y >= end) return 0
  let sum = 0
  const step = Math.max(1, Math.floor(frame.width / 48))
  let count = 0
  for (let x = 0; x < frame.width; x += step) {
    sum += luminance(frame, x, y)
    count += 1
  }
  return count ? sum / count : 0
}

function rowVarianceAcrossFrames(frames: FramePixels[], y: number): number {
  const values = frames.map((frame) => rowSignature(frame, Math.min(y, frame.height - 1)))
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length
  return values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / values.length
}

function rowSpatialVariance(frame: FramePixels, y: number): number {
  const values: number[] = []
  const step = Math.max(1, Math.floor(frame.width / 40))
  for (let x = 0; x < frame.width; x += step) {
    values.push(luminance(frame, x, y))
  }
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length
  return values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / values.length
}

export function detectStaticBars(frames: FramePixels[]): CropInsets {
  const height = frames[0]?.height ?? 0
  if (!height || frames.length < 2) {
    return {
      top: Math.round(height * DEFAULT_TOP_RATIO),
      bottom: Math.round(height * DEFAULT_BOTTOM_RATIO),
    }
  }

  const variances = Array.from({ length: height }, (_, y) => rowVarianceAcrossFrames(frames, y))
  const sorted = [...variances].sort((a, b) => a - b)
  const median = sorted[Math.floor(sorted.length / 2)] ?? 0
  const threshold = Math.max(4, median * 0.35)

  let top = 0
  while (top < height * 0.28 && variances[top] <= threshold) top += 1

  let bottom = 0
  while (bottom < height * 0.24 && variances[height - 1 - bottom] <= threshold) bottom += 1

  const detected = top >= 4 && bottom >= 3 && top + bottom < height * 0.45
  if (!detected) {
    return {
      top: Math.round(height * DEFAULT_TOP_RATIO),
      bottom: Math.round(height * DEFAULT_BOTTOM_RATIO),
    }
  }
  return { top, bottom }
}

export function cropFrame(frame: FramePixels, crop: CropInsets): FramePixels {
  const top = Math.max(0, Math.min(crop.top, frame.height - 2))
  const bottom = Math.max(0, Math.min(crop.bottom, frame.height - top - 1))
  const height = frame.height - top - bottom
  const data = new Uint8ClampedArray(frame.width * height * 4)
  for (let y = 0; y < height; y += 1) {
    const src = ((y + top) * frame.width) * 4
    data.set(frame.data.subarray(src, src + frame.width * 4), y * frame.width * 4)
  }
  return { width: frame.width, height, data }
}

export function findVerticalScrollOffset(
  previous: FramePixels,
  next: FramePixels,
  crop: CropInsets = { top: 0, bottom: 0 },
): ScrollMatch {
  const prev = crop.top || crop.bottom ? cropFrame(previous, crop) : previous
  const curr = crop.top || crop.bottom ? cropFrame(next, crop) : next
  const prevSig = Array.from({ length: prev.height }, (_, y) => rowSignature(prev, y))
  const nextSig = Array.from({ length: curr.height }, (_, y) => rowSignature(curr, y))
  const maxOffset = Math.max(1, Math.floor(curr.height * 0.72))

  let bestOffset = 0
  let bestScore = Number.POSITIVE_INFINITY
  for (let offset = 0; offset <= maxOffset; offset += 1) {
    const overlap = Math.min(prev.height - offset, curr.height)
    if (overlap < 8) break
    let score = 0
    for (let y = 0; y < overlap; y += 1) {
      score += Math.abs(prevSig[y + offset] - nextSig[y])
    }
    score /= overlap
    if (score < bestScore) {
      bestScore = score
      bestOffset = offset
    }
  }

  const stationary = bestOffset <= 1 || bestScore > 18
  return {
    offset: stationary ? 0 : bestOffset,
    score: bestScore,
    stationary,
  }
}

export function findWhitespacePageBreak(image: FramePixels, targetY: number, window = 28): number {
  const start = Math.max(1, targetY - window)
  const end = Math.min(image.height - 2, targetY + window)
  let bestY = Math.max(1, Math.min(targetY, image.height - 1))
  let bestScore = Number.POSITIVE_INFINITY
  for (let y = start; y <= end; y += 1) {
    const score = rowSpatialVariance(image, y) + Math.abs(y - targetY) * 0.15
    if (score < bestScore) {
      bestScore = score
      bestY = y
    }
  }
  return bestY
}

export function appendFrameSlice(base: FramePixels | null, frame: FramePixels, fromY: number): FramePixels {
  const sliceTop = Math.max(0, Math.min(fromY, frame.height))
  const sliceHeight = frame.height - sliceTop
  if (!base) {
    if (sliceTop === 0) return frame
    return cropFrame(frame, { top: sliceTop, bottom: 0 })
  }
  const height = base.height + sliceHeight
  const data = new Uint8ClampedArray(base.width * height * 4)
  data.set(base.data, 0)
  for (let y = 0; y < sliceHeight; y += 1) {
    const src = ((y + sliceTop) * frame.width) * 4
    data.set(frame.data.subarray(src, src + frame.width * 4), (base.height + y) * base.width * 4)
  }
  return { width: base.width, height, data }
}

export function sliceFramePages(image: FramePixels, pageContentHeight: number): FramePixels[] {
  const pages: FramePixels[] = []
  let y = 0
  while (y < image.height) {
    const rawEnd = Math.min(image.height, y + pageContentHeight)
    const end = rawEnd >= image.height ? image.height : findWhitespacePageBreak(image, rawEnd, 24)
    const height = Math.max(1, end - y)
    pages.push(cropFrame(image, { top: y, bottom: image.height - end }))
    y += height
  }
  return pages
}

export function frameToImageData(frame: FramePixels): ImageData {
  const copy = new Uint8ClampedArray(frame.data.length)
  copy.set(frame.data)
  return new ImageData(copy, frame.width, frame.height)
}
