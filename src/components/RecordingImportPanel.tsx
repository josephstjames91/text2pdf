import { useRef, useState } from 'react'
import { stitchScreenRecording, type StitchedRecording } from '../lib/videoStitch'
import type { CropInsets } from '../pdf/stitch'

interface RecordingImportPanelProps {
  onCancel: () => void
  onImported: (result: StitchedRecording) => void
}

export function RecordingImportPanel({ onCancel, onImported }: RecordingImportPanelProps) {
  const fileRef = useRef<HTMLInputElement>(null)
  const [file, setFile] = useState<File | null>(null)
  const [status, setStatus] = useState('')
  const [progress, setProgress] = useState(0)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<StitchedRecording | null>(null)
  const [crop, setCrop] = useState<CropInsets>({ top: 0, bottom: 0 })
  const [showTip, setShowTip] = useState(true)

  const process = async (nextFile: File, nextCrop?: CropInsets) => {
    setBusy(true)
    setStatus('Reading screen recording…')
    setProgress(0)
    try {
      const stitched = await stitchScreenRecording(nextFile, {
        crop: nextCrop,
        onProgress: (update) => {
          setStatus(update.label)
          setProgress(Math.round((update.current / update.total) * 100))
        },
      })
      setResult(stitched)
      setCrop(stitched.crop)
      setStatus(`Stitched ${stitched.pages.length} page${stitched.pages.length === 1 ? '' : 's'}`)
      setProgress(100)
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Could not stitch that recording')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="sheet-root" role="dialog" aria-modal="true" aria-label="Import Screen Recording">
      <button type="button" className="sheet-backdrop" aria-label="Dismiss recording import" onClick={onCancel} />
      <div className="sheet">
        <div className="sheet-handle" />
        <div className="sheet-head">
          <strong>Import Screen Recording</strong>
          <button type="button" className="btn ghost" onClick={onCancel}>
            Cancel
          </button>
        </div>
        <p className="tip">
          Record your screen while scrolling a text thread, then pick the video here to stitch it into a clean
          multi-page PDF.
        </p>
        <button type="button" className="btn ghost compact" onClick={() => setShowTip((open) => !open)}>
          {showTip ? 'Hide 3-step tip' : 'Show 3-step tip'}
        </button>
        {showTip ? (
          <ol className="tip-steps">
            <li>Swipe down for Control Center and tap Screen Record.</li>
            <li>Open Messages and slowly scroll through the thread.</li>
            <li>Stop recording and pick the video here.</li>
          </ol>
        ) : null}
        <input
          ref={fileRef}
          type="file"
          hidden
          accept="video/*"
          onChange={(e) => {
            const next = e.target.files?.[0]
            e.target.value = ''
            if (!next) return
            setFile(next)
            void process(next)
          }}
        />
        <button type="button" className="btn gold" onClick={() => fileRef.current?.click()} disabled={busy}>
          Choose screen recording
        </button>
        {busy || progress > 0 ? (
          <div className="progress">
            <div className="progress-bar" style={{ width: `${progress}%` }} />
            <span>{status || `Reading frames…`}</span>
          </div>
        ) : status ? (
          <p className="status">{status}</p>
        ) : null}
        {result ? (
          <>
            <img className="stitch-preview" src={result.preview} alt="Stitched conversation preview" />
            <label className="field">
              Top crop
              <input
                type="range"
                min={0}
                max={220}
                value={crop.top}
                onChange={(e) => setCrop({ ...crop, top: Number(e.target.value) })}
              />
            </label>
            <label className="field">
              Bottom crop
              <input
                type="range"
                min={0}
                max={180}
                value={crop.bottom}
                onChange={(e) => setCrop({ ...crop, bottom: Number(e.target.value) })}
              />
            </label>
            <div className="row-actions">
              <button
                type="button"
                className="btn ghost"
                disabled={!file || busy}
                onClick={() => file && void process(file, crop)}
              >
                Apply crop
              </button>
              <button type="button" className="btn primary" onClick={() => onImported(result)} disabled={busy}>
                Use stitched PDF
              </button>
            </div>
          </>
        ) : null}
      </div>
    </div>
  )
}
