import { SiteHeader } from '@/components/site-header'

export function VirtualContestPage() {
  return (
    <div className="min-h-screen text-foreground">
      <SiteHeader active="virtual" />
      <main className="pt-16" />
    </div>
  )
}
