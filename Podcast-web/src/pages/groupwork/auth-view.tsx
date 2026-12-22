import { useState } from 'react'
import { toast } from 'sonner'
import { api, type User } from '@/lib/api'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'

export function AuthView({ onSuccess }: { onSuccess: (user: User) => void }) {
  const [mode, setMode] = useState<'login' | 'register'>('login')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  async function submit() {
    const u = username.trim()
    if (!u || !password) {
      setError('用户名和密码不能为空')
      return
    }
    setLoading(true)
    setError('')
    try {
      const data = await api<{ success: boolean; user: User }>(mode === 'login' ? '/api/login' : '/api/register', {
        method: 'POST',
        body: { username: u, password },
      })
      if (data.success) {
        setUsername('')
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
    <div className="mx-auto mt-14 w-full max-w-sm px-4">
      <Card className="shadow-sm">
        <CardHeader className="pb-4">
          <CardTitle className="sr-only">{mode === 'login' ? '登录' : '注册'}</CardTitle>
          <Tabs
            value={mode}
            onValueChange={(v) => {
              setMode(v as 'login' | 'register')
              setError('')
            }}
          >
            <TabsList className="grid w-full grid-cols-2">
              <TabsTrigger value="login">登录</TabsTrigger>
              <TabsTrigger value="register">注册</TabsTrigger>
            </TabsList>
          </Tabs>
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
              <Label htmlFor="auth-username">用户名</Label>
              <Input
                id="auth-username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="用户名"
                autoComplete="off"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="auth-password">密码</Label>
              <Input
                id="auth-password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="密码"
                autoComplete="off"
              />
            </div>
            {error && (
              <div className="rounded-md border border-destructive/20 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                {error}
              </div>
            )}
            <Button type="submit" className="w-full" disabled={loading}>
              {mode === 'login' ? '登录' : '注册'}
            </Button>
            <div className="text-center text-xs text-muted-foreground">
              {mode === 'login' ? '没有账号？' : '已有账号？'}
              <button
                type="button"
                className="ml-1 text-foreground underline underline-offset-4 hover:text-primary"
                onClick={() => {
                  setMode(mode === 'login' ? 'register' : 'login')
                  setError('')
                }}
              >
                {mode === 'login' ? '注册' : '登录'}
              </button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  )
}
