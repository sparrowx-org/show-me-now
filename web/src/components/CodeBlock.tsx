import { useEffect, useState } from 'react'
import { highlight } from '@/lib/highlight'
import { useTheme } from '@/lib/theme'
import { cn } from '@/lib/utils'

// Beyond this size highlighting costs more than it is worth.
const MAX_HIGHLIGHT_CHARS = 300_000

interface CodeBlockProps {
  code: string
  lang: string
  lineNumbers?: boolean
  className?: string
}

export function CodeBlock({ code, lang, lineNumbers = false, className }: CodeBlockProps) {
  const { theme } = useTheme()
  const [html, setHtml] = useState<string | null>(null)
  const dark = theme === 'dark'
  const tooBig = code.length > MAX_HIGHLIGHT_CHARS

  useEffect(() => {
    if (tooBig) {
      setHtml(null)
      return
    }
    let cancelled = false
    highlight(code, lang, dark)
      .then((result) => {
        if (!cancelled) setHtml(result)
      })
      .catch(() => {
        if (!cancelled) setHtml(null)
      })
    return () => {
      cancelled = true
    }
  }, [code, lang, dark, tooBig])

  return (
    <div
      className={cn(
        'bg-muted/40 relative overflow-hidden rounded-lg border',
        lineNumbers && 'with-lines',
        className,
      )}
    >
      {html ? (
        <div dangerouslySetInnerHTML={{ __html: html }} />
      ) : (
        <pre className="overflow-x-auto p-4 font-mono text-[13px] leading-relaxed">
          <code>{code}</code>
        </pre>
      )}
    </div>
  )
}
