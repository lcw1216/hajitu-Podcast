import { useCallback, useEffect, useState } from 'react'
import { LogIn } from 'lucide-react'
import { api, type User } from '@/lib/api'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { SiteHeader } from '@/components/site-header'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'

export function HomePage() {
  const [user, setUser] = useState<User | null>(null)
  const [checked, setChecked] = useState(false)
  const [open, setOpen] = useState(false)
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const loadMe = useCallback(() => {
    api<{ user: User | null }>('/api/me')
      .then((d) => setUser(d.user))
      .catch(() => setUser(null))
      .finally(() => setChecked(true))
  }, [])

  useEffect(() => {
    loadMe()
    window.addEventListener('focus', loadMe)
    return () => window.removeEventListener('focus', loadMe)
  }, [loadMe])

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    const u = username.trim()
    if (!u || !password) {
      setError('用户名和密码不能为空')
      return
    }
    setLoading(true)
    setError('')
    try {
      const data = await api<{ success: boolean; user: User }>('/api/login', {
        method: 'POST',
        body: { username: u, password },
      })
      if (data.success) {
        setUser(data.user)
        setOpen(false)
        setPassword('')
        window.dispatchEvent(new Event('focus'))
      }
    } catch (err: any) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen text-foreground">
      <SiteHeader active="home" user={user} />
      <main className="mx-auto max-w-[68rem] px-4 pt-16 sm:px-6">
        <section className="flex min-h-[calc(100vh-8rem)] flex-col items-center justify-center gap-8 text-center">
          <h1 className="text-6xl font-bold tracking-[-0.04em] text-foreground sm:text-9xl">
            xcpc训练工具
          </h1>

          {checked && !user && (
            <div className="mt-2 flex flex-wrap items-center justify-center gap-3">
              <Button size="lg" className="rounded-full px-6" onClick={() => { setError(''); setOpen(true) }}>
                登录
                <LogIn className="size-4" />
              </Button>
            </div>
          )}
        </section>
      </main>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>登录</DialogTitle>
            <DialogDescription className="sr-only">登录账号</DialogDescription>
          </DialogHeader>
          <form onSubmit={submit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="home-login-username">用户名</Label>
              <Input
                id="home-login-username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                autoComplete="off"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="home-login-password">密码</Label>
              <Input
                id="home-login-password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="off"
              />
            </div>
            {error && (
              <div className="rounded-md border border-destructive/20 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                {error}
              </div>
            )}
            <Button type="submit" className="w-full" disabled={loading}>
              登录
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
