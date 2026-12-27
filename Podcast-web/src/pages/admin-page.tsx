import { useCallback, useEffect, useState } from 'react'
import { useTheme } from 'next-themes'
import { toast } from 'sonner'
import {
  ShieldCheck, ShieldAlert, Users, Trophy, Code2, Activity,
  Trash2, KeyRound, LogOut, RefreshCw, Monitor, Search, Moon, Sun, Box, Plus, Pencil, Play,
} from 'lucide-react'
import { api, type User } from '@/lib/api'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs'
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog'
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog'

interface AdminUser {
  id: number
  username: string
  created_at: string
  is_admin: boolean
  contest_count: number
  submission_count: number
}

interface AdminContest {
  id: number
  name: string
  creator_id: number
  creator_name: string | null
  created_at: string
  started_at: string | null
  scheduled_at?: string | null
  is_finished: number
  submission_count: number
  record_count: number
}

interface AdminOverview {
  stats: {
    users: number
    contests: number
    runningContests: number
    submissions: number
    versions: number
    records: number
  }
  machine: { user: { username: string } | null }
  system: {
    nodeVersion: string
    uptimeSeconds: number
    serverTime: string
    dbSizeBytes: number
  }
}

function parseUtc(str?: string | null): Date | null {
  if (!str) return null
  const s = String(str)
  return new Date(/Z$|[+-]\d{2}:\d{2}$/.test(s) ? s : s.replace(' ', 'T') + 'Z')
}

function formatDateTime(str?: string | null): string {
  const d = parseUtc(str)
  if (!d || isNaN(d.getTime())) return str || '-'
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function formatUptime(seconds: number): string {
  const s = Math.max(0, seconds)
  const d = Math.floor(s / 86400)
  const h = Math.floor((s % 86400) / 3600)
  const m = Math.floor((s % 3600) / 60)
  if (d > 0) return `${d} 天 ${h} 小时`
  if (h > 0) return `${h} 小时 ${m} 分钟`
  return `${m} 分钟`
}

function contestPhase(c: AdminContest): { label: string; variant: 'secondary' | 'outline' } {
  if (!c.started_at) return c.scheduled_at ? { label: '已预约', variant: 'secondary' } : { label: '未开始', variant: 'outline' }
  const start = parseUtc(c.started_at)
  if (!start) return { label: '已开赛', variant: 'secondary' }
  const ended = Date.now() >= start.getTime() + 300 * 60000
  return ended ? { label: '已结束', variant: 'outline' } : { label: '进行中', variant: 'secondary' }
}

function toLocalInputValue(sqlStr?: string | null): string {
  const d = parseUtc(sqlStr)
  if (!d || isNaN(d.getTime())) return ''
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

export function AdminPage() {
  const [currentUser, setCurrentUser] = useState<User | null>(null)
  const [via, setVia] = useState<'admin' | 'user'>('admin')
  const [authChecked, setAuthChecked] = useState(false)

  useEffect(() => {
    api<{ user: User | null; via?: 'admin' | 'user' }>('/api/admin/me')
      .then((d) => {
        setCurrentUser(d.user)
        setVia(d.via || 'admin')
      })
      .catch(() => setCurrentUser(null))
      .finally(() => setAuthChecked(true))
  }, [])

  async function logout() {
    try {
      await api('/api/admin/logout', { method: 'POST' })
    } finally {
      setCurrentUser(null)
    }
  }

  let content: React.ReactNode
  if (!authChecked) {
    content = (
      <div className="mx-auto mt-20 max-w-sm px-4">
        <Card className="p-6"><Skeleton className="h-64 w-full" /></Card>
      </div>
    )
  } else if (!currentUser) {
    content = (
      <AdminLogin
        onSuccess={(u) => {
          setVia('admin')
          setCurrentUser(u)
        }}
      />
    )
  } else {
    content = <AdminDashboard currentUser={currentUser} via={via} onLogout={logout} />
  }

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="sticky top-0 z-50 h-16 border-b border-border bg-background">
        <div className="mx-auto flex h-full max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <div className="flex items-center gap-3 font-mono text-sm font-medium">
            <Box className="size-4 shrink-0 stroke-[1.6]" />
            <span>哈基图的妙妙屋 · 管理后台</span>
          </div>
          <AdminHeaderActions />
        </div>
      </header>
      <div>{content}</div>
    </div>
  )
}

function AdminHeaderActions() {
  const { theme, setTheme } = useTheme()
  const isLight = theme === 'light'
  return (
    <div className="flex items-center gap-2">
      <Button variant="ghost" size="sm" asChild>
        <a href="./">返回前台</a>
      </Button>
      <Button
        variant="ghost"
        size="icon"
        onClick={() => setTheme(isLight ? 'dark' : 'light')}
        aria-label="切换主题"
        title="切换主题"
        className="size-9 shrink-0"
      >
        {isLight ? <Moon className="size-4" /> : <Sun className="size-4" />}
      </Button>
    </div>
  )
}

function AdminLogin({ onSuccess }: { onSuccess: (user: User) => void }) {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  async function submit() {
    if (!username.trim() || !password) {
      setError('用户名和密码不能为空')
      return
    }
    setLoading(true)
    setError('')
    try {
      const data = await api<{ success: boolean; user: User }>('/api/admin/login', {
        method: 'POST',
        body: { username: username.trim(), password },
      })
      if (data.success) {
        setPassword('')
        onSuccess(data.user)
      }
    } catch (e: any) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="mx-auto mt-20 w-full max-w-sm px-4">
      <Card className="shadow-sm">
        <CardHeader className="space-y-2 pb-4">
          <div className="flex items-center gap-2">
            <ShieldCheck className="size-5" />
            <CardTitle className="text-base">管理员后台登录</CardTitle>
          </div>
          <p className="text-xs text-muted-foreground">仅限管理员账号登录，与前台用户登录态相互独立。</p>
        </CardHeader>
        <CardContent>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault()
              submit()
            }}
          >
            <div className="space-y-2">
              <Label htmlFor="admin-login-username">管理员用户名</Label>
              <Input
                id="admin-login-username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="用户名"
                autoComplete="username"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="admin-login-password">密码</Label>
              <Input
                id="admin-login-password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="密码"
                autoComplete="current-password"
              />
            </div>
            {error && (
              <div className="flex items-center gap-2 rounded-md border border-destructive/20 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                <ShieldAlert className="size-3.5 shrink-0" />
                {error}
              </div>
            )}
            <Button type="submit" className="w-full" disabled={loading}>
              {loading ? '登录中...' : '登录后台'}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  )
}

function AdminDashboard({
  currentUser, via, onLogout,
}: { currentUser: User; via: 'admin' | 'user'; onLogout: () => void }) {
  const [overview, setOverview] = useState<AdminOverview | null>(null)
  const [users, setUsers] = useState<AdminUser[] | null>(null)
  const [contests, setContests] = useState<AdminContest[] | null>(null)
  const [userQuery, setUserQuery] = useState('')
  const [contestQuery, setContestQuery] = useState('')

  const [pwdTarget, setPwdTarget] = useState<AdminUser | null>(null)
  const [newPassword, setNewPassword] = useState('')
  const [deleteUserTarget, setDeleteUserTarget] = useState<AdminUser | null>(null)
  const [deleteContestTarget, setDeleteContestTarget] = useState<AdminContest | null>(null)
  const [contestFormOpen, setContestFormOpen] = useState(false)
  const [contestFormMode, setContestFormMode] = useState<'create' | 'edit'>('create')
  const [editingContestId, setEditingContestId] = useState<number | null>(null)
  const [formName, setFormName] = useState('')
  const [formSchedule, setFormSchedule] = useState('')
  const [formIsStarted, setFormIsStarted] = useState(false)
  const [formOriginalSchedule, setFormOriginalSchedule] = useState('')
  const [busy, setBusy] = useState(false)

  const loadAll = useCallback(async () => {
    try {
      const [o, u, c] = await Promise.all([
        api<AdminOverview>('/api/admin/overview'),
        api<{ users: AdminUser[] }>('/api/admin/users'),
        api<{ contests: AdminContest[] }>('/api/admin/contests'),
      ])
      setOverview(o)
      setUsers(u.users)
      setContests(c.contests)
    } catch (e: any) {
      toast.error('加载后台数据失败：' + e.message)
    }
  }, [])

  useEffect(() => {
    loadAll()
  }, [loadAll])

  async function toggleAdmin(u: AdminUser) {
    try {
      await api(`/api/admin/users/${u.id}/admin`, {
        method: 'POST',
        body: { is_admin: !u.is_admin },
      })
      toast.success(u.is_admin ? `已取消 ${u.username} 的管理员权限` : `已将 ${u.username} 设为管理员`)
      loadAll()
    } catch (e: any) {
      toast.error('操作失败：' + e.message)
    }
  }

  async function resetPassword() {
    if (!pwdTarget) return
    if (newPassword.length < 3) {
      toast.error('密码至少 3 个字符')
      return
    }
    setBusy(true)
    try {
      await api(`/api/admin/users/${pwdTarget.id}/password`, {
        method: 'POST',
        body: { password: newPassword },
      })
      toast.success(`已重置 ${pwdTarget.username} 的密码`)
      setPwdTarget(null)
      setNewPassword('')
    } catch (e: any) {
      toast.error('重置密码失败：' + e.message)
    } finally {
      setBusy(false)
    }
  }

  async function confirmDeleteUser() {
    if (!deleteUserTarget) return
    try {
      const res = await api<{ deletedContests: number }>(`/api/admin/users/${deleteUserTarget.id}`, { method: 'DELETE' })
      toast.success(
        res.deletedContests > 0
          ? `已删除用户，并清理其创建的 ${res.deletedContests} 场比赛`
          : '用户已删除'
      )
      loadAll()
    } catch (e: any) {
      toast.error('删除用户失败：' + e.message)
    } finally {
      setDeleteUserTarget(null)
    }
  }

  async function confirmDeleteContest() {
    if (!deleteContestTarget) return
    try {
      await api(`/api/admin/contests/${deleteContestTarget.id}`, { method: 'DELETE' })
      toast.success('比赛已删除')
      loadAll()
    } catch (e: any) {
      toast.error('删除比赛失败：' + e.message)
    } finally {
      setDeleteContestTarget(null)
    }
  }

  function openCreateContest() {
    setContestFormMode('create')
    setEditingContestId(null)
    setFormName('')
    setFormSchedule('')
    setFormIsStarted(false)
    setFormOriginalSchedule('')
    setContestFormOpen(true)
  }

  function openEditContest(c: AdminContest) {
    setContestFormMode('edit')
    setEditingContestId(c.id)
    setFormName(c.name)
    setFormSchedule(toLocalInputValue(c.scheduled_at))
    setFormOriginalSchedule(c.scheduled_at ? formatDateTime(c.scheduled_at) : '')
    setFormIsStarted(!!c.started_at)
    setContestFormOpen(true)
  }

  async function submitContestForm() {
    const name = formName.trim()
    if (!name) {
      toast.error('比赛名称不能为空')
      return
    }
    let scheduleIso: string | null = null
    if (formSchedule) {
      const d = new Date(formSchedule)
      if (isNaN(d.getTime())) {
        toast.error('预约时间无效')
        return
      }
      scheduleIso = d.toISOString()
    }

    setBusy(true)
    try {
      if (contestFormMode === 'create') {
        await api('/api/admin/contests', { method: 'POST', body: { name, scheduled_at: scheduleIso } })
        toast.success(scheduleIso ? '比赛已创建并设置预约开赛' : '比赛已创建')
      } else if (editingContestId !== null) {
        const body: Record<string, unknown> = { name }
        if (!formIsStarted) body.scheduled_at = scheduleIso
        await api(`/api/admin/contests/${editingContestId}`, { method: 'PUT', body })
        toast.success('比赛信息已保存')
      }
      setContestFormOpen(false)
      loadAll()
    } catch (e: any) {
      toast.error('保存失败：' + e.message)
    } finally {
      setBusy(false)
    }
  }

  async function startEditContestNow() {
    if (editingContestId === null) return
    setBusy(true)
    try {
      await api(`/api/admin/contests/${editingContestId}/start`, { method: 'POST' })
      toast.success('比赛已立即开始')
      setContestFormOpen(false)
      loadAll()
    } catch (e: any) {
      toast.error('开始失败：' + e.message)
    } finally {
      setBusy(false)
    }
  }

  async function releaseMachine() {
    try {
      await api('/api/admin/machine-status', { method: 'POST', body: { username: '' } })
      toast.success('已释放机器占用')
      loadAll()
    } catch (e: any) {
      toast.error('释放失败：' + e.message)
    }
  }

  const filteredUsers = (users || []).filter((u) =>
    u.username.toLowerCase().includes(userQuery.trim().toLowerCase())
  )
  const filteredContests = (contests || []).filter((c) => {
    const q = contestQuery.trim().toLowerCase()
    if (!q) return true
    return c.name.toLowerCase().includes(q) || (c.creator_name || '').toLowerCase().includes(q)
  })

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6">
      <Card className="mb-6 shadow-sm">
        <CardHeader className="flex flex-wrap items-center gap-3 py-4">
          <ShieldCheck className="size-5 text-foreground" />
          <CardTitle className="text-base font-semibold">管理员后台</CardTitle>
          <Badge variant="secondary" className="font-mono">{currentUser.username}</Badge>
          <div className="ml-auto flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={loadAll}>
              <RefreshCw className="size-3.5" /> 刷新数据
            </Button>
            {via === 'admin' && (
              <Button variant="outline" size="sm" onClick={onLogout}>
                <LogOut className="size-4" /> 退出登录
              </Button>
            )}
          </div>
        </CardHeader>
      </Card>

      <Tabs defaultValue="overview">
        <TabsList className="mb-5">
          <TabsTrigger value="overview">概览</TabsTrigger>
          <TabsTrigger value="users">用户管理{users ? ` (${users.length})` : ''}</TabsTrigger>
          <TabsTrigger value="contests">比赛管理{contests ? ` (${contests.length})` : ''}</TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="space-y-5">
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <StatCard icon={<Users className="size-4" />} label="注册用户" value={overview?.stats.users} sub={`管理员可在用户管理中设置`} />
            <StatCard icon={<Trophy className="size-4" />} label="比赛总数" value={overview?.stats.contests} sub={`进行中 ${overview?.stats.runningContests ?? 0} 场`} />
            <StatCard icon={<Code2 className="size-4" />} label="代码提交" value={overview?.stats.submissions} sub={`历史版本 ${overview?.stats.versions ?? 0} 个`} />
            <StatCard icon={<Activity className="size-4" />} label="判题记录" value={overview?.stats.records} sub="ACM 罚时统计记录" />
          </div>

          <div className="grid gap-5 md:grid-cols-2">
            <Card className="shadow-sm">
              <CardHeader className="flex flex-row items-center gap-2 py-4">
                <Monitor className="size-4" />
                <CardTitle className="text-sm">机器占用</CardTitle>
              </CardHeader>
              <CardContent className="flex items-center justify-between gap-3">
                <div className="text-sm">
                  {overview?.machine.user ? (
                    <>当前占机人：<Badge variant="secondary">{overview.machine.user.username}</Badge></>
                  ) : (
                    <span className="text-muted-foreground">当前机器空闲，无人占用</span>
                  )}
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={!overview?.machine.user}
                  onClick={releaseMachine}
                >
                  强制释放
                </Button>
              </CardContent>
            </Card>

            <Card className="shadow-sm">
              <CardHeader className="py-4">
                <CardTitle className="text-sm">服务状态</CardTitle>
              </CardHeader>
              <CardContent className="space-y-1.5 text-xs text-muted-foreground">
                <div>运行时长：{overview ? formatUptime(overview.system.uptimeSeconds) : '-'}</div>
                <div>
                  Node 版本：{overview?.system.nodeVersion || '-'} · 数据库大小：
                  {overview ? (overview.system.dbSizeBytes / 1024).toFixed(1) + ' KB' : '-'}
                </div>
                <div>服务器时间：{formatDateTime(overview?.system.serverTime)}</div>
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        <TabsContent value="users" className="space-y-4">
          <div className="relative max-w-xs">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
            <Input
              className="pl-8"
              placeholder="搜索用户名..."
              value={userQuery}
              onChange={(e) => setUserQuery(e.target.value)}
            />
          </div>
          <Card className="shadow-sm">
            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border text-left text-xs text-muted-foreground">
                      <th className="px-4 py-3 font-medium">ID</th>
                      <th className="px-4 py-3 font-medium">用户名</th>
                      <th className="px-4 py-3 font-medium">角色</th>
                      <th className="px-4 py-3 font-medium">比赛 / 提交</th>
                      <th className="px-4 py-3 font-medium">注册时间</th>
                      <th className="px-4 py-3 text-right font-medium">操作</th>
                    </tr>
                  </thead>
                  <tbody>
                    {users === null && (
                      <tr><td colSpan={6} className="px-4 py-10 text-center text-muted-foreground">加载中...</td></tr>
                    )}
                    {users !== null && filteredUsers.length === 0 && (
                      <tr><td colSpan={6} className="px-4 py-10 text-center text-muted-foreground">没有匹配的用户</td></tr>
                    )}
                    {filteredUsers.map((u) => {
                      const isSelf = u.id === currentUser.id
                      return (
                        <tr key={u.id} className="border-b border-border last:border-0 hover:bg-accent/30">
                          <td className="px-4 py-3 font-mono text-xs text-muted-foreground">{u.id}</td>
                          <td className="px-4 py-3 font-medium">
                            {u.username}
                            {isSelf && <span className="ml-1.5 text-xs text-muted-foreground">(我)</span>}
                          </td>
                          <td className="px-4 py-3">
                            {u.is_admin ? <Badge>管理员</Badge> : <Badge variant="outline">普通用户</Badge>}
                          </td>
                          <td className="px-4 py-3 text-xs text-muted-foreground">
                            {u.contest_count} 场 / {u.submission_count} 次
                          </td>
                          <td className="px-4 py-3 text-xs text-muted-foreground">{formatDateTime(u.created_at)}</td>
                          <td className="px-4 py-3">
                            <div className="flex flex-wrap justify-end gap-1.5">
                              <Button
                                variant="outline"
                                size="xs"
                                disabled={u.is_admin && !isSelf}
                                title={u.is_admin && !isSelf ? '不能重置其他管理员的密码' : undefined}
                                onClick={() => { setPwdTarget(u); setNewPassword('') }}
                              >
                                <KeyRound /> 重置密码
                              </Button>
                              <Button
                                variant="outline"
                                size="xs"
                                disabled={isSelf}
                                title={isSelf ? '不能取消自己的管理员权限' : undefined}
                                onClick={() => toggleAdmin(u)}
                              >
                                {u.is_admin ? '取消管理员' : '设为管理员'}
                              </Button>
                              <Button
                                variant="destructive"
                                size="xs"
                                disabled={isSelf}
                                onClick={() => setDeleteUserTarget(u)}
                              >
                                <Trash2 /> 删除
                              </Button>
                            </div>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="contests" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative w-full max-w-xs">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
              <Input
                className="pl-8"
                placeholder="搜索比赛名或创建者..."
                value={contestQuery}
                onChange={(e) => setContestQuery(e.target.value)}
              />
            </div>
            <Button size="sm" onClick={openCreateContest}>
              <Plus className="size-4" /> 新建 / 预约比赛
            </Button>
          </div>
          <Card className="shadow-sm">
            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border text-left text-xs text-muted-foreground">
                      <th className="px-4 py-3 font-medium">ID</th>
                      <th className="px-4 py-3 font-medium">比赛名称</th>
                      <th className="px-4 py-3 font-medium">创建者</th>
                      <th className="px-4 py-3 font-medium">状态</th>
                      <th className="px-4 py-3 font-medium">代码 / 记录</th>
                      <th className="px-4 py-3 font-medium">创建时间</th>
                      <th className="px-4 py-3 text-right font-medium">操作</th>
                    </tr>
                  </thead>
                  <tbody>
                    {contests === null && (
                      <tr><td colSpan={7} className="px-4 py-10 text-center text-muted-foreground">加载中...</td></tr>
                    )}
                    {contests !== null && filteredContests.length === 0 && (
                      <tr><td colSpan={7} className="px-4 py-10 text-center text-muted-foreground">没有匹配的比赛</td></tr>
                    )}
                    {filteredContests.map((c) => {
                      const phase = contestPhase(c)
                      return (
                        <tr key={c.id} className="border-b border-border last:border-0 hover:bg-accent/30">
                          <td className="px-4 py-3 font-mono text-xs text-muted-foreground">{c.id}</td>
                          <td className="px-4 py-3 font-medium">
                            <a
                              href={`acm-groupwork.html#contest/${c.id}`}
                              className="hover:underline underline-offset-4"
                            >
                              {c.name}
                            </a>
                          </td>
                          <td className="px-4 py-3 text-xs text-muted-foreground">{c.creator_name || '未知'}</td>
                          <td className="px-4 py-3">
                            <Badge variant={phase.variant}>{phase.label}</Badge>
                            {c.scheduled_at && (
                              <div className="mt-1 whitespace-nowrap text-[11px] text-muted-foreground" title={`预约开赛时间：${formatDateTime(c.scheduled_at)}`}>
                                预约 {formatDateTime(c.scheduled_at).slice(5)}
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-3 text-xs text-muted-foreground">
                            {c.submission_count} / {c.record_count}
                          </td>
                          <td className="px-4 py-3 text-xs text-muted-foreground">{formatDateTime(c.created_at)}</td>
                          <td className="px-4 py-3 text-right">
                            <div className="flex justify-end gap-1.5">
                              <Button variant="outline" size="xs" onClick={() => openEditContest(c)}>
                                <Pencil /> 编辑
                              </Button>
                              <Button variant="destructive" size="xs" onClick={() => setDeleteContestTarget(c)}>
                                <Trash2 /> 删除
                              </Button>
                            </div>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      <Dialog open={!!pwdTarget} onOpenChange={(open) => { if (!open) setPwdTarget(null) }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>重置密码</DialogTitle>
            <DialogDescription>
              为用户 <span className="font-medium text-foreground">{pwdTarget?.username}</span> 设置新密码，至少 3 个字符。
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => { e.preventDefault(); resetPassword() }}
            className="space-y-4"
          >
            <div className="space-y-2">
              <Label htmlFor="reset-pwd-input">新密码</Label>
              <Input
                id="reset-pwd-input"
                type="text"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="输入新密码"
                autoFocus
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setPwdTarget(null)}>取消</Button>
              <Button type="submit" disabled={busy}>{busy ? '提交中...' : '确认重置'}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!deleteUserTarget} onOpenChange={(open) => { if (!open) setDeleteUserTarget(null) }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>确认删除用户？</AlertDialogTitle>
            <AlertDialogDescription>
              将永久删除用户「{deleteUserTarget?.username}」及其代码提交记录。
              {deleteUserTarget && deleteUserTarget.contest_count > 0 &&
                ` 该用户创建的 ${deleteUserTarget.contest_count} 场比赛及其所有数据也会一并删除。`}
              此操作不可恢复。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={confirmDeleteUser}>确认删除</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Dialog open={contestFormOpen} onOpenChange={(open) => { if (!open) setContestFormOpen(false) }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{contestFormMode === 'create' ? '新建 / 预约比赛' : '编辑比赛信息'}</DialogTitle>
            <DialogDescription>
              {contestFormMode === 'create'
                ? '填写比赛名称；选择预约时间后，服务器会在到点时自动开始比赛。'
                : '可修改比赛名称，或调整/取消预约开赛时间。'}
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => { e.preventDefault(); submitContestForm() }}
            className="space-y-4"
          >
            <div className="space-y-2">
              <Label htmlFor="contest-form-name">比赛名称</Label>
              <Input
                id="contest-form-name"
                value={formName}
                onChange={(e) => setFormName(e.target.value)}
                placeholder="例如：沈阳26cc"
                autoFocus
              />
            </div>
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label htmlFor="contest-form-schedule">预约开赛时间（本地时间）</Label>
                {!formIsStarted && formSchedule && (
                  <Button type="button" variant="ghost" size="xs" onClick={() => setFormSchedule('')}>
                    清空预约
                  </Button>
                )}
              </div>
              <Input
                id="contest-form-schedule"
                type="datetime-local"
                value={formSchedule}
                disabled={formIsStarted}
                onChange={(e) => setFormSchedule(e.target.value)}
              />
              <p className="text-xs text-muted-foreground">
                {formIsStarted
                  ? '比赛已经开始，不能再设置预约时间。'
                  : formSchedule
                    ? '到设定时间将自动开赛（每 3 秒检查一次），也可在下方手动立即开始。'
                    : '留空则不预约，比赛保持未开始状态。'}
                {contestFormMode === 'edit' && formOriginalSchedule && !formIsStarted && ` 当前已预约：${formOriginalSchedule}`}
              </p>
            </div>
            <DialogFooter className="sm:justify-between">
              <div>
                {contestFormMode === 'edit' && !formIsStarted && (
                  <Button type="button" variant="secondary" disabled={busy} onClick={startEditContestNow}>
                    <Play className="size-3.5" /> 立即开始比赛
                  </Button>
                )}
              </div>
              <div className="flex gap-2">
                <Button type="button" variant="outline" onClick={() => setContestFormOpen(false)}>取消</Button>
                <Button type="submit" disabled={busy}>{busy ? '提交中...' : contestFormMode === 'create' ? '确认创建' : '保存修改'}</Button>
              </div>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!deleteContestTarget} onOpenChange={(open) => { if (!open) setDeleteContestTarget(null) }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>确认删除比赛？</AlertDialogTitle>
            <AlertDialogDescription>
              将永久删除比赛「{deleteContestTarget?.name}」以及其中的所有代码、版本和判题记录，此操作不可恢复。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={confirmDeleteContest}>确认删除</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

function StatCard({
  icon, label, value, sub,
}: { icon: React.ReactNode; label: string; value?: number; sub?: string }) {
  return (
    <Card className="shadow-sm">
      <CardContent className="p-5">
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          {icon} {label}
        </div>
        <div className="mt-2 font-mono text-3xl font-semibold">{value ?? '-'}</div>
        {sub && <div className="mt-1.5 text-xs text-muted-foreground">{sub}</div>}
      </CardContent>
    </Card>
  )
}
