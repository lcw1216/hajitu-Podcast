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

// Each compiler and each test gets its own user, namespaces and disposable filesystem.
async function sandbox(command, payload, input, limit, compile) {
  const dir = await fs.mkdtemp('/run/vpoj-')
  try {
    await fs.writeFile(dir + '/payload', payload, { mode: 0o644 })
    await fs.chmod(dir + '/payload', 0o444)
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
      child.stdin.end(input)
      child.stdout.on('data', (data) => {
        bytes += data.length
        if (bytes <= (compile ? 8388608 : 1048576)) chunks.push(data)
        else child.stdout.destroy()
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
        resolve({ status, ms, out, err })
      })
    })
  } finally {
    await fs.rm(dir, { recursive: true, force: true })
  }
}

const normalize = (s) => s.trim().replace(/\s+/g, ' ')
module.exports = async function judge(lang, code, problem) {
  const [build, run] = commands[lang]
  const artifact = await sandbox(build, code, '', 15000, true)
  if (artifact.status !== 'AC') {
    if (artifact.status === 'SE') console.error(artifact.err)
    return { status: artifact.status, detail: artifact.status === 'CE' ? artifact.err : '' }
  }
  let ms = 0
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
