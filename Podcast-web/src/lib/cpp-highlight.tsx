import React from 'react'

const CPP_KEYWORDS = new Set(
  (
    'alignas alignof asm auto bool break case catch char class const constexpr const_cast continue ' +
    'decltype default delete do double dynamic_cast else enum explicit export extern false float for ' +
    'friend goto if inline int long mutable namespace new noexcept nullptr operator private protected ' +
    'public register reinterpret_cast return short signed sizeof static static_assert static_cast struct ' +
    'switch template this throw true try typedef typeid typename union unsigned using virtual void ' +
    'volatile wchar_t while override final'
  ).split(' ')
)

const CPP_TYPES = new Set(
  (
    'std string vector map set unordered_map unordered_set queue stack deque list pair tuple array cout cin ' +
    'cerr endl printf scanf puts getline sort max min swap push_back pop_back push front back size empty ' +
    'begin end iterator int64_t uint64_t size_t'
  ).split(' ')
)

const CPP_TOKEN_RE = /\/\/[^\n]*|\/\*[\s\S]*?\*\/|"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|\n?[ \t]*#[^\n]*|\b(?:0[xX][0-9a-fA-F]+|\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)[uUlLfF]*\b|\b[A-Za-z_]\w*\b|\s+|[^\s]/g

const PY_KEYWORDS = new Set('and as assert async await break class continue def del elif else except False finally for from global if import in is lambda None nonlocal not or pass raise return True try while with yield match case'.split(' '))
const JAVA_KEYWORDS = new Set('abstract boolean break byte case catch char class const continue default do double else enum extends final finally float for if implements import instanceof int interface long native new package private protected public return short static strictfp super switch synchronized this throw throws transient try void volatile while true false null'.split(' '))
const PY_TOKEN_RE = /#[^\n]*|"""[\s\S]*?"""|'''[\s\S]*?'''|"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|\b\d+(?:\.\d+)?\b|\b[A-Za-z_]\w*\b|\s+|[^\s]/g

export function highlightCpp(code: string, language = 'cpp'): React.ReactNode[] {
  if (!code) return []
  const tokens = language === 'python' ? PY_TOKEN_RE : CPP_TOKEN_RE
  const keywords = language === 'python' ? PY_KEYWORDS : language === 'java' ? JAVA_KEYWORDS : CPP_KEYWORDS
  tokens.lastIndex = 0
  const nodes: React.ReactNode[] = []
  let match: RegExpExecArray | null
  let i = 0
  while ((match = tokens.exec(code)) !== null) {
    const token = match[0]
    let cls = ''
    const first = token.charAt(0)

    if (token.indexOf('//') === 0 || token.indexOf('/*') === 0) {
      cls = 'tok-com'
    } else if (first === '"' || first === "'") {
      cls = 'tok-str'
    } else if (/^\n?[ \t]*#/.test(token)) {
      cls = language === 'python' ? 'tok-com' : 'tok-pre'
    } else if (/^(?:0[xX][0-9a-fA-F]+|\d)/.test(token)) {
      cls = 'tok-num'
    } else if (/^[A-Za-z_]/.test(token)) {
      if (keywords.has(token)) cls = 'tok-kw'
      else if (code.charAt(tokens.lastIndex) === '(') cls = 'tok-fn'
      else if ((language === 'cpp' && CPP_TYPES.has(token)) || /^[A-Z]/.test(token)) cls = 'tok-type'
    }

    const last = nodes[nodes.length - 1]
    if (cls) nodes.push(React.createElement('span', { key: i++, className: cls }, token))
    else if (typeof last === 'string') nodes[nodes.length - 1] = last + token
    else nodes.push(token)
  }
  return nodes
}
