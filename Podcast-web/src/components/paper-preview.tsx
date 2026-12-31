import { useEffect, useState } from 'react'
import { api } from '@/lib/api'
import { Button } from '@/components/ui/button'

export const paperLink = (slug: string, name = 'statement') => 'archive.html#paper/' + slug + '/' + name

export function PaperPreview({ slug, name }: { slug: string; name: string }) {
  const [pages, setPages] = useState<number[]>([])
  const [failed, fail] = useState(false)
  const [revision, reload] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    api<number[]>('/api/archive/' + slug + '/preview/' + name, { signal: controller.signal })
      .then(setPages)
      .catch(() => { if (!controller.signal.aborted) fail(true) })
    return () => controller.abort()
  }, [slug, name, revision])
  if (failed) return <Button variant="outline" onClick={() => { fail(false); reload(revision + 1) }}>重新加载题面</Button>
  if (!pages.length) return <div role="status" className="h-80 animate-pulse rounded-lg bg-muted" />
  return <div className="space-y-2">
    {pages.map((page, i) => (
      <img key={page} className="block w-full rounded-md bg-white" loading={i ? 'lazy' : 'eager'}
        src={'/api/archive/' + slug + '/pages/' + page + '.webp'}
        alt={'题面第 ' + (i + 1) + ' 页'} onError={() => fail(true)} />
    ))}
  </div>
}
