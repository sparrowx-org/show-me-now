import { cn } from '@/lib/utils'

function Progress({ value = 0, className }: { value?: number; className?: string }) {
  return (
    <div className={cn('bg-secondary h-2 w-full overflow-hidden rounded-full', className)}>
      <div
        className="bg-primary h-full transition-[width] duration-200"
        style={{ width: `${Math.min(100, Math.max(0, value * 100))}%` }}
      />
    </div>
  )
}

export { Progress }
