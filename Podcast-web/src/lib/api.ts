export interface User {
  id: number
  username: string
  created_at?: string
  is_admin?: boolean
}

export interface Contest {
  id: number
  name: string
  creator_id: number
  creator_name?: string
  created_at: string
  is_finished?: number
  started_at?: string | null
  scheduled_at?: string | null
  duration_minutes?: number
  problem_count?: number
  team_name?: string
  statement_pdf?: string | null
  has_srk?: number
}

export interface Submission {
  id: number
  user_id: number
  username: string
  contest_id: number
  problem: string
  code: string
  updated_at: string
}

export interface SubmissionVersion {
  id: number
  code: string
  name?: string
  created_at: string
}

export interface ProblemScore {
  problem: string
  solved: boolean
  status: string | null
  attempts: number
  waCount: number
  acMinutes: number
  penalty: number
}

export interface RecordView {
  id: number
  problem: string
  status: string
  created_at: string
  creator_name: string
  counted: boolean
  note: string
  penalty?: number
  code?: string
  screenshots?: string[]
}

export interface Scoreboard {
  contestId: number
  startAt: string | null
  endsAt: string | null
  durationMinutes: number
  phase: 'not_started' | 'running' | 'ended'
  remainingSeconds: number
  serverNow: string
  solvedCount: number
  totalProblems: number
  totalPenalty: number
  problems: ProblemScore[]
  records: RecordView[]
}

export interface Activity {
  id: number
  contest_id: number
  user_id: number
  username: string
  problem: string
  action: string
  created_at: string
}

export async function api<T = any>(path: string, options: { method?: string; body?: unknown; signal?: AbortSignal } = {}): Promise<T> {
  const { method = 'GET', body } = options
  const res = await fetch(path, {
    method,
    signal: options.signal,
    headers: { 'Content-Type': 'application/json' },
    credentials: 'same-origin',
    body: body !== undefined ? JSON.stringify(body) : undefined,
  })
  const data = await res.json()
  if (!res.ok) {
    throw new Error(data.error || '请求失败')
  }
  if (path === '/api/logout') {
    try {
      for (const key of Object.keys(sessionStorage)) {
        if (key.startsWith('vp-draft:')) sessionStorage.removeItem(key)
      }
    } catch { /* Storage may be disabled. */ }
  }
  return data as T
}

export function timeAgo(dateStr: string): string {
  const now = new Date()
  let date = new Date(dateStr + 'Z')
  if (isNaN(date.getTime())) date = new Date(dateStr)
  const diff = Math.floor((now.getTime() - date.getTime()) / 1000)
  if (diff < 60) return '刚刚'
  if (diff < 3600) return Math.floor(diff / 60) + '分钟前'
  if (diff < 86400) return Math.floor(diff / 3600) + '小时前'
  if (diff < 604800) return Math.floor(diff / 86400) + '天前'
  return date.toLocaleDateString('zh-CN')
}

function parseRecordTime(str?: string | null): Date | null {
  if (!str) return null
  if (/Z$|[+-]\d{2}:\d{2}$/.test(str)) return new Date(str)
  return new Date(str.replace(' ', 'T') + 'Z')
}

export function formatRecordTime(str?: string | null): string {
  const date = parseRecordTime(str)
  if (!date || isNaN(date.getTime())) return str || ''
  const pad = (n: number) => (n < 10 ? '0' + n : String(n))
  return `${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

export function formatPenalty(minutes?: number | null): string {
  const total = Math.max(0, minutes || 0)
  if (total === 0) return '0 分钟'
  const h = Math.floor(total / 60)
  const m = total % 60
  if (h === 0) return `${m} 分钟`
  return `${h} 小时${m ? ` ${m} 分` : ''}`
}

export function formatClock(seconds: number): string {
  const total = Math.max(0, seconds || 0)
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  const pad = (n: number) => (n < 10 ? '0' + n : String(n))
  return `${pad(h)}:${pad(m)}:${pad(s)}`
}
