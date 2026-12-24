import { useEffect, useRef, useState, type PointerEvent } from 'react'

interface Point {
  x: number
  y: number
}

interface SignaturePadProps {
  onSave: (dataUrl: string) => void
}

export function SignaturePad({ onSave }: SignaturePadProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const drawing = useRef(false)
  const strokes = useRef<Point[][]>([])
  const current = useRef<Point[]>([])
  const [empty, setEmpty] = useState(true)

  const resize = () => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ratio = window.devicePixelRatio || 1
    const rect = canvas.getBoundingClientRect()
    canvas.width = Math.max(1, Math.floor(rect.width * ratio))
    canvas.height = Math.max(1, Math.floor(rect.height * ratio))
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
    redraw()
  }

  const redraw = () => {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    const rect = canvas.getBoundingClientRect()
    ctx.clearRect(0, 0, rect.width, rect.height)
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, rect.width, rect.height)
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.strokeStyle = '#10203a'
    ctx.lineWidth = 2.4
    for (const stroke of strokes.current) {
      if (stroke.length < 2) continue
      ctx.beginPath()
      ctx.moveTo(stroke[0].x, stroke[0].y)
      for (let i = 1; i < stroke.length; i += 1) {
        ctx.lineTo(stroke[i].x, stroke[i].y)
      }
      ctx.stroke()
    }
  }

  useEffect(() => {
    resize()
    window.addEventListener('resize', resize)
    return () => window.removeEventListener('resize', resize)
  }, [])

  const pointFromEvent = (event: PointerEvent<HTMLCanvasElement>): Point => {
    const rect = event.currentTarget.getBoundingClientRect()
    return { x: event.clientX - rect.left, y: event.clientY - rect.top }
  }

  const onPointerDown = (event: PointerEvent<HTMLCanvasElement>) => {
    event.preventDefault()
    event.currentTarget.setPointerCapture(event.pointerId)
    drawing.current = true
    current.current = [pointFromEvent(event)]
  }

  const onPointerMove = (event: PointerEvent<HTMLCanvasElement>) => {
    if (!drawing.current) return
    event.preventDefault()
    current.current.push(pointFromEvent(event))
    strokes.current = [...strokes.current.filter((stroke) => stroke !== current.current), current.current]
    redraw()
    setEmpty(false)
  }

  const endStroke = () => {
    if (!drawing.current) return
    drawing.current = false
    if (current.current.length > 0) {
      strokes.current = [...strokes.current.filter((stroke) => stroke !== current.current), [...current.current]]
    }
    current.current = []
    setEmpty(strokes.current.length === 0)
  }

  const clear = () => {
    strokes.current = []
    current.current = []
    setEmpty(true)
    redraw()
  }

  const undo = () => {
    strokes.current = strokes.current.slice(0, -1)
    setEmpty(strokes.current.length === 0)
    redraw()
  }

  const save = () => {
    const canvas = canvasRef.current
    if (!canvas || empty) return
    onSave(canvas.toDataURL('image/png'))
  }

  return (
    <div className="signature-block">
      <canvas
        ref={canvasRef}
        className="signature-pad"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endStroke}
        onPointerCancel={endStroke}
      />
      <div className="row-actions">
        <button type="button" className="btn ghost" onClick={undo} disabled={empty}>
          Undo
        </button>
        <button type="button" className="btn ghost" onClick={clear} disabled={empty}>
          Clear
        </button>
        <button type="button" className="btn primary" onClick={save} disabled={empty}>
          Save signature
        </button>
      </div>
    </div>
  )
}
