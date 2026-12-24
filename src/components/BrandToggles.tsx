import type { BrandOptions } from '../pdf/types'

interface BrandTogglesProps {
  value: BrandOptions
  onChange: (next: BrandOptions) => void
}

export function BrandToggles({ value, onChange }: BrandTogglesProps) {
  return (
    <div className="toggle-grid">
      <label className="toggle">
        <input
          type="checkbox"
          checked={value.includeHeader}
          onChange={(event) => onChange({ ...value, includeHeader: event.target.checked })}
        />
        Header
      </label>
      <label className="toggle">
        <input
          type="checkbox"
          checked={value.includeLogo}
          onChange={(event) => onChange({ ...value, includeLogo: event.target.checked })}
        />
        Logo
      </label>
      <label className="toggle">
        <input
          type="checkbox"
          checked={value.includeSignature}
          onChange={(event) => onChange({ ...value, includeSignature: event.target.checked })}
        />
        Signature
      </label>
    </div>
  )
}
