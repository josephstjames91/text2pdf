import { useState } from 'react'
import { SignaturePad } from '../components/SignaturePad'
import { fileToResizedDataUrl } from '../lib/files'
import type { BrandKit } from '../pdf/types'
import { saveBrandKit } from '../storage/brandKit'

interface BrandTabProps {
  brand: BrandKit
  onChange: (brand: BrandKit) => void
}

export function BrandTab({ brand, onChange }: BrandTabProps) {
  const [status, setStatus] = useState('')

  const update = (patch: Partial<BrandKit>) => {
    const next = { ...brand, ...patch }
    onChange(next)
    saveBrandKit(next)
  }

  return (
    <section className="panel">
      <header className="panel-head">
        <p className="eyebrow">Brand</p>
        <h1>Header, logo, signature</h1>
        <p>Saved on this device and reusable on every PDF and template.</p>
      </header>

      <label className="field">
        Company or personal name
        <input value={brand.name} onChange={(e) => update({ name: e.target.value })} />
      </label>
      <label className="field">
        Header line
        <input value={brand.headerLine} onChange={(e) => update({ headerLine: e.target.value })} />
      </label>
      <label className="field">
        Contact details
        <textarea
          rows={3}
          value={brand.contactDetails}
          onChange={(e) => update({ contactDetails: e.target.value })}
        />
      </label>

      <label className="drop">
        <input
          type="file"
          accept="image/png,image/jpeg"
          onChange={(e) => {
            const file = e.target.files?.[0]
            if (!file) return
            void fileToResizedDataUrl(file, 512, 0.88).then((logoDataUrl) => {
              update({ logoDataUrl })
              setStatus('Logo saved')
            })
            e.target.value = ''
          }}
        />
        Upload logo PNG or JPG
      </label>
      {brand.logoDataUrl ? (
        <div className="brand-preview">
          <img src={brand.logoDataUrl} alt="Logo preview" />
          <button type="button" className="btn ghost" onClick={() => update({ logoDataUrl: undefined })}>
            Remove logo
          </button>
        </div>
      ) : null}

      <h2>Signature pad</h2>
      <p className="muted">Draw with a finger or mouse, then save it to your brand kit.</p>
      <SignaturePad
        onSave={(signatureDataUrl) => {
          update({ signatureDataUrl })
          setStatus('Signature saved')
        }}
      />
      {brand.signatureDataUrl ? (
        <div className="brand-preview">
          <img src={brand.signatureDataUrl} alt="Saved signature" />
          <button type="button" className="btn ghost" onClick={() => update({ signatureDataUrl: undefined })}>
            Remove signature
          </button>
        </div>
      ) : null}
      {status ? <p className="status">{status}</p> : null}
    </section>
  )
}
