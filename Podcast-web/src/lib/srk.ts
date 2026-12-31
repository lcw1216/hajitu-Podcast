export interface SrkSolution {
  result: string
  time: [number, string?]
}

export interface SrkStatus {
  result: string | null
  time?: [number, string?]
  tries?: number
  solutions?: SrkSolution[]
}

export interface SrkProblem {
  alias: string
  title?: string
  link?: string
  statistics?: { accepted?: number; submitted?: number }
  style?: { backgroundColor?: string; textColor?: string }
}

export interface SrkUser {
  name: string
  id?: string
  organization?: string
  official?: boolean
  teamMembers?: Array<{ name: string }>
}

export interface SrkRow {
  user: SrkUser
  score?: { value: number; time: [number, string?] }
  statuses: SrkStatus[]
}

export interface SrkData {
  type?: string
  version?: string
  contest: {
    title?: string | Record<string, string>
    startAt?: string
    duration: [number, string?]
    frozenDuration?: [number, string?]
  }
  problems: SrkProblem[]
  series?: Array<{
    title?: string
    segments?: Array<{ title: string; style?: string }>
    rule?: { preset?: string; options?: { count?: { value?: number[] } } }
  }>
  rows: SrkRow[]
  sorter?: {
    algorithm?: string
    config?: {
      noPenaltyResults?: Array<string | null>
      penalty?: [number, string?]
      timePrecision?: string
      timeRounding?: string
    }
  }
}

const UNIT_MS: Record<string, number> = {
  ms: 1,
  s: 1000,
  min: 60 * 1000,
  m: 60 * 1000,
  h: 3600 * 1000,
}

export function toMs(pair?: [number, string?]): number {
  if (!pair) return 0
  const unit = pair[1] || 'ms'
  return pair[0] * (UNIT_MS[unit] ?? 1)
}

export interface CompiledSubmission {
  ms: number
  result: string
  isSolve: boolean
  isFirstBlood: boolean
  countsPenalty: boolean
}

export interface CompiledEvent {
  ms: number
  seq: number
  rowIdx: number
  problemIdx: number
  result: string
  isSolve: boolean
  isFirstBlood: boolean
}

export interface BoardCell {
  solved: boolean
  isFirstBlood: boolean
  solveMinutes: number
  failsBeforeAc: number
  tries: number
  frozenAttempts: number
}

export interface ComputedRow {
  rowIdx: number
  rank: number
  solved: number
  penaltyMin: number
  lastAcMs: number
  cells: BoardCell[]
  hasFrozen: boolean
}

export interface BoardState {
  rows: ComputedRow[]
  probAccepted: number[]
  probFirstBlood: string[]
  effectiveMs: number
  isFrozen: boolean
}

export class SrkModel {
  readonly data: SrkData
  readonly durationMs: number
  readonly frozenDurationMs: number
  readonly freezeStartMs: number
  readonly penaltyMs: number
  readonly noPenalty: Set<string | null>
  readonly problems: SrkProblem[]
  readonly teams: Array<{
    rowIdx: number
    official: boolean
    submissions: CompiledSubmission[][]
  }>
  readonly events: CompiledEvent[]
  private readonly probFirstBloodMs: Array<number | null>
  private readonly probUsesFbCode: boolean[]
  private readonly roundAcMs: (ms: number) => number

  constructor(data: SrkData) {
    if (!data || !Array.isArray(data.rows) || !Array.isArray(data.problems) || !data.contest) {
      throw new Error('不是有效的 .srk.json 排行榜文件（缺少 contest / problems / rows 字段）')
    }
    this.data = data
    this.problems = data.problems
    this.durationMs = toMs(data.contest.duration) || 5 * 3600 * 1000
    this.frozenDurationMs = Math.min(this.durationMs, Math.max(0, toMs(data.contest.frozenDuration)))
    this.freezeStartMs = this.durationMs - this.frozenDurationMs

    const cfg = data.sorter?.config || {}
    this.penaltyMs = cfg.penalty ? toMs(cfg.penalty) : 20 * 60000
    this.noPenalty = new Set<string | null>(cfg.noPenaltyResults || ['CE'])
    this.noPenalty.add('AC')
    this.noPenalty.add('FB')

    const precision = cfg.timePrecision || 'min'
    const rounding = cfg.timeRounding || 'floor'
    this.roundAcMs = (rawMs: number) => {
      if (precision === 's' || precision === 'sec' || precision === 'second') {
        return rounding === 'ceil' ? Math.ceil(rawMs / 1000) * 1000 : Math.floor(rawMs / 1000) * 1000
      }
      if (precision === 'min' || precision === 'minute') {
        return rounding === 'ceil' ? Math.ceil(rawMs / 60000) * 60000 : Math.floor(rawMs / 60000) * 60000
      }
      return rawMs
    }

    this.probFirstBloodMs = this.problems.map(() => null)
    this.probUsesFbCode = this.problems.map(() => false)
    for (const row of data.rows) {
      ;(row.statuses || []).forEach((st, p) => {
        for (const s of st.solutions || []) {
          if (s.result === 'FB') this.probUsesFbCode[p] = true
        }
      })
    }

    for (let rowIdx = 0; rowIdx < data.rows.length; rowIdx++) {
      const stArr = data.rows[rowIdx].statuses || []
      for (let p = 0; p < this.problems.length; p++) {
        for (const s of stArr[p]?.solutions || []) {
          if (s.result === 'AC' || s.result === 'FB') {
            const ms = toMs(s.time)
            if (this.probFirstBloodMs[p] === null || ms < this.probFirstBloodMs[p]!) {
              this.probFirstBloodMs[p] = ms
            }
          }
        }
      }
    }

    const events: CompiledEvent[] = []
    let seq = 0

    this.teams = data.rows.map((row, rowIdx) => {
      const submissions: CompiledSubmission[][] = []
      for (let p = 0; p < this.problems.length; p++) {
        const rawList = row.statuses?.[p]?.solutions || []
        const list = rawList.map((s) => {
          const ms = toMs(s.time)
          const isSolve = s.result === 'AC' || s.result === 'FB'
          const isFirstBlood = isSolve && (
            s.result === 'FB' ||
            (!this.probUsesFbCode[p] && this.probFirstBloodMs[p] !== null && ms <= this.probFirstBloodMs[p]!)
          )
          return {
            ms,
            result: s.result,
            isSolve,
            isFirstBlood,
            countsPenalty: !this.noPenalty.has(s.result),
          }
        }).sort((a, b) => a.ms - b.ms)

        for (const item of list) {
          events.push({
            ms: item.ms,
            seq: seq++,
            rowIdx,
            problemIdx: p,
            result: item.result,
            isSolve: item.isSolve,
            isFirstBlood: item.isFirstBlood,
          })
        }
        submissions.push(list)
      }
      return {
        rowIdx,
        official: row.user?.official !== false,
        submissions,
      }
    })

    events.sort((a, b) => a.ms - b.ms || a.seq - b.seq)
    this.events = events
  }

  getTeam(rowIdx: number): SrkRow {
    return this.data.rows[rowIdx]
  }

  getTeamName(rowIdx: number): string {
    return this.data.rows[rowIdx]?.user?.name || `队伍 ${rowIdx + 1}`
  }

  getTitle(): string {
    const t = this.data.contest.title
    if (!t) return '排行榜回放'
    if (typeof t === 'string') return t
    return t['zh-CN'] || t.zh || t.fallback || Object.values(t)[0] || '排行榜回放'
  }

  getPenaltyMinutesTotal(): number {
    return Math.round(this.penaltyMs / 60000)
  }

  getMedalThresholds(): number[] | null {
    const s0 = this.data.series?.[0]
    if (!s0?.rule || s0.rule.preset !== 'ICPC') return null
    const v = s0.rule.options?.count?.value
    return Array.isArray(v) && v.length >= 2 ? v : null
  }

  computeAt(timeMs: number, opts: { freezeEnabled: boolean; officialOnly: boolean }): BoardState {
    const t = Math.max(0, Math.min(this.durationMs, timeMs))
    const isFrozen = opts.freezeEnabled && this.frozenDurationMs > 0 && t >= this.freezeStartMs && t < this.durationMs
    const effMs = isFrozen ? this.freezeStartMs : t
    const penaltyMinUnit = this.getPenaltyMinutesTotal()

    const rows: ComputedRow[] = []
    const probAccepted = new Array(this.problems.length).fill(0)

    for (const team of this.teams) {
      if (opts.officialOnly && !team.official) continue

      let solved = 0
      let penaltyMin = 0
      let lastAcMs = 0
      let hasFrozen = false
      const cells: BoardCell[] = []

      for (let p = 0; p < this.problems.length; p++) {
        const list = team.submissions[p]
        let isSolved = false
        let isFb = false
        let solveMin = 0
        let solveMs = 0
        let fails = 0
        let tries = 0
        let frozenAttempts = 0

        for (const s of list) {
          if (s.ms <= effMs) {
            if (isSolved) continue
            tries++
            if (s.isSolve) {
              isSolved = true
              isFb = s.isFirstBlood
              solveMs = this.roundAcMs(s.ms)
              solveMin = Math.floor(solveMs / 60000)
            } else if (s.countsPenalty) {
              fails++
            }
          } else if (s.ms <= t) {
            frozenAttempts++
            hasFrozen = true
          }
        }

        if (isSolved) {
          solved++
          penaltyMin += solveMin + fails * penaltyMinUnit
          if (solveMs > lastAcMs) lastAcMs = solveMs
          probAccepted[p]++
        }

        cells.push({
          solved: isSolved,
          isFirstBlood: isSolved && isFb,
          solveMinutes: solveMin,
          failsBeforeAc: fails,
          tries,
          frozenAttempts,
        })
      }

      rows.push({
        rowIdx: team.rowIdx,
        rank: 0,
        solved,
        penaltyMin,
        lastAcMs,
        cells,
        hasFrozen,
      })
    }

    rows.sort((a, b) => {
      if (b.solved !== a.solved) return b.solved - a.solved
      if (a.penaltyMin !== b.penaltyMin) return a.penaltyMin - b.penaltyMin
      return a.rowIdx - b.rowIdx
    })

    rows.forEach((r, i) => { r.rank = i + 1 })

    const probFirstBlood: string[] = this.probFirstBloodMs.map((ms, p) => {
      if (ms === null || ms > effMs) return ''
      for (const team of this.teams) {
        if (opts.officialOnly && !team.official) continue
        const firstSolve = team.submissions[p].find((s) => s.isSolve)
        if (firstSolve && firstSolve.ms === ms) {
          return this.getTeamName(team.rowIdx)
        }
      }
      return ''
    })

    return { rows, probAccepted, probFirstBlood, effectiveMs: effMs, isFrozen }
  }

  // With freezing disabled the standings only change at submission times.
  private eventIndex(ms: number): number {
    let lo = 0, hi = this.events.length
    while (lo < hi) {
      const mid = (lo + hi) >>> 1
      if (this.events[mid].ms <= ms) lo = mid + 1
      else hi = mid
    }
    return lo
  }

  nextSubmission(ms: number): number | undefined {
    return this.events[this.eventIndex(ms)]?.ms
  }

  standingsTime(ms: number): number {
    const lo = this.eventIndex(ms)
    return lo ? this.events[lo - 1].ms : 0
  }

  jumpEvent(fromMs: number, dir: 1 | -1): number | null {
    const list = this.events
    if (!list.length) return null
    if (dir === 1) {
      for (const e of list) {
        if (e.ms > fromMs + 1) return Math.min(this.durationMs, e.ms + 1)
      }
      return this.durationMs
    }
    for (let i = list.length - 1; i >= 0; i--) {
      if (list[i].ms < fromMs - 1) return Math.max(0, list[i].ms)
    }
    return 0
  }
}

export function formatClock(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000))
  const h = Math.floor(totalSec / 3600)
  const m = Math.floor((totalSec % 3600) / 60)
  const s = totalSec % 60
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${pad(h)}:${pad(m)}:${pad(s)}`
}
