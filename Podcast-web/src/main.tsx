import React from 'react'
import ReactDOM from 'react-dom/client'
import { ThemeProvider } from 'next-themes'
import { Toaster } from '@/components/ui/sonner'
import './index.css'

const HomePage = React.lazy(() => import('@/pages/home-page').then(m => ({ default: m.HomePage })))
const ProblemSetPage = React.lazy(() => import('@/pages/problem-set-page').then(m => ({ default: m.ProblemSetPage })))
const GroupWorkPage = React.lazy(() => import('@/pages/groupwork/group-work-page').then(m => ({ default: m.GroupWorkPage })))
const VirtualContestPage = React.lazy(() => import('@/pages/virtual-contest-page').then(m => ({ default: m.VirtualContestPage })))
const AdminPage = React.lazy(() => import('@/pages/admin-page').then(m => ({ default: m.AdminPage })))

function CurrentPage() {
  const file = window.location.pathname.split('/').pop() || ''
  if (file === 'probelm-set.html') return <ProblemSetPage />
  if (file === 'acm-groupwork.html') return <GroupWorkPage />
  if (file === 'virtual-contest.html') return <VirtualContestPage />
  if (file === 'admin.html') return <AdminPage />
  return <HomePage />
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ThemeProvider attribute="class" defaultTheme="dark" enableSystem={false} storageKey="podcast_theme">
      <React.Suspense fallback={<div role="status" aria-label="加载中" className="mx-auto mt-24 h-32 max-w-4xl animate-pulse rounded-xl bg-muted" />}>
        <CurrentPage />
      </React.Suspense>
      <Toaster position="bottom-right" />
    </ThemeProvider>
  </React.StrictMode>
)
