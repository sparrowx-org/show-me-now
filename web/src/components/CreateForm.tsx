import { FileUp, KeyRound, Link2, Loader2, Send, Upload, X } from 'lucide-react'
import { useEffect, useRef, useState, type ChangeEvent, type DragEvent, type FormEvent } from 'react'
import { toast } from 'sonner'
import { api, getUploadToken, setUploadToken, type AppConfig, type Kind, type Share } from '@/lib/api'
import { formatBytes } from '@/lib/format'
import { guessLanguage, LANG_OPTIONS } from '@/lib/langs'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Progress } from '@/components/ui/progress'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Separator } from '@/components/ui/separator'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Textarea } from '@/components/ui/textarea'

const TTL_OPTIONS = [
  { value: '3600', label: '1 小时' },
  { value: '86400', label: '1 天' },
  { value: '604800', label: '7 天' },
  { value: '2592000', label: '30 天' },
  { value: '0', label: '永不过期' },
  { value: 'custom', label: '自定义（分钟）' },
]

const KIND_OPTIONS: { value: string; label: string }[] = [
  { value: 'auto', label: '自动识别' },
  { value: 'text', label: '纯文本' },
  { value: 'code', label: '代码' },
  { value: 'markdown', label: 'Markdown' },
  { value: 'html', label: 'HTML 渲染' },
]

interface CreateFormProps {
  config: AppConfig | null
  onCreated: (share: Share) => void
}

export function CreateForm({ config, onCreated }: CreateFormProps) {
  const [tab, setTab] = useState<'paste' | 'file'>('paste')
  const [content, setContent] = useState('')
  const [kindChoice, setKindChoice] = useState('auto')
  const [lang, setLang] = useState('auto')
  const [title, setTitle] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [ttl, setTtl] = useState('86400')
  const [customMinutes, setCustomMinutes] = useState('60')
  const [password, setPassword] = useState('')
  const [alias, setAlias] = useState('')
  const [advanced, setAdvanced] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [progress, setProgress] = useState(0)
  const [uploadToken, setUploadTokenState] = useState(() => getUploadToken())
  const fileInput = useRef<HTMLInputElement>(null)

  const tokenRequired = config?.upload_token_required ?? false
  const maxBytes = config?.max_upload_bytes ?? 50 * 1024 * 1024

  // Any file dropped anywhere on the card switches to the upload tab.
  useEffect(() => {
    function onPaste(event: ClipboardEvent) {
      const pasted = event.clipboardData?.files?.[0]
      if (pasted) {
        event.preventDefault()
        pickFile(pasted)
      }
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  })

  function pickFile(picked: File) {
    if (picked.size > maxBytes) {
      toast.error(`文件超过上限 ${formatBytes(maxBytes)}`)
      return
    }
    setFile(picked)
    setTab('file')
    if (!title) setTitle(picked.name)
  }

  function onFileChange(event: ChangeEvent<HTMLInputElement>) {
    const picked = event.target.files?.[0]
    if (picked) pickFile(picked)
  }

  function onDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault()
    setDragging(false)
    const picked = event.dataTransfer.files?.[0]
    if (picked) pickFile(picked)
  }

  function resolveKind(): { kind: Kind; lang: string } {
    const picked = lang === 'auto' ? '' : lang
    const guessed = picked || guessLanguage(content)
    if (kindChoice !== 'auto') {
      return { kind: kindChoice as Kind, lang: picked || (kindChoice === 'code' ? guessed : '') }
    }
    if (guessed === 'html') return { kind: 'html', lang: '' }
    if (guessed === 'markdown') return { kind: 'markdown', lang: '' }
    if (guessed) return { kind: 'code', lang: guessed }
    return { kind: 'text', lang: '' }
  }

  function resolveTtl(): number {
    if (ttl !== 'custom') return Number(ttl)
    const minutes = Number(customMinutes)
    return Number.isFinite(minutes) && minutes > 0 ? Math.round(minutes * 60) : 0
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (tokenRequired && !uploadToken) {
      toast.error('请先填写上传令牌')
      return
    }
    if (tab === 'paste' && !content.trim()) {
      toast.error('请先粘贴内容')
      return
    }
    if (tab === 'file' && !file) {
      toast.error('请先选择文件')
      return
    }

    setSubmitting(true)
    setProgress(0)
    try {
      const ttlSeconds = resolveTtl()
      let share: Share
      if (tab === 'file' && file) {
        const form = new FormData()
        form.append('file', file)
        if (title.trim()) form.append('title', title.trim())
        if (password) form.append('password', password)
        if (alias.trim()) form.append('alias', alias.trim())
        form.append('ttl', String(ttlSeconds))
        share = await api.createFile(form, setProgress)
      } else {
        const { kind, lang: resolvedLang } = resolveKind()
        share = await api.createText({
          content,
          kind,
          lang: resolvedLang,
          title: title.trim(),
          password,
          alias: alias.trim(),
          ttl: ttlSeconds,
        })
      }
      toast.success('短链已生成')
      onCreated(share)
      setContent('')
      setTitle('')
      setPassword('')
      setAlias('')
      setFile(null)
      if (fileInput.current) fileInput.current.value = ''
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '创建失败')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Card
      onDragOver={(event) => {
        event.preventDefault()
        setDragging(true)
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={onDrop}
      className={dragging ? 'ring-primary ring-2' : undefined}
    >
      <CardContent className="p-5">
        <form onSubmit={submit} className="flex flex-col gap-4">
          <Tabs value={tab} onValueChange={(value) => setTab(value as 'paste' | 'file')}>
            <TabsList className="w-full">
              <TabsTrigger value="paste" className="flex-1">
                粘贴内容
              </TabsTrigger>
              <TabsTrigger value="file" className="flex-1">
                上传文件
              </TabsTrigger>
            </TabsList>

            <TabsContent value="paste" className="mt-3 flex flex-col gap-3">
              <Textarea
                value={content}
                onChange={(event) => setContent(event.target.value)}
                placeholder="粘贴代码、文本、Markdown 或完整 HTML…"
                className="min-h-[360px] resize-y font-mono text-[13px] leading-relaxed"
                spellCheck={false}
              />
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="kind">内容类型</Label>
                  <Select value={kindChoice} onValueChange={setKindChoice}>
                    <SelectTrigger id="kind">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {KIND_OPTIONS.map((option) => (
                        <SelectItem key={option.value} value={option.value}>
                          {option.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="lang">语法高亮</Label>
                  <Select value={lang} onValueChange={setLang}>
                    <SelectTrigger id="lang">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {LANG_OPTIONS.map((option) => (
                        <SelectItem key={option.value} value={option.value}>
                          {option.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </TabsContent>

            <TabsContent value="file" className="mt-3">
              <input ref={fileInput} type="file" className="hidden" onChange={onFileChange} />
              {file ? (
                <div className="flex items-center justify-between gap-3 rounded-lg border p-4">
                  <div className="min-w-0">
                    <p className="truncate font-medium">{file.name}</p>
                    <p className="text-muted-foreground text-sm">{formatBytes(file.size)}</p>
                  </div>
                  <Button type="button" variant="ghost" size="icon" onClick={() => setFile(null)} aria-label="移除文件">
                    <X />
                  </Button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => fileInput.current?.click()}
                  className="hover:border-primary hover:bg-accent/40 flex w-full flex-col items-center gap-2 rounded-lg border border-dashed p-10 transition-colors"
                >
                  <FileUp className="text-muted-foreground size-8" />
                  <span className="font-medium">点击选择文件，或直接拖拽到这里</span>
                  <span className="text-muted-foreground text-sm">
                    也可以 Ctrl/⌘ + V 粘贴剪贴板中的文件 · 单个最大 {formatBytes(maxBytes)}
                  </span>
                </button>
              )}
            </TabsContent>
          </Tabs>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="title">标题（可选）</Label>
            <Input
              id="title"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="留空则自动取文件名或首行内容"
              maxLength={120}
            />
          </div>

          <Separator />

          <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
            <div className="flex items-center gap-2">
              <KeyRound className="text-muted-foreground size-4" />
              <Label htmlFor="password" className="font-normal">
                访问密码
              </Label>
              <Input
                id="password"
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="可选"
                className="h-8 w-36"
                autoComplete="new-password"
              />
            </div>
            <div className="flex items-center gap-2">
              <Label htmlFor="ttl" className="font-normal">
                有效期
              </Label>
              <Select value={ttl} onValueChange={setTtl}>
                <SelectTrigger id="ttl" className="h-8 w-36">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {TTL_OPTIONS.map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {ttl === 'custom' && (
                <Input
                  type="number"
                  min={1}
                  value={customMinutes}
                  onChange={(event) => setCustomMinutes(event.target.value)}
                  className="h-8 w-24"
                  aria-label="自定义分钟数"
                />
              )}
            </div>
            <Button type="button" variant="ghost" size="sm" onClick={() => setAdvanced((value) => !value)}>
              <Link2 />
              {advanced ? '收起自定义短链' : '自定义短链'}
            </Button>
          </div>

          {advanced && (
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="alias">自定义短链</Label>
              <div className="flex items-center gap-2">
                <span className="text-muted-foreground shrink-0 text-sm">/s/</span>
                <Input
                  id="alias"
                  value={alias}
                  onChange={(event) => setAlias(event.target.value)}
                  placeholder="3-32 位字母、数字、- 或 _"
                  maxLength={32}
                />
              </div>
            </div>
          )}

          {tokenRequired && (
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="upload-token">上传令牌</Label>
              <Input
                id="upload-token"
                type="password"
                value={uploadToken}
                onChange={(event) => {
                  setUploadTokenState(event.target.value)
                  setUploadToken(event.target.value)
                }}
                placeholder="站点开启了上传校验，请填写令牌"
                autoComplete="off"
              />
            </div>
          )}

          {submitting && tab === 'file' && <Progress value={progress} />}

          <Button type="submit" size="lg" disabled={submitting} className="w-full">
            {submitting ? <Loader2 className="animate-spin" /> : tab === 'file' ? <Upload /> : <Send />}
            {submitting ? '生成中…' : '生成短链'}
          </Button>
        </form>
      </CardContent>
    </Card>
  )
}
