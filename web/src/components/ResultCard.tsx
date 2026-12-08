import { Check, Copy, ExternalLink, QrCode, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { api, type Share } from '@/lib/api'
import { copyText } from '@/lib/clipboard'
import { formatBytes, formatExpiry } from '@/lib/format'
import { QrPanel } from '@/components/QrPanel'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'

interface ResultCardProps {
  share: Share
  onDeleted?: (id: string) => void
}

export function ResultCard({ share, onDeleted }: ResultCardProps) {
  const [copied, setCopied] = useState(false)
  const [showQr, setShowQr] = useState(false)
  const [deleting, setDeleting] = useState(false)

  async function copy(value: string, label: string) {
    const ok = await copyText(value)
    if (ok) {
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
      toast.success(`${label}已复制`)
    } else {
      toast.error('复制失败，请手动复制')
    }
  }

  async function remove() {
    if (!share.delete_token) return
    setDeleting(true)
    try {
      await api.remove(share.id, share.delete_token)
      toast.success('已删除')
      onDeleted?.(share.id)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '删除失败')
    } finally {
      setDeleting(false)
    }
  }

  return (
    <Card className="border-primary/40">
      <CardContent className="flex flex-col gap-4 p-5">
        <div className="flex flex-col gap-1">
          <span className="text-muted-foreground text-xs">短链已生成</span>
          <a
            href={share.url}
            target="_blank"
            rel="noreferrer"
            className="text-primary break-all font-mono text-lg font-medium hover:underline"
          >
            {share.url}
          </a>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button onClick={() => copy(share.url, '短链')} size="sm">
            {copied ? <Check /> : <Copy />}
            复制短链
          </Button>
          <Button variant="outline" size="sm" onClick={() => setShowQr((value) => !value)}>
            <QrCode />
            二维码
          </Button>
          <Button variant="outline" size="sm" asChild>
            <a href={share.url} target="_blank" rel="noreferrer">
              <ExternalLink />
              打开预览
            </a>
          </Button>
          {share.delete_token && (
            <Button variant="ghost" size="sm" onClick={remove} disabled={deleting} className="text-destructive">
              <Trash2 />
              删除
            </Button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="secondary">{share.kind}</Badge>
          <Badge variant="outline">{formatBytes(share.size)}</Badge>
          <Badge variant="outline">{formatExpiry(share.expires_at)}</Badge>
        </div>

        {showQr && (
          <div className="flex justify-center">
            <QrPanel value={share.url} />
          </div>
        )}

        {share.delete_token && (
          <div className="bg-muted/60 flex flex-col gap-1 rounded-md p-3">
            <span className="text-muted-foreground text-xs">
              删除令牌（仅此一次显示，保存后可随时删除该分享）
            </span>
            <div className="flex items-center gap-2">
              <code className="flex-1 truncate font-mono text-xs">{share.delete_token}</code>
              <Button variant="outline" size="sm" onClick={() => copy(share.delete_token!, '删除令牌')}>
                <Copy />
                复制
              </Button>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
