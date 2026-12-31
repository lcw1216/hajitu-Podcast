import React from 'react'
import ReactDOM from 'react-dom/client'
import { ThemeProvider } from 'next-themes'
import { Toaster } from '@/components/ui/sonner'
import { HomePage } from '@/pages/home-page'
import { ProblemSetPage } from '@/pages/problem-set-page'
import { GroupWorkPage } from '@/pages/groupwork/group-work-page'
import { VirtualContestPage } from '@/pages/virtual-contest-page'
import { AdminPage } from '@/pages/admin-page'
import './index.css'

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
      <CurrentPage />
      <Toaster position="bottom-right" />
    </ThemeProvider>
  </React.StrictMode>
)
