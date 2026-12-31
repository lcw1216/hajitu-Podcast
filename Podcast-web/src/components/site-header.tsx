import { useEffect, useState } from 'react'
import { Moon, Sun, Box } from 'lucide-react'
import { useTheme } from 'next-themes'
import { api, type User } from '@/lib/api'
import { Button } from '@/components/ui/button'

interface Props {
  active: 'home' | 'problems' | 'acm' | 'virtual'
  user?: User | null
}

export function SiteHeader({ active, user }: Props) {
  const { theme, setTheme } = useTheme()
  const isLight = theme === 'light'
  const [fetchedIsAdmin, setFetchedIsAdmin] = useState(false)

  useEffect(() => {
    if (user !== undefined) return
    const check = () => {
      api<{ user: User | null }>('/api/me')
        .then((d) => setFetchedIsAdmin(!!d.user?.is_admin))
        .catch(() => setFetchedIsAdmin(false))
    }
    check()
    window.addEventListener('hashchange', check)
    window.addEventListener('focus', check)
    return () => {
      window.removeEventListener('hashchange', check)
      window.removeEventListener('focus', check)
    }
  }, [user])

  const isAdmin = user !== undefined ? !!user?.is_admin : fetchedIsAdmin

  return (
    <header className="fixed inset-x-0 top-0 z-50 h-16 border-b border-border bg-background">
      <div className="mx-auto flex h-full max-w-[96rem] items-center justify-between gap-4 px-4 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <a
            href="index.html"
            className="flex items-center gap-2 rounded-md px-1.5 py-1 font-mono text-sm font-medium tracking-wide text-foreground transition-colors hover:bg-accent"
          >
            <Box className="size-4 shrink-0 stroke-[1.6]" />
            <span className="truncate">哈基图的妙妙屋</span>
          </a>
          <nav className="flex items-center gap-1">
            <a
              href="index.html"
              className={`inline-flex h-8 items-center rounded-md px-2.5 text-xs font-medium transition-colors sm:text-[13px] ${
                active === 'home'
                  ? 'text-foreground'
                  : 'text-muted-foreground hover:bg-accent hover:text-foreground'
              }`}
            >
              简介
            </a>
            <a
              href="probelm-set.html"
              className={`inline-flex h-8 items-center rounded-md px-2.5 text-xs font-medium transition-colors sm:text-[13px] ${
                active === 'problems'
                  ? 'bg-accent text-accent-foreground'
                  : 'text-muted-foreground hover:bg-accent hover:text-foreground'
              }`}
            >
              题目集
            </a>
            <a
              href="acm-groupwork.html"
              className={`inline-flex h-8 items-center rounded-md px-2.5 text-xs font-medium transition-colors sm:text-[13px] ${
                active === 'acm'
                  ? 'bg-accent text-accent-foreground'
                  : 'text-muted-foreground hover:bg-accent hover:text-foreground'
              }`}
            >
              ACM-GroupWork
            </a>
            <a
              href="virtual-contest.html"
              className={`inline-flex h-8 items-center rounded-md px-2.5 text-xs font-medium transition-colors sm:text-[13px] ${
                active === 'virtual'
                  ? 'bg-accent text-accent-foreground'
                  : 'text-muted-foreground hover:bg-accent hover:text-foreground'
              }`}
            >
              虚拟竞赛
            </a>
          </nav>
        </div>

        <div className="flex items-center gap-2">
          {isAdmin && (
            <a
              href="admin.html"
              className="inline-flex h-8 items-center rounded-md px-2.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground sm:text-[13px]"
            >
              管理后台
            </a>
          )}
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
      </div>
    </header>
  )
}
