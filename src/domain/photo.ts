export async function readProductImage(file: File, maxSize = 800, forceJpeg = false): Promise<string> {
  if (!file.type.startsWith('image/')) throw new Error('Choose an image file…')
  const url = URL.createObjectURL(file)
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image()
      el.onload = () => resolve(el)
      el.onerror = () => reject(new Error('Could not read image…'))
      el.src = url
    })
    const scale = Math.min(1, maxSize / Math.max(img.width, img.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(img.width * scale))
    canvas.height = Math.max(1, Math.round(img.height * scale))
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Could not process image…')
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
    return !forceJpeg && (file.type === 'image/png' || file.type === 'image/gif')
      ? canvas.toDataURL('image/png')
      : canvas.toDataURL('image/jpeg', 0.82)
  } finally {
    URL.revokeObjectURL(url)
  }
}

// Payment screenshots are stored on order records and in backups; keep them JPEG-small.
export const readProofImage = (file: File): Promise<string> => readProductImage(file, 1200, true)
