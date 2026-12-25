import { coverImage } from '../domain/inventory'
import type { Product } from '../domain/types'

export function PhotoPlaceholder() {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="8.5" cy="10" r="1.5"/><polyline points="21 16 15 10 5 19"/></svg>
}

const SEAL_PATH = 'M48.0 25.0 Q44.2 28.4 46.6 32.9 Q41.9 34.8 42.6 39.8 Q37.5 39.9 36.5 44.9 Q31.7 43.3 29.0 47.7 Q25.0 44.5 21.0 47.7 Q18.3 43.3 13.5 44.9 Q12.5 39.9 7.4 39.8 Q8.1 34.8 3.4 32.9 Q5.8 28.4 2.0 25.0 Q5.8 21.6 3.4 17.1 Q8.1 15.2 7.4 10.2 Q12.5 10.1 13.5 5.1 Q18.3 6.7 21.0 2.3 Q25.0 5.5 29.0 2.3 Q31.7 6.7 36.5 5.1 Q37.5 10.1 42.6 10.2 Q41.9 15.3 46.6 17.1 Q44.2 21.6 48.0 25.0 Z'

export function SoldSeal() {
  return <span className="thumb-seal" role="img" aria-label="Sold">
    <svg viewBox="0 0 50 50" aria-hidden="true"><path d={SEAL_PATH} /></svg>
    <span aria-hidden="true">Sold</span>
  </span>
}

export function ProductThumb({ product, src, className = '' }: {
  product?: Product
  src?: string
  className?: string
}) {
  const thumb = src ?? (product ? coverImage(product) : undefined)
  return <div className={`sell-thumb product-thumb ${className}`} aria-hidden="true">
    {thumb ? <img src={thumb} alt="" width={56} height={56} /> : <PhotoPlaceholder />}
  </div>
}
