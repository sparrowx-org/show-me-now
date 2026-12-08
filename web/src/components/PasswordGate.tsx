import { Lock } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { toast } from 'sonner'
import { api } from '@/lib/api'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

export function PasswordGate({ id, title, onUnlock }: { id: string; title: string; onUnlock: () => void }) {
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!password) return
    setLoading(true)
    try {
      await api.unlock(id, password)
      onUnlock()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '解锁失败')
    } finally {
      setLoading(false)
    }
  }

  return (
    <Card className="mx-auto max-w-sm">
      <CardHeader className="items-center text-center">
        <div className="bg-muted mb-2 flex size-11 items-center justify-center rounded-full">
          <Lock className="size-5" />
        </div>
        <CardTitle>需要访问密码</CardTitle>
        <CardDescription className="truncate">{title}</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={submit} className="flex flex-col gap-3">
          <Label htmlFor="share-password" className="sr-only">
            访问密码
          </Label>
          <Input
            id="share-password"
            type="password"
            autoFocus
            placeholder="输入访问密码"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
          <Button type="submit" disabled={loading || !password}>
            {loading ? '验证中…' : '查看内容'}
          </Button>
        </form>
      </CardContent>
    </Card>
  )
}
