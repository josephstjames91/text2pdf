import {
  appendFrameSlice,
  cropFrame,
  detectStaticBars,
  findVerticalScrollOffset,
  findWhitespacePageBreak,
  frameToImageData,
  type CropInsets,
  type FramePixels,
} from '../pdf/stitch'

export interface StitchProgress {
  current: number
  total: number
  label: string
}

export interface StitchedRecording {
  pages: string[]
  preview: string
  crop: CropInsets
  frameCount: number
}

const WORK_WIDTH = 820
const MAX_FRAMES = 48
const MAX_CANVAS_PIXELS = 16_000_000

function waitFor(video: HTMLVideoElement, event: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const onError = () => {
      cleanup()
      reject(new Error('Could not read that screen recording.'))
    }
    const onEvent = () => {
      cleanup()
      resolve()
    }
    const cleanup = () => {
      video.removeEventListener(event, onEvent)
      video.removeEventListener('error', onError)
    }
    video.addEventListener(event, onEvent, { once: true })
    video.addEventListener('error', onError, { once: true })
  })
}

async function loadVideo(file: File): Promise<HTMLVideoElement> {
  const video = document.createElement('video')
  video.muted = true
  video.playsInline = true
  video.preload = 'auto'
  video.src = URL.createObjectURL(file)
  await waitFor(video, 'loadedmetadata')
  if (video.readyState < 2) {
    await waitFor(video, 'loadeddata')
  }
  try {
    await video.play()
    video.pause()
  } catch {
    // Some WebViews only decode frames after an attempted play.
  }
  return video
}

function canvasToFrame(canvas: HTMLCanvasElement): FramePixels {
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new Error('Canvas is unavailable.')
  const image = ctx.getImageData(0, 0, canvas.width, canvas.height)
  return { width: canvas.width, height: canvas.height, data: image.data }
}

function frameToCanvas(frame: FramePixels): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = frame.width
  canvas.height = frame.height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas is unavailable.')
  ctx.putImageData(frameToImageData(frame), 0, 0)
  return canvas
}

async function captureFrames(
  video: HTMLVideoElement,
  onProgress?: (progress: StitchProgress) => void,
): Promise<FramePixels[]> {
  const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 1
  const total = Math.max(2, Math.min(MAX_FRAMES, Math.round(duration * 4)))
  const scale = Math.min(1, WORK_WIDTH / (video.videoWidth || WORK_WIDTH))
  const width = Math.max(1, Math.round((video.videoWidth || WORK_WIDTH) * scale))
  const height = Math.max(1, Math.round((video.videoHeight || 1600) * scale))
  if (width * height > MAX_CANVAS_PIXELS) {
    throw new Error('That recording is too large to stitch safely on this iPhone.')
  }

  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new Error('Canvas is unavailable.')

  const frames: FramePixels[] = []
  for (let i = 0; i < total; i += 1) {
    const time = Math.min(duration - 0.05, (duration * i) / Math.max(1, total - 1))
    const target = Math.max(0, time)
    if (Math.abs(video.currentTime - target) > 0.001) {
      video.currentTime = target
      await waitFor(video, 'seeked')
    }
    await new Promise((resolve) => window.setTimeout(resolve, 40))
    ctx.drawImage(video, 0, 0, width, height)
    frames.push(canvasToFrame(canvas))
    onProgress?.({ current: i + 1, total, label: `Reading frames ${i + 1} / ${total}...` })
  }
  return frames
}

function pageContentHeight(width: number): number {
  return Math.round(width * 1.22)
}

export async function stitchScreenRecording(
  file: File,
  options: {
    crop?: CropInsets
    onProgress?: (progress: StitchProgress) => void
  } = {},
): Promise<StitchedRecording> {
  const video = await loadVideo(file)
  try {
    const frames = await captureFrames(video, options.onProgress)
    const detected = detectStaticBars(frames)
    const crop = options.crop ?? detected
    const cropped = frames.map((frame) => cropFrame(frame, crop))

    let stitched: FramePixels | null = cropped[0] ?? null
    let previous = cropped[0]
    for (let i = 1; i < cropped.length; i += 1) {
      options.onProgress?.({
        current: i + 1,
        total: cropped.length,
        label: `Stitching frames ${i + 1} / ${cropped.length}...`,
      })
      const match = findVerticalScrollOffset(previous, cropped[i])
      if (!match.stationary && match.score < 12 && stitched) {
        const nextHeight = stitched.height + Math.max(0, cropped[i].height - match.offset)
        if (stitched.width * nextHeight > MAX_CANVAS_PIXELS) {
          break
        }
        stitched = appendFrameSlice(stitched, cropped[i], cropped[i].height - match.offset)
      }
      previous = cropped[i]
    }

    if (!stitched) {
      throw new Error('No frames could be read from that recording.')
    }

    const contentHeight = pageContentHeight(stitched.width)
    const pages: string[] = []
    let y = 0
    while (y < stitched.height) {
      const rawEnd = Math.min(stitched.height, y + contentHeight)
      const end = rawEnd >= stitched.height ? stitched.height : findWhitespacePageBreak(stitched, rawEnd, 64)
      const page = cropFrame(stitched, { top: y, bottom: stitched.height - end })
      pages.push(frameToCanvas(page).toDataURL('image/jpeg', 0.86))
      y = Math.max(y + 1, end)
    }

    return {
      pages,
      preview: pages[0] ?? frameToCanvas(stitched).toDataURL('image/jpeg', 0.8),
      crop,
      frameCount: frames.length,
    }
  } finally {
    URL.revokeObjectURL(video.src)
  }
}
