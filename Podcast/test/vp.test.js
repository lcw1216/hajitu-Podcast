const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const { spawn } = require('node:child_process')
const { once } = require('node:events')
const Database = require('better-sqlite3')
const root = path.resolve(__dirname, '..')

test('VP ownership, versioning, judge and expiry', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vp-test-'))
  for (const f of ['server.js', 'vp.js', 'judge.js']) fs.copyFileSync(path.join(root, f), path.join(dir, f))
  const port = process.env.VP_TEST_PORT || 31961
  const proc = spawn(process.execPath, ['server.js'], {
    cwd: dir,
    env: {
      ...process.env,
      PORT: port,
      NODE_PATH: process.env.NODE_PATH || path.join(root, 'node_modules'),
      UPLOAD_DIR: path.join(dir, 'uploads'),
    },
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  t.after(async () => {
    if (proc.exitCode === null) {
      const closed = once(proc, 'exit')
      proc.kill()
      await closed
    }
    fs.rmSync(dir, { recursive: true, force: true })
  })
  await Promise.race([
    once(proc.stdout, 'data'),
    once(proc, 'exit').then(() => {
      throw Error('startup failed')
    }),
  ])
  function client() {
    let cookie = ''
    return async (url, body, status = 200, method = body ? 'POST' : 'GET') => {
      const res = await fetch('http://127.0.0.1:' + port + '/api/' + url, {
        method,
        headers: { cookie, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      cookie = res.headers.get('set-cookie')?.split(';')[0] || cookie
      const data = await res.json()
      assert.equal(res.status, status, JSON.stringify(data))
      return data
    }
  }
  const admin = client(),
    user = client()
  await user('vp', undefined, 401)
  await admin('register', { username: 'admin', password: 'test' })
  await user('register', { username: 'student', password: 'test' })
  const config = {
    name: '测试',
    minutes: 15,
    problems: [
      {
        title: 'A+B',
        statement: '求和',
        limit: 1000,
        tests: [
          { input: '1 2', output: '3' },
          { input: '3 5', output: '8' },
        ],
      },
    ],
    srk: {
      contest: { duration: [15, 'min'] },
      problems: [{ alias: 'A' }],
      rows: [{ user: { name: 'team' }, statuses: [{ solutions: [{ time: [2, 'min'], result: 'AC' }] }] }],
    },
  }
  await user('vp', config, 403)
  await admin('vp', { ...config, minutes: 0 }, 400)
  await admin('vp', config)
  for (const statement of [undefined, '', '  \n']) {
    const body = { ...config, problems: [{ ...config.problems[0], statement }] }
    const { id } = await admin('vp', body)
    assert.equal((await admin('vp/' + id + '/edit')).problems[0].statement, '题面请看pdf')
  }
  await user('vp/1/edit', undefined, 403)
  const base = 'vp/runs/1'
  await user('vp/1/start', {})
  assert.equal((await user('vp/1/start', {})).id, 1)
  await admin('vp/1', { ...config, name: '新版' }, 200, 'PUT')
  assert.equal((await admin('vp/1/edit')).name, '新版')
  await admin('vp/1', { ...config, problems: [{ ...config.problems[0], statement: '' }] }, 200, 'PUT')
  assert.equal((await admin('vp/1/edit')).problems[0].statement, '题面请看pdf')
  const { run } = await user(base)
  assert.equal(run.name, '测试')
  assert.equal(run.problems[0].statement, '求和')
  assert.equal(run.problems[0].tests, undefined)
  await admin(base, undefined, 404)
  await user(base, { problem: 1, lang: 'cpp', code: 'x' }, 400)
  if (process.env.VP_SANDBOX_TEST === '1') {
    for (const [lang, code, status] of [
      ['cpp', '#include<bits/stdc++.h>\nint main(){int a,b;std::cin>>a>>b;std::cout<<a+b;}', 'AC'],
      [
        'java',
        'import java.util.*; public class Main{public static void main(String[] args){Scanner s=new Scanner(System.in); System.out.println(s.nextInt()+s.nextInt());}}',
        'AC',
      ],
      ['python', 'print(sum(map(int,input().split())))', 'AC'],
      ['python', 'print(3)', 'WA'],
      ['python', 'while True: pass', 'TL'],
      ['python', 'raise Exception()', 'RE'],
      ['cpp', 'invalid', 'CE'],
    ]) {
      const { id } = await user(base, { lang, code, problem: 0 }, 202)
      await admin('vp/jobs/' + id, undefined, 404)
      assert.equal((await user('vp/jobs/' + id)).code, code)
      let job
      for (let n = 0; n < 150; n++) {
        await new Promise((resolve) => setTimeout(resolve, 200))
        job = (await user(base + '?poll=1')).jobs[0]
        if (!['Queued', 'Running'].includes(job.status)) break
      }
      assert.equal(job.status, status, JSON.stringify(job))
      if (status === 'WA') assert.equal(job.failed, 2)
      console.log(lang, status)
    }
  }
  const db = new Database(path.join(dir, 'acm.db'))
  db.exec('UPDATE vp_runs SET start=0')
  db.close()
  await user(base, { problem: 0, lang: 'cpp', code: 'x' }, 409)
  assert.equal((await user('vp/1/start', {})).id, 2)
  assert.equal((await user('vp/runs/2')).run.problems[0].statement, '题面请看pdf')
})
