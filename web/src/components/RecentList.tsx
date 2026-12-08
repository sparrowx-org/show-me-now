import { Trash2 } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { api } from '@/lib/api'
import { formatTime } from '@/lib/format'
import type { RecentShare } from '@/lib/recent'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'

export function RecentList({ items, onChanged }: { items: RecentShare[]; onChanged: () => void }) {
  const [busy, setBusy] = useState<string | null>(null)

  if (items.length === 0) return null

  async function remove(item: RecentShare) {
    setBusy(item.id)
    try {
      await api.remove(item.id, item.delete_token)
      toast.success('已删除')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '删除失败')
    } finally {
      setBusy(null)
      onChanged()
    }
  }

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base">我创建的（仅保存在本机浏览器）</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col divide-y">
        {items.map((item) => (
          <div key={item.id} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
            <div className="min-w-0 flex-1">
              <a
                href={item.url}
                target="_blank"
                rel="noreferrer"
                className="hover:text-primary block truncate text-sm font-medium"
              >
                {item.title}
              </a>
              <p className="text-muted-foreground text-xs">
                {formatTime(item.created_at)} · /s/{item.id}
              </p>
            </div>
            <Badge variant="secondary">{item.kind}</Badge>
            <Button
              variant="ghost"
              size="icon"
              className="text-muted-foreground hover:text-destructive size-8"
              disabled={busy === item.id}
              onClick={() => remove(item)}
              aria-label="删除"
            >
              <Trash2 />
            </Button>
          </div>
        ))}
      </CardContent>
    </Card>
  )
}
