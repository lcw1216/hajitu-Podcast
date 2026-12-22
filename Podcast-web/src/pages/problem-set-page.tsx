import { useEffect, useMemo, useState } from 'react'
import { ChevronDown, ChevronRight, Circle, CheckCircle2, Pencil, Search } from 'lucide-react'
import { SiteHeader } from '@/components/site-header'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader } from '@/components/ui/card'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'

interface Problem {
  key: string
  name: string
  rating: number
  tags: string[]
  link: string
}
interface SubCat {
  id: string
  name: string
  problems: Problem[]
}
interface Category {
  id: string
  name: string
  subs: SubCat[]
}
interface ProblemSetData {
  categories: Category[]
}

const STORAGE_KEY = 'probelm-set:done'

function loadDone(): Record<string, boolean> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    const parsed = raw ? JSON.parse(raw) : {}
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

function ratingBadgeStyle(r: number): string {
  if (r < 1200) return 'bg-zinc-500/10 text-zinc-600 dark:text-zinc-300'
  if (r < 1600) return 'bg-green-500/10 text-green-700 dark:text-green-400'
  if (r < 2000) return 'bg-blue-500/10 text-blue-700 dark:text-blue-400'
  return 'bg-purple-500/10 text-purple-700 dark:text-purple-400'
}

function ratingText(r: number): string {
  if (r < 1200) return '入门'
  if (r < 1600) return '基础'
  if (r < 2000) return '进阶'
  return '挑战'
}

const problemId = (p: Problem) => 'cf-' + p.key

export function ProblemSetPage() {
  const [data, setData] = useState<ProblemSetData | null>(null)
  const [loadError, setLoadError] = useState('')
  const [doneMap, setDoneMap] = useState<Record<string, boolean>>(loadDone)
  const [search, setSearch] = useState('')
  const [maxRating, setMaxRating] = useState('2100')
  const [selected, setSelected] = useState<{ catId: string; subId: string } | null>(null)
  const [openCats, setOpenCats] = useState<Record<string, boolean>>({})
  const [cardOpen, setCardOpen] = useState(true)

  useEffect(() => {
    fetch('./problem-set-data.json')
      .then((r) => {
        if (!r.ok) throw new Error(String(r.status))
        return r.json()
      })
      .then((json: ProblemSetData) => {
        setData(json)
        if (json.categories?.length && json.categories[0].subs?.length) {
          const firstCat = json.categories[0]
          setSelected({ catId: firstCat.id, subId: firstCat.subs[0].id })
          setOpenCats({ [firstCat.id]: true })
        }
      })
      .catch((e) => setLoadError('题目数据加载失败：' + e.message))
  }, [])

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(doneMap))
    } catch {}
  }, [doneMap])

  const currentCat = useMemo(() => {
    if (!data || !selected) return null
    const category = data.categories.find((c) => c.id === selected.catId)
    const sub = category?.subs.find((s) => s.id === selected.subId)
    return category && sub ? { category, sub } : null
  }, [data, selected])

  const filtered = useMemo(() => {
    if (!currentCat) return []
    const keyword = search.trim().toLowerCase()
    const maxR = parseInt(maxRating) || 0
    return currentCat.sub.problems.filter((p) => {
      if (maxR > 0 && p.rating > maxR) return false
      if (keyword) {
        const hay = `${p.key} ${p.name} ${(p.tags || []).join(' ')}`.toLowerCase()
        if (!hay.includes(keyword)) return false
      }
      return true
    })
  }, [currentCat, search, maxRating])

  const toggleDone = (id: string) => {
    setDoneMap((prev) => {
      const next = { ...prev }
      if (next[id]) delete next[id]
      else next[id] = true
      return next
    })
  }

  let totalAll = 0
  let totalDone = 0
  data?.categories.forEach((c) => {
    c.subs.forEach((s) => {
      s.problems.forEach((p) => {
        totalAll++
        if (doneMap[problemId(p)]) totalDone++
      })
    })
  })

  return (
    <div className="min-h-screen bg-background text-foreground">
      <SiteHeader active="problems" />
      <div className="flex flex-col pt-16 md:flex-row">
        <aside className="w-full shrink-0 border-b border-border bg-background p-4 md:sticky md:top-16 md:h-[calc(100vh-4rem)] md:w-64 md:overflow-y-auto md:border-r md:border-b-0 md:p-5">
          <div className="relative mb-3">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="搜索题号 / 题名..."
              className="pl-8"
            />
          </div>

          <div className="mb-4 flex items-center justify-between gap-2 text-xs text-muted-foreground">
            <span>难度上限</span>
            <Select value={maxRating} onValueChange={setMaxRating}>
              <SelectTrigger className="h-8 flex-1 text-xs" size="sm">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {['2100', '2000', '1800', '1600', '1400', '1200'].map((v) => (
                  <SelectItem key={v} value={v}>{v}</SelectItem>
                ))}
                <SelectItem value="0">不限</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="mb-2 px-2 text-sm font-semibold text-foreground">
            哈基图的题单（{totalDone}/{totalAll}）
          </div>

          {!data && !loadError && (
            <div className="space-y-2 px-2">
              {Array.from({ length: 8 }).map((_, i) => <Skeleton key={i} className="h-7 w-full" />)}
            </div>
          )}

          <div className="space-y-1">
            {data?.categories.map((cat) => {
              let all = 0
              let done = 0
              cat.subs.forEach((s) => {
                s.problems.forEach((p) => {
                  all++
                  if (doneMap[problemId(p)]) done++
                })
              })
              const open = !!openCats[cat.id]
              return (
                <div key={cat.id}>
                  <button
                    type="button"
                    onClick={() => setOpenCats((prev) => ({ ...prev, [cat.id]: !prev[cat.id] }))}
                    className="flex w-full items-center justify-between rounded-md px-2 py-1.5 text-left text-sm font-medium text-foreground transition-colors hover:bg-accent"
                  >
                    <span className="truncate">
                      {cat.name}
                      <span className="ml-2 font-mono text-xs font-normal text-muted-foreground">{done}/{all}</span>
                    </span>
                    <ChevronRight className={`size-4 shrink-0 text-muted-foreground transition-transform ${open ? 'rotate-90' : ''}`} />
                  </button>
                  {open && (
                    <ul className="ml-3 mt-1 space-y-0.5 border-l border-border pl-2">
                      {cat.subs.map((sub) => {
                        const subDone = sub.problems.filter((p) => doneMap[problemId(p)]).length
                        const isActive = selected?.catId === cat.id && selected?.subId === sub.id
                        return (
                          <li key={sub.id}>
                            <button
                              type="button"
                              onClick={() => {
                                setSelected({ catId: cat.id, subId: sub.id })
                                window.scrollTo({ top: 0, behavior: 'smooth' })
                              }}
                              className={`flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-left text-[13px] transition-colors ${
                                isActive
                                  ? 'bg-accent font-medium text-accent-foreground'
                                  : 'text-muted-foreground hover:bg-accent/60 hover:text-foreground'
                              }`}
                            >
                              <span className="truncate">{sub.name}</span>
                              <span className="shrink-0 font-mono text-[11px] text-muted-foreground">
                                {subDone}/{sub.problems.length}
                              </span>
                            </button>
                          </li>
                        )
                      })}
                    </ul>
                  )}
                </div>
              )
            })}
          </div>
        </aside>

        <main className="min-w-0 flex-1 max-w-[72rem] p-4 sm:p-8">
          {loadError && <p className="text-sm text-destructive">{loadError}</p>}
          {!data && !loadError && <Skeleton className="h-9 w-64" />}

          {currentCat && (
            <>
              <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
                {currentCat.category.name} · {currentCat.sub.name}
              </h1>
              <p className="mt-1.5 mb-6 text-sm text-muted-foreground">
                共 {filtered.length} 题（难度上限 {parseInt(maxRating) || '不限'}）· 难度按 CF Rating 分级
              </p>

              <Card className="gap-0 py-0 shadow-sm">
                <CardHeader
                  className="flex cursor-pointer flex-row items-center justify-between gap-4 px-5 py-3.5"
                  onClick={() => setCardOpen((v) => !v)}
                >
                  <span className="flex items-center gap-2.5 font-medium">
                    <span className="flex size-6 items-center justify-center rounded-md border border-border bg-accent text-accent-foreground">
                      <Pencil className="size-3" />
                    </span>
                    {currentCat.sub.name}
                  </span>
                  <ChevronDown className={`size-4 text-muted-foreground transition-transform ${cardOpen ? 'rotate-180' : ''}`} />
                </CardHeader>
                {cardOpen && (
                  <CardContent className="px-0 pb-0">
                    {filtered.length === 0 ? (
                      <div className="py-10 text-center text-sm text-muted-foreground">
                        没有匹配的题目，试试调整搜索或难度筛选
                      </div>
                    ) : (
                      <ul>
                        {filtered.map((p) => {
                          const id = problemId(p)
                          const isDone = !!doneMap[id]
                          return (
                            <li
                              key={id}
                              onClick={(e) => {
                                if ((e.target as HTMLElement).closest('a')) return
                                toggleDone(id)
                              }}
                              className="flex cursor-pointer flex-wrap items-center gap-3 border-t border-border px-5 py-3 text-sm transition-colors first:border-t-0 hover:bg-accent/50 sm:flex-nowrap"
                            >
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation()
                                  toggleDone(id)
                                }}
                                aria-label="标记完成"
                                className="shrink-0 text-muted-foreground transition-colors hover:text-foreground"
                              >
                                {isDone ? (
                                  <CheckCircle2 className="size-4 text-green-500" />
                                ) : (
                                  <Circle className="size-4" />
                                )}
                              </button>
                              <a
                                href={p.link}
                                target="_blank"
                                rel="noreferrer"
                                className="min-w-0 flex-1 font-medium text-foreground hover:underline hover:underline-offset-4"
                              >
                                <span className={isDone ? 'text-muted-foreground' : ''}>{p.key} · {p.name}</span>
                              </a>
                              <Badge variant="secondary" className={`shrink-0 font-medium ${ratingBadgeStyle(p.rating)}`}>
                                {ratingText(p.rating)} {p.rating}
                              </Badge>
                              <span className="hidden shrink-0 gap-1 xl:flex">
                                {(p.tags || []).slice(0, 3).map((t) => (
                                  <Badge key={t} variant="outline" className="font-normal text-muted-foreground">{t}</Badge>
                                ))}
                              </span>
                            </li>
                          )
                        })}
                      </ul>
                    )}
                  </CardContent>
                )}
              </Card>

              <p className="py-6 text-center text-xs text-muted-foreground">
                已完成 {filtered.filter((p) => doneMap[problemId(p)]).length}/{filtered.length} 题 · 点击题目名打开原题，点击行其他区域标记完成
              </p>
            </>
          )}
        </main>
      </div>
    </div>
  )
}
