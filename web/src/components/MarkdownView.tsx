import DOMPurify from 'dompurify'
import { marked } from 'marked'
import { useMemo } from 'react'

marked.setOptions({ gfm: true, breaks: true })

DOMPurify.addHook('afterSanitizeAttributes', (node) => {
  const el = node as Element
  if (el.tagName === 'A') {
    el.setAttribute('target', '_blank')
    el.setAttribute('rel', 'noopener noreferrer')
  }
})

export function MarkdownView({ source }: { source: string }) {
  const html = useMemo(() => {
    const raw = marked.parse(source, { async: false }) as string
    return DOMPurify.sanitize(raw)
  }, [source])

  return (
    <div
      className="prose dark:prose-invert max-w-none p-6 text-sm leading-relaxed [&_pre]:text-[13px]"
      dangerouslySetInnerHTML={{ __html: html }}
    />
  )
}
