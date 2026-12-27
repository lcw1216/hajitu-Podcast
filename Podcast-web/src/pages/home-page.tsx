import { ArrowRight } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { SiteHeader } from '@/components/site-header'

export function HomePage() {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <SiteHeader active="home" />
      <main className="mx-auto max-w-[68rem] px-4 pt-16 sm:px-6">
        <section className="flex flex-col items-center gap-5 pt-12 pb-12 text-center sm:pt-20 sm:pb-16">
          <h1 className="text-4xl font-semibold tracking-[-0.035em] text-foreground sm:text-6xl">
            xcpc训练工具
          </h1>

          <div className="mt-2 flex flex-wrap items-center justify-center gap-3">
            <Button asChild size="lg" className="rounded-full px-6">
              <a href="acm-groupwork.html">
                进入比赛大厅
                <ArrowRight className="size-4" />
              </a>
            </Button>
            <Button asChild variant="secondary" size="lg" className="rounded-full px-6">
              <a href="probelm-set.html">浏览题目集</a>
            </Button>
            <Button asChild variant="secondary" size="lg" className="rounded-full px-6">
              <a href="board.html">排行榜回放</a>
            </Button>
          </div>
        </section>

        <section className="mx-auto mt-2 mb-16 grid max-w-[60rem] grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-4 sm:gap-x-8">
          <a href="acm-groupwork.html" className="block border-t border-border pt-4 transition-colors hover:border-foreground">
            <h2 className="text-[15px] font-semibold tracking-tight">组队 VP</h2>
          </a>
          <a href="acm-groupwork.html" className="block border-t border-border pt-4 transition-colors hover:border-foreground">
            <h2 className="text-[15px] font-semibold tracking-tight">代码与版本</h2>
          </a>
          <a href="probelm-set.html" className="block border-t border-border pt-4 transition-colors hover:border-foreground">
            <h2 className="text-[15px] font-semibold tracking-tight">题目集</h2>
          </a>
          <a href="board.html" className="block border-t border-border pt-4 transition-colors hover:border-foreground">
            <h2 className="text-[15px] font-semibold tracking-tight">排行榜回放</h2>
          </a>
        </section>
      </main>
    </div>
  )
}
