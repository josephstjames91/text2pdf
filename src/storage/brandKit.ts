import { EMPTY_BRAND, type BrandKit, type BrandOptions } from '../pdf/types'

const BRAND_KEY = 'text2pdf.brandKit'
const OPTIONS_KEY = 'text2pdf.brandOptions'

export const DEFAULT_OPTIONS: BrandOptions = {
  includeHeader: true,
  includeLogo: true,
  includeSignature: true,
}

export function loadBrandKit(): BrandKit {
  try {
    const raw = localStorage.getItem(BRAND_KEY)
    if (!raw) return { ...EMPTY_BRAND }
    return { ...EMPTY_BRAND, ...JSON.parse(raw) }
  } catch {
    return { ...EMPTY_BRAND }
  }
}

export function saveBrandKit(brand: BrandKit): void {
  localStorage.setItem(BRAND_KEY, JSON.stringify(brand))
}

export function loadBrandOptions(): BrandOptions {
  try {
    const raw = localStorage.getItem(OPTIONS_KEY)
    if (!raw) return { ...DEFAULT_OPTIONS }
    return { ...DEFAULT_OPTIONS, ...JSON.parse(raw) }
  } catch {
    return { ...DEFAULT_OPTIONS }
  }
}

export function saveBrandOptions(options: BrandOptions): void {
  localStorage.setItem(OPTIONS_KEY, JSON.stringify(options))
}
