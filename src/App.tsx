import { useState } from 'react'
import './App.css'
import type { BrandKit, BrandOptions } from './pdf/types'
import { loadBrandKit, loadBrandOptions, saveBrandOptions } from './storage/brandKit'
import type { LibraryDoc } from './storage/library'
import { BrandTab } from './tabs/BrandTab'
import { CreateTab, type TextDraft } from './tabs/CreateTab'
import { ImportTab, type ImportDraft } from './tabs/ImportTab'
import { LibraryTab } from './tabs/LibraryTab'
import { TemplatesTab, type TemplateDraft } from './tabs/TemplatesTab'

type TabId = 'create' | 'import' | 'templates' | 'brand' | 'library'

const TABS: { id: TabId; label: string; icon: string }[] = [
  { id: 'create', label: 'Create', icon: '✎' },
  { id: 'import', label: 'Import', icon: '⇪' },
  { id: 'templates', label: 'Templates', icon: '▤' },
  { id: 'brand', label: 'Brand', icon: '◆' },
  { id: 'library', label: 'Library', icon: '☰' },
]

export default function App() {
  const [tab, setTab] = useState<TabId>('create')
  const [brand, setBrand] = useState<BrandKit>(() => loadBrandKit())
  const [brandOptions, setBrandOptions] = useState<BrandOptions>(() => loadBrandOptions())
  const [textDraft, setTextDraft] = useState<TextDraft | null>(null)
  const [importDraft, setImportDraft] = useState<ImportDraft | null>(null)
  const [templateDraft, setTemplateDraft] = useState<TemplateDraft | null>(null)

  const onBrandOptions = (next: BrandOptions) => {
    setBrandOptions(next)
    saveBrandOptions(next)
  }

  const openDoc = (doc: LibraryDoc) => {
    if (doc.kind === 'text') {
      setTextDraft(doc.source as TextDraft)
      setTab('create')
      return
    }
    if (doc.kind === 'import') {
      setImportDraft(doc.source as ImportDraft)
      setTab('import')
      return
    }
    setTemplateDraft(doc.source as TemplateDraft)
    setTab('templates')
  }

  return (
    <div className="app-shell">
      <main className="app-main">
        <div className="tab-panel" hidden={tab !== 'create'}>
          <CreateTab
            brand={brand}
            brandOptions={brandOptions}
            onBrandOptions={onBrandOptions}
            initial={textDraft}
          />
        </div>
        <div className="tab-panel" hidden={tab !== 'import'}>
          <ImportTab
            brand={brand}
            brandOptions={brandOptions}
            onBrandOptions={onBrandOptions}
            initial={importDraft}
          />
        </div>
        <div className="tab-panel" hidden={tab !== 'templates'}>
          <TemplatesTab
            brand={brand}
            brandOptions={brandOptions}
            onBrandOptions={onBrandOptions}
            initial={templateDraft}
          />
        </div>
        <div className="tab-panel" hidden={tab !== 'brand'}>
          <BrandTab brand={brand} onChange={setBrand} />
        </div>
        <div className="tab-panel" hidden={tab !== 'library'}>
          <LibraryTab onOpen={openDoc} active={tab === 'library'} />
        </div>
      </main>
      <nav className="tabbar" aria-label="Primary">
        {TABS.map((item) => (
          <button
            key={item.id}
            type="button"
            className={tab === item.id ? 'active' : ''}
            onClick={() => setTab(item.id)}
          >
            <span aria-hidden="true">{item.icon}</span>
            {item.label}
          </button>
        ))}
      </nav>
    </div>
  )
}
