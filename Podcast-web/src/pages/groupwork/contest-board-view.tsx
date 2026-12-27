import { useCallback, useEffect, useMemo, useState } from 'react'
import { ArrowLeft, Clock, Star } from 'lucide-react'
import {
  api, formatClock,
  type Contest, type Scoreboard,
} from '@/lib/api'
import { SrkModel, type SrkData } from '@/lib/srk'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Card } from '@/components/ui/card'

const POLL_INTERVAL = 10000

function parseMs(sqlStr: string): number {
  const s = String(sqlStr || '')
  const d = new Date(/Z$|[+-]\d{2}:\d{2}$/.test(s) ? s : s.replace(' ', 'T') + 'Z')
  return isNaN(d.getTime()) ? 0 : d.getTime()
}

interface Props {
  contestId: string
  onNavigate: (hash: string) => void
}

export function ContestBoardView({ contestId, onNavigate }: Props) {
  const [contest, setContest] = useState<Contest | null>(null)
  const [scoreboard, setScoreboard] = useState<Scoreboard | null>(null)
  const [srkData, setSrkData] = useState<SrkData | null>(null)
  const [remainingSeconds, setRemainingSeconds] = useState(0)

  const loadContest = useCallback(async () => {
    try {
      const d = await api<{ contest: Contest }>(`/api/contests/${contestId}`)
      setContest(d.contest)
    } catch {}
  }, [contestId])

  const loadScoreboard = useCallback(async () => {
    try {
      const data = await api<Scoreboard>(`/api/contests/${contestId}/scoreboard`)
      setScoreboard(data)
    } catch {}
  }, [contestId])

  useEffect(() => {
    loadContest()
    loadScoreboard()
    const timer = setInterval(() => {
      loadContest()
      loadScoreboard()
    }, POLL_INTERVAL)
    return () => clearInterval(timer)
  }, [loadContest, loadScoreboard])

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

  const problemCount = contest?.problem_count ?? 14
  const probLetters = useMemo(() => {
    if (scoreboard?.problems?.length) return scoreboard.problems.map((p) => p.problem)
    return Array.from({ length: problemCount }, (_, i) => String.fromCharCode(65 + i))
  }, [scoreboard, problemCount])

  const ownRowIdx = useMemo(() => (srkData ? srkData.rows.length : 0), [srkData])

  const mergedModel = useMemo(() => {
    if (!scoreboard) return null
    const baseProblems = srkData?.problems || []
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
      contest: { duration: [(scoreboard.durationMinutes || contest?.duration_minutes || 300) * 60, 's'] },
      ...srkData,
      problems: mergedProblems,
      rows: [...(srkData?.rows || []), ownTeam],
    })
  }, [srkData, scoreboard, contest?.team_name, contest?.duration_minutes, probLetters])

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

  const ended = phase === 'ended' || (phase === 'running' && remainingSeconds <= 0)
  const medalThresholds = useMemo(() => {
    if (!ended || !mergedModel || !boardState) return null
    const fromFile = mergedModel.getMedalThresholds()
    if (fromFile) return fromFile
    const n = boardState.rows.length
    return [Math.ceil(n * 0.1), Math.ceil(n * 0.3), Math.ceil(n * 0.6)]
  }, [ended, mergedModel, boardState])

  let timerText = '未开始'
  if (phase === 'ended' || (phase === 'running' && remainingSeconds <= 0)) {
    timerText = '已结束'
  } else if (phase === 'running') {
    timerText = `剩余 ${formatClock(remainingSeconds)} / 已用 ${formatClock(durationSeconds - remainingSeconds)}`
  }

  return (
    <div className="mx-auto w-full max-w-[100rem] px-4 py-6 sm:px-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <Button variant="ghost" size="sm" onClick={() => onNavigate(`contest/${contestId}`)}>
          <ArrowLeft className="size-4" /> 返回比赛
        </Button>
        <span className="flex items-center gap-1.5 font-mono text-sm font-medium text-muted-foreground">
          <Clock className="size-3.5" />
          {timerText}
        </span>
      </div>

      <h1 className="mb-5 text-2xl font-semibold tracking-tight">{contest?.name || ''} · 排行榜</h1>

      <Card className="overflow-hidden py-0 shadow-sm">
        <div className="max-h-[78vh] overflow-auto">
          {boardState && mergedModel ? (
            <table className="w-full border-collapse text-base">
              <thead className="sticky top-0 z-10">
                <tr className="border-b border-border bg-card">
                  <th className="w-16 bg-card px-2 py-2.5 text-center text-sm font-medium text-muted-foreground">排名</th>
                  <th className="w-40 bg-card px-2 py-2.5 text-left text-sm font-medium text-muted-foreground">队伍</th>
                  <th className="w-14 bg-card px-1 py-2.5 text-center text-sm font-medium text-muted-foreground">题数</th>
                  <th className="w-16 bg-card px-1 py-2.5 text-center text-sm font-medium text-muted-foreground">罚时</th>
                  {mergedModel.problems.map((p, i) => (
                    <th
                      key={i}
                      className="min-w-[3.8rem] bg-zinc-950 px-1 py-3 text-center font-mono text-2xl font-bold uppercase text-white"
                      title={p.title || p.alias}
                    >
                      {p.alias.toUpperCase()}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {[...boardState.rows].sort((a, b) => (a.rowIdx === ownRowIdx ? -1 : b.rowIdx === ownRowIdx ? 1 : 0)).map((row) => {
                  const isOwn = row.rowIdx === ownRowIdx
                  const t = mergedModel.getTeam(row.rowIdx)
                  const medal = medalThresholds && row.rank <= medalThresholds[2]
                    ? row.rank <= medalThresholds[0] ? 1 : row.rank <= medalThresholds[1] ? 2 : 3
                    : 0
                  return (
                    <tr
                      key={row.rowIdx}
                      className={`border-b border-border/50 last:border-0 ${isOwn ? 'bg-primary/10 font-medium' : 'hover:bg-accent/30'}`}
                    >
                      <td className="px-2 py-2 text-center font-mono text-base">
                        <div>{row.rank}</div>
                        {medal === 1 && <div className="mt-0.5 text-xs font-bold text-yellow-500">金奖</div>}
                        {medal === 2 && <div className="mt-0.5 text-xs font-bold text-slate-400">银奖</div>}
                        {medal === 3 && <div className="mt-0.5 text-xs font-bold text-amber-600 dark:text-amber-500">铜奖</div>}
                      </td>
                      <td className="w-40 max-w-[10rem] px-2 py-2">
                        <div className="flex items-center gap-1.5">
                          <span className="max-w-[6.5rem] truncate text-sm font-medium" title={t.user.name}>{t.user.name}</span>
                          {isOwn && <Badge className="shrink-0 px-1.5 py-0 text-xs">本队</Badge>}
                        </div>
                        {!isOwn && t.user.organization && (
                          <div className="max-w-[9rem] truncate text-xs font-normal text-muted-foreground" title={t.user.organization}>{t.user.organization}</div>
                        )}
                      </td>
                      <td className="px-1 py-2 text-center font-mono text-lg font-bold">{row.solved}</td>
                      <td className="px-1 py-2 text-center font-mono text-sm text-muted-foreground">{row.penaltyMin}</td>
                      {row.cells.map((cell, pi) => (
                        <td
                          key={pi}
                          className={`border-l border-border/30 px-1 py-2 text-center font-mono text-base leading-tight ${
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
                              <div className="font-semibold">{cell.isFirstBlood && <Star className="mr-0.5 inline size-3 fill-amber-400 text-amber-400" />}+{cell.tries > 1 ? cell.tries : ''}</div>
                              <div className="mt-0.5 text-xs opacity-80">{cell.solveMinutes}m</div>
                            </>
                          ) : cell.tries > 0 ? `-${cell.tries}` : '-'}
                        </td>
                      ))}
                    </tr>
                  )
                })}
              </tbody>
            </table>
          ) : (
            <div className="py-16 text-center text-sm text-muted-foreground">
              {started ? '加载中...' : '比赛尚未开始'}
            </div>
          )}
        </div>
      </Card>
    </div>
  )
}
