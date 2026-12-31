const judge = require('./judge')

function validate({ name, minutes, problems, srk }) {
  const str = (v, max) => typeof v === 'string' && v.length <= max
  if (!str(name, 100) || !name.trim() || !Number.isInteger(minutes) || minutes < 1 || minutes > 1440)
    return '请输入比赛名称和 1–1440 分钟的时长'
  if (!Array.isArray(problems) || !problems.length || problems.length > 26) return '题数限制为 1–26'
  for (const [i, p] of problems.entries()) {
    const alias = String.fromCharCode(65 + i)
    if (!p || !str(p.title, 150) || !p.title.trim()) return alias + ' 题缺少标题'
    if (p.statement != null && !str(p.statement, 100000)) return alias + ' 题面须为不超过 100000 字的文本'
    if (!Number.isInteger(p.limit) || p.limit < 500 || p.limit > 5000) return alias + ' 题时限为 500–5000 ms'
    if (
      !Array.isArray(p.tests) ||
      !p.tests.length ||
      p.tests.length > 30 ||
      p.tests.some((t) => !t || !str(t.input, 524288) || !str(t.output, 524288))
    )
      return alias + ' 题需要 1–30 组输入和输出'
  }
  if (srk != null) {
    const pair = (t) =>
      Array.isArray(t) &&
      Number.isFinite(t[0]) &&
      t[0] >= 0 &&
      [undefined, 'ms', 's', 'm', 'min', 'h'].includes(t[1])
    const cfg = srk.sorter?.config
    if (
      !Array.isArray(srk.problems) ||
      srk.problems.length !== problems.length ||
      !Array.isArray(srk.rows) ||
      !srk.rows.length ||
      srk.rows.length > 10000 ||
      (cfg?.penalty != null && !pair(cfg.penalty)) ||
      (cfg?.noPenaltyResults != null && !Array.isArray(cfg.noPenaltyResults)) ||
      srk.rows.some(
        (r) =>
          !str(r?.user?.name, 500) ||
          !Array.isArray(r.statuses) ||
          r.statuses.length > problems.length ||
          r.statuses.some(
            (s) =>
              !s ||
              (s.solutions != null && !Array.isArray(s.solutions)) ||
              ((s.tries || s.result) && !s.solutions?.length) ||
              s.solutions?.some((x) => !str(x?.result, 30) || !pair(x.time)),
          ),
      )
    )
      return '请导入题数一致且含逐次提交时间的 SRK 榜单'
  }
}

module.exports = function installVP(app, db, auth, admin, uploads) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS vp_contests(id INTEGER PRIMARY KEY, version INTEGER);
    CREATE TABLE IF NOT EXISTS vp_versions(id INTEGER PRIMARY KEY, name TEXT, minutes INTEGER, count INTEGER, teams INTEGER, data TEXT);
    CREATE TABLE IF NOT EXISTS vp_runs(id INTEGER PRIMARY KEY, uid INTEGER REFERENCES users(id) ON DELETE CASCADE,
      contest INTEGER REFERENCES vp_contests(id), version INTEGER REFERENCES vp_versions(id), start INTEGER);
    CREATE INDEX IF NOT EXISTS vp_owner ON vp_runs(uid,contest,id);
    CREATE TABLE IF NOT EXISTS vp_jobs(id INTEGER PRIMARY KEY, run INTEGER REFERENCES vp_runs(id) ON DELETE CASCADE,
      problem INTEGER, elapsed INTEGER, lang TEXT, code TEXT, status TEXT, ms INTEGER, failed INTEGER, detail TEXT);
    CREATE INDEX IF NOT EXISTS vp_history ON vp_jobs(run,id);
    CREATE INDEX IF NOT EXISTS vp_queue ON vp_jobs(status,id);
    UPDATE vp_jobs SET status='Queued' WHERE status='Running';
  `)
  const archive = require('./archive')(app, db, auth, uploads)
  const sql = (s) => db.prepare(s)
  const error = (res, message, status = 400) => res.status(status).json({ error: message })
  const current = (id) =>
    sql(
      'SELECT v.* FROM vp_contests c JOIN vp_versions v ON c.version=v.id WHERE c.id=? AND c.id NOT IN (SELECT contest FROM vp_archive)',
    ).get(id)
  function save(req, res) {
    const invalid = validate(req.body || {})
    if (invalid) return error(res, invalid)
    const { name, minutes, problems, srk } = req.body
    for (const p of problems) {
      if (!p.statement?.trim()) p.statement = '题面请看pdf'
    }
    if (req.params.id && !current(req.params.id)) return error(res, '比赛不存在', 404)
    const id = db.transaction(() => {
      const version = sql('INSERT INTO vp_versions(name,minutes,count,teams,data) VALUES(?,?,?,?,?)').run(
        name.trim(),
        minutes,
        problems.length,
        srk?.rows.length || 0,
        JSON.stringify({ problems, srk }),
      ).lastInsertRowid
      if (!req.params.id)
        return sql('INSERT INTO vp_contests(version) VALUES(?)').run(version).lastInsertRowid
      sql('UPDATE vp_contests SET version=? WHERE id=?').run(version, req.params.id)
      return Number(req.params.id)
    })()
    res.json({ id })
  }
  app.post('/api/vp', admin, save)
  app.put('/api/vp/:id', admin, save)
  app.get('/api/vp/:id/edit', admin, (req, res) => {
    const v = current(req.params.id)
    if (!v) return error(res, '比赛不存在', 404)
    res.json({ name: v.name, minutes: v.minutes, ...JSON.parse(v.data) })
  })
  app.get('/api/vp', auth, (req, res) => {
    const uid = req.session.userId
    const contests = sql(`SELECT c.id,v.name,v.minutes,v.count,v.teams FROM vp_contests c
      JOIN vp_versions v ON c.version=v.id WHERE c.id NOT IN (SELECT contest FROM vp_archive) ORDER BY c.id DESC`).all()
    const runs = sql(`SELECT r.id,r.contest,r.start,v.name,v.minutes FROM vp_runs r
      JOIN vp_versions v ON v.id=r.version WHERE uid=? AND r.id NOT IN (SELECT run FROM vp_practice) ORDER BY r.id DESC`).all(
      uid,
    )
    res.json({ contests, runs, now: Date.now() })
  })
  app.post('/api/vp/:id/start', auth, (req, res) => {
    const v = current(req.params.id)
    if (!v) return error(res, '比赛不存在', 404)
    const uid = req.session.userId,
      now = Date.now()
    const active = sql(`SELECT r.id FROM vp_runs r JOIN vp_versions v ON v.id=r.version
      WHERE uid=? AND contest=? AND start+minutes*60000>? LIMIT 1`).get(uid, req.params.id, now)
    if (active) return res.json(active)
    res.json({
      id: sql('INSERT INTO vp_runs(uid,contest,version,start) VALUES(?,?,?,?)').run(
        uid,
        req.params.id,
        v.id,
        now,
      ).lastInsertRowid,
    })
  })
  const owned = (req) =>
    sql(`SELECT r.*,v.minutes,v.name,v.count, (SELECT slug FROM vp_archive WHERE contest=r.contest) slug, r.id IN (SELECT run FROM vp_practice) practice FROM vp_runs r JOIN vp_versions v ON v.id=r.version
    WHERE r.id=? AND uid=?`).get(req.params.id, req.session.userId)
  app.get('/api/vp/runs/:id', auth, (req, res) => {
    const r = owned(req)
    if (!r) return error(res, '记录不存在', 404)
    const jobs = sql(
      'SELECT id,problem,elapsed,lang,status,ms,failed,detail FROM vp_jobs WHERE run=? ORDER BY id DESC',
    ).all(r.id)
    const result = { now: Date.now(), jobs }
    if (!req.query.poll) {
      const { problems, srk } = JSON.parse(sql('SELECT data FROM vp_versions WHERE id=?').get(r.version).data)
      result.run = {
        ...r,
        srk: r.slug && !r.practice ? archive.srk(r.slug) : srk,
        problems: r.slug
          ? problems.map(({ title, limit, available, qojId }, i) => ({
              qojId,
              title,
              limit,
              available,
              statement: '题面请看pdf',
              pdf: '/api/archive/' + r.slug + '/' + String.fromCharCode(65 + i) + '.pdf',
            }))
          : problems.map(({ title, statement, limit }) => ({ title, statement, limit })),
      }
    }
    res.json(result)
  })
  app.get('/api/vp/jobs/:id', auth, (req, res) => {
    const job = sql('SELECT code FROM vp_jobs j JOIN vp_runs r ON j.run=r.id WHERE j.id=? AND r.uid=?').get(
      req.params.id,
      req.session.userId,
    )
    if (!job) return error(res, '提交不存在', 404)
    res.json(job)
  })
  app.post('/api/vp/runs/:id', auth, (req, res) => {
    const r = owned(req)
    if (!r) return error(res, '记录不存在', 404)
    const elapsed = Date.now() - r.start
    if (!r.practice && elapsed >= r.minutes * 60000) return error(res, '比赛已结束', 409)
    const { problem, lang, code } = req.body || {}
    if (
      !Number.isInteger(problem) ||
      problem < 0 ||
      problem >= r.count ||
      !['cpp', 'java', 'python'].includes(lang) ||
      typeof code !== 'string' ||
      !code.trim() ||
      Buffer.byteLength(code) > 65536
    )
      return error(res, '题号、语言或代码无效（上限 64 KB）')
    if (r.slug && !archive.task(r.slug, problem)) return error(res, '未提供评测数据', 409)
    if (!r.practice && sql('SELECT count(*) n FROM vp_jobs WHERE run=?').get(r.id).n >= 300)
      return error(res, '已达本场提交上限', 429)
    const recent = sql(
      'SELECT count(*) n FROM vp_jobs j JOIN vp_runs r ON r.id=j.run WHERE uid=? AND start+elapsed>?',
    ).get(r.uid, Date.now() - 60000)
    if (recent.n >= 10) return error(res, '每分钟最多提交 10 次', 429)
    const queue = sql(
      "SELECT uid FROM vp_jobs j JOIN vp_runs r ON r.id=j.run WHERE status IN ('Queued','Running')",
    ).all()
    if (queue.length >= 20 || queue.some((q) => q.uid === r.uid)) return error(res, '请等待当前评测完成', 429)
    const id = sql(
      "INSERT INTO vp_jobs(run,problem,elapsed,lang,code,status) VALUES(?,?,?,?,?,'Queued')",
    ).run(r.id, problem, elapsed, lang, code).lastInsertRowid
    res.status(202).json({ id })
    drain()
  })

  let busy = false
  async function drain() {
    if (busy) return
    busy = true
    try {
      for (;;) {
        const job =
          sql(`SELECT j.*,v.data,(SELECT slug FROM vp_archive WHERE contest=r.contest) slug FROM vp_jobs j JOIN vp_runs r ON r.id=j.run
          JOIN vp_versions v ON v.id=r.version WHERE j.status='Queued' ORDER BY j.id LIMIT 1`).get()
        if (!job) break
        sql("UPDATE vp_jobs SET status='Running' WHERE id=?").run(job.id)
        let result
        try {
          result = await judge(
            job.lang,
            job.code,
            JSON.parse(job.data).problems[job.problem],
            job.slug ? archive.task(job.slug, job.problem) : null,
          )
        } catch (e) {
          console.error(e)
          result = { status: 'SE' }
        }
        sql('UPDATE vp_jobs SET status=?,ms=?,failed=?,detail=? WHERE id=?').run(
          result.status,
          result.ms ?? null,
          result.failed ?? null,
          result.detail ?? null,
          job.id,
        )
      }
    } finally {
      busy = false
    }
  }
  drain()
}
