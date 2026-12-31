import { useState, useEffect } from 'react'
import { Archive, ArrowLeft, Play, FileText, Code2, Search, Users, Clock3, CheckCircle2 } from 'lucide-react'
import { toast } from 'sonner'
import { PaperPreview, paperLink } from '@/components/paper-preview'
import { OfficialJudge } from '@/components/official-judge'
import { SiteHeader } from '@/components/site-header'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { api, type User } from '@/lib/api'
import { AuthView } from './groupwork/auth-view'
import { Arena } from './virtual-contest-page'

type EventInfo = {
  slug: string
  name: string
  date: string
  minutes: number
  teams: number
  active?: number
  problems: { qojId?: number; title: string; available: boolean; solved: boolean }[]
}
type Action = { slug: string; index?: number }
const letter = (i: number) => String.fromCharCode(65 + i)

function category(event: EventInfo) {
  if (/邀请赛|\binvitational\b/i.test(event.name)) return '邀请赛'
  if (event.name.includes('区域赛')) return '区域赛'
  if (event.name.includes('东北地区')) return '东北地区赛'
  return '其他赛事'
}

export function ArchivePage() {
  const [route, navigate] = useState(location.hash)
  const [events, setEvents] = useState<EventInfo[]>()
  const [user, setUser] = useState<User | null>()
  const [login, ask] = useState<Action>()
  const [busy, wait] = useState(false)
  const [query, search] = useState('')
  const [selected, setSelected] = useState('全部')
  const [year, filter] = useState('')
  const [failed, fail] = useState(false)
  const [, slug, id, task] = route.match(/^#contest\/(\d{2})(?:\/run\/(\d+)(?:\/([A-Z]))?)?$/) || []
  useEffect(() => {
    const change = () => {
      navigate(location.hash)
      ask(undefined)
      window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', change)
    return () => window.removeEventListener('hashchange', change)
  }, [])
  useEffect(() => {
    const c = new AbortController()
    Promise.all([
      api('/api/me', { signal: c.signal }),
      api<EventInfo[]>('/api/archive', { signal: c.signal }),
    ])
      .then(([me, list]) => {
        if (!c.signal.aborted) {
          setUser(me.user)
          setEvents(list)
        }
      })
      .catch(() => {
        if (!c.signal.aborted) fail(true)
      })
    return () => c.abort()
  }, [route])
  async function start(action: Action, account = user) {
    if (!account) {
      ask(action)
      return
    }
    wait(true)
    try {
      const { slug, index } = action
      const data = await api('/api/archive/' + slug + '/start', {
        method: 'POST',
        body: { practice: index != null },
      })
      location.hash = 'contest/' + slug + '/run/' + data.id + (index == null ? '' : '/' + letter(index))
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      wait(false)
    }
  }
  const current = events?.find((e) => e.slug === slug)
  const categories = Array.from(new Set(events?.map(category)))
  const list = events?.filter(
    (e) =>
      (selected === '全部' || category(e) === selected) &&
      e.date.startsWith(year) &&
      [e.name, category(e), ...e.problems.map((p) => p.title)].some((s) =>
        s.toLowerCase().includes(query.trim().toLowerCase()),
      ),
  )
  function summary(e: EventInfo) {
    const solved = e.problems.filter((p) => p.solved).length
    return (
      <Card key={e.slug} className="gap-0 overflow-hidden py-0">
        <CardContent className="flex flex-wrap items-center justify-between gap-4 p-5">
          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
              <time className="font-mono text-teal-700 dark:text-teal-300">{e.date}</time>
              <span className="flex items-center gap-1">
                <Clock3 className="size-3.5" />
                {e.minutes} 分钟
              </span>
              <span className="flex items-center gap-1">
                <Users className="size-3.5" />
                {e.teams} 队
              </span>
            </div>
            <h2 className="text-lg font-semibold">
              <a href={'#contest/' + e.slug} className="hover:underline">
                {e.name}
              </a>
            </h2>
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              {e.problems.length} 题
              {user && (
                <span className="text-teal-700 dark:text-teal-300">
                  已通过 {solved} 题
                </span>
              )}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="ghost" asChild>
              <a target="_blank" rel="noreferrer" href={paperLink(e.slug)}>
                <FileText />
                试卷
              </a>
            </Button>
            {!current && (
              <Button size="sm" variant="outline" asChild>
                <a href={'#contest/' + e.slug}>
                  <Code2 />
                  题目与提交
                </a>
              </Button>
            )}
            <Button size="sm" disabled={busy} onClick={() => start({ slug: e.slug })}>
              <Play />
              {e.active ? '继续 VP' : '启动 VP'}
            </Button>
          </div>
        </CardContent>
        {current && (
          <div className="divide-y border-t">
            {e.problems.map((p, i) => (
              <div key={i} className="flex flex-wrap items-center gap-3 px-4 py-3 hover:bg-muted/40 sm:px-6">
                <span className="font-mono font-semibold text-muted-foreground">{letter(i)}</span>
                <a
                  href={paperLink(e.slug, letter(i))}
                  target="_blank"
                  rel="noreferrer"
                  className="min-w-0 flex-1 basis-[calc(100%-2rem)] break-words sm:basis-0 text-sm font-medium hover:underline"
                >
                  {p.title} <FileText className="inline size-3.5 text-muted-foreground" />
                </a>
                {p.solved && <CheckCircle2 aria-label="AC" className="size-4 text-emerald-500" />}
                <OfficialJudge qojId={p.qojId} slug={e.slug} index={i} />
                {p.available ? (
                  <Button
                    size="sm"
                    disabled={busy}
                    variant="outline"
                    onClick={() => start({ slug: e.slug, index: i })}
                  >
                    提交代码
                  </Button>
                ) : (
                  <Badge variant="secondary">未提供评测数据</Badge>
                )}
              </div>
            ))}
          </div>
        )}
      </Card>
    )
  }
  const preview = route.match(/^#paper\/(\d{2})\/(statement|[A-Z])$/)
  if (preview) return (
    <main className="mx-auto max-w-5xl space-y-3 p-3">
      <Button variant="outline" asChild><a href={'#contest/' + preview[1]}><ArrowLeft />赛事归档</a></Button>
      <PaperPreview key={route} slug={preview[1]} name={preview[2]} />
    </main>
  )
  return (
    <div className="min-h-screen text-foreground">
      <SiteHeader active="archive" user={user ?? null} />
      <main
        className={
          id
            ? 'mx-auto max-w-[112rem] px-3 pt-20 pb-4 sm:px-5'
            : 'mx-auto max-w-6xl space-y-4 px-4 pt-24 pb-12 sm:px-6'
        }
      >
        {failed ? (
          <Button onClick={() => location.reload()}>重新加载</Button>
        ) : !events ? (
          <div className="h-48 animate-pulse rounded-xl bg-muted" />
        ) : login || (!user && id) ? (
          <>
            <Button
              variant="ghost"
              onClick={() => {
                ask(undefined)
                if (id) location.hash = 'contest/' + slug
              }}
            >
              <ArrowLeft />
              返回
            </Button>
            <AuthView
              onSuccess={(u) => {
                setUser(u)
                ask(undefined)
                if (login) void start(login, u)
              }}
            />
          </>
        ) : id && user ? (
          <Arena
            key={route}
            id={+id}
            user={user}
            initial={task ? task.charCodeAt(0) - 65 : 0}
            back={() => (location.hash = 'contest/' + slug)}
          />
        ) : current ? (
          <>
            <Button variant="ghost" asChild>
              <a href="#">
                <ArrowLeft />
                赛事归档
              </a>
            </Button>
            {summary(current)}
          </>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-4">
              <h1 className="flex items-center gap-3 text-2xl font-bold">
                <Archive className="text-teal-600 dark:text-teal-300" />
                赛事归档<Badge variant="secondary">{list?.length} 场</Badge>
              </h1>
              <div className="flex w-full gap-2 sm:w-auto">
                <select
                  aria-label="年份"
                  value={year}
                  onChange={(e) => filter(e.target.value)}
                  className="rounded-md border bg-card px-2 text-sm"
                >
                  <option value="">全部年份</option>
                  {Array.from(new Set(events.map((e) => e.date.slice(0, 4)))).map((y) => (
                    <option key={y}>{y}</option>
                  ))}
                </select>
                <div className="relative flex-1">
                  <Search className="absolute left-3 top-2.5 size-4 text-muted-foreground" />
                  <Input
                    type="search"
                    className="pl-9"
                    placeholder="搜索赛事或题目"
                    value={query}
                    onChange={(e) => search(e.target.value)}
                  />
                </div>
              </div>
            </div>
            <div role="group" aria-label="赛事分类" className="flex flex-wrap gap-2">
              {['全部', ...categories].map((label) => (
                <Button key={label} size="sm" aria-pressed={selected === label}
                  variant={selected === label ? 'default' : 'outline'} onClick={() => setSelected(label)}>
                  {label}
                </Button>
              ))}
            </div>
            {list?.length ? (
              categories.map((label) => {
                const group = list.filter((event) => category(event) === label)
                if (!group.length) return null
                return (
                  <section key={label} aria-label={label} className="space-y-3">
                    {selected === '全部' && (
                      <div className="flex items-center gap-2 pt-2 font-semibold">
                        {label}<Badge variant="secondary">{group.length} 场</Badge>
                      </div>
                    )}
                    {group.map(summary)}
                  </section>
                )
              })
            ) : (
              <div className="py-12 text-center text-muted-foreground">暂无赛事</div>
            )}
          </>
        )}
      </main>
    </div>
  )
}
