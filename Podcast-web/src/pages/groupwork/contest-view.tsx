import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import { ArrowLeft, Plus, Clock, ExternalLink, Upload, Star } from 'lucide-react'
import {
  api, formatClock, formatPenalty, formatRecordTime, timeAgo,
  type Activity, type Contest, type RecordView, type Scoreboard, type User,
} from '@/lib/api'
import { SrkModel, type SrkData } from '@/lib/srk'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Label } from '@/components/ui/label'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { StatusBadge } from './status-badge'

const RECORD_STATUSES = ['AC', 'WA', 'TLE', 'RE', 'CE', 'PE']
const POLL_INTERVAL = 10000

function parseMs(sqlStr: string): number {
  const s = String(sqlStr || '')
  const d = new Date(/Z$|[+-]\d{2}:\d{2}$/.test(s) ? s : s.replace(' ', 'T') + 'Z')
  return isNaN(d.getTime()) ? 0 : d.getTime()
}

function contrastText(hex?: string): string {
  if (!hex || !/^#[0-9a-f]{6}$/i.test(hex)) return '#111111'
  const lum = 0.2126 * parseInt(hex.slice(1, 3), 16) / 255 + 0.7152 * parseInt(hex.slice(3, 5), 16) / 255 + 0.0722 * parseInt(hex.slice(5, 7), 16) / 255
  return lum < 0.35 ? '#f4f4f5' : '#111111'
}

interface Props {
  contestId: string
  currentUser: User
  viewingUser: string | null
  onViewingUserChange: (u: string) => void
  onNavigate: (hash: string) => void
}

export function ContestView({ contestId, currentUser, viewingUser, onViewingUserChange, onNavigate }: Props) {
  const [contest, setContest] = useState<Contest | null>(null)
  const [users, setUsers] = useState<{ id: number; username: string }[]>([])
  const [branch, setBranch] = useState(viewingUser || currentUser.username)
  const branchRef = useRef(branch)
  branchRef.current = branch

  const [machineUser, setMachineUser] = useState<string | null>(null)
  const [submittedSet, setSubmittedSet] = useState<Record<string, boolean>>({})
  const [scoreboard, setScoreboard] = useState<Scoreboard | null>(null)
  const [activities, setActivities] = useState<Activity[]>([])
  const [remainingSeconds, setRemainingSeconds] = useState(0)
  const [srkData, setSrkData] = useState<SrkData | null>(null)
  const [pdfOpen, setPdfOpen] = useState(true)

  const [addOpen, setAddOpen] = useState(false)
  const [recProblem, setRecProblem] = useState('A')
  const [recStatus, setRecStatus] = useState('AC')
  const [recCode, setRecCode] = useState('')
  const [recShots, setRecShots] = useState<string[]>([])
  const [shotBusy, setShotBusy] = useState(false)
  const [deleteRecordId, setDeleteRecordId] = useState<number | null>(null)
  const [viewRecord, setViewRecord] = useState<RecordView | null>(null)
  const codeInputRef = useRef<HTMLInputElement>(null)
  const imgInputRef = useRef<HTMLInputElement>(null)

  const loadContest = useCallback(async () => {
    try {
      const d = await api<{ contest: Contest }>(`/api/contests/${contestId}`)
      setContest(d.contest)
    } catch {}
  }, [contestId])

  const loadSubmissions = useCallback(async (b: string) => {
    try {
      const data = await api<{ submissions: { username: string; problem: string; code: string }[] }>(
        `/api/contests/${contestId}/submissions`
      )
      const set: Record<string, boolean> = {}
      for (const s of data.submissions || []) {
        if (s.username === b && s.code) set[s.problem] = true
      }
      setSubmittedSet(set)
    } catch {}
  }, [contestId])

  const loadScoreboard = useCallback(async () => {
    try {
      const data = await api<Scoreboard>(`/api/contests/${contestId}/scoreboard`)
      setScoreboard(data)
    } catch {}
  }, [contestId])

  const loadActivities = useCallback(async () => {
    try {
      const data = await api<{ activities: Activity[] }>(`/api/contests/${contestId}/activities?limit=30`)
      setActivities(data.activities || [])
    } catch {}
  }, [contestId])

  const loadMachine = useCallback(async () => {
    try {
      const data = await api<{ user: { username: string } | null }>('/api/machine-status')
      setMachineUser(data.user ? data.user.username : null)
    } catch {}
  }, [])

  useEffect(() => {
    loadContest()
    loadSubmissions(branchRef.current)
    loadScoreboard()
    loadActivities()
    loadMachine()

    api<{ users: { id: number; username: string }[] }>('/api/users')
      .then((d) => {
        const list = d.users || []
        setUsers(list)
        if (list.length && !list.some((u) => u.username === branchRef.current)) {
          setBranch(currentUser.username)
          branchRef.current = currentUser.username
        }
      })
      .catch(() => {})

    const timer = setInterval(() => {
      loadContest()
      loadActivities()
      loadScoreboard()
      loadMachine()
    }, POLL_INTERVAL)

    return () => clearInterval(timer)
  }, [contestId, currentUser.username, loadContest, loadSubmissions, loadScoreboard, loadActivities, loadMachine])

  useEffect(() => {
    if (!scoreboard) return
    setRemainingSeconds(scoreboard.remainingSeconds || 0)
  }, [scoreboard?.remainingSeconds, scoreboard?.phase])

  const phase = scoreboard?.phase || 'not_started'

  useEffect(() => {
    if (phase !== 'running') return
    const id = setInterval(() => {
      setRemainingSeconds((s) => (s > 0 ? s - 1 : 0))
    }, 1000)
    return () => clearInterval(id)
  }, [phase])

  const problemCount = contest?.problem_count ?? 14
  const probLetters = useMemo(() => {
    if (scoreboard?.problems?.length) return scoreboard.problems.map((p) => p.problem)
    return Array.from({ length: problemCount }, (_, i) => String.fromCharCode(65 + i))
  }, [scoreboard, problemCount])

  const hasPdf = !!contest?.statement_pdf
  const started = phase !== 'not_started' || !!contest?.started_at

  useEffect(() => {
    if (!started || !contest?.has_srk) {
      setSrkData(null)
      return
    }
    let alive = true
    api<{ srk: SrkData }>(`/api/contests/${contestId}/srk`)
      .then((d) => { if (alive) setSrkData(d.srk) })
      .catch(() => { if (alive) setSrkData(null) })
    return () => { alive = false }
  }, [started, contest?.has_srk, contestId])

  const ownRowIdx = useMemo(() => (srkData ? srkData.rows.length : -1), [srkData])

  const mergedModel = useMemo(() => {
    if (!srkData || !scoreboard) return null
    const baseProblems = srkData.problems || []
    const aliases = new Set(baseProblems.map((p) => p.alias))
    const extra: typeof baseProblems = []
    for (const l of probLetters) {
      if (!aliases.has(l)) {
        aliases.add(l)
        extra.push({ alias: l, title: l, style: { backgroundColor: '#a1a1aa' } })
      }
    }
    const mergedProblems = [...baseProblems, ...extra]
    const startMs = parseMs(scoreboard.startAt || '')
    const records = scoreboard.records || []
    const ownStatuses = mergedProblems.map((p) => ({
      result: null,
      time: [0, 's'] as [number, string],
      solutions: records
        .filter((r) => r.problem === p.alias)
        .map((r) => ({ result: r.status, time: [Math.max(0, parseMs(r.created_at) - startMs), 'ms'] as [number, string] })),
    }))
    const ownTeam = {
      user: { name: contest?.team_name || '重生之队友是算法大神', organization: '', official: true },
      score: { value: 0, time: [0, 's'] as [number, string] },
      statuses: ownStatuses,
    }
    return new SrkModel({
      ...srkData,
      problems: mergedProblems,
      rows: [...srkData.rows, ownTeam],
    })
  }, [srkData, scoreboard, contest?.team_name, probLetters])

  const durationSeconds = (scoreboard?.durationMinutes || contest?.duration_minutes || 300) * 60
  const elapsedMs = phase === 'not_started'
    ? 0
    : phase === 'ended'
      ? durationSeconds * 1000
      : Math.max(0, (durationSeconds - remainingSeconds) * 1000)

  const boardState = useMemo(() => {
    if (!mergedModel || !started) return null
    return mergedModel.computeAt(elapsedMs, { freezeEnabled: false, officialOnly: false })
  }, [mergedModel, elapsedMs, started])

  function onBranchChange(next: string) {
    setBranch(next)
    branchRef.current = next
    onViewingUserChange(next)
    loadSubmissions(next)
  }

  async function onMachineClick(name: string) {
    try {
      const data = await api<{ user: { username: string } | null }>('/api/machine-status', {
        method: 'POST',
        body: { username: name },
      })
      const mu = data.user ? data.user.username : null
      setMachineUser(mu)
      toast.success(mu ? `${mu} 开始占机` : '已释放机器')
    } catch (e: any) {
      toast.error('操作失败：' + e.message)
    }
  }

  async function startContest() {
    try {
      await api(`/api/contests/${contestId}/start`, { method: 'POST' })
      toast.success('比赛已开始')
      loadScoreboard()
      loadContest()
    } catch (e: any) {
      toast.error('开始失败：' + e.message)
    }
  }

  const uploadImages = useCallback(async (files: File[]) => {
    const imgs = files.filter((f) => f.type.startsWith('image/'))
    if (!imgs.length) return
    setShotBusy(true)
    try {
      const uploaded: string[] = []
      for (const f of imgs) {
        const res = await fetch(`/api/contests/${contestId}/record-images`, {
          method: 'POST',
          headers: { 'Content-Type': f.type || 'application/octet-stream' },
          credentials: 'same-origin',
          body: f,
        })
        const data = await res.json().catch(() => ({}))
        if (!res.ok) throw new Error(data.error || '图片上传失败')
        uploaded.push(data.url)
      }
      setRecShots((prev) => [...prev, ...uploaded].slice(0, 9))
    } catch (e: any) {
      toast.error('上传截图失败：' + e.message)
    } finally {
      setShotBusy(false)
    }
  }, [contestId])

  useEffect(() => {
    if (!addOpen) return
    const onPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items
      if (!items) return
      const files: File[] = []
      for (const it of Array.from(items)) {
        if (it.type.startsWith('image/')) {
          const f = it.getAsFile()
          if (f) files.push(f)
        }
      }
      if (files.length) {
        e.preventDefault()
        uploadImages(files)
      }
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  }, [addOpen, uploadImages])

  function openAddDialog() {
    setRecProblem(probLetters[0] || 'A')
    setRecStatus('AC')
    setRecCode('')
    setRecShots([])
    setAddOpen(true)
  }

  async function addRecord() {
    if (!recCode.trim()) { toast.error('请上传或填写代码'); return }
    if (recShots.length === 0) { toast.error('请上传截图'); return }
    if (shotBusy) { toast.error('截图上传中，请稍候'); return }
    try {
      await api(`/api/contests/${contestId}/records`, {
        method: 'POST',
        body: { problem: recProblem, status: recStatus, code: recCode, screenshots: recShots },
      })
      setAddOpen(false)
      toast.success('记录已添加')
      loadScoreboard()
    } catch (e: any) {
      toast.error('添加失败：' + e.message)
    }
  }

  async function confirmDeleteRecord() {
    if (deleteRecordId === null) return
    const rid = deleteRecordId
    setDeleteRecordId(null)
    try {
      await api(`/api/contests/${contestId}/records/${rid}`, { method: 'DELETE' })
      toast.success('记录已删除')
      loadScoreboard()
    } catch (e: any) {
      toast.error('删除失败：' + e.message)
    }
  }

  let timerText = '未开始'
  if (phase === 'ended' || (phase === 'running' && remainingSeconds <= 0)) {
    timerText = `已结束（${(scoreboard?.durationMinutes || 300) / 60} 小时）`
  } else if (phase === 'running') {
    timerText = `剩余 ${formatClock(remainingSeconds)} / 已用 ${formatClock(durationSeconds - remainingSeconds)}`
  }

  const records = scoreboard?.records || []

  return (
    <div className="mx-auto w-full max-w-[88rem] px-4 py-6 sm:px-6">
      <div className="mb-4 flex flex-wrap items-center gap-3 border-b border-border pb-4">
        <Button variant="ghost" size="sm" onClick={() => onNavigate('lobby')}>
          <ArrowLeft className="size-4" /> 返回比赛大厅
        </Button>
        <Badge variant="secondary" className="font-mono">{currentUser.username}</Badge>
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <span>查看分支：</span>
          <Select value={branch} onValueChange={onBranchChange}>
            <SelectTrigger size="sm" className="w-36">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {users.map((u) => (
                <SelectItem key={u.id} value={u.username}>{u.username}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <h1 className="mb-4 text-2xl font-semibold tracking-tight">{contest?.name || '加载中...'}</h1>

      <div className="mb-5 flex flex-wrap items-center gap-2.5">
        <span className="text-xs text-muted-foreground">机器占用</span>
        <div className="flex flex-wrap gap-2">
          {users.map((u) => {
            const active = machineUser === u.username
            return (
              <Button
                key={u.id}
                size="xs"
                variant={active ? 'outline' : 'secondary'}
                onClick={() => onMachineClick(u.username)}
                className={`rounded-full ${active ? 'border-green-500/50 bg-green-500/12 text-green-600 hover:bg-green-500/20 dark:text-green-400' : ''}`}
              >
                {active ? `${u.username} · 占机中` : u.username}
              </Button>
            )
          })}
        </div>
      </div>

      <Card className="mb-6 py-4 shadow-sm">
        <CardContent className="flex flex-wrap items-center gap-x-8 gap-y-3 px-5">
          <div className="flex items-baseline gap-2 text-sm">
            <span className="text-xs text-muted-foreground">已过题</span>
            <span className="font-mono font-semibold text-green-600 dark:text-green-400">
              {scoreboard ? scoreboard.solvedCount : 0} / {scoreboard ? scoreboard.totalProblems : problemCount}
            </span>
          </div>
          <div className="flex items-baseline gap-2 text-sm">
            <span className="text-xs text-muted-foreground">总罚时</span>
            <span className="font-mono font-semibold text-amber-600 dark:text-amber-400">
              {formatPenalty(scoreboard?.totalPenalty || 0)}
            </span>
          </div>
          <div className="flex items-baseline gap-2 text-sm">
            <span className="text-xs text-muted-foreground">提交记录</span>
            <span className="font-mono font-semibold">{records.length} 条</span>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <span className="text-xs text-muted-foreground">比赛计时</span>
            <span className="flex items-center gap-1.5 font-mono text-sm font-medium">
              <Clock className="size-3.5 text-muted-foreground" />
              {timerText}
            </span>
            {phase === 'not_started' && (
              <Button size="sm" onClick={startContest}>开始比赛</Button>
            )}
          </div>
        </CardContent>
      </Card>

      {started && hasPdf && (
        <Card className="mb-6 overflow-hidden py-0 shadow-sm">
          <CardHeader className="flex flex-row items-center justify-between gap-2 py-3">
            <CardTitle className="text-sm font-medium">题面 PDF</CardTitle>
            <div className="flex items-center gap-2">
              <Button variant="ghost" size="xs" onClick={() => setPdfOpen((v) => !v)}>
                {pdfOpen ? '收起' : '展开'}
              </Button>
              <Button variant="outline" size="xs" asChild>
                <a href={`/api/contests/${contestId}/statement`} target="_blank" rel="noreferrer">
                  <ExternalLink /> 新窗口打开
                </a>
              </Button>
            </div>
          </CardHeader>
          {pdfOpen && (
            <iframe
              src={`/api/contests/${contestId}/statement`}
              title="题面 PDF"
              className="h-[65vh] w-full border-0 bg-white"
            />
          )}
        </Card>
      )}

      {started && boardState && mergedModel && (
        <Card className="mb-6 overflow-hidden py-0 shadow-sm">
          <CardHeader className="py-3">
            <CardTitle className="text-sm font-medium">排行榜</CardTitle>
          </CardHeader>
          <div className="max-h-[34rem] overflow-auto">
            <table className="w-full border-collapse text-xs">
              <thead className="sticky top-0 z-10 bg-card">
                <tr className="border-b border-border">
                  <th className="px-2 py-2 text-center font-medium text-muted-foreground">排名</th>
                  <th className="min-w-[10rem] px-2 py-2 text-left font-medium text-muted-foreground">队伍</th>
                  <th className="w-12 px-1 py-2 text-center font-medium text-muted-foreground">题数</th>
                  <th className="w-14 px-1 py-2 text-center font-medium text-muted-foreground">罚时</th>
                  {mergedModel.problems.map((p, i) => (
                    <th key={i} className="min-w-[3.2rem] px-0.5 py-1.5 text-center font-normal">
                      <span
                        className="mx-auto inline-flex h-5 w-5 items-center justify-center rounded border border-white/15 font-mono text-[11px] font-bold"
                        style={{ backgroundColor: p.style?.backgroundColor || '#a1a1aa', color: contrastText(p.style?.backgroundColor) }}
                        title={p.title || p.alias}
                      >
                        {p.alias}
                      </span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {boardState.rows.map((row) => {
                  const isOwn = row.rowIdx === ownRowIdx
                  const t = mergedModel.getTeam(row.rowIdx)
                  return (
                    <tr
                      key={row.rowIdx}
                      className={`border-b border-border/50 last:border-0 ${isOwn ? 'bg-primary/10 font-medium' : 'hover:bg-accent/30'}`}
                    >
                      <td className="px-2 py-1 text-center font-mono">{row.rank}</td>
                      <td className="px-2 py-1">
                        <div className="flex items-center gap-1.5">
                          <span className="max-w-[12rem] truncate" title={t.user.name}>{t.user.name}</span>
                          {isOwn && <Badge className="px-1.5 py-0 text-[10px]">本队</Badge>}
                        </div>
                        {!isOwn && t.user.organization && (
                          <div className="max-w-[12rem] truncate text-[10px] font-normal text-muted-foreground">{t.user.organization}</div>
                        )}
                      </td>
                      <td className="px-1 py-1 text-center font-mono font-bold">{row.solved}</td>
                      <td className="px-1 py-1 text-center font-mono text-muted-foreground">{row.penaltyMin}</td>
                      {row.cells.map((cell, pi) => (
                        <td
                          key={pi}
                          className={`border-l border-border/30 px-0.5 py-1 text-center font-mono leading-tight ${
                            cell.solved
                              ? cell.isFirstBlood
                                ? 'bg-emerald-500/25 text-emerald-700 ring-1 ring-inset ring-amber-400/80 dark:text-emerald-300'
                                : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                              : cell.tries > 0
                                ? 'bg-rose-500/10 text-rose-600 dark:text-rose-300'
                                : 'text-muted-foreground/30'
                          }`}
                        >
                          {cell.solved ? (
                            <>
                              <div>{cell.isFirstBlood && <Star className="mr-0.5 inline size-2 fill-amber-400 text-amber-400" />}+{cell.tries > 1 ? cell.tries : ''}</div>
                              <div className="text-[9px] opacity-80">{cell.solveMinutes}m</div>
                            </>
                          ) : cell.tries > 0 ? `-${cell.tries}` : '-'}
                        </td>
                      ))}
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <div className="flex flex-col gap-6 lg:flex-row">
        <div className="min-w-0 flex-1">
          <h2 className="mb-3 border-b border-border pb-2 text-sm font-medium text-muted-foreground">
            {probLetters[0] || 'A'}~{probLetters[probLetters.length - 1] || 'N'} 共{probLetters.length}道题
          </h2>
          <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-4 md:grid-cols-6">
            {probLetters.map((p) => {
              const info = scoreboard?.problems.find((x) => x.problem === p)
              const solved = !!info?.solved
              const attempted = !solved && !!info?.status
              return (
                <button
                  key={p}
                  type="button"
                  onClick={() => onNavigate(`contest/${contestId}/problem/${p}`)}
                  className={`flex flex-col items-center justify-center gap-1.5 rounded-lg border bg-card p-3 transition-colors hover:bg-accent/60 ${
                    solved
                      ? 'border-green-500/30 bg-green-500/[0.06] hover:bg-green-500/10'
                      : attempted
                        ? 'border-red-500/30'
                        : 'border-border'
                  }`}
                >
                  <span className={`font-mono text-xl font-semibold ${solved ? 'text-green-600 dark:text-green-400' : attempted ? 'text-red-500' : 'text-foreground'}`}>
                    {p}
                  </span>
                  {solved ? (
                    <StatusBadge status="AC" />
                  ) : info?.status ? (
                    <StatusBadge status={info.status} label={info.status + (info.attempts > 1 ? ` ×${info.attempts}` : '')} />
                  ) : (
                    <StatusBadge status="" label="未提交" />
                  )}
                  {info && info.penalty > 0 && (
                    <span className="text-[10px] text-amber-600 dark:text-amber-400">罚时 {info.penalty}</span>
                  )}
                  {submittedSet[p] && (
                    <span className="font-mono text-[10px] text-muted-foreground">代码已上传</span>
                  )}
                </button>
              )
            })}
          </div>
        </div>

        <div className="w-full shrink-0 lg:w-80">
          <h2 className="mb-3 border-b border-border pb-2 text-sm font-medium text-muted-foreground">更新动态</h2>
          <Card className="max-h-[28rem] overflow-y-auto py-0 shadow-sm">
            <CardContent className="px-0 py-0">
              {activities.length === 0 ? (
                <div className="py-8 text-center text-sm text-muted-foreground">暂无动态</div>
              ) : (
                <ul>
                  {activities.map((a) => (
                    <li
                      key={a.id}
                      onClick={() => onNavigate(`contest/${a.contest_id}/problem/${a.problem}?user=${encodeURIComponent(a.username)}`)}
                      className="flex cursor-pointer flex-wrap items-baseline gap-1.5 border-b border-border px-3 py-2.5 text-xs transition-colors last:border-b-0 hover:bg-accent/50"
                    >
                      <span className="font-semibold text-foreground">{a.username}</span>
                      <span className="text-muted-foreground">{a.action === 'delete' ? '删除了' : '更新了'}</span>
                      <span className="font-mono font-medium text-foreground">{a.problem}题</span>
                      <span className="ml-auto text-[11px] text-muted-foreground">{timeAgo(a.created_at)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      <div className="mt-8">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-medium text-muted-foreground">提交记录</h2>
          <Button
            size="sm"
            disabled={phase !== 'running'}
            title={phase === 'not_started' ? '请先开始比赛' : phase === 'ended' ? '比赛已结束' : ''}
            onClick={openAddDialog}
          >
            <Plus className="size-4" /> 添加记录
          </Button>
        </div>
        <Card className="max-h-96 overflow-y-auto py-0 shadow-sm">
          <CardContent className="px-0 py-0">
            {records.length === 0 ? (
              <div className="py-10 text-center text-sm text-muted-foreground">暂无提交记录</div>
            ) : (
              <ul>
                {[...records].reverse().map((r) => (
                  <li
                    key={r.id}
                    onClick={() => setViewRecord(r)}
                    className="grid cursor-pointer grid-cols-[4.8rem_2.5rem_auto] items-center gap-2 border-b border-border px-4 py-2.5 text-xs transition-colors last:border-b-0 hover:bg-accent/30 sm:grid-cols-[5.2rem_2.8rem_auto_minmax(0,1fr)_auto] sm:gap-3"
                  >
                    <span className="font-mono text-muted-foreground">{formatRecordTime(r.created_at)}</span>
                    <span className="font-mono font-semibold text-foreground">{r.problem}题</span>
                    <StatusBadge status={r.status} />
                    <span className={`col-span-3 sm:col-span-1 sm:truncate ${r.counted ? 'text-amber-600 dark:text-amber-400' : 'text-muted-foreground'}`} title={r.note}>
                      {r.note} · {r.creator_name}
                    </span>
                    <Button
                      variant="ghost"
                      size="xs"
                      onClick={(e) => { e.stopPropagation(); setDeleteRecordId(r.id) }}
                      className="col-start-3 justify-self-end text-destructive hover:bg-destructive/10 hover:text-destructive sm:col-start-auto sm:justify-self-auto"
                    >
                      删除
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      <Dialog open={addOpen} onOpenChange={(open) => { if (!shotBusy) setAddOpen(open) }}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>添加提交记录</DialogTitle>
            <DialogDescription className="sr-only">添加比赛判题记录</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>题目</Label>
                <Select value={recProblem} onValueChange={setRecProblem}>
                  <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {probLetters.map((p) => <SelectItem key={p} value={p}>{p}题</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>判题结果</Label>
                <Select value={recStatus} onValueChange={setRecStatus}>
                  <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {RECORD_STATUSES.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label>代码</Label>
                <Button variant="outline" size="xs" type="button" onClick={() => codeInputRef.current?.click()}>
                  <Upload className="size-3" /> 选择代码文件
                </Button>
                <input
                  ref={codeInputRef}
                  type="file"
                  accept=".cpp,.cc,.cxx,.h,.hpp,.c,.py,.java,.kt,.txt"
                  className="hidden"
                  onChange={async (e) => {
                    const f = e.target.files?.[0]
                    e.target.value = ''
                    if (f) {
                      const text = await f.text()
                      setRecCode(text)
                    }
                  }}
                />
              </div>
              <textarea
                value={recCode}
                onChange={(e) => setRecCode(e.target.value)}
                placeholder="粘贴代码或点击右上角选择代码文件"
                rows={7}
                className="flex w-full rounded-md border border-input bg-background px-3 py-2 font-mono text-xs shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
              />
            </div>

            <div className="space-y-1.5">
              <Label>截图</Label>
              <div
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault()
                  const files = Array.from(e.dataTransfer.files || [])
                  if (files.length) uploadImages(files)
                }}
                onClick={() => { if (!shotBusy) imgInputRef.current?.click() }}
                className="cursor-pointer rounded-md border border-dashed border-border px-3 py-3 text-center text-xs text-muted-foreground transition-colors hover:border-foreground/40"
              >
                {shotBusy ? '上传中...' : 'Ctrl+V 粘贴截图，或拖拽 / 点击选择图片文件'}
              </div>
              <input
                ref={imgInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                multiple
                className="hidden"
                onChange={(e) => {
                  const files = Array.from(e.target.files || [])
                  e.target.value = ''
                  if (files.length) uploadImages(files)
                }}
              />
              {recShots.length > 0 && (
                <div className="flex flex-wrap gap-2 pt-1">
                  {recShots.map((src, idx) => (
                    <div key={src} className="relative">
                      <img src={src} alt="截图预览" className="h-20 w-auto rounded border border-border object-contain" />
                      <button
                        type="button"
                        onClick={() => setRecShots((prev) => prev.filter((_, i) => i !== idx))}
                        className="absolute -right-1.5 -top-1.5 flex size-5 items-center justify-center rounded-full bg-destructive text-xs text-destructive-foreground"
                        aria-label="移除截图"
                      >
                        ×
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <DialogFooter>
              <Button variant="outline" disabled={shotBusy} onClick={() => setAddOpen(false)}>取消</Button>
              <Button disabled={shotBusy} onClick={addRecord}>添加</Button>
            </DialogFooter>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={!!viewRecord} onOpenChange={(open) => { if (!open) setViewRecord(null) }}>
        <DialogContent className="max-h-[90vh] max-w-4xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <span>{viewRecord?.problem} 题</span>
              {viewRecord && <StatusBadge status={viewRecord.status} />}
            </DialogTitle>
            <DialogDescription className="sr-only">提交记录详情</DialogDescription>
          </DialogHeader>
          {viewRecord && (
            <div className="space-y-4">
              <pre className="max-h-80 overflow-auto rounded-md border border-border bg-muted/20 p-3 font-mono text-xs">{viewRecord.code || ''}</pre>
              {viewRecord.screenshots && viewRecord.screenshots.length > 0 && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {viewRecord.screenshots.map((src) => (
                    <a key={src} href={src} target="_blank" rel="noreferrer" className="block">
                      <img src={src} alt="提交截图" className="w-full rounded border border-border object-contain hover:opacity-90" />
                    </a>
                  ))}
                </div>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>

      <AlertDialog open={deleteRecordId !== null} onOpenChange={(open) => !open && setDeleteRecordId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>确认删除</AlertDialogTitle>
            <AlertDialogDescription>确定要删除这条提交记录吗？罚时会被重新计算。</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={confirmDeleteRecord}>确认删除</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
