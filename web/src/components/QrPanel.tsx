import { useEffect, useState } from 'react'
import QRCode from 'qrcode'

export function QrPanel({ value }: { value: string }) {
  const [dataUrl, setDataUrl] = useState('')

  useEffect(() => {
    let cancelled = false
    QRCode.toDataURL(value, { width: 220, margin: 1 })
      .then((url) => {
        if (!cancelled) setDataUrl(url)
      })
      .catch(() => {
        if (!cancelled) setDataUrl('')
      })
    return () => {
      cancelled = true
    }
  }, [value])

  if (!dataUrl) return null
  return <img src={dataUrl} alt="二维码" className="size-40 rounded-md border bg-white p-2" />
}
