import { useEffect, useState } from 'react'
import { Moon, Sun, Box, Menu, BookOpen, Users, Trophy, Archive, House, Settings } from 'lucide-react'
import { useTheme } from 'next-themes'
import { api, type User } from '@/lib/api'
import { Button } from '@/components/ui/button'

import { Dialog, DialogContent, DialogTrigger, DialogTitle } from '@/components/ui/dialog'

const links = [
  ['home', 'index.html', '简介', House],
  ['problems', 'probelm-set.html', '题目集', BookOpen],
  ['acm', 'acm-groupwork.html', '组队训练', Users],
  ['virtual', 'virtual-contest.html', '虚拟竞赛', Trophy],
  ['archive', 'archive.html', '赛事归档', Archive],
] as const

interface Props {
  active: 'home' | 'problems' | 'acm' | 'virtual' | 'archive'
  user?: User | null
}

export function SiteHeader({ active, user }: Props) {
  const [open, setOpen] = useState(false)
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
        <div className="flex min-w-0 items-center gap-2 md:gap-6">
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
              <Button aria-label="导航菜单" className="md:hidden" variant="ghost" size="icon"><Menu /></Button>
            </DialogTrigger>
            <DialogContent className="drawer" aria-describedby={undefined}>
              <DialogTitle>哈基图的妙妙屋</DialogTitle>
              <nav className="grid gap-1">
                {links.map(([key, href, title, Icon]) => (
                  <a key={key} href={href} data-site-link onClick={() => setOpen(false)}
                    className={`flex items-center gap-3 rounded-lg p-3 text-sm ${key === active ? 'bg-accent font-semibold' : 'hover:bg-muted'}`}>
                    <Icon className="size-4" />{title}
                  </a>
                ))}
                {isAdmin && <a href="admin.html" className="flex items-center gap-3 p-3 text-sm"><Settings className="size-4" />管理后台</a>}
              </nav>
            </DialogContent>
          </Dialog>
          <a
            href="index.html"
            className="flex items-center gap-2 rounded-md px-1.5 py-1 font-mono text-sm font-medium tracking-wide text-foreground transition-colors hover:bg-accent"
          >
            <Box className="size-5 shrink-0 text-teal-600 dark:text-teal-300" />
            <span className="truncate">哈基图的妙妙屋</span>
          </a>
          <nav className="hidden items-center gap-1 md:flex">
            {links.map(([key, href, title]) => (
              <a key={key} href={href} aria-current={active === key ? 'page' : undefined}
                className={`rounded-lg px-3 py-2 text-sm font-medium transition-colors ${active === key ? 'bg-accent text-foreground' : 'text-muted-foreground hover:bg-accent hover:text-foreground'}`}>
                {title}
              </a>
            ))}
          </nav>
        </div>

        <div className="flex items-center gap-2">
          {isAdmin && (
            <a
              href="admin.html"
              className="hidden md:inline-flex h-8 items-center rounded-md px-2.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground sm:text-[13px]"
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
