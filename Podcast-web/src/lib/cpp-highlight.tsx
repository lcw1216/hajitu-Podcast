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

export function highlightCpp(code: string): React.ReactNode[] {
  if (!code) return []
  CPP_TOKEN_RE.lastIndex = 0
  const nodes: React.ReactNode[] = []
  let match: RegExpExecArray | null
  let i = 0
  while ((match = CPP_TOKEN_RE.exec(code)) !== null) {
    const token = match[0]
    let cls = ''
    const first = token.charAt(0)

    if (token.indexOf('//') === 0 || token.indexOf('/*') === 0) {
      cls = 'tok-com'
    } else if (first === '"' || first === "'") {
      cls = 'tok-str'
    } else if (/^\n?[ \t]*#/.test(token)) {
      cls = 'tok-pre'
    } else if (/^(?:0[xX][0-9a-fA-F]+|\d)/.test(token)) {
      cls = 'tok-num'
    } else if (/^[A-Za-z_]/.test(token)) {
      if (CPP_KEYWORDS.has(token)) cls = 'tok-kw'
      else if (code.charAt(CPP_TOKEN_RE.lastIndex) === '(') cls = 'tok-fn'
      else if (CPP_TYPES.has(token) || /^[A-Z]/.test(token)) cls = 'tok-type'
    }

    const last = nodes[nodes.length - 1]
    if (cls) nodes.push(React.createElement('span', { key: i++, className: cls }, token))
    else if (typeof last === 'string') nodes[nodes.length - 1] = last + token
    else nodes.push(token)
  }
  return nodes
}
