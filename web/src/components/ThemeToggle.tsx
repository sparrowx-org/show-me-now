import { Monitor, Moon, Sun } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useTheme } from '@/lib/theme'

export function ThemeToggle() {
  const { theme, preference, toggle } = useTheme()
  const label =
    preference === 'system' ? `跟随系统（当前${theme === 'dark' ? '深色' : '浅色'}）` : preference === 'dark' ? '深色' : '浅色'
  return (
    <Button variant="ghost" size="icon" onClick={toggle} aria-label={`切换主题：${label}`} title={`主题：${label}`}>
      {preference === 'system' ? <Monitor /> : theme === 'dark' ? <Moon /> : <Sun />}
    </Button>
  )
}
