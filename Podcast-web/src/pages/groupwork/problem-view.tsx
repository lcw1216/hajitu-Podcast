import { memo, useCallback, useLayoutEffect, useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { ArrowLeft, Copy, Maximize2 } from 'lucide-react'
import {
  api, timeAgo, type SubmissionVersion, type User,
} from '@/lib/api'
import { highlightCpp } from '@/lib/cpp-highlight'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Card, CardContent } from '@/components/ui/card'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog'

const PROBLEMS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L', 'M', 'N']
const CODE_FONT = '"IBM Plex Mono", ui-monospace, "SF Mono", Menlo, Consolas, "PingFang SC", monospace'
const CODE_STYLE: React.CSSProperties = {
  fontFamily: CODE_FONT,
  fontSize: '13px',
  lineHeight: '20px',
  whiteSpace: 'pre',
  tabSize: 4,
}

interface Props {
  contestId: string
  problem: string
  queryUser: string | null
  currentUser: User
  viewingUser: string | null
  onNavigate: (hash: string) => void
}

export function ProblemView({ contestId, problem: rawProblem, queryUser, currentUser, viewingUser, onNavigate }: Props) {
  const problem = rawProblem.toUpperCase()
  const [users, setUsers] = useState<{ id: number; username: string }[]>([])
  const [branchUser, setBranchUser] = useState(queryUser || viewingUser || currentUser.username)
  const [lastLoadedCode, setLastLoadedCode] = useState('')
  const [editorCode, setEditorCode] = useState('')
  const [versions, setVersions] = useState<SubmissionVersion[]>([])
  const [selectedIndex, setSelectedIndex] = useState(-1)
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)

  const [renameOpen, setRenameOpen] = useState(false)
  const [renameValue, setRenameValue] = useState('')
  const [confirmType, setConfirmType] = useState<'version' | 'code' | null>(null)
  const [fullscreenOpen, setFullscreenOpen] = useState(false)

  const request = useRef<AbortController | null>(null)
  const reqSeq = useRef(0)

  const loadFor = useCallback(async (owner: string) => {
    const seq = ++reqSeq.current
    request.current?.abort()
    const controller = new AbortController()
    request.current = controller
    setLoading(true)
    try {
      // The server backfills legacy submissions and keeps the last version current.
      const { versions } = await api<{ versions: SubmissionVersion[] }>(
        `/api/contests/${contestId}/submissions/${problem}/versions?owner=${encodeURIComponent(owner)}`,
        { signal: controller.signal }
      )
      if (seq !== reqSeq.current) return
      const code = versions[versions.length - 1]?.code || ''
      setLastLoadedCode(code)
      setEditorCode(code)
      setVersions(versions)
      setSelectedIndex(versions.length - 1)
    } catch (e: any) {
      if (seq !== reqSeq.current) return
      setLastLoadedCode('')
      setEditorCode('')
      setVersions([])
      setSelectedIndex(-1)
      toast.error('加载代码失败：' + e.message)
    } finally {
      if (seq === reqSeq.current) setLoading(false)
    }
  }, [contestId, problem])

  useEffect(() => {
    api<{ users: { id: number; username: string }[] }>('/api/users')
      .then((d) => setUsers(d.users || []))
      .catch(() => {})
  }, [])

  useEffect(() => {
    loadFor(branchUser)
    return () => { reqSeq.current++; request.current?.abort() }
  }, [branchUser, loadFor])

  const isMe = branchUser === currentUser.username
  const latestIndex = versions.length - 1
  const isPreview = versions.length > 0 && selectedIndex >= 0 && selectedIndex !== latestIndex
  const selectedVersion = versions[selectedIndex] || null

  function versionLabel(i: number): string {
    const v = versions[i]
    if (!v) return ''
    let label = 'v' + (i + 1)
    if (v.name) label += ' · ' + v.name
    label += ' · ' + timeAgo(v.created_at)
    if (i === latestIndex) label += '（最新）'
    return label
  }

  function displayedText(): string {
    if (isPreview) return selectedVersion?.code || ''
    return isMe ? editorCode : lastLoadedCode
  }

  async function copyCode() {
    const text = displayedText()
    if (!text) {
      toast.error('没有可复制的代码')
      return
    }
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text)
      } else {
        const temp = document.createElement('textarea')
        temp.value = text
        temp.style.position = 'fixed'
        temp.style.opacity = '0'
        document.body.appendChild(temp)
        temp.select()
        document.execCommand('copy')
        document.body.removeChild(temp)
      }
      toast.success('代码已复制')
    } catch {
      toast.error('复制失败，请手动选择复制')
    }
  }

  function openFullscreen() {
    if (!displayedText()) {
      toast.error('没有可查看的代码')
      return
    }
    setFullscreenOpen(true)
  }

  function openRename() {
    if (!selectedVersion) return
    setRenameValue(selectedVersion.name || '')
    setRenameOpen(true)
  }

  async function confirmRename() {
    if (!selectedVersion) return
    try {
      await api(`/api/submission-versions/${selectedVersion.id}`, {
        method: 'PUT',
        body: { name: renameValue.trim() },
      })
      setRenameOpen(false)
      toast.success('版本已重命名')
      setVersions(list => list.map(v => v.id === selectedVersion.id ? { ...v, name: renameValue.trim() } : v))
    } catch (e: any) {
      setRenameOpen(false)
      toast.error('重命名失败：' + e.message)
    }
  }

  async function submitCode() {
    if (editorCode === lastLoadedCode) {
      toast.error('代码与上一版本相同，无需重复提交')
      return
    }
    setSubmitting(true)
    try {
      await api(`/api/contests/${contestId}/submissions/${problem}`, {
        method: 'PUT',
        body: { code: editorCode },
      })
      toast.success('提交成功')
      loadFor(currentUser.username)
    } catch (e: any) {
      toast.error('提交失败：' + e.message)
    } finally {
      setSubmitting(false)
    }
  }

  async function confirmDelete() {
    const type = confirmType
    setConfirmType(null)
    if (type === 'version') {
      if (!selectedVersion) return
      try {
        await api(`/api/submission-versions/${selectedVersion.id}`, { method: 'DELETE' })
        toast.success('版本已删除')
        loadFor(branchUser)
      } catch (e: any) {
        toast.error('删除失败：' + e.message)
      }
    } else if (type === 'code') {
      try {
        await api(`/api/contests/${contestId}/submissions/${problem}`, { method: 'DELETE' })
        toast.success('删除成功')
        setBranchUser(currentUser.username)
        loadFor(currentUser.username)
      } catch (e: any) {
        toast.error('删除失败：' + e.message)
      }
    }
  }


  useEffect(() => {
    if (!PROBLEMS.includes(problem)) onNavigate(`contest/${contestId}`)
  }, [problem, contestId, onNavigate])

  return (
    <div className="mx-auto w-full max-w-[68rem] px-4 py-6 sm:px-6">
      <div className="mb-5 flex flex-wrap items-center gap-3 border-b border-border pb-4">
        <Button variant="ghost" size="sm" onClick={() => onNavigate(`contest/${contestId}`)}>
          <ArrowLeft className="size-4" /> 返回比赛主页
        </Button>
        <Badge variant="secondary" className="font-mono">{currentUser.username}</Badge>
        <div className="ml-auto flex items-center gap-2">
          <Button variant="ghost" size="sm" onClick={() => onNavigate('lobby')}>
            <ArrowLeft className="size-4" /> 返回比赛大厅
          </Button>
        </div>
      </div>

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">Problem {problem}</h1>
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <span>查看分支：</span>
          <Select disabled={submitting} value={branchUser} onValueChange={setBranchUser}>
            <SelectTrigger size="sm" className="w-36">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {users.map((u) => (
                <SelectItem key={u.id} value={u.username}>{u.username}</SelectItem>
              ))}
              {branchUser && !users.some((u) => u.username === branchUser) && (
                <SelectItem value={branchUser}>{branchUser}</SelectItem>
              )}
            </SelectContent>
          </Select>
        </div>
      </div>

      <Card className="overflow-hidden py-0 shadow-sm">
        <div className="flex items-center justify-between border-b border-border bg-muted/30 px-3.5 py-2">
          <span className="font-mono text-xs tracking-wider text-muted-foreground">C++</span>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={openFullscreen}>
              <Maximize2 className="size-3.5" /> 全屏
            </Button>
            <Button variant="secondary" size="sm" onClick={copyCode}>
              <Copy className="size-3.5" /> 复制
            </Button>
          </div>
        </div>
        <CardContent className="p-0">
          {loading ? (
            <div className="flex h-64 items-center justify-center text-sm text-muted-foreground">加载代码中...</div>
          ) : isPreview ? (
            <pre className="m-0 max-h-[35rem] overflow-auto p-4 text-foreground" style={CODE_STYLE}>
              {highlightCpp(selectedVersion?.code || '')}
            </pre>
          ) : isMe ? (
            <CodeEditor value={editorCode} onChange={setEditorCode} />
          ) : lastLoadedCode ? (
            <pre className="m-0 max-h-[35rem] overflow-auto p-4 text-foreground" style={CODE_STYLE}>
              {highlightCpp(lastLoadedCode)}
            </pre>
          ) : (
            <div className="flex h-64 items-center justify-center text-sm text-muted-foreground">尚未提交代码</div>
          )}
        </CardContent>
      </Card>

      {!loading && versions.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-2.5">
          <span className="text-xs text-muted-foreground">历史版本</span>
          <Select value={String(selectedIndex)} onValueChange={(v) => setSelectedIndex(parseInt(v, 10))}>
            <SelectTrigger size="sm" className="w-64 sm:w-80">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {versions.map((_, i) => i).reverse().map((i) => (
                <SelectItem key={versions[i].id} value={String(i)}>{versionLabel(i)}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <span className="text-xs text-muted-foreground">
            {isPreview ? `正在查看历史版本 v${selectedIndex + 1}（只读）` : `共 ${versions.length} 个版本`}
          </span>
          {isMe && (
            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" onClick={openRename}>重命名</Button>
              <Button variant="outline" size="sm" className="text-destructive hover:text-destructive" onClick={() => setConfirmType('version')}>
                删除版本
              </Button>
            </div>
          )}
        </div>
      )}

      {!loading && isMe && !isPreview && (
        <div className="mt-4 flex items-center gap-2.5">
          <Button onClick={submitCode} disabled={editorCode === lastLoadedCode || submitting}>
            提交
          </Button>
          <Button variant="destructive" onClick={() => setConfirmType('code')}>删除</Button>
        </div>
      )}

      <Dialog open={renameOpen} onOpenChange={setRenameOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>重命名版本</DialogTitle>
            <DialogDescription className="sr-only">最多 50 字，留空清除名称</DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              confirmRename()
            }}
            className="space-y-4"
          >
            <Input
              value={renameValue}
              onChange={(e) => setRenameValue(e.target.value)}
              maxLength={50}
              placeholder="例如：AC 做法"
              autoFocus
            />
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setRenameOpen(false)}>取消</Button>
              <Button type="submit">保存</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <AlertDialog open={confirmType !== null} onOpenChange={(open) => !open && setConfirmType(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>确认删除</AlertDialogTitle>
            <AlertDialogDescription>
              {confirmType === 'version' ? '确定要删除选中的历史版本吗？此操作不可撤销。' : '确定要删除该题目的提交吗？此操作不可撤销。'}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={confirmDelete}>确认删除</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Dialog open={fullscreenOpen} onOpenChange={setFullscreenOpen}>
        <DialogContent className="flex h-[85vh] max-w-[94vw] flex-col gap-3 p-4 sm:max-w-[90vw]">
          <DialogHeader className="pr-8">
            <DialogTitle className="truncate font-mono text-sm font-medium">
              {`Problem ${problem}`}
              {isPreview && selectedIndex >= 0 ? ` · ${versionLabel(selectedIndex)}` : ''}
              {branchUser ? ` · ${branchUser}` : ''}
            </DialogTitle>
            <DialogDescription className="sr-only">全屏查看代码</DialogDescription>
          </DialogHeader>
          <div className="min-h-0 flex-1 overflow-auto rounded-md border border-border bg-muted/20">
            <pre className="m-0 w-max min-w-full p-4 text-foreground" style={CODE_STYLE}>
              {highlightCpp(displayedText())}
            </pre>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}

const Highlight = memo(function Highlight({ code }: { code: string }) {
  return <>{highlightCpp(code)}{'\n'}</>
})

function CodeEditor({ value, onChange }: { value: string; onChange: (code: string) => void }) {
  const input = useRef<HTMLTextAreaElement>(null)
  const overlay = useRef<HTMLPreElement>(null)
  const [settled, setSettled] = useState(value)
  // Keep native text visible during bursts of typing instead of rendering stale tokens.
  const code = value.length < 3000 ? value : settled
  const pending = code !== value
  useEffect(() => {
    if (!pending) return
    const timer = setTimeout(() => setSettled(value), 150)
    return () => clearTimeout(timer)
  }, [pending, value])

  function syncScroll() {
    if (!overlay.current || !input.current) return
    overlay.current.scrollTop = input.current.scrollTop
    overlay.current.scrollLeft = input.current.scrollLeft
  }
  useLayoutEffect(syncScroll, [code, pending])

  return (
    <div className="relative h-80 min-h-[20rem] max-h-[35rem]">
      <pre ref={overlay} aria-hidden="true" hidden={pending}
        className="pointer-events-none absolute inset-0 m-0 overflow-hidden p-4 text-foreground"
        style={CODE_STYLE}>
        <Highlight code={code} />
      </pre>
      <textarea
        ref={input}
        value={value}
        onChange={event => onChange(event.target.value)}
        onScroll={syncScroll}
        wrap="off"
        spellCheck={false}
        placeholder="在此粘贴代码..."
        className={`relative z-10 block size-full resize-none overflow-auto bg-transparent p-4 caret-foreground outline-none placeholder:text-muted-foreground selection:bg-primary/20 ${pending ? 'text-foreground' : 'text-transparent'}`}
        style={CODE_STYLE}
      />
    </div>
  )
}
