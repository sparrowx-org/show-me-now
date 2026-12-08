import { Link2 } from 'lucide-react'
import { Link } from '@/components/Link'
import { ThemeToggle } from '@/components/ThemeToggle'

export function Header() {
  return (
    <header className="no-print sticky top-0 z-30 border-b bg-background/80 backdrop-blur">
      <div className="mx-auto flex h-14 w-full max-w-[1440px] items-center justify-between px-6">
        <Link href="/" className="flex items-center gap-2 font-semibold">
          <span className="bg-primary text-primary-foreground flex size-7 items-center justify-center rounded-md">
            <Link2 className="size-4" />
          </span>
          <span>Show Me Now</span>
          <span className="text-muted-foreground hidden text-sm font-normal sm:inline">贴进去，发出去</span>
        </Link>
        <ThemeToggle />
      </div>
    </header>
  )
}
