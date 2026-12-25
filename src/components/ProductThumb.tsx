import { coverImage } from '../domain/inventory'
import type { Product } from '../domain/types'

export function PhotoPlaceholder() {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="8.5" cy="10" r="1.5"/><polyline points="21 16 15 10 5 19"/></svg>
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
