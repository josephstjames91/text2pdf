import { SOURCE_OPTIONS, type SourceId } from '../lib/sources'

interface SourceSheetProps {
  open: boolean
  onClose: () => void
  onPick: (source: SourceId) => void
}

export function SourceSheet({ open, onClose, onPick }: SourceSheetProps) {
  if (!open) return null

  return (
    <div className="sheet-root" role="dialog" aria-modal="true" aria-label="Import Text Messages">
      <button type="button" className="sheet-backdrop" aria-label="Dismiss source picker" onClick={onClose} />
      <div className="sheet">
        <div className="sheet-handle" />
        <div className="sheet-head">
          <strong>Import Text Messages</strong>
          <button type="button" className="btn ghost" onClick={onClose}>
            Cancel
          </button>
        </div>
        <p className="tip">iOS does not allow direct Messages access. Paste a thread, add screenshots, or import an export file.</p>
        <div className="sheet-list">
          {SOURCE_OPTIONS.map((source) => (
            <button
              key={source.id}
              type="button"
              className="sheet-row"
              onClick={() => onPick(source.id)}
            >
              <span className="sheet-icon" aria-hidden="true">
                {source.icon}
              </span>
              <span>
                <strong>{source.label}</strong>
                <em>{source.id === 'export' ? '.txt, .csv, or .html' : source.id === 'screenshots' ? 'Multi-select and reorder' : source.id === 'paste' ? 'Auto-parse sender and time' : 'Free-form text'}</em>
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}
