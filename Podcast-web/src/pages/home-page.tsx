import { ArrowRight, ChevronRight } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { SiteHeader } from '@/components/site-header'

export function HomePage() {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <SiteHeader active="home" />
      <main className="mx-auto max-w-[68rem] px-4 pt-16 sm:px-6">
        <section className="flex flex-col items-center gap-5 pt-12 pb-12 text-center sm:pt-20 sm:pb-16">
          <a
            href="acm-groupwork.html"
            className="group inline-flex h-7 items-center gap-2 rounded-full border border-border pr-2.5 pl-1 text-xs text-muted-foreground transition-colors hover:border-muted-foreground hover:text-foreground"
          >
            <span className="rounded-full bg-accent px-2 py-0.5 font-mono font-medium text-foreground">VP</span>
            组队训练与题单工具
            <ChevronRight className="size-3" />
          </a>

          <h1 className="text-4xl font-semibold tracking-[-0.035em] text-foreground sm:text-6xl">
            xcpc训练工具
          </h1>

          <p className="max-w-[42rem] text-balance text-base leading-relaxed text-muted-foreground sm:text-[17px]">
            和队友一起 VP：同步比赛进度、罚时和代码版本，另配一份可以打勾的题单。
          </p>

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
          <div className="border-t border-border pt-4">
            <h2 className="mb-1.5 text-[15px] font-semibold tracking-tight">组队 VP</h2>
            <p className="text-[13px] leading-relaxed text-muted-foreground">
              创建比赛、查看分支和机器占用状态，A~N 共 14 道题的过题与罚时实时统计。
            </p>
          </div>
          <div className="border-t border-border pt-4">
            <h2 className="mb-1.5 text-[15px] font-semibold tracking-tight">代码与版本</h2>
            <p className="text-[13px] leading-relaxed text-muted-foreground">
              每道题保留历史提交版本，支持 C++ 语法高亮、一键复制和全屏查看。
            </p>
          </div>
          <div className="border-t border-border pt-4">
            <h2 className="mb-1.5 text-[15px] font-semibold tracking-tight">题目集</h2>
            <p className="text-[13px] leading-relaxed text-muted-foreground">
              按算法分类整理题单，支持题名搜索、难度上限筛选和完成进度标记。
            </p>
          </div>
          <div className="border-t border-border pt-4">
            <h2 className="mb-1.5 text-[15px] font-semibold tracking-tight">排行榜回放</h2>
            <p className="text-[13px] leading-relaxed text-muted-foreground">
              加载 .srk.json 实时回放比赛过程，支持倍速、进度拖动、封榜模拟与首杀高亮。
            </p>
          </div>
        </section>
      </main>
    </div>
  )
}
