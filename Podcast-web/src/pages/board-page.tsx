import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import {
  Play, Pause, RotateCcw, SkipForward, SkipBack, Upload,
  FileJson, FastForward, EyeOff, Lock, Unlock, Trophy, Star,
} from 'lucide-react'
import { SiteHeader } from '@/components/site-header'
import { SrkModel, formatClock, type SrkData, type BoardCell, type CompiledEvent } from '@/lib/srk'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'

const DEFAULT_FILE = 'playground.srk.json'
const SPEEDS = [1, 5, 10, 30, 60, 120, 300, 600]

function contrastColor(hex?: string, custom?: string): string {
  if (custom) return custom
  if (!hex || !/^#[0-9a-f]{6}$/i.test(hex)) return '#111111'
  const r = parseInt(hex.slice(1, 3), 16) / 255
  const g = parseInt(hex.slice(3, 5), 16) / 255
  const b = parseInt(hex.slice(5, 7), 16) / 255
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b
  return lum < 0.35 ? '#f4f4f5' : '#111111'
}

function verdictStyle(result: string, isFb?: boolean): { label: string; cls: string } {
  if (isFb || result === 'FB') return { label: '首杀 AC', cls: 'bg-amber-400/20 text-amber-700 dark:text-amber-300 border-amber-400/40' }
  if (result === 'AC') return { label: 'AC', cls: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30' }
  if (result === 'CE') return { label: 'CE', cls: 'bg-slate-500/15 text-slate-600 dark:text-slate-300 border-slate-500/30' }
  if (result === 'TLE' || result === 'MLE') return { label: result, cls: 'bg-orange-500/15 text-orange-700 dark:text-orange-300 border-orange-500/30' }
  if (result === 'RTE') return { label: result, cls: 'bg-purple-500/15 text-purple-700 dark:text-purple-300 border-purple-500/30' }
  return { label: result, cls: 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30' }
}

export function BoardPage() {
  const [model, setModel] = useState<SrkModel | null>(null)
  const [loadError, setLoadError] = useState('')
  const [loading, setLoading] = useState(true)
  const [fileLabel, setFileLabel] = useState(DEFAULT_FILE + '（内置样例）')
  const [isCustom, setIsCustom] = useState(false)

  const [timeMs, setTimeMs] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [speed, setSpeed] = useState(60)
  const [freezeEnabled, setFreezeEnabled] = useState(false)
  const [officialOnly, setOfficialOnly] = useState(false)
  const [medalEnabled, setMedalEnabled] = useState(false)
  const [dragging, setDragging] = useState(false)

  const posRef = useRef(0)
  const speedRef = useRef(speed)
  const playingRef = useRef(playing)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const dragDepth = useRef(0)
  const prevRanksRef = useRef<Map<number, number> | null>(null)

  speedRef.current = speed
  playingRef.current = playing

  const seek = useCallback((nextMs: number, keepPrevRanks = false) => {
    const dur = model?.durationMs ?? nextMs
    const clamped = Math.max(0, Math.min(dur, nextMs))
    posRef.current = clamped
    if (!keepPrevRanks) prevRanksRef.current = null
    setTimeMs(clamped)
  }, [model])

  const loadModelData = useCallback((raw: unknown, label: string, custom: boolean) => {
    const m = new SrkModel(raw as SrkData)
    posRef.current = 0
    prevRanksRef.current = null
    setModel(m)
    setTimeMs(0)
    setFileLabel(label)
    setIsCustom(custom)
    setLoadError('')
    return m
  }, [])

  const handleFile = useCallback(async (file: File) => {
    try {
      const text = await file.text()
      const parsed = JSON.parse(text)
      loadModelData(parsed, file.name, true)
      setPlaying(true)
      toast.success(`已加载 ${file.name}，开始回放`)
    } catch (e: any) {
      toast.error('文件解析失败：' + (e?.message || '无效 JSON'))
    }
  }, [loadModelData])

  useEffect(() => {
    let cancelled = false
    fetch(DEFAULT_FILE)
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`)
        return r.json()
      })
      .then((data) => {
        if (cancelled) return
        loadModelData(data, DEFAULT_FILE + '（内置样例）', false)
        setPlaying(true)
        setLoading(false)
      })
      .catch((e) => {
        if (cancelled) return
        setLoadError('内置样例加载失败（' + e.message + '），可点击下方按钮手动打开本地 .srk.json 文件')
        setLoading(false)
      })
    return () => { cancelled = true }
  }, [loadModelData])

  useEffect(() => {
    if (!playing || !model) return
    let lastNow = performance.now()
    const timer = setInterval(() => {
      if (!playingRef.current) return
      const now = performance.now()
      const dt = Math.max(0, now - lastNow)
      lastNow = now
      const nextPos = posRef.current + dt * speedRef.current
      const dur = model.durationMs
      posRef.current = Math.min(dur, nextPos)
      setTimeMs(posRef.current)
      if (nextPos >= dur) setPlaying(false)
    }, 80)
    return () => clearInterval(timer)
  }, [playing, model])

  // 暂停时同步一次精确位置
  useEffect(() => {
    if (!playing) setTimeMs(posRef.current)
  }, [playing])

  const board = useMemo(() => {
    if (!model) return null
    return model.computeAt(timeMs, { freezeEnabled, officialOnly })
  }, [model, timeMs, freezeEnabled, officialOnly])

  const prevRanks = prevRanksRef.current
  useEffect(() => {
    if (!board) return
    const map = new Map<number, number>()
    for (const r of board.rows) map.set(r.rowIdx, r.rank)
    prevRanksRef.current = map
  }, [board])

  const events = useMemo(() => {
    if (!model) return []
    const upTo = board?.isFrozen ? model.freezeStartMs : timeMs
    return model.recentEvents(upTo, 12)
  }, [model, timeMs, board?.isFrozen])

  const medalThresholds = model?.getMedalThresholds() ?? null

  const onDragEnter = (e: React.DragEvent) => {
    e.preventDefault()
    dragDepth.current++
    if (e.dataTransfer.types.includes('Files')) setDragging(true)
  }
  const onDragOver = (e: React.DragEvent) => { e.preventDefault() }
  const onDragLeave = (e: React.DragEvent) => {
    e.preventDefault()
    dragDepth.current = Math.max(0, dragDepth.current - 1)
    if (dragDepth.current === 0) setDragging(false)
  }
  const onDrop = (e: React.DragEvent) => {
    e.preventDefault()
    dragDepth.current = 0
    setDragging(false)
    const f = e.dataTransfer.files?.[0]
    if (f) handleFile(f)
  }

  const durationMs = model?.durationMs || 0
  const phaseBadge = board?.isFrozen
    ? { text: '封榜中（最后 1 小时）', cls: 'bg-sky-500/15 text-sky-300 border-sky-500/40' }
    : durationMs > 0 && timeMs >= durationMs
      ? { text: '已结束', cls: 'bg-zinc-500/20 text-zinc-300 border-zinc-500/40' }
      : timeMs === 0 && !playing
        ? { text: '未开始', cls: 'bg-zinc-500/20 text-zinc-300 border-zinc-500/40' }
        : playing
          ? { text: '回放中', cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40' }
          : { text: '已暂停', cls: 'bg-amber-500/15 text-amber-300 border-amber-500/40' }

  return (
    <div
      className="min-h-screen bg-background text-foreground"
      onDragEnter={onDragEnter}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
    >
      <SiteHeader active="board" />

      {dragging && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-background/85 backdrop-blur-sm">
          <div className="rounded-xl border-2 border-dashed border-primary px-12 py-10 text-center">
            <FileJson className="mx-auto mb-3 size-12 text-primary" />
            <div className="text-lg font-semibold">松开鼠标加载 .srk.json 文件</div>
            <div className="mt-1 text-sm text-muted-foreground">将从比赛 0:00:00 自动开始实时回放</div>
          </div>
        </div>
      )}

      <main className="mx-auto max-w-[100rem] px-3 pt-20 pb-10 sm:px-6">
        {loading && (
          <Card className="p-6"><Skeleton className="h-64 w-full" /></Card>
        )}

        {!loading && !model && (
          <Card className="mx-auto mt-10 max-w-lg p-6 text-center shadow-sm">
            <FileJson className="mx-auto mb-3 size-10 text-muted-foreground" />
            <CardTitle className="mb-2 text-base">加载排行榜数据</CardTitle>
            <p className="mb-5 text-sm text-muted-foreground">{loadError || '尚未加载数据文件'}</p>
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0]
                if (f) handleFile(f)
                e.target.value = ''
              }}
            />
            <Button onClick={() => fileInputRef.current?.click()}>
              <Upload className="size-4" /> 选择 .srk.json 文件
            </Button>
          </Card>
        )}

        {model && board && (
          <div className="space-y-4">
            <Card className="shadow-sm">
              <CardHeader className="flex flex-wrap items-start justify-between gap-3 pb-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <Trophy className="size-5 shrink-0 text-primary" />
                    <CardTitle className="text-lg font-semibold sm:text-xl">{model.getTitle()}</CardTitle>
                    <Badge variant="outline" className={phaseBadge.cls}>{phaseBadge.text}</Badge>
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                    <span>文件：{fileLabel}</span>
                    <span>队伍：{board.rows.length} / {model.data.rows.length}</span>
                    <span>题目：{model.problems.length}</span>
                    <span>封榜时长：{Math.round(model.frozenDurationMs / 60000)} 分钟</span>
                    <span>规则：ICPC（罚时 {model.getPenaltyMinutesTotal()} 分钟）</span>
                  </div>
                </div>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".json,application/json"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0]
                    if (f) handleFile(f)
                    e.target.value = ''
                  }}
                />
                <div className="flex flex-wrap items-center gap-2">
                  {isCustom && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        fetch(DEFAULT_FILE)
                          .then((r) => r.json())
                          .then((d) => {
                            loadModelData(d, DEFAULT_FILE + '（内置样例）', false)
                            setPlaying(true)
                          })
                      }}
                    >
                      恢复默认样例
                    </Button>
                  )}
                  <Button variant="outline" size="sm" onClick={() => fileInputRef.current?.click()}>
                    <Upload className="size-3.5" /> 打开 .srk.json
                  </Button>
                </div>
              </CardHeader>

              <CardContent className="space-y-4">
                <div className="flex flex-wrap items-end justify-between gap-4 rounded-lg border border-border bg-muted/20 px-4 py-3">
                  <div className="flex items-baseline gap-3">
                    <span className="font-mono text-3xl font-bold tabular-nums tracking-tight sm:text-5xl">
                      {formatClock(timeMs)}
                    </span>
                    <span className="font-mono text-sm text-muted-foreground sm:text-base">
                      / {formatClock(durationMs)}
                    </span>
                  </div>
                  <div className="text-right text-xs text-muted-foreground">
                    <div className="font-mono text-sm text-foreground">{((timeMs / durationMs) * 100).toFixed(1)}%</div>
                    <div>已提交 {model.events.filter((ev) => ev.ms <= (board.isFrozen ? model.freezeStartMs : timeMs)).length} / {model.events.length} 次</div>
                  </div>
                </div>

                <div className="space-y-1">
                  <input
                    type="range"
                    min={0}
                    max={durationMs}
                    step={1000}
                    value={Math.round(timeMs)}
                    onChange={(e) => seek(Number(e.target.value))}
                    aria-label="回放进度"
                    className="h-2 w-full cursor-pointer accent-emerald-500"
                  />
                  <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                    <button type="button" className="hover:text-foreground" onClick={() => seek(0)}>0:00:00 开始</button>
                    {model.frozenDurationMs > 0 && (
                      <button type="button" className="hover:text-foreground" onClick={() => seek(model.freezeStartMs)}>
                        封榜线 {formatClock(model.freezeStartMs)}
                      </button>
                    )}
                    <button type="button" className="hover:text-foreground" onClick={() => seek(durationMs)}>
                      {formatClock(durationMs)} 结束
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Button size="sm" onClick={() => {
                    if (!playing && timeMs >= durationMs) seek(0)
                    setPlaying(!playing)
                  }}>
                    {playing ? <Pause className="size-3.5" /> : <Play className="size-3.5" />}
                    {playing ? '暂停' : '播放'}
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => { seek(0); setPlaying(false) }}>
                    <RotateCcw className="size-3.5" /> 重置
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    title="跳到上一条提交发生的时间"
                    onClick={() => {
                      const t = model.jumpEvent(timeMs, -1)
                      if (t !== null) seek(t)
                    }}
                  >
                    <SkipBack className="size-3.5" /> 上一条提交
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    title="跳到下一条提交发生的时间"
                    onClick={() => {
                      const t = model.jumpEvent(timeMs, 1)
                      if (t !== null) seek(t)
                    }}
                  >
                    <SkipForward className="size-3.5" /> 下一条提交
                  </Button>
                  {model.frozenDurationMs > 0 && (
                    <>
                      <Button variant="outline" size="sm" onClick={() => { seek(model.freezeStartMs); setPlaying(true) }}>
                        <Lock className="size-3.5" /> 到封榜点
                      </Button>
                      <Button variant="outline" size="sm" onClick={() => { setFreezeEnabled(false); seek(durationMs); setPlaying(false) }}>
                        <Unlock className="size-3.5" /> 直接揭晓终榜
                      </Button>
                    </>
                  )}

                  <div className="ml-auto flex flex-wrap items-center gap-1 rounded-md border border-border p-1">
                    <FastForward className="mx-1 size-3.5 text-muted-foreground" />
                    {SPEEDS.map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => setSpeed(s)}
                        className={`rounded px-2 py-0.5 font-mono text-xs transition-colors ${
                          speed === s ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-accent hover:text-foreground'
                        }`}
                      >
                        {s}x
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-muted-foreground">
                  <label className="flex cursor-pointer items-center gap-2 select-none">
                    <input
                      type="checkbox"
                      className="accent-emerald-500"
                      checked={freezeEnabled}
                      onChange={(e) => setFreezeEnabled(e.target.checked)}
                    />
                    <EyeOff className="size-3.5" /> 模拟封榜（最后 1 小时隐藏新成绩，解封后揭晓）
                  </label>
                  <label className="flex cursor-pointer items-center gap-2 select-none">
                    <input
                      type="checkbox"
                      className="accent-emerald-500"
                      checked={officialOnly}
                      onChange={(e) => setOfficialOnly(e.target.checked)}
                    />
                    仅正式队伍（official）
                  </label>
                  {medalThresholds && (
                    <label className="flex cursor-pointer items-center gap-2 select-none">
                      <input
                        type="checkbox"
                        className="accent-emerald-500"
                        checked={medalEnabled}
                        onChange={(e) => setMedalEnabled(e.target.checked)}
                      />
                      奖牌分段标记（金 ≤{medalThresholds[0]} / 银 ≤{medalThresholds[1]} / 铜 ≤{medalThresholds[2]}）
                    </label>
                  )}
                  <span className="text-muted-foreground/70">可直接把本地 .srk.json 拖到页面任意位置加载</span>
                </div>
              </CardContent>
            </Card>

            <Card className="shadow-sm">
              <div className="max-h-[65vh] overflow-auto">
                <table className="w-full border-collapse text-xs sm:text-[13px]">
                  <thead className="sticky top-0 z-10 bg-card shadow-[0_1px_0_0_var(--border)]">
                    <tr>
                      <th className="w-14 border-b border-border px-2 py-2 text-center font-medium text-muted-foreground">排名</th>
                      <th className="min-w-[11rem] border-b border-border px-3 py-2 text-left font-medium text-muted-foreground">队伍 / 学校</th>
                      <th className="w-14 border-b border-border px-2 py-2 text-center font-medium text-muted-foreground">题数</th>
                      <th className="w-16 border-b border-border px-2 py-2 text-center font-medium text-muted-foreground">罚时</th>
                      {model.problems.map((p, i) => {
                        const bg = p.style?.backgroundColor || '#71717a'
                        return (
                          <th
                            key={i}
                            className="min-w-[3.5rem] border-b border-border px-0.5 py-1.5 text-center font-normal"
                            title={`${p.alias} ${p.title || ''}${board.probFirstBlood[i] ? `\n首杀：${board.probFirstBlood[i]}` : ''}`}
                          >
                            <span
                              className="mx-auto inline-flex h-5 min-w-5 items-center justify-center rounded border border-white/15 px-1 font-mono text-[11px] font-bold"
                              style={{ backgroundColor: bg, color: contrastColor(bg, p.style?.textColor) }}
                            >
                              {p.alias}
                            </span>
                            <div className="mt-0.5 font-mono text-[10px] text-muted-foreground">{board.probAccepted[i]}队</div>
                          </th>
                        )
                      })}
                    </tr>
                  </thead>
                  <tbody>
                    {board.rows.map((row) => {
                      const team = model.getTeam(row.rowIdx)
                      const prevRank = prevRanks?.get(row.rowIdx)
                      const delta = prevRank !== undefined ? prevRank - row.rank : 0
                      const solvedRate = row.solved
                      return (
                        <tr key={row.rowIdx} className="border-b border-border/60 transition-colors last:border-0 hover:bg-accent/40">
                          <td className="px-2 py-1.5 text-center font-mono">
                            <div className="flex items-center justify-center gap-1">
                              <span className={row.rank <= 3 ? 'font-bold text-foreground' : 'text-muted-foreground'}>{row.rank}</span>
                              {delta !== 0 && Math.abs(delta) < 100 && (
                                <span className={`text-[9px] ${delta > 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                                  {delta > 0 ? '▲' : '▼'}
                                </span>
                              )}
                            </div>
                            {medalEnabled && medalThresholds && row.rank <= medalThresholds[2] && (
                              <div className={`mt-0.5 text-[10px] leading-4 ${
                                row.rank <= medalThresholds[0] ? 'text-yellow-300' : row.rank <= medalThresholds[1] ? 'text-slate-200' : 'text-amber-300'
                              }`}>
                                {row.rank <= medalThresholds[0] ? '金奖' : row.rank <= medalThresholds[1] ? '银奖' : '铜奖'}
                              </div>
                            )}
                          </td>
                          <td className="px-3 py-1.5">
                            <div className="flex items-center gap-1.5 font-medium text-foreground">
                              <span className="max-w-[15rem] truncate" title={team.user.name}>{team.user.name}</span>
                              {team.user.official === false && (
                                <span className="shrink-0 rounded bg-muted px-1 text-[9px] font-normal text-muted-foreground">非正式</span>
                              )}
                            </div>
                            {team.user.organization && (
                              <div className="max-w-[15rem] truncate text-[11px] text-muted-foreground" title={team.user.organization}>
                                {team.user.organization}
                              </div>
                            )}
                          </td>
                          <td className="px-2 py-1.5 text-center font-mono text-sm font-bold text-foreground">{solvedRate}</td>
                          <td
                            className="px-2 py-1.5 text-center font-mono text-xs text-muted-foreground"
                            title={`罚时 ${Math.floor(row.penaltyMin / 60)} 小时 ${row.penaltyMin % 60} 分钟`}
                          >
                            {row.penaltyMin}
                          </td>
                          {row.cells.map((cell, pi) => (
                            <CellView key={pi} cell={cell} alias={model.problems[pi].alias} penaltyMin={model.getPenaltyMinutesTotal()} />
                          ))}
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-4 py-2 text-[11px] text-muted-foreground">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                  <span><span className="text-emerald-300">+</span> 通过（下方数字为赛时分钟）</span>
                  <span><Star className="mr-0.5 inline size-3 text-amber-300" />金框为 首杀（First Blood）</span>
                  <span><span className="text-rose-300">-n</span> 已提交 n 次未通过</span>
                  <span><span className="text-sky-300">蓝字 ?</span> 封榜期隐藏提交</span>
                </div>
                <span>罚时列为分钟数</span>
              </div>
            </Card>

            <Card className="shadow-sm">
              <CardHeader className="flex flex-row items-center justify-between py-3">
                <CardTitle className="text-sm font-medium">
                  实时提交流
                  <span className="ml-2 text-xs font-normal text-muted-foreground">
                    {board.isFrozen ? '封榜期间暂停展示新提交动态' : `截至 ${formatClock(timeMs)}`}
                  </span>
                </CardTitle>
                <Badge variant="secondary" className="font-mono text-xs">
                  {model.problems.length} 题
                </Badge>
              </CardHeader>
              <CardContent className="pt-0">
                {events.length === 0 ? (
                  <div className="py-6 text-center text-xs text-muted-foreground">当前时间点还没有提交记录</div>
                ) : (
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                    {events.map((ev) => (
                      <EventItem key={`${ev.rowIdx}-${ev.problemIdx}-${ev.seq}`} model={model} ev={ev} />
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        )}
      </main>
    </div>
  )
}

function CellView({ cell, alias, penaltyMin }: { cell: BoardCell; alias: string; penaltyMin: number }) {
  const base = 'px-1 py-1 text-center align-middle font-mono border-l border-border/40'

  if (cell.solved) {
    const pen = cell.solveMinutes + cell.failsBeforeAc * penaltyMin
    return (
      <td
        className={`${base} ${cell.isFirstBlood ? 'bg-emerald-500/25 ring-1 ring-inset ring-amber-400/80' : 'bg-emerald-500/15'} text-emerald-700 dark:text-emerald-300`}
        title={`${alias}：通过于 ${cell.solveMinutes} 分钟${cell.isFirstBlood ? '（首杀 First Blood）' : ''}，尝试 ${cell.tries} 次，该题罚时 ${pen} 分钟`}
      >
        <div className="leading-tight font-semibold">
          {cell.isFirstBlood && <Star className="mr-0.5 inline size-2.5 fill-amber-400 text-amber-400 dark:fill-amber-300 dark:text-amber-300" />}
          +{cell.tries > 1 ? cell.tries : ''}
        </div>
        <div className="text-[10px] leading-tight text-emerald-700/80 dark:text-emerald-300/80">{cell.solveMinutes}m</div>
        {cell.frozenAttempts > 0 && <div className="text-[9px] leading-none text-sky-600 dark:text-sky-300">+{cell.frozenAttempts}?</div>}
      </td>
    )
  }

  if (cell.tries > 0 || cell.frozenAttempts > 0) {
    return (
      <td
        className={`${base} ${cell.tries > 0 ? 'bg-rose-500/10' : ''} text-rose-700 dark:text-rose-300`}
        title={`${alias}：已尝试 ${cell.tries} 次未通过（其中计罚 ${cell.failsBeforeAc} 次）${cell.frozenAttempts ? `，封榜中另有 ${cell.frozenAttempts} 次提交` : ''}`}
      >
        {cell.tries > 0 && <div className="leading-tight">-{cell.tries}</div>}
        {cell.frozenAttempts > 0 && (
          <div className="text-[10px] leading-tight font-semibold text-sky-600 dark:text-sky-300">{cell.tries > 0 ? `+${cell.frozenAttempts}?` : `${cell.frozenAttempts}?`}</div>
        )}
      </td>
    )
  }

  return <td className={`${base} text-muted-foreground/30`}>-</td>
}

function EventItem({ model, ev }: { model: SrkModel; ev: CompiledEvent }) {
  const prob = model.problems[ev.problemIdx]
  const team = model.getTeam(ev.rowIdx)
  const vs = verdictStyle(ev.result, ev.isFirstBlood)
  return (
    <div className="flex items-center gap-2 rounded-md border border-border bg-muted/20 px-2.5 py-1.5 text-xs">
      <span className="font-mono text-[11px] text-muted-foreground">{formatClock(ev.ms)}</span>
      <span
        className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded border border-white/15 font-mono text-[11px] font-bold"
        style={{ backgroundColor: prob?.style?.backgroundColor || '#a1a1aa', color: contrastColor(prob?.style?.backgroundColor, prob?.style?.textColor) }}
      >
        {prob?.alias}
      </span>
      <span className="min-w-0 flex-1 truncate font-medium text-foreground" title={`${team?.user?.name}${team?.user?.organization ? ` · ${team.user.organization}` : ''}`}>
        {team?.user?.name}
      </span>
      <span className={`shrink-0 rounded border px-1.5 py-0.5 font-mono text-[10px] ${vs.cls}`}>{vs.label}</span>
    </div>
  )
}
