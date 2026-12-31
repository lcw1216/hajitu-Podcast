import React from 'react'
import ReactDOM from 'react-dom/client'
import { ThemeProvider } from 'next-themes'
import { Toaster } from '@/components/ui/sonner'
import './index.css'

const routes = {
  'index.html': ['xcpc训练工具', () => import('@/pages/home-page').then(m => m.HomePage)],
  'probelm-set.html': ['题目集', () => import('@/pages/problem-set-page').then(m => m.ProblemSetPage)],
  'acm-groupwork.html': ['ACM-GroupWork', () => import('@/pages/groupwork/group-work-page').then(m => m.GroupWorkPage)],
  'archive.html': ['赛事归档', () => import('@/pages/archive-page').then(m => m.ArchivePage)],
  'virtual-contest.html': ['虚拟竞赛', () => import('@/pages/virtual-contest-page').then(m => m.VirtualContestPage)],
  'admin.html': ['管理员后台', () => import('@/pages/admin-page').then(m => m.AdminPage)],
} as const

type Page = keyof typeof routes
const pages = new Map<Page, React.ComponentType>()
async function load(file: Page) {
  const component = pages.get(file) ?? await routes[file][1]()
  pages.set(file, component)
  return component
}
function isPage(file: string | null | undefined): file is Page {
  return !!file && Object.hasOwn(routes, file)
}
function current(): Page {
  const file = location.pathname.split('/').pop()
  return isPage(file) ? file : 'index.html'
}

function navTarget(event: Event) {
  const link = event.target instanceof Element ? event.target.closest('header a, a[data-site-link]') : null
  if (!(link instanceof HTMLAnchorElement) || link.target || link.hasAttribute('download')) return
  const file = link.getAttribute('href')
  if (!isPage(file) || file === 'admin.html' || current() === 'admin.html') return
  return file
}

function CurrentPage() {
  const [file, setFile] = React.useState(current)
  React.useEffect(() => {
    document.title = routes[file][0] + ' - 哈基图的妙妙屋'
  }, [file])
  React.useEffect(() => {
    function warm(event: Event) {
      const target = navTarget(event)
      if (target && target !== current()) void load(target).catch(() => {})
    }
    function click(event: MouseEvent) {
      if (event.defaultPrevented || event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
      const target = navTarget(event)
      if (!target || target === current()) return
      event.preventDefault()
      history.pushState(null, '', target)
      setFile(target)
      window.scrollTo(0, 0)
    }
    const pop = () => setFile(current())
    document.addEventListener('pointerover', warm)
    document.addEventListener('focusin', warm)
    document.addEventListener('click', click)
    window.addEventListener('popstate', pop)
    return () => {
      document.removeEventListener('pointerover', warm)
      document.removeEventListener('focusin', warm)
      document.removeEventListener('click', click)
      window.removeEventListener('popstate', pop)
    }
  }, [])
  return <PageView key={file} file={file} />
}

function PageView({ file }: { file: Page }) {
  const [Component, setComponent] = React.useState(() => pages.get(file))
  const [failed, setFailed] = React.useState(false)
  React.useEffect(() => {
    if (Component) return
    let active = true
    load(file).then(page => { if (active) setComponent(() => page) })
      .catch(() => { if (active) setFailed(true) })
    return () => { active = false }
  }, [file, Component])
  if (Component) return <Component />
  if (failed) return <button className="m-8" onClick={() => location.reload()}>重新加载</button>
  return <div role="status" aria-label="加载中" className="mx-auto mt-24 h-32 max-w-4xl animate-pulse rounded-xl bg-muted" />
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ThemeProvider attribute="class" defaultTheme="dark" enableSystem={false} storageKey="podcast_theme">
      <CurrentPage />
      <Toaster position="bottom-right" />
    </ThemeProvider>
  </React.StrictMode>
)
