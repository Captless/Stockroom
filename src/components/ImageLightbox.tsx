import { Sheet } from './ui'

export function ImageLightbox({ src, title, onClose }: {
  src: string | null
  title: string
  onClose: () => void
}) {
  return <Sheet open={!!src} onClose={onClose} title={title} meta="Photo">
    {src && <div className="preview-frame"><img className="preview-img" src={src} alt={title} /></div>}
  </Sheet>
}
