import { useCallback, useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import { Plus, Trash2, LogOut, ChevronDown, Folder, FolderOpen } from 'lucide-react'
import { api, timeAgo, type Contest, type User } from '@/lib/api'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog'

interface Props {
  currentUser: User
  onLogout: () => void
  onNavigate: (hash: string) => void
}

function contestLocalYear(createdAt: string): number {
  const s = String(createdAt || '').trim()
  const d = new Date(/Z$|[+-]\d{2}:\d{2}$/.test(s) ? s : s.replace(' ', 'T') + 'Z')
  if (!isNaN(d.getTime())) return d.getFullYear()
  const m = s.match(/^(\d{4})/)
  return m ? Number(m[1]) : 0
}

export function LobbyView({ currentUser, onLogout, onNavigate }: Props) {
  const [contests, setContests] = useState<Contest[] | null>(null)
  const [createOpen, setCreateOpen] = useState(false)
  const [newName, setNewName] = useState('')
  const [createError, setCreateError] = useState('')
  const [deleteTarget, setDeleteTarget] = useState<Contest | null>(null)
  const [openYears, setOpenYears] = useState<Record<number, boolean>>({})

  const load = useCallback(async () => {
    try {
      const data = await api<{ contests: Contest[] }>('/api/contests')
      setContests(data.contests || [])
    } catch (e: any) {
      toast.error('加载比赛失败：' + e.message)
      setContests([])
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  async function createContest() {
    const name = newName.trim()
    if (!name) {
      setCreateError('比赛名不能为空')
      return
    }
    try {
      const data = await api<{ success: boolean; contest: Contest }>('/api/contests', {
        method: 'POST',
        body: { name },
      })
      if (data.success) {
        setCreateOpen(false)
        setNewName('')
        setCreateError('')
        onNavigate(`contest/${data.contest.id}`)
      }
    } catch (e: any) {
      setCreateError(e.message)
    }
  }

  async function confirmDelete() {
    if (!deleteTarget) return
    const target = deleteTarget
    setDeleteTarget(null)
    try {
      await api(`/api/contests/${target.id}`, { method: 'DELETE' })
      toast.success('比赛已删除')
      load()
    } catch (e: any) {
      toast.error('删除失败：' + e.message)
    }
  }

  async function logout() {
    try {
      await api('/api/logout', { method: 'POST' })
    } finally {
      onLogout()
    }
  }

  const isAdmin = !!currentUser.is_admin

  const yearGroups = useMemo(() => {
    const map = new Map<number, Contest[]>()
    const list = [...(contests || [])].sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))
    for (const c of list) {
      const y = contestLocalYear(c.created_at)
      const bucket = map.get(y)
      if (bucket) bucket.push(c)
      else map.set(y, [c])
    }
    return [...map.entries()]
      .sort((a, b) => b[0] - a[0])
      .map(([year, items]) => ({ year, items }))
  }, [contests])

  return (
    <div className="mx-auto w-full max-w-4xl space-y-4 px-4 py-8 sm:px-6">
      <Card className="shadow-sm">
        <CardHeader className="flex flex-wrap items-center gap-3">
          <CardTitle className="text-base font-semibold">比赛大厅</CardTitle>
          <Badge variant="secondary" className="font-mono">{currentUser.username}</Badge>
          <div className="ml-auto flex items-center gap-2">
            {isAdmin && (
              <Button size="sm" onClick={() => { setNewName(''); setCreateError(''); setCreateOpen(true) }}>
                <Plus className="size-4" /> 创建新比赛
              </Button>
            )}
            <Button variant="outline" size="sm" onClick={logout}>
              <LogOut className="size-4" /> 退出登录
            </Button>
          </div>
        </CardHeader>
        {(contests === null || contests.length === 0) && (
          <CardContent className="pb-6 text-center text-sm text-muted-foreground">
            {contests === null
              ? '加载中...'
              : isAdmin ? '暂无比赛，点击上方按钮创建一个吧' : '暂无比赛'}
          </CardContent>
        )}
      </Card>

      {yearGroups.map((g) => {
        const isOpen = !!openYears[g.year]
        const newest = g.items[0]
        return (
          <Card key={g.year} className={`shadow-sm transition-colors ${isOpen ? 'ring-1 ring-primary/30' : ''}`}>
            <button
              type="button"
              aria-expanded={isOpen}
              onClick={() => setOpenYears((prev) => ({ ...prev, [g.year]: !prev[g.year] }))}
              className="flex w-full cursor-pointer items-center gap-4 px-5 py-5 text-left transition-colors hover:bg-accent/50 sm:px-6 sm:py-6"
            >
              <div className={`flex size-11 shrink-0 items-center justify-center rounded-lg border ${isOpen ? 'border-primary/40 bg-primary/10 text-primary' : 'border-border bg-muted/40 text-muted-foreground'}`}>
                {isOpen ? <FolderOpen className="size-6" /> : <Folder className="size-6" />}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-baseline gap-2">
                  <span className="font-mono text-2xl font-bold tracking-tight text-foreground sm:text-3xl">{g.year}</span>
                  <span className="text-sm text-muted-foreground">年比赛板块</span>
                </div>
                {newest && (
                  <div className="mt-1 text-xs text-muted-foreground">
                    共收录 {g.items.length} 场比赛 · 最近创建：{timeAgo(newest.created_at)}
                  </div>
                )}
              </div>
              <div className="flex shrink-0 items-center gap-3">
                <Badge variant="secondary" className="px-2.5 py-0.5 font-mono text-sm">{g.items.length} 场</Badge>
                <span className="hidden text-xs text-muted-foreground sm:inline">{isOpen ? '点击收起' : '点击展开'}</span>
                <ChevronDown className={`size-5 text-muted-foreground transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`} />
              </div>
            </button>
            {isOpen && (
              <div className="space-y-2.5 border-t border-border bg-muted/10 p-4 sm:p-5">
                {g.items.map((c) => (
                  <div
                    key={c.id}
                    onClick={() => onNavigate(`contest/${c.id}`)}
                    className="flex cursor-pointer flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-card p-4 transition-colors hover:bg-accent/50"
                  >
                    <div className="min-w-0">
                      <div className="truncate text-[15px] font-medium text-foreground">{c.name}</div>
                      <div className="mt-0.5 text-xs text-muted-foreground">
                        创建者：{c.creator_name || '未知'} · {timeAgo(c.created_at)}
                      </div>
                    </div>
                    {isAdmin && (
                      <Button
                        variant="destructive"
                        size="xs"
                        onClick={(e) => {
                          e.stopPropagation()
                          setDeleteTarget(c)
                        }}
                      >
                        <Trash2 /> 删除
                      </Button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </Card>
        )
      })}

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>创建新比赛</DialogTitle>
            <DialogDescription className="sr-only">输入比赛名称</DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              createContest()
            }}
            className="space-y-4"
          >
            <Input
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="输入比赛名称"
              autoFocus
            />
            {createError && <p className="text-xs text-destructive">{createError}</p>}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>取消</Button>
              <Button type="submit">确认创建</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!deleteTarget} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>确认删除比赛</AlertDialogTitle>
            <AlertDialogDescription>
              确定要删除比赛 “{deleteTarget?.name}” 吗？该比赛下的所有提交和动态记录将被永久删除，此操作不可撤销。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={confirmDelete}>确认删除</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
