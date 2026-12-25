import { useEffect, useState } from 'react'
import { productImages } from '../domain/inventory'
import type { Product } from '../domain/types'
import { Button, Chevron, Sheet } from './ui'

export function ImagePreview({ product, onClose, onEdit }: {
  product: Product | null
  onClose: () => void
  onEdit?: () => void
}) {
  const images = product ? productImages(product) : []
  const [index, setIndex] = useState(0)
  useEffect(() => { setIndex(0) }, [product?.id, product?.updatedAt])
  const current = Math.min(index, Math.max(0, images.length - 1))

  useEffect(() => {
    if (!product || images.length < 2) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft') setIndex(i => Math.max(0, i - 1))
      if (e.key === 'ArrowRight') setIndex(i => Math.min(images.length - 1, i + 1))
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [product, images.length])

  return <Sheet open={!!product} onClose={onClose} title={product?.title ?? 'Product photo'} meta={images.length > 1 ? `${current + 1} / ${images.length}` : 'Photo'}>
    {images.length > 0 && <div className="preview-frame">
      <img className="preview-img" src={images[current]} alt={`Photo ${current + 1} of ${images.length} of ${product?.title ?? 'product'}`} />
      {images.length > 1 && <>
        <button type="button" className="preview-nav preview-prev" onClick={() => setIndex(i => Math.max(0, i - 1))} disabled={current === 0} aria-label="Previous photo"><Chevron /></button>
        <button type="button" className="preview-nav preview-next" onClick={() => setIndex(i => Math.min(images.length - 1, i + 1))} disabled={current === images.length - 1} aria-label="Next photo"><Chevron /></button>
      </>}
    </div>}
    {onEdit && <div className="form-actions"><Button onClick={onEdit}>Edit product</Button></div>}
  </Sheet>
}
