const fs = require('node:fs')
const path = require('node:path')

module.exports = function archive(app, db, auth, uploads) {
  const root = path.resolve(uploads, 'archive')
  const read = (file) => JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'))
  const events = fs.existsSync(path.join(root, 'index.json')) ? read('index.json') : []
  const find = (slug) => events.find((e) => e.slug === slug)
  const sql = (s) => db.prepare(s)
  db.exec(`
    CREATE TABLE IF NOT EXISTS vp_archive(contest INTEGER PRIMARY KEY REFERENCES vp_contests(id), slug TEXT UNIQUE);
    CREATE TABLE IF NOT EXISTS vp_practice(run INTEGER PRIMARY KEY REFERENCES vp_runs(id) ON DELETE CASCADE);
  `)
  const active = sql(`SELECT r.id FROM vp_runs r JOIN vp_versions v ON r.version=v.id
    WHERE r.uid=? AND r.contest=? AND (r.id IN (SELECT run FROM vp_practice))=?
    AND (? OR r.start+v.minutes*60000>?) ORDER BY r.id DESC LIMIT 1`)
  const lookup = sql('SELECT contest FROM vp_archive WHERE slug=?')
  app.get('/api/archive', (req, res) => {
    const uid = req.session.userId || 0
    res.set('Cache-Control', 'private, no-store').json(
      events.map((e) => {
        const contest = lookup.get(e.slug)?.contest
        const solved = new Set(
          contest
            ? sql(`SELECT DISTINCT problem FROM vp_jobs j JOIN vp_runs r ON r.id=j.run
        WHERE r.uid=? AND r.contest=? AND j.status='AC'`)
                .all(uid, contest)
                .map((x) => x.problem)
            : [],
        )
        return {
          ...e,
          active: contest && active.get(uid, contest, 0, 0, Date.now())?.id,
          problems: e.problems.map(({ title, available, qojId }, i) => ({
            qojId,
            title,
            available,
            solved: solved.has(i),
          })),
        }
      }),
    )
  })
  const previewDir = path.join(root, '..', 'previews')
  const indexFile = path.join(previewDir, 'index.json')
  const pages = fs.existsSync(indexFile) ? JSON.parse(fs.readFileSync(indexFile, 'utf8')) : {}
  app.get('/api/archive/:slug/preview/:name', (req, res) => {
    const { slug, name } = req.params
    const list = find(slug) && pages[slug]?.[name]
    if (!Array.isArray(list)) return res.status(404).json({ error: '暂无题面' })
    res.json(list)
  })
  app.get('/api/archive/:slug/pages/:page.webp', (req, res) => {
    const { slug, page } = req.params
    if (!find(slug) || !pages[slug]?.statement.includes(Number(page))) return res.sendStatus(404)
    res.sendFile(path.join(previewDir, slug + '-' + Number(page) + '.webp'), { maxAge: '1h' })
  })
  // A script-free reader also works inside older cached VP pages.
  app.get('/api/archive/:slug/read/:name', (req, res) => {
    const { slug, name } = req.params
    const list = find(slug) && pages[slug]?.[name]
    if (!Array.isArray(list)) return res.sendStatus(404)
    const images = list.map((page, i) =>
      `<img src="../pages/${page}.webp" alt="第 ${i + 1} 页" loading="${i ? 'lazy' : 'eager'}">`
    )
    res.set('Content-Security-Policy', "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'")
    res.send(`<!doctype html><html lang="zh-CN"><meta charset="utf-8">
      <meta name="viewport" content="width=device-width,initial-scale=1">
      <title>赛事归档 · ${name === 'statement' ? '试卷' : name + ' 题'}</title>
      <style>body{margin:0;background:#27272a}img{display:block;width:100%;max-width:1100px;margin:0 auto 8px}</style>
      <main>${images.join('')}</main></html>`)
  })
  app.get('/api/archive/:slug/:paper.pdf', (req, res) => {
    const e = find(req.params.slug)
    const p = req.params.paper
    if (!e || !(p === 'statement' || (/^[A-Z]$/.test(p) && e.problems[p.charCodeAt(0) - 65])))
      return res.sendStatus(404)
    res.vary('Accept').vary('Sec-Fetch-Dest')
    const browser = ['document', 'iframe', 'embed', 'object'].includes(req.get('Sec-Fetch-Dest')) ||
      req.get('Accept')?.includes('text/html')
    if (browser && pages[e.slug]?.[p] && req.query.download !== '1')
      return res.redirect(302, '/api/archive/' + e.slug + '/read/' + p)
    res.sendFile(path.join(root, e.slug, p + '.pdf'))
  })
  app.post('/api/archive/:slug/start', auth, (req, res) => {
    const e = find(req.params.slug)
    if (!e || typeof req.body?.practice !== 'boolean')
      return res.status(400).json({ error: '赛事或模式无效' })
    const practice = Number(req.body.practice)
    const uid = req.session.userId
    res.json(
      db.transaction(() => {
        let contest = lookup.get(e.slug)?.contest
        if (!contest) {
          const version = sql('INSERT INTO vp_versions(name,minutes,count,teams,data) VALUES(?,?,?,?,?)').run(
            e.name,
            e.minutes,
            e.problems.length,
            e.teams,
            JSON.stringify({ problems: e.problems }),
          ).lastInsertRowid
          contest = sql('INSERT INTO vp_contests(version) VALUES(?)').run(version).lastInsertRowid
          sql('INSERT INTO vp_archive VALUES(?,?)').run(contest, e.slug)
        }
        const now = Date.now()
        const old = active.get(uid, contest, practice, practice, now)
        if (old) return old
        const id = sql(
          'INSERT INTO vp_runs(uid,contest,version,start) SELECT ?,id,version,? FROM vp_contests WHERE id=?',
        ).run(uid, now, contest).lastInsertRowid
        if (practice) sql('INSERT INTO vp_practice VALUES(?)').run(id)
        return { id }
      })(),
    )
  })
  return {
    srk: (slug) => read(slug + '/srk.json'),
    task(slug, index) {
      const problem = find(slug)?.problems[index]
      if (!problem?.available) return null
      return { root, dir: path.join(root, slug, String.fromCharCode(65 + index)), ...problem }
    },
  }
}
