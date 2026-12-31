import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { highlightCpp } from '@/lib/cpp-highlight'

const Tokens = memo(function Tokens({ text, lang }: { text: string; lang: string }) {
  return <>{highlightCpp(text, lang)}{'\n'}</>
})

export function ArenaEditor({ code, lang, change }: { code: string; lang: string; change: (text: string) => void }) {
  const input = useRef<HTMLTextAreaElement>(null)
  const overlay = useRef<HTMLPreElement>(null)
  const gutter = useRef<HTMLPreElement>(null)
  const [settled, setSettled] = useState(code)
  const text = code.length < 3000 ? code : settled
  const pending = text !== code
  useEffect(() => {
    if (!pending) return
    const timer = setTimeout(() => setSettled(code), 150)
    return () => clearTimeout(timer)
  }, [pending, code])
  function sync() {
    if (!input.current || !overlay.current || !gutter.current) return
    overlay.current.style.width = input.current.clientWidth + 'px'
    overlay.current.style.height = input.current.clientHeight + 'px'
    gutter.current.style.height = input.current.clientHeight + 'px'
    overlay.current.scrollTop = gutter.current.scrollTop = input.current.scrollTop
    overlay.current.scrollLeft = input.current.scrollLeft
  }
  useLayoutEffect(() => {
    const observer = new ResizeObserver(sync)
    observer.observe(input.current!)
    return () => observer.disconnect()
  }, [])
  useLayoutEffect(sync, [text, pending])
  const lines = code.split('\n').length
  const numbers = useMemo(() => Array.from({ length: lines }, (_, i) => i + 1).join('\n'), [lines])
  const style = 'absolute inset-0 m-0 size-full whitespace-pre p-3 font-mono text-sm leading-6 [tab-size:4]'
  return (
    <div className="flex min-h-0 flex-1 overflow-hidden rounded-lg border bg-background focus-within:border-teal-500">
      <pre ref={gutter} aria-hidden="true" className="shrink-0 select-none overflow-hidden border-r bg-muted/40 px-3 py-3 text-right font-mono text-sm leading-6 text-muted-foreground">
        {numbers}
      </pre>
      <div className="relative min-w-0 flex-1">
        <pre ref={overlay} aria-hidden="true" hidden={pending} className={style + ' pointer-events-none overflow-hidden'}>
          <Tokens text={text} lang={lang} />
        </pre>
        <textarea ref={input} aria-label="代码" wrap="off" spellCheck={false} autoCapitalize="off"
          className={style + ' resize-none overflow-auto bg-transparent caret-foreground outline-none selection:bg-primary/20 ' + (pending ? 'text-foreground' : 'text-transparent')}
          value={code} onChange={e => change(e.target.value)} onScroll={sync}
          onKeyDown={e => {
            if (e.key !== 'Tab' || e.shiftKey) return
            e.preventDefault()
            const el = e.currentTarget
            el.setRangeText('    ', el.selectionStart, el.selectionEnd, 'end')
            change(el.value)
          }}
        />
      </div>
    </div>
  )
}
