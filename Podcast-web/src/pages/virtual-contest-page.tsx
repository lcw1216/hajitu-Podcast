import { ArenaEditor } from '@/components/arena-editor'
import { usePoll } from '@/lib/use-poll'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft, Copy, Maximize2, Minimize2, GripVertical,
  Clock3,
  Code2,
  Pencil,
  Play,
  Plus,
  Trophy,
  Upload,
  Trash2,
  Users,
  LogOut,
} from 'lucide-react'
import { toast } from 'sonner'
import { PaperPreview, paperLink } from '@/components/paper-preview'
import { OfficialJudge } from '@/components/official-judge'
import { SiteHeader } from '@/components/site-header'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { api, formatClock, type User } from '@/lib/api'
import { SrkModel, toMs, type SrkData } from '@/lib/srk'
import { AuthView } from './groupwork/auth-view'

type Test = { input: string; output: string }
type Problem = { qojId?: number; available?: boolean; pdf?: string; title: string; statement: string; limit: number; tests: Test[] }
type Config = { name: string; minutes: number; problems: Problem[]; srk?: SrkData }
type Contest = { id: number; name: string; minutes: number; count: number; teams: number }
type Session = { id: number; contest: number; start: number; name: string; minutes: number }
type Run = Session & Config & { practice?: number; slug?: string }
type Job = {
  id: number
  problem: number
  lang: string
  elapsed: number
  status: string
  ms: number | null
  failed?: number
  detail?: string
}
const languages: Record<string, string> = { cpp: 'C++17', python: 'Python 3.11', java: 'Java 11 · Main' }
const letter = (i: number) => String.fromCharCode(65 + i)
const blank = (): Problem => ({ title: '', statement: '', limit: 2000, tests: [{ input: '', output: '' }] })
const area =
  'w-full rounded-md border bg-transparent p-3 font-mono text-sm focus:outline-none focus:ring-2 focus:ring-ring'
const report = (e: Error) => toast.error(e.message)
const home = () => {
  location.hash = ''
}
const pending = (j: Job) => ['Queued', 'Running'].includes(j.status)
const clock = (ms: number) => formatClock(Math.ceil(ms / 1000))
const tone = (v: string) =>
  v === 'AC'
    ? 'text-emerald-600 dark:text-emerald-400'
    : v === 'Running' || v === 'Queued'
      ? 'text-amber-500'
      : 'text-rose-500'

export function VirtualContestPage() {
  const [user, setUser] = useState<User | null>()
  const [route, setRoute] = useState(location.hash)
  useEffect(() => {
    api('/api/me')
      .then((d) => setUser(d.user))
      .catch(error => { setUser(null); report(error) })
    const change = () => {
      setRoute(location.hash)
      window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', change)
    return () => window.removeEventListener('hashchange', change)
  }, [])
  const [, page, id] = route.match(/^#(edit|run)\/(\d+)$/) || []
  return (
    <div className="min-h-screen text-foreground">
      <SiteHeader active="virtual" user={user ?? null} />
      <main className={page === 'run' ? 'mx-auto max-w-[112rem] px-3 pt-20 pb-4 sm:px-5' : 'mx-auto max-w-6xl px-4 pt-24 pb-12 sm:px-6'} key={route}>
        {user === undefined ? null : !user ? (
          <AuthView onSuccess={setUser} />
        ) : page === 'edit' && user.is_admin ? (
          <Editor id={+id} />
        ) : page === 'run' ? (
          <Arena id={+id} user={user} />
        ) : (
          <Lobby
            user={user}
            logout={() =>
              api('/api/logout', { method: 'POST' })
                .then(() => setUser(null))
                .catch(report)
            }
          />
        )}
      </main>
    </div>
  )
}

function Lobby({ user, logout }: { user: User; logout: () => void }) {
  const [data, set] = useState<{ contests: Contest[]; runs: Session[]; now: number }>()
  const [history, show] = useState(false)
  useEffect(() => {
    api('/api/vp').then(set).catch(report)
  }, [])
  const start = async (c: Contest) => {
    if (!confirm('开始「' + c.name + '」？计时 ' + c.minutes + ' 分钟，离开页面后继续。')) return
    try {
      const r = await api('/api/vp/' + c.id + '/start', { method: 'POST' })
      location.hash = 'run/' + r.id
    } catch (e) {
      report(e as Error)
    }
  }
  return (
    <Card className="mx-auto max-w-4xl shadow-sm">
      <CardContent className="space-y-5">
        <div className="flex flex-wrap items-center gap-3">
          <Trophy className="size-5" />
          <h1 className="font-semibold">虚拟竞赛</h1>
          <Badge variant="secondary">{user.username}</Badge>
          <div className="ml-auto flex gap-2">
            {user.is_admin && (
              <Button onClick={() => (location.hash = 'edit/0')}>
                <Plus />
                创建比赛
              </Button>
            )}
            <Button variant="outline" onClick={logout}>
              <LogOut />
              退出登录
            </Button>
          </div>
        </div>
        <div className="flex gap-2 border-b pb-3">
          {['比赛大厅', '我的 VP'].map((v, i) => (
            <Button key={v} variant={history === !!i ? 'secondary' : 'ghost'} onClick={() => show(!!i)}>
              {v}
            </Button>
          ))}
        </div>
        {data && (
          <div className="divide-y">
            {history
              ? data.runs.map((r) => (
                  <div key={r.id} className="flex flex-wrap items-center gap-3 py-4">
                    <strong>{r.name}</strong>
                    <span className="text-sm text-muted-foreground">
                      {new Date(r.start).toLocaleString()}
                    </span>
                    <Button
                      className="ml-auto"
                      variant="outline"
                      onClick={() => (location.hash = 'run/' + r.id)}
                    >
                      {r.start + r.minutes * 60000 > data.now ? '继续比赛' : '查看结果'}
                    </Button>
                  </div>
                ))
              : data.contests.map((c) => {
                  const active = data.runs.find(
                    (r) => r.contest === c.id && r.start + r.minutes * 60000 > data.now,
                  )
                  return (
                    <div key={c.id} className="flex flex-wrap items-center gap-3 py-4">
                      <div className="space-y-2">
                        <h2 className="font-semibold">{c.name}</h2>
                        <div className="flex items-center gap-2 text-sm text-muted-foreground">
                          <Clock3 className="size-4" />
                          {c.minutes} 分钟 · {c.count} 题 <Users className="ml-2 size-4" />
                          {c.teams} 支队伍
                        </div>
                      </div>
                      <div className="ml-auto flex gap-2">
                        {user.is_admin && (
                          <Button variant="outline" onClick={() => (location.hash = 'edit/' + c.id)}>
                            <Pencil />
                            编辑
                          </Button>
                        )}
                        <Button onClick={() => (active ? (location.hash = 'run/' + active.id) : start(c))}>
                          <Play />
                          {active ? '继续比赛' : '开始 VP'}
                        </Button>
                      </div>
                    </div>
                  )
                })}
            {!(history ? data.runs : data.contests).length && (
              <div className="py-14 text-center text-sm text-muted-foreground">
                {history ? '暂无参赛记录' : '暂无比赛'}
              </div>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  )
}

function Import({ label, read }: { label: string; read: (value: any) => void }) {
  return (
    <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-sm hover:bg-muted">
      <Upload className="size-4" />
      {label}
      <input
        hidden
        type="file"
        accept=".json,.srk"
        onChange={async (e) => {
          const f = e.target.files?.[0]
          e.target.value = ''
          if (!f) return
          try {
            read(JSON.parse((await f.text()).replace(/^\uFEFF/, '')))
          } catch {
            toast.error('文件格式错误')
          }
        }}
      />
    </label>
  )
}

function Editor({ id }: { id: number }) {
  const [c, set] = useState<Config>({ name: '', minutes: 300, problems: [blank()] })
  const [ready, enable] = useState(!id)
  const [i, select] = useState(0)
  useEffect(() => {
    if (id)
      api('/api/vp/' + id + '/edit')
        .then((d) => {
          set(d)
          enable(true)
        })
        .catch(report)
  }, [id])
  const p = c.problems[i]
  const patch = (v: Partial<Problem>) =>
    set({ ...c, problems: c.problems.map((q, j) => (j === i ? { ...q, ...v } : q)) })
  const save = async () => {
    enable(false)
    try {
      await api('/api/vp' + (id ? '/' + id : ''), { method: id ? 'PUT' : 'POST', body: c })
      toast.success('比赛已保存')
      home()
    } catch (e) {
      report(e as Error)
      enable(true)
    }
  }
  function importBoard(srk: SrkData) {
    if (!srk.rows?.length || !srk.problems?.length || srk.problems.length > 26) throw Error()
    const model = new SrkModel(srk)
    const problems = srk.problems.map((q, j) => {
      const old = c.problems[j] || blank()
      return { ...old, title: old.title || (typeof q.title === 'string' ? q.title : '') }
    })
    if (c.problems.length > problems.length && !confirm('按榜单题数移除末尾多余题目？')) return
    select(0)
    set({
      ...c,
      srk,
      problems,
      name: c.name || String(model.getTitle()),
      minutes: Math.ceil(toMs(srk.contest.duration) / 60000) || c.minutes,
    })
  }
  return (
    <Card className="mx-auto max-w-4xl">
      <CardContent className="space-y-5 text-sm">
        <div className="flex items-center gap-3">
          <Button variant="ghost" onClick={home}>
            <ArrowLeft />
            大厅
          </Button>
          <h1 className="font-semibold">{id ? '编辑' : '创建'}比赛</h1>
          <Button className="ml-auto" disabled={!ready} onClick={save}>
            保存比赛
          </Button>
        </div>
        <div className="grid sm:grid-cols-[1fr_8rem] gap-4">
          <label>
            比赛名称
            <Input className="mt-2" value={c.name} onChange={(e) => set({ ...c, name: e.target.value })} />
          </label>
          <label>
            时长（分钟）
            <Input
              className="mt-2"
              type="number"
              value={c.minutes}
              onChange={(e) => set({ ...c, minutes: +e.target.value })}
            />
          </label>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Import label="导入 SRK 榜单" read={importBoard} />
          {c.srk && (
            <>
              <Badge variant="secondary">{c.srk.rows.length} 支队伍</Badge>
              <Button variant="ghost" onClick={() => set({ ...c, srk: undefined })}>
                移除榜单
              </Button>
            </>
          )}
        </div>
        <div className="flex flex-wrap gap-2 border-t pt-4">
          {c.problems.map((_, j) => (
            <Button key={j} variant={j === i ? 'default' : 'outline'} onClick={e => { select(j); e.currentTarget.scrollIntoView({ inline: 'nearest', block: 'nearest' }) }}>
              {letter(j)}
            </Button>
          ))}
          <Button
            variant="outline"
            disabled={c.problems.length >= 26}
            onClick={() => {
              select(c.problems.length)
              set({ ...c, problems: [...c.problems, blank()] })
            }}
          >
            <Plus />
            加题
          </Button>
          <Button
            variant="ghost"
            disabled={c.problems.length === 1}
            onClick={() => {
              if (confirm('移除当前题目及测试数据？')) {
                select(0)
                set({ ...c, problems: c.problems.filter((_, j) => i !== j) })
              }
            }}
          >
            <Trash2 />
            移除题目
          </Button>
        </div>
        <div className="grid sm:grid-cols-[1fr_8rem] gap-4">
          <label>
            题目 {letter(i)}
            <Input className="mt-2" value={p.title} onChange={(e) => patch({ title: e.target.value })} />
          </label>
          <label>
            时限（ms）
            <Input
              type="number"
              className="mt-2"
              value={p.limit}
              onChange={(e) => patch({ limit: +e.target.value })}
            />
          </label>
        </div>
        <textarea
          className={area}
          rows={8}
          placeholder="题面、输入输出格式与样例"
          value={p.statement}
          onChange={(e) => patch({ statement: e.target.value })}
        />
        <div className="flex flex-wrap items-center gap-2">
          <strong>隐藏测试 · {p.tests.length}</strong>
          <Import
            label="导入测试 JSON"
            read={(tests) => {
              if (
                !Array.isArray(tests) ||
                !tests.length ||
                tests.length > 30 ||
                tests.some((t) => typeof t.input !== 'string' || typeof t.output !== 'string')
              )
                throw Error()
              patch({ tests })
            }}
          />
          <a
            className="underline"
            download="tests.json"
            href={
              'data:application/json;charset=utf-8,' +
              encodeURIComponent(JSON.stringify([{ input: '1 2\n', output: '3\n' }], null, 2))
            }
          >
            下载模板
          </a>
          <Button
            variant="outline"
            className="ml-auto"
            disabled={p.tests.length >= 30}
            onClick={() => patch({ tests: [...p.tests, { input: '', output: '' }] })}
          >
            <Plus />
            测试点
          </Button>
        </div>
        {p.tests.map((test, k) => (
          <div key={k} className="flex items-center gap-2">
            <span>#{k + 1}</span>
            {(['input', 'output'] as const).map((field) => (
              <textarea
                key={field}
                className={area}
                rows={3}
                placeholder={field === 'input' ? '输入' : '预期输出'}
                value={test[field]}
                onChange={(e) =>
                  patch({ tests: p.tests.map((t, n) => (n === k ? { ...t, [field]: e.target.value } : t)) })
                }
              />
            ))}
            <Button
              variant="ghost"
              aria-label="删除测试点"
              disabled={p.tests.length === 1}
              onClick={() => patch({ tests: p.tests.filter((_, n) => n !== k) })}
            >
              <Trash2 />
            </Button>
          </div>
        ))}
      </CardContent>
    </Card>
  )
}

function RunClock({ end, offset, duration }: { end: number; offset: number; duration: number }) {
  const [now, tick] = useState(Date.now)
  useEffect(() => {
    const timer = setInterval(() => {
      tick(Date.now())
      if (Date.now() + offset >= end) clearInterval(timer)
    }, 1000)
    return () => clearInterval(timer)
  }, [end, offset])
  const left = Math.min(duration, Math.max(0, end - now - offset))
  return (
    <>
      <div className="flex items-center gap-2 font-mono text-sm">
        <Clock3 className="size-4" />
        {left ? clock(left) : '已结束'}
      </div>
      <div className="h-1 w-full overflow-hidden rounded bg-muted">
        <div className="h-full bg-primary" style={{ width: (100 - 100 * left / duration) + '%' }} />
      </div>
    </>
  )
}

export function Arena({ id, user, initial = 0, back = home }: { id: number; user: User; initial?: number; back?: () => void }) {
  const [r, setRun] = useState<Run>()
  const [jobs, setJobs] = useState<Job[]>([])
  const [offset, sync] = useState(0)
  const [revision, refresh] = useState(0)
  const [, tick] = useState(0)
  const loaded = useRef(false)
  const [loadFailed, setLoadFailed] = useState(false)
  const [mobileCode, showCode] = useState(false)
  const [full, expand] = useState(false)
  const [split, resize] = useState(46)
  useEffect(() => {
    if (!full) return
    const escape = (e: KeyboardEvent) => { if (e.key === 'Escape') expand(false) }
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    document.addEventListener('keydown', escape)
    return () => {
      document.body.style.overflow = previous
      document.removeEventListener('keydown', escape)
    }
  }, [full])
  const [tab, go] = useState(0)
  const [i, select] = useState(initial)
  const [lang, choose] = useState('cpp')
  const storageKey = 'vp-draft:' + user.id + ':' + id
  const [draft, write] = useState<Record<string, string>>(() => {
    try { return JSON.parse(sessionStorage.getItem(storageKey) || '{}') || {} }
    catch { return {} }
  })
  const latestDraft = useRef(draft)
  const saveDraft = useCallback(() => {
    if (!Object.keys(latestDraft.current).length) return
    try { sessionStorage.setItem(storageKey, JSON.stringify(latestDraft.current)) }
    catch { /* Continue editing in memory when storage is disabled. */ }
  }, [storageKey])
  useEffect(() => {
    latestDraft.current = draft
    const timer = setTimeout(saveDraft, 350)
    return () => clearTimeout(timer)
  }, [draft, saveDraft])
  useEffect(() => {
    window.addEventListener('pagehide', saveDraft)
    return () => {
      window.removeEventListener('pagehide', saveDraft)
      saveDraft()
    }
  }, [saveDraft])
  const [busy, wait] = useState(false)
  const [page, setPage] = useState(0)
  const [view, inspect] = useState<{ id: number; code: string }>()
  const url = '/api/vp/runs/' + id
  const key = i + lang
  const code = draft[key] || ''
  const running = jobs.some(pending)
  const now = Date.now() + offset
  const finished = !!r && !r.practice && now >= r.start + r.minutes * 60000
  const load = useCallback(async (signal: AbortSignal) => {
    const d = await api<{ run?: Run; jobs: Job[]; now: number }>(url + (loaded.current ? '?poll=1' : ''), { signal })
      .catch(error => {
        if (!signal.aborted && !loaded.current) setLoadFailed(true)
        throw error
      })
    if (signal.aborted) return
    if (d.run) {
      loaded.current = true
      if (initial >= d.run.problems.length) select(0)
      setRun(d.run)
    }
    sync(d.now - Date.now())
    setJobs(old => JSON.stringify(old) === JSON.stringify(d.jobs) ? old : d.jobs)
  }, [url, revision, initial])
  usePoll(load, running ? 1200 : finished ? 60000 : 12000)
  const model = useMemo(() => {
    if (!r) return
    const statuses = r.problems.map((_, index) => ({
      result: null,
      solutions: jobs
        .filter((j) => j.problem === index && !pending(j) && j.status !== 'SE')
        .map((j) => ({ result: j.status, time: [r.practice ? 0 : j.elapsed, 'ms'] as [number, string] }))
        .reverse(),
    }))
    return new SrkModel({
      contest: { duration: [r.minutes, 'min'] },
      sorter: r.srk?.sorter,
      problems: r.problems.map((_, j) => ({ alias: letter(j) })),
      rows: [...(r.srk?.rows || []), { user: { name: user.username }, statuses }],
    })
  }, [jobs, r, user.username])
  const elapsed = r ? Math.max(0, Math.min(now - r.start, r.minutes * 60000)) : 0
  const eventTime = model?.standingsTime(elapsed) ?? 0
  const nextEvent = model?.nextSubmission(elapsed)
  useEffect(() => {
    if (!r || r.practice || !model || finished) return
    const duration = r.minutes * 60000
    const next = Math.min(duration, nextEvent ?? duration)
    const timer = setTimeout(() => tick(n => n + 1), Math.max(1, r.start + next - Date.now() - offset))
    return () => clearTimeout(timer)
  }, [r, model, finished, nextEvent, offset])
  const rows = useMemo(
    () => model?.computeAt(eventTime, { freezeEnabled: false, officialOnly: false }).rows || [],
    [model, eventTime],
  )
  const mine = rows.find((x) => x.rowIdx === rows.length - 1)
  async function submit() {
    wait(true)
    try {
      await api(url, { method: 'POST', body: { problem: i, lang, code } })
      refresh(n => n + 1)
      expand(false)
      go(1)
    } catch (e) {
      report(e as Error)
    } finally {
      wait(false)
    }
  }
  if (!r || !mine || !model)
    return (
      <div className="space-y-4">
        <Button onClick={back}><ArrowLeft />返回</Button>
        {loadFailed
          ? <Button variant="outline" onClick={() => refresh(n => n + 1)}>重试</Button>
          : <div role="status" aria-label="加载中" className="h-64 animate-pulse rounded-xl bg-muted" />}
      </div>
    )
  async function copyCode() {
    try {
      if (navigator.clipboard) await navigator.clipboard.writeText(code)
      else {
        const field = document.createElement('textarea')
        field.value = code
        field.style.position = 'fixed'
        field.style.opacity = '0'
        document.body.appendChild(field)
        try {
          field.select()
          if (!document.execCommand('copy')) throw Error()
        } finally { field.remove() }
      }
      toast.success('已复制')
    } catch { toast.error('复制失败') }
  }
  const left = r.practice ? Infinity : r.minutes * 60000 - elapsed
  const p = r.problems[i]
  return (
    <div className="space-y-4">
      <Card className="gap-2 py-3">
        <CardContent className="space-y-2 px-4">
          <div className="flex flex-wrap items-center gap-3">
            <Button variant="outline" aria-label={back === home ? "返回大厅" : "返回归档"} onClick={back}>
              <ArrowLeft />
            </Button>
            <h1 className="font-semibold">{r.name}</h1>
            <Badge variant="secondary">{user.username}</Badge>
            {r.practice ? <Badge className="ml-auto">自由练习</Badge> : <><div className="ml-auto flex items-center gap-3 font-mono text-sm">
              <Trophy className="size-4" />#{mine.rank}/{rows.length}
            </div>
            <RunClock end={r.start + r.minutes * 60000} duration={r.minutes * 60000} offset={offset} /></>}
          </div>
          <div className="flex flex-wrap items-center gap-1">
            {['题目', '我的提交', '排行榜'].slice(0, r.practice ? 2 : 3).map((v, j) => (
              <Button key={v} variant={j === tab ? 'secondary' : 'ghost'} onClick={() => go(j)}>
                {v}
                {j === 1 && jobs.length ? ' · ' + jobs.length : ''}
              </Button>
            ))}
            <span className="ml-auto text-sm text-muted-foreground">
              通过 {mine.solved}/{r.problems.length}{!r.practice && ' · 罚时 ' + mine.penaltyMin}
            </span>
          </div>
        </CardContent>
      </Card>
      {tab === 0 ? (
        <div className="space-y-3">
          <div className="flex items-center gap-1.5 overflow-x-auto rounded-xl border bg-card p-2">
            {r.problems.map((_, j) => (
              <Button
                key={j}
                variant={j === i ? 'default' : 'outline'}
                size="sm"
                aria-pressed={i === j}
                title={_.title + (_.available === false ? ' · 未提供评测数据' : '')}
                className={`min-w-9 font-mono ${_.available === false ? "opacity-50" : ""} ${i === j ? 'ring-2 ring-teal-500 ring-offset-1 ring-offset-card' : ''} ${mine.cells[j].solved ? 'bg-emerald-700 text-white hover:bg-emerald-800' : mine.cells[j].tries ? 'bg-rose-700 text-white hover:bg-rose-800' : ''}`}
                onClick={() => select(j)}
              >
                {letter(j)}
              </Button>
            ))}
          </div>
          <div className="flex gap-2 lg:hidden">
            <Button variant={mobileCode ? 'outline' : 'default'} onClick={() => showCode(false)}>题面</Button>
            <Button variant={mobileCode ? 'default' : 'outline'} onClick={() => showCode(true)}>编辑器</Button>
          </div>
          <div className="flex min-h-80 lg:h-[calc(100dvh-19rem)]">
            <Card key={i} className={`min-w-0 flex-1 overflow-y-auto lg:flex-none lg:basis-[var(--split)] ${mobileCode ? 'hidden lg:flex' : ''}`}
              style={{ '--split': split + '%' } as React.CSSProperties}>
              <CardContent className="space-y-5 px-4 sm:px-6">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-lg font-semibold">
                    {letter(i)}. {p.title}
                  </h2>
                  <Badge variant="outline">{p.available === false ? '未提供评测数据' : p.limit + ' ms'}</Badge>
                  {r.slug && <OfficialJudge qojId={p.qojId} slug={r.slug} index={i} />}
                  {r.slug && <a className="text-sm underline" href={paperLink(r.slug, letter(i))} target="_blank" rel="noreferrer">新窗口查看</a>}
                </div>
                {r.slug ? <PaperPreview key={i} slug={r.slug} name={letter(i)} /> : <article className="whitespace-pre-wrap break-words text-sm leading-7">{p.statement}</article>}
              </CardContent>
            </Card>
            <div role="separator" aria-label="调整题面宽度" aria-orientation="vertical" tabIndex={0}
              aria-valuemin={28} aria-valuemax={65} aria-valuenow={split}
              className="hidden w-5 touch-none cursor-col-resize items-center justify-center text-muted-foreground hover:text-teal-500 lg:flex"
              onPointerDown={e => e.currentTarget.setPointerCapture(e.pointerId)}
              onPointerMove={e => {
                if (!e.currentTarget.hasPointerCapture(e.pointerId)) return
                const rect = e.currentTarget.parentElement!.getBoundingClientRect()
                resize(Math.max(28, Math.min(65, Math.round(100 * (e.clientX - rect.left) / rect.width))))
              }}
              onKeyDown={e => {
                if (e.key === 'ArrowLeft') resize(Math.max(28, split - 2))
                if (e.key === 'ArrowRight') resize(Math.min(65, split + 2))
              }}><GripVertical className="size-4" /></div>
            <Card className={full ? 'fixed inset-0 z-[60] rounded-none py-3' : `min-w-0 flex-1 py-3 max-lg:h-[65dvh] ${mobileCode ? '' : 'hidden lg:flex'}`}>
              <CardContent className="flex min-h-0 flex-1 flex-col gap-3 px-3">
                <div className="flex items-center gap-2">
                  <Code2 className="size-5" />
                  <span className="hidden 2xl:inline">提交代码</span>
                  <select
                    aria-label="语言"
                    className="ml-auto min-w-0 rounded-md border bg-card p-2 text-sm"
                    value={lang}
                    onChange={(e) => choose(e.target.value)}
                  >
                    {Object.entries(languages).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                  <Button size="icon-sm" variant="ghost" aria-label="复制代码" disabled={!code} onClick={copyCode}><Copy /></Button>
                  <Button size="icon-sm" variant="ghost" aria-label={full ? '退出全屏' : '全屏'} onClick={() => expand(!full)}>
                    {full ? <Minimize2 /> : <Maximize2 />}
                  </Button>
                </div>
                <ArenaEditor key={key} code={code} lang={lang} change={value => write({ ...draft, [key]: value })} />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs text-muted-foreground">{new Blob([code]).size} / 65536 B</span>
                  {p.available === false ? <span className="text-sm text-muted-foreground lg:hidden">未提供评测数据</span> : <Button onClick={submit} disabled={busy || running || !left || !code.trim()}>
                    <Play />
                    {!left ? '已结束' : busy || running ? '评测中' : '提交 ' + letter(i)}
                  </Button>}
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      ) : tab === 1 ? (
        <Card>
          <CardContent className="divide-y text-sm">
            {!jobs.length && <div className="py-8 text-center text-muted-foreground">暂无提交</div>}
            {jobs.map((j) => (
              <div key={j.id} className="py-3">
                <div className="flex flex-wrap items-center gap-4 font-mono">
                  <button
                    className="font-bold underline"
                    onClick={() => {
                      select(j.problem)
                      go(0)
                    }}
                  >
                    {letter(j.problem)}
                  </button>
                  <span>{r.practice ? new Date(r.start+j.elapsed).toLocaleString() : clock(j.elapsed)}</span>
                  <span>{languages[j.lang]}</span>
                  <strong className={tone(j.status)}>
                    {j.status}
                    {j.failed ? ' #' + j.failed : ''}
                  </strong>
                  {j.ms != null && <span>{j.ms} ms</span>}
                  <Button
                    className="ml-auto"
                    variant="outline"
                    onClick={async () => {
                      if (view?.id === j.id) return inspect(undefined)
                      try {
                        inspect({ id: j.id, ...(await api<{ code: string }>('/api/vp/jobs/' + j.id)) })
                      } catch (e) {
                        report(e as Error)
                      }
                    }}
                  >
                    {view?.id === j.id ? '收起' : '代码'}
                  </Button>
                </div>
                {j.detail && <pre className="mt-2 overflow-auto text-xs text-rose-500">{j.detail}</pre>}
                {view?.id === j.id && (
                  <pre className="mt-3 overflow-auto rounded-md bg-muted p-4">{view.code}</pre>
                )}
              </div>
            ))}
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardContent className="space-y-4">
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" onClick={() => setPage(Math.floor((mine.rank - 1) / 50))}>
                定位我的排名
              </Button>
              <Button variant="ghost" className="ml-auto" disabled={!page} onClick={() => setPage(page - 1)}>
                上一页
              </Button>
              <span className="self-center text-sm">
                {page + 1}/{Math.ceil(rows.length / 50)}
              </span>
              <Button
                variant="ghost"
                disabled={(page + 1) * 50 >= rows.length}
                onClick={() => setPage(page + 1)}
              >
                下一页
              </Button>
            </div>
            <div className="max-h-[70vh] overflow-auto">
              <table className="w-full whitespace-nowrap text-center text-sm tabular-nums">
                <thead className="sticky top-0 bg-card">
                  <tr className="border-b text-muted-foreground">
                    {['排名', '队伍', '通过', '罚时', ...r.problems.map((_, j) => letter(j))].map((v) => (
                      <th key={v} className="p-3">
                        {v}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.slice(page * 50, page * 50 + 50).map((row) => (
                    <tr key={row.rowIdx} className={row === mine ? 'bg-primary/10 font-bold' : 'border-b'}>
                      <td className="p-3">{row.rank}</td>
                      <td>
                        {model.getTeamName(row.rowIdx)}
                        {row === mine ? ' · 我' : ''}
                      </td>
                      <td>{row.solved}</td>
                      <td>{row.penaltyMin}</td>
                      {row.cells.map((cell, j) => (
                        <td
                          key={j}
                          className={
                            'p-2 ' +
                            (cell.solved
                              ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                              : cell.failsBeforeAc
                                ? 'text-rose-500'
                                : 'text-muted-foreground')
                          }
                        >
                          {cell.solved
                            ? '+' + (cell.failsBeforeAc || '') + ' (' + cell.solveMinutes + ')'
                            : cell.failsBeforeAc
                              ? '-' + cell.failsBeforeAc
                              : '·'}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
