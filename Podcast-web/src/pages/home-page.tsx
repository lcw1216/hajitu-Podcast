import { ArrowRight } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { SiteHeader } from '@/components/site-header'

export function HomePage() {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <SiteHeader active="home" />
      <main className="mx-auto max-w-[68rem] px-4 pt-16 sm:px-6">
        <section className="flex min-h-[calc(100vh-8rem)] flex-col items-center justify-center gap-8 text-center">
          <h1 className="text-6xl font-bold tracking-[-0.04em] text-foreground sm:text-9xl">
            xcpc训练工具
          </h1>

          <div className="mt-2 flex flex-wrap items-center justify-center gap-3">
            <Button asChild size="lg" className="rounded-full px-6">
              <a href="acm-groupwork.html">
                进入比赛大厅
                <ArrowRight className="size-4" />
              </a>
            </Button>
          </div>
        </section>
      </main>
    </div>
  )
}
