interface HtmlPreviewProps {
  source: string
  title: string
}

/**
 * Renders untrusted HTML inside an opaque origin: no `allow-same-origin`, so
 * the document cannot read our cookies, storage or DOM. The server sends a
 * matching Content-Security-Policy as a second layer.
 */
export function HtmlPreview({ source, title }: HtmlPreviewProps) {
  return (
    <iframe
      title={title}
      srcDoc={source}
      sandbox="allow-scripts allow-forms allow-modals allow-popups allow-downloads"
      className="h-[72vh] w-full rounded-lg border bg-white"
    />
  )
}
