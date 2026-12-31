const { PassThrough } = require('node:stream')
const { spawn } = require('node:child_process')
const fs = require('node:fs/promises')
const { performance } = require('node:perf_hooks')

const java = '-Xmx192m -Xss512k -XX:ActiveProcessorCount=1 -XX:+UseSerialGC -XX:-UsePerfData'
const commands = {
  cpp: [
    'cp /payload Main.cpp && g++ -std=c++17 -O2 Main.cpp -o main >&2 && cat main',
    'cp /payload main && chmod 700 main && exec ./main',
  ],
  python: [
    'cp /payload main.py && python3.11 -I -m py_compile main.py >&2 && cat main.py',
    'exec python3.11 -I /payload',
  ],
  java: [
    'cp /payload Main.java && javac -J-Xmx192m -J-XX:ActiveProcessorCount=1 -encoding UTF-8 Main.java >&2 && jar cf app.jar . >&2 && cat app.jar',
    'exec java ' + java + ' -cp /payload Main',
  ],
}
const mounts = [
  'bin',
  'lib',
  'lib64',
  'libexec/gcc',
  'include',
  'share/java',
  'share/javazi-1.8',
  'share/zoneinfo',
].flatMap((p) => ['--ro-bind-try', '/usr/' + p, '/usr/' + p])

// 04G. Only send the current apple to the contestant, never the case file.
function snake(input, stdin) {
  const values = input.toString().trim().split(/\s+/).map(Number)
  let pos = 1,
    line = '',
    n,
    m,
    body,
    apple,
    done = false,
    wrong = false
  function next() {
    if (!body || body.length === n * m) {
      if (pos === values.length) {
        done = true
        stdin.end()
        return
      }
      const [h, w, x, y] = values.slice(pos, pos + 4)
      pos += 4
      n = h
      m = w
      body = [(x - 1) * m + y - 1]
      stdin.write([n, m, x, y].join(' ') + '\n')
    }
    const free = []
    for (let i = 0; i < n * m; i++) if (!body.includes(i)) free.push(i)
    apple = free[require('node:crypto').randomInt(free.length)]
    stdin.write(Math.floor(apple / m) + 1 + ' ' + ((apple % m) + 1) + '\n')
  }
  function move(s) {
    if (!s.length || s.length > n * m) return false
    for (let i = 0; i < s.length; i++) {
      const op = s[i],
        x = body[0]
      if (!'UDLR'.includes(op) || (op === 'L' && x % m === 0) || (op === 'R' && x % m === m - 1)) return false
      const y = x + { U: -m, D: m, L: -1, R: 1 }[op]
      if (y < 0 || y >= n * m || (y === apple) !== (i === s.length - 1)) return false
      if (y !== apple) body.pop()
      if (body.includes(y)) return false
      body.unshift(y)
    }
    return true
  }
  stdin.write(values[0] + '\n')
  next()
  return {
    feed(chunk) {
      if (wrong) return
      for (const ch of chunk.toString('latin1')) {
        if (done || line.length > n * m + 1 || (ch === '\n' && !move(line.replace(/\r$/, '')))) {
          wrong = true
          if (!done) stdin.end()
          return
        }
        if (ch === '\n') {
          line = ''
          next()
        } else line += ch
      }
    },
    verdict: (status) => (wrong || (status === 'AC' && !done) ? 'WA' : status),
  }
}

// Each compiler and each test gets its own user, namespaces and disposable filesystem.
async function sandbox(command, payload, input, limit, compile, options = {}) {
  const dir = await fs.mkdtemp('/run/vpoj-')
  try {
    await fs.writeFile(dir + '/payload', payload, { mode: 0o644 })
    await fs.chmod(dir + '/payload', 0o444)
    const files = Object.keys(options.files || {})
    for (const file of files) {
      await fs.writeFile(dir + '/' + file, options.files[file])
      await fs.chmod(dir + '/' + file, 0o444)
    }
    await fs.chmod(dir, 0o711)
    const props = [
      'DynamicUser=yes',
      'PrivateNetwork=yes',
      'NoNewPrivileges=yes',
      'MemoryMax=384M',
      'CPUQuota=100%',
      'TasksMax=48',
      'LimitFSIZE=16777216',
      'LimitCORE=0',
      'KillMode=control-group',
      'TimeoutStopSec=1s',
      'RuntimeMaxSec=' + (limit + 500) + 'ms',
      'SystemCallFilter=~@reboot @swap @raw-io @clock @module @debug bpf keyctl add_key request_key',
    ]
    const args = [
      '--quiet',
      '--wait',
      '--pipe',
      '--collect',
      ...props.flatMap((x) => ['-p', x]),
      '/usr/bin/env',
      '-i',
      '/usr/bin/bwrap',
      '--unshare-all',
      '--die-with-parent',
      '--new-session',
      '--cap-drop',
      'ALL',
      '--setenv',
      'PATH',
      '/usr/bin',
      '--setenv',
      'HOME',
      '/tmp',
      '--setenv',
      'LANG',
      'C.UTF-8',
      ...mounts,
      ...files.flatMap((file) => ['--ro-bind', dir + '/' + file, '/' + file]),
      '--ro-bind',
      '/etc/alternatives',
      '/etc/alternatives',
      '--ro-bind',
      '/etc/java',
      '/etc/java',
      '--symlink',
      'usr/lib64',
      '/lib64',
      '--symlink',
      'usr/lib',
      '/lib',
      '--symlink',
      'usr/bin',
      '/bin',
      '--ro-bind',
      dir + '/payload',
      '/payload',
      '--proc',
      '/proc',
      '--dev',
      '/dev',
      '--tmpfs',
      '/tmp',
      '--chdir',
      '/tmp',
      '/usr/bin/sh',
      '-c',
      'exec timeout -s KILL ' + limit / 1000 + 's sh -c "$1"',
      'judge',
      command,
    ]
    return await new Promise((resolve, reject) => {
      const start = performance.now()
      const child = spawn('/usr/bin/systemd-run', args, { timeout: limit + 5000 })
      const chunks = []
      let bytes = 0,
        err = '',
        errorBytes = 0
      child.on('error', reject)
      child.stdin.on('error', () => {})
      const game = options.interactive && snake(input, child.stdin)
      if (options.channel) {
        options.channel.from.pipe(child.stdin)
        child.stdout.pipe(options.channel.to)
        child.stdout.on('close', () => options.channel.to.end())
      } else if (!game) child.stdin.end(input)
      child.stdout.on('data', (data) => {
        bytes += data.length
        if (bytes <= (compile ? 8388608 : options.cap || 1048576)) {
          chunks.push(data)
          if (game) game.feed(data)
        } else child.stdout.destroy()
      })
      child.stderr.on('data', (data) => {
        errorBytes += data.length
        if (err.length < 2048) err += data.toString().slice(0, 2048)
        if (errorBytes > 1048576) child.stderr.destroy()
      })
      child.on('close', (code) => {
        const ms = Math.round(performance.now() - start)
        const out = Buffer.concat(chunks)
        const status =
          bytes > out.length || errorBytes > 1048576
            ? 'OLE'
            : code === 0
              ? 'AC'
              : compile && /^(bwrap:|Failed to |Unknown assignment)/.test(err)
                ? 'SE'
                : ms >= limit
                  ? 'TL'
                  : compile
                    ? 'CE'
                    : 'RE'
        resolve({ status: game ? game.verdict(status) : status, ms, out, err })
      })
    })
  } finally {
    await fs.rm(dir, { recursive: true, force: true })
  }
}

// Keep the jury and contestant in separate sandboxes. Only their protocol streams cross.
async function interact(run, artifact, interactor, input, limit) {
  const queries = new PassThrough()
  const replies = new PassThrough()
  try {
    const [player, jury] = await Promise.all([
      sandbox(run, artifact, '', limit, false, {
        channel: { from: replies, to: queries },
        cap: 16 * 1048576,
      }),
      sandbox(
        'cp /payload jury && chmod 700 jury && exec ./jury /input',
        interactor,
        '',
        limit + 1500,
        false,
        {
          files: { input },
          channel: { from: queries, to: replies },
          cap: 16 * 1048576,
        },
      ),
    ])
    const verdict = jury.err.trim()
    if (verdict.startsWith('WA:') && player.status !== 'TL' && player.status !== 'OLE')
      return { status: 'WA', ms: player.ms }
    if (player.status !== 'AC') return player
    return { status: jury.status === 'AC' && verdict === 'AC' ? 'AC' : 'SE', ms: player.ms }
  } finally {
    queries.destroy()
    replies.destroy()
  }
}

const normalize = (s) => s.trim().replace(/\s+/g, ' ')
module.exports = async function judge(lang, code, problem, task) {
  const [build, run] = commands[lang]
  const artifact = await sandbox(build, code, '', 15000, true)
  if (artifact.status !== 'AC') {
    if (artifact.status === 'SE') console.error(artifact.err)
    return { status: artifact.status, detail: artifact.status === 'CE' ? artifact.err : '' }
  }
  let ms = 0
  if (task) {
    const interactive = task.checker === '04G'
    const duplex = task.checker === 'interactive'
    const custom = ['custom', 'twice'].includes(task.checker)
    const insensitive = task.checker === 'insensitive'
    if (!task.cases || !(duplex || custom || insensitive || /^(exact|\d{2}[A-Z])$/.test(task.checker)))
      throw Error('Invalid archive')
    const checker = interactive
      ? null
      : await fs.readFile(duplex ? task.dir + '/interactor' : (custom ? task.dir : task.root) + '/check')
    const glue = task.checker === 'twice' ? await fs.readFile(task.dir + '/glue') : null
    const checkArgs = custom ? '' : (insensitive ? 'exact' : task.checker) + ' '
    for (let i = 0; i < task.cases; i++) {
      const file = task.dir + '/' + i
      const input = await fs.readFile(file + '.in')
      const execute = (data) =>
        sandbox(run, artifact.out, data, problem.limit, false, {
          interactive,
          cap: interactive ? 1048576 : 48 * 1048576,
        })
      let result = duplex
        ? await interact(run, artifact.out, checker, input, problem.limit)
        : await execute(input)
      ms = Math.max(ms, result.ms)
      if (result.status !== 'AC') return { status: result.status, ms, failed: i + 1 }
      if (interactive || duplex) continue
      const answer = await fs.readFile(file + '.out')
      if (glue) {
        const second = await sandbox(
          'cp /payload glue && chmod 700 glue && exec ./glue /input /output /answer',
          glue,
          '',
          10000,
          false,
          { files: { input, output: result.out, answer }, cap: 48 * 1048576 },
        )
        if (second.status !== 'AC')
          return { status: second.out.subarray(0, 3).toString() === 'WA:' ? 'WA' : 'SE', ms, failed: i + 1 }
        result = await execute(second.out)
        ms = Math.max(ms, result.ms)
        if (result.status !== 'AC') return { status: result.status, ms, failed: i + 1 }
      }
      if (insensitive) {
        for (const data of [result.out, answer])
          for (let j = 0; j < data.length; j++) if (data[j] >= 65 && data[j] <= 90) data[j] += 32
      }
      const checked = await sandbox(
        'cp /payload check && chmod 700 check && exec ./check ' + checkArgs + '/input /output /answer',
        checker,
        '',
        15000,
        false,
        { files: { input, output: result.out, answer } },
      )
      const verdict = checked.out.toString().trim()
      if (checked.status !== 'AC' || verdict !== 'AC')
        return { status: verdict.startsWith('WA:') ? 'WA' : 'SE', ms, failed: i + 1 }
    }
    return { status: 'AC', ms }
  }
  for (const [i, test] of problem.tests.entries()) {
    const result = await sandbox(run, artifact.out, test.input, problem.limit, false)
    ms = Math.max(ms, result.ms)
    if (result.status === 'SE') console.error(result.err)
    if (result.status !== 'AC') return { status: result.status, ms, failed: i + 1 }
    if (normalize(result.out.toString()) !== normalize(test.output))
      return { status: 'WA', ms, failed: i + 1 }
  }
  return { status: 'AC', ms }
}
