import { describe, expect, it } from 'vitest'
import {
  appendFrameSlice,
  cropFrame,
  detectStaticBars,
  findVerticalScrollOffset,
  findWhitespacePageBreak,
  type FramePixels,
} from './stitch'

function makeFrame(width: number, height: number, paint: (x: number, y: number) => [number, number, number]): FramePixels {
  const data = new Uint8ClampedArray(width * height * 4)
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const [r, g, b] = paint(x, y)
      const i = (y * width + x) * 4
      data[i] = r
      data[i + 1] = g
      data[i + 2] = b
      data[i + 3] = 255
    }
  }
  return { width, height, data }
}

function scrollingThread(shift: number): FramePixels {
  return makeFrame(40, 80, (_x, y) => {
    if (y < 10) return [20, 24, 40]
    if (y >= 72) return [18, 18, 22]
    const tone = 40 + ((y + shift) * 7) % 180
    return [tone, 90, 180 - (tone % 40)]
  })
}

describe('static bar crop detector', () => {
  it('detects unchanging status and input bars across frames', () => {
    const frames = [scrollingThread(0), scrollingThread(8), scrollingThread(16)]
    const crop = detectStaticBars(frames)
    expect(crop.top).toBeGreaterThanOrEqual(8)
    expect(crop.top).toBeLessThanOrEqual(14)
    expect(crop.bottom).toBeGreaterThanOrEqual(6)
    expect(crop.bottom).toBeLessThanOrEqual(12)
  })

  it('falls back to default crop ratios when frames do not reveal bars', () => {
    const noisy = [
      makeFrame(20, 100, (x, y) => [x * 8, y * 2, 80]),
      makeFrame(20, 100, (x, y) => [y * 2, x * 7, 40]),
    ]
    const crop = detectStaticBars(noisy)
    expect(crop.top).toBe(14)
    expect(crop.bottom).toBe(11)
  })
})

describe('vertical scroll overlap matcher', () => {
  it('finds the downward scroll offset between consecutive frames', () => {
    const first = scrollingThread(0)
    const second = scrollingThread(12)
    const match = findVerticalScrollOffset(first, second, { top: 10, bottom: 8 })
    expect(match.stationary).toBe(false)
    expect(match.offset).toBeGreaterThanOrEqual(10)
    expect(match.offset).toBeLessThanOrEqual(14)
  })

  it('appends only the newly scrolled rows from the next frame', () => {
    const first = cropFrame(scrollingThread(0), { top: 10, bottom: 8 })
    const second = cropFrame(scrollingThread(12), { top: 10, bottom: 8 })
    const match = findVerticalScrollOffset(first, second)
    const stitched = appendFrameSlice(first, second, second.height - match.offset)
    expect(stitched.height).toBe(first.height + match.offset)
  })

  it('marks nearly identical frames as stationary', () => {
    const frame = scrollingThread(4)
    const match = findVerticalScrollOffset(frame, frame, { top: 10, bottom: 8 })
    expect(match.stationary).toBe(true)
    expect(match.offset).toBe(0)
  })
})

describe('whitespace page-break finder', () => {
  it('chooses a low-variance gap near the target page boundary', () => {
    const image = makeFrame(30, 160, (_x, y) => {
      if (y >= 96 && y <= 104) return [248, 248, 248]
      const ink = y % 7 === 0
      return ink ? [20, 20, 20] : [210, 214, 222]
    })
    const breakY = findWhitespacePageBreak(image, 100, 12)
    expect(breakY).toBeGreaterThanOrEqual(96)
    expect(breakY).toBeLessThanOrEqual(104)
  })
})
