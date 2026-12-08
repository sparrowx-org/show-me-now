import { useEffect, useState } from 'react'
import { Toaster } from 'sonner'
import { Header } from '@/components/Header'
import { useTheme } from '@/lib/theme'
import { HomePage } from '@/pages/Home'
import { ViewPage } from '@/pages/View'

function usePathname() {
  const [path, setPath] = useState(() => window.location.pathname)
  useEffect(() => {
    const onPopState = () => setPath(window.location.pathname)
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [])
  return path
}

export function App() {
  const path = usePathname()
  const { theme } = useTheme()
  const match = /^\/s\/([^/]+)\/?$/.exec(path)

  return (
    <div className="flex min-h-dvh flex-col">
      <Header />
      <main className="flex-1">
        {match ? (
          <ViewPage key={match[1]} id={decodeURIComponent(match[1])} />
        ) : path === '/' ? (
          <HomePage />
        ) : (
          <div className="flex flex-col items-center gap-3 px-4 py-24 text-center">
            <p className="text-lg font-medium">页面不存在</p>
            <a href="/" className="text-primary text-sm hover:underline">
              返回首页
            </a>
          </div>
        )}
      </main>
      <footer className="text-muted-foreground no-print border-t py-4 text-center text-xs">
        Show Me Now · 内网分享工具 · 内容仅供内部预览
      </footer>
      <Toaster theme={theme} position="top-center" richColors />
    </div>
  )
}
