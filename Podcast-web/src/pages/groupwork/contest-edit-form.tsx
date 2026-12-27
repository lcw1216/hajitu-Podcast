import { useCallback, useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { ArrowLeft, Upload, FileText, BarChart3 } from 'lucide-react'
import { api, type Contest } from '@/lib/api'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'

function toLocalInputValue(sqlStr?: string | null): string {
  if (!sqlStr) return ''
  const s = String(sqlStr)
  const d = new Date(/Z$|[+-]\d{2}:\d{2}$/.test(s) ? s : s.replace(' ', 'T') + 'Z')
  if (isNaN(d.getTime())) return ''
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

async function postBinary(url: string, body: Blob | string, contentType: string) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': contentType },
    credentials: 'same-origin',
    body,
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || '上传失败')
  return data
}

interface Props {
  contestId?: number | null
  onSaved: (contestId: number) => void
  onCancel: () => void
}

export function ContestEditForm({ contestId, onSaved, onCancel }: Props) {
  const [effectiveId, setEffectiveId] = useState<number | null>(contestId || null)
  const [loading, setLoading] = useState(!!contestId)
  const [name, setName] = useState('')
  const [durationMin, setDurationMin] = useState('300')
  const [problemCount, setProblemCount] = useState('14')
  const [teamName, setTeamName] = useState('重生之队友是算法大神')
  const [schedule, setSchedule] = useState('')
  const [isStarted, setIsStarted] = useState(false)
  const [hasPdf, setHasPdf] = useState(false)
  const [hasSrk, setHasSrk] = useState(false)
  const [pdfFile, setPdfFile] = useState<File | null>(null)
  const [srkFile, setSrkFile] = useState<File | null>(null)
  const [busy, setBusy] = useState(false)
  const pdfInputRef = useRef<HTMLInputElement>(null)
  const srkInputRef = useRef<HTMLInputElement>(null)

  const applyDetail = useCallback((c: Contest) => {
    setName(c.name)
    setDurationMin(String(c.duration_minutes ?? 300))
    setProblemCount(String(c.problem_count ?? 14))
    setTeamName(c.team_name || '重生之队友是算法大神')
    setSchedule(toLocalInputValue(c.scheduled_at))
    setIsStarted(!!c.started_at)
    setHasPdf(!!c.statement_pdf)
    setHasSrk(Number(c.has_srk || 0) > 0)
  }, [])

  useEffect(() => {
    if (!contestId) return
    let alive = true
    api<{ contest: Contest }>(`/api/contests/${contestId}`)
      .then((d) => { if (alive) { applyDetail(d.contest); setLoading(false) } })
      .catch((e) => { if (alive) { toast.error('加载比赛失败：' + e.message); setLoading(false) } })
    return () => { alive = false }
  }, [contestId, applyDetail])

  function validateForm() {
    if (!name.trim()) { toast.error('请填写比赛名称'); return null }
    const dur = Number(durationMin)
    if (!Number.isInteger(dur) || dur < 1 || dur > 1440) { toast.error('比赛时长需为 1~1440 的整数分钟'); return null }
    const cnt = Number(problemCount)
    if (!Number.isInteger(cnt) || cnt < 1 || cnt > 26) { toast.error('题目数量需为 1~26 的整数'); return null }
    if (!teamName.trim()) { toast.error('请填写队名'); return null }
    let scheduleIso: string | null = null
    if (schedule && !isStarted) {
      const d = new Date(schedule)
      if (isNaN(d.getTime())) { toast.error('预约时间无效'); return null }
      scheduleIso = d.toISOString()
    }
    return { name: name.trim(), duration_minutes: dur, problem_count: cnt, team_name: teamName.trim(), ...(isStarted ? {} : { scheduled_at: scheduleIso }) }
  }

  async function save(startNowAfter = false) {
    const payload = validateForm()
    if (!payload) return
    if (srkFile) {
      try {
        const parsed = JSON.parse(await srkFile.text())
        if (!parsed || !Array.isArray(parsed.problems) || !Array.isArray(parsed.rows)) {
          toast.error('SRK 文件缺少 problems 或 rows 字段')
          return
        }
      } catch {
        toast.error('SRK 文件不是有效 JSON')
        return
      }
    }

    setBusy(true)
    try {
      let cid = effectiveId
      if (cid) {
        await api(`/api/admin/contests/${cid}`, { method: 'PUT', body: payload })
      } else {
        const res = await api<{ contest: { id: number } }>('/api/admin/contests', { method: 'POST', body: payload })
        cid = res.contest.id
        setEffectiveId(cid)
      }

      if (pdfFile) {
        await postBinary(`/api/admin/contests/${cid}/statement`, pdfFile, 'application/pdf')
        setPdfFile(null)
        setHasPdf(true)
      }
      if (srkFile) {
        const rawText = await srkFile.text()
        await postBinary(`/api/admin/contests/${cid}/srk`, rawText, 'application/octet-stream')
        setSrkFile(null)
        setHasSrk(true)
      }
      if (startNowAfter) {
        await api(`/api/admin/contests/${cid}/start`, { method: 'POST' })
      }
      toast.success('已保存')
      onSaved(cid)
    } catch (e: any) {
      toast.error(e.message || '保存失败')
    } finally {
      setBusy(false)
    }
  }

  async function removeAsset(kind: 'pdf' | 'srk') {
    if (!effectiveId) return
    try {
      await api(`/api/admin/contests/${effectiveId}/${kind === 'pdf' ? 'statement' : 'srk'}`, { method: 'DELETE' })
      if (kind === 'pdf') setHasPdf(false)
      else setHasSrk(false)
      toast.success('已移除')
    } catch (e: any) {
      toast.error('移除失败：' + e.message)
    }
  }

  if (loading) {
    return <Card className="mx-auto max-w-3xl p-6"><Skeleton className="h-80 w-full" /></Card>
  }

  return (
    <Card className="mx-auto max-w-3xl shadow-sm">
      <CardHeader className="flex flex-wrap items-center gap-3 border-b border-border">
        <Button variant="ghost" size="sm" onClick={onCancel}>
          <ArrowLeft className="size-4" /> 返回
        </Button>
        <CardTitle className="text-base font-semibold">{contestId ? '编辑比赛' : '新建比赛'}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-5 pt-6">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="space-y-2 sm:col-span-2">
            <Label htmlFor="ce-name">比赛名称</Label>
            <Input id="ce-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="比赛名称" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="ce-duration">比赛时长（分钟）</Label>
            <Input id="ce-duration" type="number" min={1} max={1440} value={durationMin} onChange={(e) => setDurationMin(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="ce-problems">题目数量</Label>
            <Input id="ce-problems" type="number" min={1} max={26} value={problemCount} onChange={(e) => setProblemCount(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="ce-team">队名</Label>
            <Input id="ce-team" value={teamName} onChange={(e) => setTeamName(e.target.value)} placeholder="重生之队友是算法大神" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="ce-schedule">预约开赛时间</Label>
            <Input
              id="ce-schedule"
              type="datetime-local"
              value={schedule}
              disabled={isStarted}
              onChange={(e) => setSchedule(e.target.value)}
            />
          </div>

          <div className="space-y-2">
            <Label>题面 PDF</Label>
            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={pdfInputRef}
                type="file"
                accept="application/pdf"
                className="hidden"
                onChange={(e) => { setPdfFile(e.target.files?.[0] || null); e.target.value = '' }}
              />
              <Button type="button" variant="outline" size="sm" onClick={() => pdfInputRef.current?.click()}>
                <Upload className="size-3.5" /> {pdfFile ? '已选择' : '选择文件'}
              </Button>
              <span className="max-w-[12rem] truncate text-xs text-muted-foreground">{pdfFile ? pdfFile.name : ''}</span>
              {hasPdf && effectiveId && !pdfFile && (
                <Badge variant="secondary" className="font-normal">
                  <FileText className="mr-1 size-3" />已上传
                </Badge>
              )}
              {hasPdf && effectiveId && (
                <>
                  <a href={`/api/contests/${effectiveId}/statement`} target="_blank" rel="noreferrer" className="text-xs underline underline-offset-4">查看</a>
                  <Button type="button" variant="ghost" size="xs" className="text-destructive" onClick={() => removeAsset('pdf')}>移除</Button>
                </>
              )}
            </div>
          </div>

          <div className="space-y-2">
            <Label>SRK 模拟榜单</Label>
            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={srkInputRef}
                type="file"
                accept=".json,application/json"
                className="hidden"
                onChange={(e) => { setSrkFile(e.target.files?.[0] || null); e.target.value = '' }}
              />
              <Button type="button" variant="outline" size="sm" onClick={() => srkInputRef.current?.click()}>
                <Upload className="size-3.5" /> {srkFile ? '已选择' : '选择文件'}
              </Button>
              <span className="max-w-[12rem] truncate text-xs text-muted-foreground">{srkFile ? srkFile.name : ''}</span>
              {hasSrk && effectiveId && !srkFile && (
                <Badge variant="secondary" className="font-normal">
                  <BarChart3 className="mr-1 size-3" />已上传
                </Badge>
              )}
              {hasSrk && effectiveId && (
                <Button type="button" variant="ghost" size="xs" className="text-destructive" onClick={() => removeAsset('srk')}>移除</Button>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
          <div className="flex flex-wrap items-center gap-2">
            {effectiveId && !isStarted && (
              <Button type="button" variant="secondary" disabled={busy} onClick={() => save(true)}>
                立即开始并保存
              </Button>
            )}
          </div>
          <div className="flex items-center gap-2">
            <Button type="button" variant="outline" onClick={onCancel}>取消</Button>
            <Button type="button" disabled={busy} onClick={() => save(false)}>{busy ? '提交中...' : '保存'}</Button>
          </div>
        </div>
      </CardContent>
    </Card>
  )
}
