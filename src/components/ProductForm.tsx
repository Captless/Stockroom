import { useEffect, useRef, useState } from 'react'
import type { Product } from '../domain/types'
import { moveImage, productImages } from '../domain/inventory'
import { parseMoney } from '../domain/money'
import { readProductImage } from '../domain/photo'
import { deleteProduct, saveProduct } from '../data/repository'
import { withFeedback } from '../lib/feedback'
import { syncNow } from '../sync/client'
import { Button, Field, Input, Sheet } from './ui'

export function ProductForm({ open, onClose, notify, editing }: {
  open: boolean
  onClose: () => void
  notify: (m: string) => void
  editing?: Product
}) {
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [images, setImages] = useState<string[]>([])
  const [cost, setCost] = useState('')
  const [sale, setSale] = useState('')
  const [stock, setStock] = useState('1')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [processingPhoto, setProcessingPhoto] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [drag, setDrag] = useState<{ from: number; over: number } | null>(null)
  const [photoNote, setPhotoNote] = useState('')
  const dragRef = useRef<{ from: number; pointerId: number; startX: number; startY: number; active: boolean } | null>(null)
  const thumbRefs = useRef<(HTMLDivElement | null)[]>([])

  useEffect(() => {
    if (!open) return
    setErrors({}); setConfirmDelete(false); setDeleting(false); setPhotoNote(''); setDrag(null); dragRef.current = null
    if (editing) {
      setTitle(editing.title)
      setDescription(editing.description)
      setImages(productImages(editing))
      setCost((editing.costPrice / 100).toFixed(2))
      setSale((editing.salePrice / 100).toFixed(2))
      setStock(String(editing.stock))
    } else {
      setTitle(''); setDescription(''); setImages([]); setCost(''); setSale(''); setStock('1')
    }
  }, [open, editing])

  async function pickPhotos(files: FileList | null) {
    if (!files?.length) return
    setErrors(e => ({ ...e, photo: '' }))
    setProcessingPhoto(true)
    const failed: string[] = []
    try {
      for (const file of Array.from(files)) {
        try {
          const data = await readProductImage(file)
          setImages(prev => [...prev, data])
        } catch (err) {
          failed.push(err instanceof Error ? err.message : 'Could not load image.')
        }
      }
      if (failed.length) setErrors(e => ({ ...e, photo: failed[0] }))
    } finally {
      setProcessingPhoto(false)
    }
  }

  function photoTarget(clientX: number, clientY: number, fallback: number) {
    let best = fallback
    let bestDist = Infinity
    thumbRefs.current.forEach((el, idx) => {
      if (!el) return
      const r = el.getBoundingClientRect()
      const dx = clientX - (r.left + r.width / 2)
      const dy = clientY - (r.top + r.height / 2)
      const dist = dx * dx + dy * dy
      if (dist < bestDist) { bestDist = dist; best = idx }
    })
    return best
  }

  function startDrag(e: React.PointerEvent<HTMLDivElement>, i: number) {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    if ((e.target as HTMLElement).closest('.photo-remove')) return
    dragRef.current = { from: i, pointerId: e.pointerId, startX: e.clientX, startY: e.clientY, active: false }
  }

  function moveDrag(e: React.PointerEvent<HTMLDivElement>) {
    const d = dragRef.current
    if (!d || d.pointerId !== e.pointerId) return
    if (!d.active) {
      if (Math.hypot(e.clientX - d.startX, e.clientY - d.startY) < 4) return
      d.active = true
      try { e.currentTarget.setPointerCapture(e.pointerId) } catch { /* pointer already gone */ }
    }
    const over = photoTarget(e.clientX, e.clientY, d.from)
    setDrag(prev => prev && prev.from === d.from && prev.over === over ? prev : { from: d.from, over })
  }

  function endDrag(e: React.PointerEvent<HTMLDivElement>, cancelled = false) {
    const d = dragRef.current
    if (!d || d.pointerId !== e.pointerId) return
    dragRef.current = null
    if (d.active && !cancelled) {
      const over = photoTarget(e.clientX, e.clientY, d.from)
      if (over !== d.from) {
        setImages(prev => moveImage(prev, d.from, over))
        setPhotoNote(`Photo ${d.from + 1} moved to position ${over + 1}${over === 0 ? ', now the cover' : ''}.`)
        requestAnimationFrame(() => thumbRefs.current[over]?.focus())
      }
    }
    setDrag(null)
  }

  function moveByKey(e: React.KeyboardEvent<HTMLDivElement>, i: number) {
    const to = e.key === 'ArrowLeft' ? i - 1 : e.key === 'ArrowRight' ? i + 1 : -1
    if (to < 0 || to >= images.length) return
    e.preventDefault()
    setImages(prev => moveImage(prev, i, to))
    setPhotoNote(`Photo ${i + 1} moved to position ${to + 1}${to === 0 ? ', now the cover' : ''}.`)
    requestAnimationFrame(() => thumbRefs.current[to]?.focus())
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    const costPrice = parseMoney(cost)
    const salePrice = parseMoney(sale)
    const next: Record<string, string> = {}
    if (!title.trim()) next.title = 'Enter a product title…'
    if (costPrice === null || costPrice <= 0) next.cost = 'Enter the price you bought it for…'
    if (salePrice === null || salePrice <= 0) next.sale = 'Enter the intended selling price…'
    if (!/^\d+$/.test(stock.trim())) next.stock = 'Enter a whole stock count (0 or more)…'
    setErrors(next)
    const first = Object.keys(next)[0]
    if (first) { requestAnimationFrame(() => document.getElementById(`prod-${first}`)?.focus()); return }
    setSaving(true)
    try {
      await withFeedback(() => saveProduct({
        title, description, images,
        costPrice: costPrice!, salePrice: salePrice!, stock: Number(stock.trim()),
      }, editing?.id))
      notify(editing ? 'Product updated…' : 'Product added…')
      onClose()
      void syncNow()
    } catch (err) {
      setErrors({ form: err instanceof Error ? err.message : 'Could not save product.' })
    } finally {
      setSaving(false)
    }
  }

  return <Sheet open={open} onClose={onClose} title={editing ? 'Edit product' : 'Add product'}>
    <form className="form" onSubmit={submit} noValidate>
      <Input id="prod-title" label="Product title" name="title" autoComplete="off" value={title} onChange={e => setTitle(e.target.value)} error={errors.title} placeholder="Title" />
      <Field label="Description" htmlFor="prod-description" error={errors.description}>
        <textarea id="prod-description" className="control" name="description" rows={3} value={description} onChange={e => setDescription(e.target.value)} placeholder="Description" />
      </Field>
      <div className="field">
        <label htmlFor="prod-image">Product photos</label>
        <input id="prod-image" className="control photo-input" type="file" accept="image/*" multiple disabled={processingPhoto} onChange={e => { void pickPhotos(e.target.files); e.target.value = '' }} />
        {errors.photo && <p className="error" role="alert">{errors.photo}</p>}
        {(images.length > 0 || processingPhoto) && <div className="photo-strip" role="list">
          {images.map((src, i) => <div
            key={i}
            ref={el => { thumbRefs.current[i] = el }}
            className={`photo-thumb${drag?.from === i ? ' is-dragging' : ''}${drag && drag.over === i && drag.over !== drag.from ? ' is-target' : ''}`}
            role="listitem"
            tabIndex={0}
            aria-label={`Photo ${i + 1} of ${images.length}${i === 0 ? ', cover' : ''}. Drag to reorder or press arrow keys.`}
            onPointerDown={e => startDrag(e, i)}
            onPointerMove={moveDrag}
            onPointerUp={e => endDrag(e)}
            onPointerCancel={e => endDrag(e, true)}
            onKeyDown={e => moveByKey(e, i)}
          >
            <img src={src} alt={`Photo ${i + 1} of ${images.length}`} width={72} height={72} draggable={false} />
            {i === 0 && <span className="photo-cover-tag">Cover</span>}
            <button type="button" className="photo-remove" onClick={() => setImages(prev => prev.filter((_, idx) => idx !== i))} aria-label={`Remove photo ${i + 1}`}>×</button>
          </div>)}
          {processingPhoto && <span className="caption">Processing photos…</span>}
        </div>}
        {images.length > 0 && <p className="caption" aria-live="polite">{photoNote || 'First photo is the thumbnail. Drag a photo to reorder.'}</p>}
      </div>
      <div className="form-grid">
        <Input id="prod-cost" label="Bought price (₱)" name="cost" inputMode="decimal" autoComplete="off" value={cost} onChange={e => setCost(e.target.value)} error={errors.cost} placeholder="0.00" />
        <Input id="prod-sale" label="Intended sale price (₱)" name="sale" inputMode="decimal" autoComplete="off" value={sale} onChange={e => setSale(e.target.value)} error={errors.sale} placeholder="0.00" />
      </div>
      <Input id="prod-stock" label="Stock count" name="stock" inputMode="numeric" autoComplete="off" value={stock} onChange={e => setStock(e.target.value)} error={errors.stock} />
      {errors.form && <p className="error" role="alert">{errors.form}</p>}
      <div className="form-actions">
        {editing && <Button variant="text" disabled={saving || deleting} onClick={async () => {
          if (!confirmDelete) { setConfirmDelete(true); return }
          setDeleting(true)
          try {
            await withFeedback(() => deleteProduct(editing.id))
            notify('Product deleted…')
            onClose()
            void syncNow()
          } catch (err) {
            setErrors({ form: err instanceof Error ? err.message : 'Could not delete product.' })
          } finally {
            setDeleting(false)
          }
        }}>{deleting ? 'Deleting…' : confirmDelete ? 'Confirm delete' : 'Delete'}</Button>}
        <Button variant="text" onClick={onClose} disabled={saving || deleting}>Cancel</Button>
        <Button type="submit" loading={saving} disabled={processingPhoto || deleting}>Save</Button>
      </div>
    </form>
  </Sheet>
}
