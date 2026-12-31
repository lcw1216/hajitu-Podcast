import { usePoll } from '@/lib/use-poll'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import { ArrowLeft, Plus, Clock, ExternalLink, Upload, Trophy } from 'lucide-react'
import {
  api, formatClock, formatPenalty, formatRecordTime, timeAgo,
  type Activity, type Contest, type RecordView, type Scoreboard, type User,
} from '@/lib/api'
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
  const [submitted, setSubmitted] = useState<{ username: string; problem: string }[]>([])
  const submittedSet = useMemo(() => Object.fromEntries(
    submitted.filter(s => s.username === branch).map(s => [s.problem, true])
  ), [submitted, branch])
  const [scoreboard, setScoreboard] = useState<Scoreboard | null>(null)
  const [activities, setActivities] = useState<Activity[]>([])
  const [revision, refresh] = useState(0)
  const [pdfOpen, setPdfOpen] = useState(true)

  const [addOpen, setAddOpen] = useState(false)
  const [recProblem, setRecProblem] = useState('A')
  const [recStatus, setRecStatus] = useState('AC')
  const [recCode, setRecCode] = useState('')
  const [deleteRecordId, setDeleteRecordId] = useState<number | null>(null)
  const [viewRecord, setViewRecord] = useState<RecordView | null>(null)
  const detailRequest = useRef(0)
  async function openRecord(record: RecordView) {
    const seq = ++detailRequest.current
    setViewRecord(record)
    try {
      const { code } = await api<{ code: string }>(`/api/contests/${contestId}/records/${record.id}/code`)
      if (seq === detailRequest.current) setViewRecord({ ...record, code })
    } catch (error) {
      if (seq === detailRequest.current) {
        setViewRecord(null)
        toast.error((error as Error).message)
      }
    }
  }

  const codeInputRef = useRef<HTMLInputElement>(null)

  const load = useCallback(async (signal: AbortSignal) => {
    const data = await api<{
      contest: Contest
      scoreboard: Scoreboard
      activities: Activity[]
      user: { username: string } | null
      submitted: { username: string; problem: string }[]
    }>(`/api/contests/${contestId}/live`, { signal })
    if (signal.aborted) return
    setContest(data.contest)
    setScoreboard(data.scoreboard)
    setActivities(data.activities)
    setMachineUser(data.user?.username ?? null)
    setSubmitted(data.submitted)
  }, [contestId, revision])
  usePoll(load, POLL_INTERVAL)

  useEffect(() => {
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

  }, [contestId, currentUser.username])

  const phase = scoreboard?.phase || 'not_started'
  const problemCount = contest?.problem_count ?? 14
  const probLetters = useMemo(() => {
    if (scoreboard?.problems?.length) return scoreboard.problems.map((p) => p.problem)
    return Array.from({ length: problemCount }, (_, i) => String.fromCharCode(65 + i))
  }, [scoreboard, problemCount])

  const hasPdf = !!contest?.statement_pdf
  const started = phase !== 'not_started' || !!contest?.started_at

  const durationSeconds = (scoreboard?.durationMinutes || contest?.duration_minutes || 300) * 60

  function onBranchChange(next: string) {
    setBranch(next)
    branchRef.current = next
    onViewingUserChange(next)
  }

  async function onMachineClick(name: string) {
    try {
      const data = await api<{ user: { username: string } | null }>('/api/machine-status', {
        method: 'POST',
        body: { username: name },
      })
      const mu = data.user ? data.user.username : null
      setMachineUser(mu)
      refresh(n => n + 1)
      toast.success(mu ? `${mu} 开始占机` : '已释放机器')
    } catch (e: any) {
      toast.error('操作失败：' + e.message)
    }
  }

  async function startContest() {
    try {
      await api(`/api/contests/${contestId}/start`, { method: 'POST' })
      toast.success('比赛已开始')
      refresh(n => n + 1)
    } catch (e: any) {
      toast.error('开始失败：' + e.message)
    }
  }

  function openAddDialog() {
    setRecProblem(probLetters[0] || 'A')
    setRecStatus('AC')
    setRecCode('')
    setAddOpen(true)
  }

  async function addRecord() {
    if (!recCode.trim()) { toast.error('请上传或填写代码'); return }
    try {
      await api(`/api/contests/${contestId}/records`, {
        method: 'POST',
        body: { problem: recProblem, status: recStatus, code: recCode },
      })
      setAddOpen(false)
      toast.success('记录已添加')
      refresh(n => n + 1)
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
      refresh(n => n + 1)
    } catch (e: any) {
      toast.error('删除失败：' + e.message)
    }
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
        <CardContent className="grid grid-cols-3 items-center gap-4 px-4 lg:grid-cols-[1fr_1fr_1fr_3fr_auto]">
          <div className="flex flex-col gap-1 text-sm">
            <span className="text-xs text-muted-foreground">已过题</span>
            <span className="font-mono text-lg font-semibold text-green-600 dark:text-green-400">
              {scoreboard ? scoreboard.solvedCount : 0} / {scoreboard ? scoreboard.totalProblems : problemCount}
            </span>
          </div>
          <div className="flex flex-col gap-1 text-sm">
            <span className="text-xs text-muted-foreground">总罚时</span>
            <span className="font-mono text-lg font-semibold text-amber-600 dark:text-amber-400">
              {formatPenalty(scoreboard?.totalPenalty || 0)}
            </span>
          </div>
          <div className="flex flex-col gap-1 text-sm">
            <span className="text-xs text-muted-foreground">提交记录</span>
            <span className="font-mono text-lg font-semibold">{records.length} 条</span>
          </div>
          <div className="col-span-3 flex flex-wrap items-center gap-2 border-t pt-3 text-sm lg:col-span-1 lg:border-t-0 lg:pt-0">
            <span className="text-xs text-muted-foreground">{phase === 'running' ? '剩余时间' : '比赛计时'}</span>
            <span className="flex flex-wrap items-center gap-2 font-mono text-sm font-medium">
              <Clock className="size-3.5 text-muted-foreground" />
              <ContestTimer scoreboard={scoreboard} durationSeconds={durationSeconds} />
            </span>
            {phase === 'not_started' && (
              <Button size="sm" onClick={startContest}>开始比赛</Button>
            )}
          </div>
          <div className="col-span-3 lg:col-span-1">
            <Button className="w-full" size="sm" variant="outline" onClick={() => onNavigate(`contest/${contestId}/board`)}>
              <Trophy className="size-3.5" /> 排行榜
            </Button>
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
                  className={`flex flex-col items-center justify-center gap-1.5 min-h-24 rounded-xl border p-3 transition-colors ${
                    solved
                      ? 'border-emerald-500/40 bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950 dark:hover:bg-emerald-900'
                      : attempted
                        ? 'border-rose-500/40 bg-rose-50 hover:bg-rose-100 dark:bg-rose-950 dark:hover:bg-rose-900'
                        : 'border-border bg-card hover:border-teal-500/70 hover:bg-accent'
                  }`}
                >
                  <span className={`font-mono text-xl font-semibold ${solved ? 'text-green-600 dark:text-green-400' : attempted ? 'text-red-500' : 'text-foreground'}`}>
                    {p}
                  </span>
                  {solved ? (
                    <StatusBadge status="AC" label={`AC ×${info?.attempts || 1}`} />
                  ) : info?.status ? (
                    <StatusBadge status={info.status} label={info.status + ` ×${info.attempts}`} />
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
          <Card className="max-h-72 lg:max-h-[22rem] overflow-y-auto py-0 shadow-sm">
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
                <li className="sticky top-0 z-10 hidden grid-cols-[5.2rem_2.8rem_4rem_minmax(0,1fr)_auto] gap-3 border-b bg-card px-4 py-3 text-xs text-muted-foreground sm:grid">
                  <span>时间</span><span>题目</span><span>结果</span><span>计分 · 提交人</span><span>操作</span>
                </li>
                {[...records].reverse().map((r) => (
                  <li
                    key={r.id}
                    onClick={() => openRecord(r)}
                    className="grid cursor-pointer grid-cols-[4.8rem_2.5rem_auto] items-center gap-2 border-b border-border px-4 py-2.5 text-xs transition-colors last:border-b-0 hover:bg-accent/30 sm:grid-cols-[5.2rem_2.8rem_4rem_minmax(0,1fr)_auto] sm:gap-3"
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

      <Dialog open={addOpen} onOpenChange={setAddOpen}>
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

            <DialogFooter>
              <Button variant="outline" onClick={() => setAddOpen(false)}>取消</Button>
              <Button onClick={addRecord}>添加</Button>
            </DialogFooter>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={!!viewRecord} onOpenChange={(open) => { if (!open) { detailRequest.current++; setViewRecord(null) } }}>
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
              <pre className="max-h-80 overflow-auto rounded-md border border-border bg-muted/20 p-3 font-mono text-xs">{viewRecord.code === undefined ? <span className="block h-16 animate-pulse bg-muted" /> : viewRecord.code}</pre>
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

function ContestTimer({ scoreboard, durationSeconds }: { scoreboard: Scoreboard | null; durationSeconds: number }) {
  const [remainingSeconds, setRemainingSeconds] = useState(0)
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

  let timerText: React.ReactNode = '未开始'
  if (phase === 'ended' || (phase === 'running' && remainingSeconds <= 0)) {
    timerText = `已结束（${(scoreboard?.durationMinutes || 300) / 60} 小时）`
  } else if (phase === 'running') {
    timerText = <><strong className="text-xl tabular-nums text-teal-700 dark:text-teal-300">{formatClock(remainingSeconds)}</strong>
      <span className="text-xs text-muted-foreground">已用 {formatClock(durationSeconds - remainingSeconds)}</span></>
  }

  return <>{timerText}</>
}
