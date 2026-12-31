import { useCallback, useEffect, useState } from 'react'
import { api, type User } from '@/lib/api'
import { SiteHeader } from '@/components/site-header'
import { Card } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { AuthView } from './auth-view'
import { LobbyView } from './lobby-view'
import { ContestView } from './contest-view'
import { ContestBoardView } from './contest-board-view'
import { ProblemView } from './problem-view'
import { ContestEditForm } from './contest-edit-form'

function readHash(): string {
  return window.location.hash.replace(/^#/, '')
}

export function GroupWorkPage() {
  const [currentUser, setCurrentUser] = useState<User | null>(null)
  const [authChecked, setAuthChecked] = useState(false)
  const [hash, setHash] = useState(readHash)
  const [viewingUser, setViewingUser] = useState<string | null>(null)

  useEffect(() => {
    api<{ user: User | null }>('/api/me')
      .then((d) => setCurrentUser(d.user))
      .catch(() => setCurrentUser(null))
      .finally(() => setAuthChecked(true))
  }, [])

  useEffect(() => {
    const onHash = () => setHash(readHash())
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  const navigate = useCallback((nextHash: string) => {
    if (readHash() === nextHash) {
      setHash(nextHash)
    } else {
      window.location.hash = nextHash
    }
  }, [])

  useEffect(() => {
    if (!authChecked) return
    const next = !currentUser ? 'login' : !hash || hash === 'login' ? 'lobby' : hash
    if (next !== hash) {
      history.replaceState(null, '', '#' + next)
      setHash(next)
    }
  }, [authChecked, currentUser, hash])

  let content: React.ReactNode
  if (!authChecked) {
    content = (
      <div className="mx-auto mt-20 max-w-sm px-4">
        <Card className="p-6"><Skeleton className="h-64 w-full" /></Card>
      </div>
    )
  } else if (!currentUser) {
    content = (
      <AuthView
        onSuccess={(user) => {
          setCurrentUser(user)
          navigate('lobby')
        }}
      />
    )
  } else {
    const parts = hash.split('/')
    if (hash === 'contest-new' && currentUser.is_admin) {
      content = (
        <div className="px-4 py-6">
          <ContestEditForm onSaved={(id) => navigate(`contest/${id}`)} onCancel={() => navigate('lobby')} />
        </div>
      )
    } else if (parts[0] === 'contest' && parts[1] && parts[2] === 'board') {
      content = (
        <ContestBoardView
          key={parts[1]}
          contestId={parts[1]}
          onNavigate={navigate}
        />
      )
    } else if (parts[0] === 'contest' && parts[1] && parts[2] === 'problem' && parts[3]) {
      const rawProb = parts[3]
      const qIdx = rawProb.indexOf('?')
      const probLetter = qIdx >= 0 ? rawProb.slice(0, qIdx) : rawProb
      const queryParams = new URLSearchParams(qIdx >= 0 ? rawProb.slice(qIdx + 1) : '')
      const queryUser = queryParams.get('user')
      content = (
        <ProblemView
          key={`${parts[1]}-${probLetter.toUpperCase()}-${queryUser || ''}`}
          contestId={parts[1]}
          problem={probLetter}
          queryUser={queryUser}
          currentUser={currentUser}
          viewingUser={viewingUser}
          onNavigate={navigate}
        />
      )
    } else if (parts[0] === 'contest' && parts[1]) {
      content = (
        <ContestView
          key={parts[1]}
          contestId={parts[1]}
          currentUser={currentUser}
          viewingUser={viewingUser}
          onViewingUserChange={setViewingUser}
          onNavigate={navigate}
        />
      )
    } else {
      content = (
        <LobbyView
          currentUser={currentUser}
          onLogout={() => {
            setCurrentUser(null)
            navigate('login')
          }}
          onNavigate={navigate}
        />
      )
    }
  }

  return (
    <div className="min-h-screen text-foreground">
      <SiteHeader active="acm" user={currentUser} />
      <div className="pt-16">{content}</div>
    </div>
  )
}
