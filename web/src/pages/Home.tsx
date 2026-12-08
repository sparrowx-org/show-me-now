import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { ClipboardPaste, FileUp, Link2, Lock, Timer } from 'lucide-react'
import { api, type AppConfig, type Share } from '@/lib/api'
import { formatBytes } from '@/lib/format'
import { loadRecent, remember, type RecentShare } from '@/lib/recent'
import { CreateForm } from '@/components/CreateForm'
import { RecentList } from '@/components/RecentList'
import { ResultCard } from '@/components/ResultCard'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'

export function HomePage() {
  const [config, setConfig] = useState<AppConfig | null>(null)
  const [created, setCreated] = useState<Share | null>(null)
  const [recent, setRecent] = useState<RecentShare[]>(() => loadRecent())

  useEffect(() => {
    api.config().then(setConfig).catch(() => setConfig(null))
  }, [])

  const refresh = useCallback(() => setRecent(loadRecent()), [])

  function onCreated(share: Share) {
    setCreated(share)
    setRecent(remember(share))
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  return (
    <div className="mx-auto flex w-full max-w-[1440px] flex-col gap-6 px-6 py-8">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">贴进去，生成短链，发出去</h1>
        <p className="text-muted-foreground text-sm">
          支持代码、文本、Markdown、HTML 渲染和任意文件，打开短链即可预览。
        </p>
      </div>

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_400px]">
        <div className="flex flex-col gap-6">
          {/* On narrow screens the result sits right above the form; the wide
              layout moves it into the sidebar instead. */}
          {created && (
            <div className="xl:hidden">
              <ResultCard
                share={created}
                onDeleted={() => {
                  setCreated(null)
                  refresh()
                }}
              />
            </div>
          )}
          <CreateForm config={config} onCreated={onCreated} />
        </div>

        <aside className="flex flex-col gap-4 xl:sticky xl:top-20">
          {created ? (
            <div className="hidden xl:block">
              <ResultCard
                share={created}
                onDeleted={() => {
                  setCreated(null)
                  refresh()
                }}
              />
            </div>
          ) : (
            <Tips maxBytes={config?.max_upload_bytes} />
          )}
          <RecentList items={recent} onChanged={refresh} />
        </aside>
      </div>
    </div>
  )
}

function Tips({ maxBytes }: { maxBytes?: number }) {
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-base">
          <Link2 className="size-4" />
          使用提示
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3 text-sm">
        <Tip icon={<ClipboardPaste className="size-4" />} title="直接粘贴">
          ⌘/Ctrl + V 粘贴文本，或直接粘贴剪贴板里的截图/文件
        </Tip>
        <Tip icon={<FileUp className="size-4" />} title="拖拽上传">
          文件拖到左侧卡片即可，单个上限 {formatBytes(maxBytes ?? 50 * 1024 * 1024)}
        </Tip>
        <Tip icon={<Timer className="size-4" />} title="默认 1 天过期">
          “永不过期”也在选项里；过期内容会被后台自动清理
        </Tip>
        <Tip icon={<Lock className="size-4" />} title="可加访问密码">
          密码只保护内容，短链本身仍然可以分享
        </Tip>
      </CardContent>
    </Card>
  )
}

function Tip({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
  return (
    <div className="flex gap-3">
      <span className="text-muted-foreground mt-0.5">{icon}</span>
      <div className="min-w-0">
        <p className="font-medium">{title}</p>
        <p className="text-muted-foreground text-xs leading-relaxed">{children}</p>
      </div>
    </div>
  )
}
