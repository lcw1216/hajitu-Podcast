import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'

export function StatusBadge({ status, label, className }: { status: string; label?: string; className?: string }) {
  const s = status.toUpperCase()
  let cls = 'bg-secondary text-secondary-foreground'
  if (s === 'AC') cls = 'bg-green-500/12 text-green-600 dark:text-green-400'
  else if (s === 'WA' || s === 'TLE' || s === 'RE') cls = 'bg-red-500/12 text-red-600 dark:text-red-400'
  else if (s === 'CE' || s === 'PE') cls = 'bg-amber-500/15 text-amber-600 dark:text-amber-400'

  return (
    <Badge variant="secondary" className={cn('shrink-0 font-mono text-[11px] font-medium', cls, className)}>
      {label ?? s}
    </Badge>
  )
}
