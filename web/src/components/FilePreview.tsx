import { Download, FileText } from 'lucide-react'
import type { Share } from '@/lib/api'
import { formatBytes } from '@/lib/format'
import { Button } from '@/components/ui/button'

export function FilePreview({ share }: { share: Share }) {
  const mime = share.mime.toLowerCase()

  if (mime.startsWith('image/')) {
    return (
      <div className="flex justify-center rounded-lg border bg-[repeating-conic-gradient(var(--color-muted)_0%_25%,transparent_0%_50%)] bg-[length:20px_20px] p-4">
        <img src={share.preview_url} alt={share.title} className="max-h-[70vh] rounded object-contain" />
      </div>
    )
  }
  if (mime.startsWith('video/')) {
    return <video src={share.preview_url} controls className="max-h-[70vh] w-full rounded-lg border bg-black" />
  }
  if (mime.startsWith('audio/')) {
    return <audio src={share.preview_url} controls className="w-full" />
  }
  if (mime === 'application/pdf') {
    return <iframe title={share.title} src={share.preview_url} className="h-[75vh] w-full rounded-lg border" />
  }

  return (
    <div className="flex flex-col items-center gap-4 rounded-lg border border-dashed p-12 text-center">
      <FileText className="text-muted-foreground size-10" />
      <div>
        <p className="font-medium">{share.filename || share.title}</p>
        <p className="text-muted-foreground text-sm">
          {share.mime || 'application/octet-stream'} · {formatBytes(share.size)}
        </p>
      </div>
      <Button asChild>
        <a href={share.download_url} download>
          <Download />
          下载文件
        </a>
      </Button>
    </div>
  )
}
