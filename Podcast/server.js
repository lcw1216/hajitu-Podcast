const express = require('express');
const session = require('express-session');
const Database = require('better-sqlite3');
const path = require('path');
const crypto = require('crypto');
const fs = require('fs');

// ===== 加载 .env（API key 等敏感配置，已被 gitignore 忽略） =====
(function loadEnvFile() {
  const envPath = path.join(__dirname, '.env');
  if (fs.existsSync(envPath)) {
    const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
    for (const line of lines) {
      const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
      if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
    }
  }
})();

const app = express();
const PORT = process.env.PORT || 3000;

app.set('trust proxy', 1);

const db = new Database(path.join(__dirname, 'acm.db'));
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    password_salt TEXT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS contests (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    creator_id INTEGER NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    is_finished INTEGER DEFAULT 0,
    FOREIGN KEY (creator_id) REFERENCES users(id)
  );

  CREATE TABLE IF NOT EXISTS submissions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    contest_id INTEGER NOT NULL,
    problem TEXT NOT NULL,
    code TEXT DEFAULT '',
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(user_id, contest_id, problem),
    FOREIGN KEY (user_id) REFERENCES users(id),
    FOREIGN KEY (contest_id) REFERENCES contests(id)
  );

  CREATE TABLE IF NOT EXISTS submission_versions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    contest_id INTEGER NOT NULL,
    problem TEXT NOT NULL,
    user_id INTEGER NOT NULL,
    code TEXT DEFAULT '',
    name TEXT DEFAULT '',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (contest_id) REFERENCES contests(id),
    FOREIGN KEY (user_id) REFERENCES users(id)
  );

  CREATE TABLE IF NOT EXISTS machine_status (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    user_id INTEGER,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id)
  );

  CREATE TABLE IF NOT EXISTS activities (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    contest_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    problem TEXT NOT NULL,
    action TEXT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (contest_id) REFERENCES contests(id),
    FOREIGN KEY (user_id) REFERENCES users(id)
  );

  CREATE TABLE IF NOT EXISTS contest_records (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    contest_id INTEGER NOT NULL,
    problem TEXT NOT NULL,
    status TEXT NOT NULL,
    created_by INTEGER NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (contest_id) REFERENCES contests(id),
    FOREIGN KEY (created_by) REFERENCES users(id)
  );

  CREATE INDEX IF NOT EXISTS idx_contest_records
    ON contest_records(contest_id, problem, id);
`);

// 机器占用状态只有一行
db.prepare('INSERT OR IGNORE INTO machine_status (id, user_id) VALUES (1, NULL)').run();

// ===== ACM 赛制判题记录与罚时计算 =====
const PROBLEM_SET = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L', 'M', 'N'];
const RECORD_STATUSES = ['AC', 'WA', 'TLE', 'RE', 'CE', 'PE'];
// 除 CE 外的非 AC 结果，每次计 20 分钟罚时
const PENALTY_STATUSES = ['WA', 'TLE', 'RE', 'PE'];
const PENALTY_MINUTES = 20;
// 比赛时长：5 小时
const CONTEST_DURATION_MINUTES = 300;

// SQLite 的 CURRENT_TIMESTAMP 为 UTC，且不带 Z，统一按 UTC 解析
function parseUtcTime(value) {
  if (!value) return null;
  const str = String(value);
  if (/Z$|[+-]\d{2}:\d{2}$/.test(str)) return new Date(str);
  return new Date(str.replace(' ', 'T') + 'Z');
}

function isRequestAdmin(req) {
  return !!findSessionAdmin(req);
}

function canViewContestAssets(req, contest) {
  if (!contest) return false;
  return !!contest.started_at || isRequestAdmin(req);
}

function rawUpload(limit) {
  return express.raw({ type: () => true, limit });
}

function contestUploadDir(contestId) {
  return path.join(UPLOAD_DIR, 'contest-' + contestId);
}

function recordImageDir(contestId) {
  return path.join(contestUploadDir(contestId), 'records');
}

function detectImageExt(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 12) return null;
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4E && buf[3] === 0x47) return 'png';
  if (buf[0] === 0xFF && buf[1] === 0xD8 && buf[2] === 0xFF) return 'jpg';
  if (buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP') return 'webp';
  return null;
}

function computeScoreboard(contestId, includeCode = true) {
  const contest = db.prepare('SELECT id, created_at, started_at, duration_minutes, problem_count FROM contests WHERE id = ?').get(contestId);
  if (!contest) return null;

  const records = db.prepare(`
    SELECT r.id, r.problem, r.status, ${includeCode ? 'r.code,' : ''} r.screenshots, r.created_at, r.created_by, u.username AS creator_name
    FROM contest_records r LEFT JOIN users u ON u.id = r.created_by
    WHERE r.contest_id = ?
    ORDER BY r.created_at ASC, r.id ASC
  `).all(contestId);

  const durMinutes = contestDurationMinutes(contest);
  const probSet = contestProblems(contest);
  const startTime = parseUtcTime(contest.started_at);
  const endTime = startTime
    ? new Date(startTime.getTime() + durMinutes * 60000)
    : null;
  const now = Date.now();

  let phase = 'not_started';
  let remainingSeconds = 0;
  if (startTime) {
    if (now >= endTime.getTime()) {
      phase = 'ended';
    } else {
      phase = 'running';
      remainingSeconds = Math.max(0, Math.floor((endTime.getTime() - now) / 1000));
    }
  }
  const problems = [];
  const recordViews = [];
  let solvedCount = 0;
  let totalPenalty = 0;

  for (const problem of probSet) {
    const list = records.filter(r => r.problem === problem);
    const firstAcIndex = list.findIndex(r => r.status === 'AC');
    const countedBeforeAc = firstAcIndex < 0
      ? 0
      : list.slice(0, firstAcIndex).filter(r => PENALTY_STATUSES.indexOf(r.status) >= 0).length;

    let penalty = 0;
    let acMinutes = 0;

    const enriched = list.map((r, idx) => {
      let counted = false;
      let note;
      if (firstAcIndex < 0) {
        note = r.status === 'CE' ? 'CE 不计罚' : '未通过，暂不计罚';
      } else if (idx < firstAcIndex) {
        counted = PENALTY_STATUSES.indexOf(r.status) >= 0;
        note = counted ? '计罚 +' + PENALTY_MINUTES + ' 分钟' : 'CE 不计罚';
      } else if (idx === firstAcIndex) {
        counted = true;
        note = '计分';
      } else {
        note = 'AC 后提交，不计罚';
      }
      return {
        id: r.id,
        problem: r.problem,
        status: r.status,
        code: includeCode ? r.code || '' : undefined,
        screenshots: parseJsonArray(r.screenshots),
        created_at: r.created_at,
        creator_name: r.creator_name || '未知',
        counted: counted,
        note: note
      };
    });

    if (firstAcIndex >= 0) {
      const acTime = parseUtcTime(list[firstAcIndex].created_at);
      acMinutes = startTime && acTime
        ? Math.min(durMinutes, Math.max(0, Math.floor((acTime.getTime() - startTime.getTime()) / 60000)))
        : 0;
      penalty = startTime ? acMinutes + countedBeforeAc * PENALTY_MINUTES : 0;
      enriched[firstAcIndex].penalty = penalty;
      enriched[firstAcIndex].note = '计分 · 赛时 ' + acMinutes + ' 分钟'
        + (countedBeforeAc ? ' + ' + countedBeforeAc + ' 次非 AC ×' + PENALTY_MINUTES : '')
        + ' → 罚时 ' + penalty + ' 分钟';
      solvedCount += 1;
      totalPenalty += penalty;
    }

    const last = list.length ? list[list.length - 1] : null;
    problems.push({
      problem: problem,
      solved: firstAcIndex >= 0,
      status: firstAcIndex >= 0 ? 'AC' : (last ? last.status : null),
      attempts: list.length,
      waCount: countedBeforeAc,
      acMinutes: acMinutes,
      penalty: penalty
    });

    for (const view of enriched) recordViews.push(view);
  }

  recordViews.sort((a, b) => parseUtcTime(a.created_at) - parseUtcTime(b.created_at));

  return {
    contestId: contest.id,
    startAt: contest.started_at,
    endsAt: endTime ? endTime.toISOString() : null,
    durationMinutes: durMinutes,
    phase: phase,
    remainingSeconds: remainingSeconds,
    serverNow: new Date().toISOString(),
    solvedCount: solvedCount,
    totalProblems: probSet.length,
    totalPenalty: totalPenalty,
    problems: problems,
    records: recordViews
  };
}

// 旧表缺少 name 列时补充（幂等）
const versionColumns = db.prepare('PRAGMA table_info(submission_versions)').all();
if (!versionColumns.some(col => col.name === 'name')) {
  db.exec("ALTER TABLE submission_versions ADD COLUMN name TEXT DEFAULT ''");
}

// 比赛开始时间（旧比赛保持未开始状态，不影响原有数据）
const contestColumns = db.prepare('PRAGMA table_info(contests)').all();
if (!contestColumns.some(col => col.name === 'started_at')) {
  db.exec('ALTER TABLE contests ADD COLUMN started_at DATETIME');
}

// 预约开赛时间
const contestScheduleCols = db.prepare('PRAGMA table_info(contests)').all();
if (!contestScheduleCols.some(col => col.name === 'scheduled_at')) {
  db.exec('ALTER TABLE contests ADD COLUMN scheduled_at DATETIME');
}

// 比赛自定义配置与题面 PDF
const contestExtraCols = db.prepare('PRAGMA table_info(contests)').all();
if (!contestExtraCols.some(col => col.name === 'duration_minutes')) {
  db.exec('ALTER TABLE contests ADD COLUMN duration_minutes INTEGER DEFAULT 300');
}
if (!contestExtraCols.some(col => col.name === 'problem_count')) {
  db.exec('ALTER TABLE contests ADD COLUMN problem_count INTEGER DEFAULT 14');
}
if (!contestExtraCols.some(col => col.name === 'team_name')) {
  db.exec("ALTER TABLE contests ADD COLUMN team_name TEXT DEFAULT '本队'");
}
if (!contestExtraCols.some(col => col.name === 'statement_pdf')) {
  db.exec('ALTER TABLE contests ADD COLUMN statement_pdf TEXT');
}

// 提交记录附带代码与截图
const recordExtraCols = db.prepare('PRAGMA table_info(contest_records)').all();
if (!recordExtraCols.some(col => col.name === 'code')) {
  db.exec("ALTER TABLE contest_records ADD COLUMN code TEXT DEFAULT ''");
}
if (!recordExtraCols.some(col => col.name === 'screenshots')) {
  db.exec("ALTER TABLE contest_records ADD COLUMN screenshots TEXT DEFAULT '[]'");
}

// SRK 模拟榜单（独立表避免列表查询带出大 JSON）
db.exec(`
  CREATE TABLE IF NOT EXISTS contest_srk (
    contest_id INTEGER PRIMARY KEY,
    data TEXT NOT NULL,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );
`);

const UPLOAD_DIR = process.env.UPLOAD_DIR || path.resolve(__dirname, '..', 'contest-uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

function contestProblems(contest) {
  const n = Math.max(1, Math.min(26, Number(contest && contest.problem_count) || 14));
  return Array.from({ length: n }, (_, i) => String.fromCharCode(65 + i));
}

function contestDurationMinutes(contest) {
  return Math.max(1, Math.min(1440, Number(contest && contest.duration_minutes) || 300));
}

function parseJsonArray(value) {
  try {
    const v = JSON.parse(value || '[]');
    return Array.isArray(v) ? v : [];
  } catch (e) {
    return [];
  }
}

// 管理员标记
const userColumns = db.prepare('PRAGMA table_info(users)').all();
if (!userColumns.some(col => col.name === 'is_admin')) {
  db.exec('ALTER TABLE users ADD COLUMN is_admin INTEGER DEFAULT 0');
}

// 通过环境变量 ADMIN_USERNAMES（逗号分隔）指定初始管理员；若库中还没有管理员则兜底首个注册用户
(function bootstrapAdmins() {
  const names = (process.env.ADMIN_USERNAMES || '哈基图')
    .split(',')
    .map(s => s.trim())
    .filter(Boolean);
  const promote = db.prepare('UPDATE users SET is_admin = 1 WHERE username = ?');
  for (const name of names) promote.run(name);

  const adminCount = db.prepare('SELECT COUNT(*) AS n FROM users WHERE is_admin = 1').get().n;
  if (adminCount === 0) {
    const first = db.prepare('SELECT id FROM users ORDER BY id ASC LIMIT 1').get();
    if (first) promote.run(db.prepare('SELECT username FROM users WHERE id = ?').get(first.id).username);
  }
})();

// 为历史提交补齐初始版本记录（幂等）
const existingSubmissions = db.prepare(
  'SELECT contest_id, problem, user_id, code, updated_at FROM submissions'
).all();
const countVersions = db.prepare(
  'SELECT COUNT(*) AS n FROM submission_versions WHERE contest_id = ? AND problem = ? AND user_id = ?'
);
const insertVersion = db.prepare(
  'INSERT INTO submission_versions (contest_id, problem, user_id, code, created_at) VALUES (?, ?, ?, ?, ?)'
);
db.transaction(() => {
  for (const sub of existingSubmissions) {
    if (countVersions.get(sub.contest_id, sub.problem, sub.user_id).n === 0) {
      insertVersion.run(
        sub.contest_id, sub.problem, sub.user_id, sub.code || '',
        sub.updated_at || new Date().toISOString()
      );
    }
  }
})();

function hashPassword(password, salt) {
  return crypto.pbkdf2Sync(password, salt, 10000, 64, 'sha512').toString('hex');
}

app.use(express.json({ limit: '10mb' }));
app.use(session({
  secret: process.env.SESSION_SECRET || 'acm-groupwork-secret-key-2024',
  resave: false,
  saveUninitialized: false,
  cookie: {
    maxAge: 7 * 24 * 60 * 60 * 1000,
    httpOnly: true,
    sameSite: 'lax'
  }
}));

// 本地使用 Vite 的构建目录，线上构建产物与 server.js 同目录。
const dist = path.resolve(__dirname, '../Podcast-web/dist');
const publicRoot = fs.existsSync(path.join(dist, 'index.html')) ? dist : __dirname;
const serveWeb = express.static(publicRoot);
app.use((req, res, next) => {
  if (/^\/(?:|[\w-]+\.html|problem-set-data\.json|assets\/[\w.-]+)$/.test(req.path)) {
    return serveWeb(req, res, next);
  }
  next();
});

function toPublicUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    username: row.username,
    created_at: row.created_at,
    is_admin: !!row.is_admin
  };
}

function requireAuth(req, res, next) {
  if (!req.session.userId) {
    return res.status(401).json({ error: '请先登录' });
  }
  next();
}

function findSessionAdmin(req) {
  if (req.session.adminUserId) {
    const u = db.prepare('SELECT id, username, created_at, is_admin FROM users WHERE id = ? AND is_admin = 1').get(req.session.adminUserId);
    if (u) return { user: u, via: 'admin' };
  }
  if (req.session.userId) {
    const u = db.prepare('SELECT id, username, created_at, is_admin FROM users WHERE id = ? AND is_admin = 1').get(req.session.userId);
    if (u) return { user: u, via: 'user' };
  }
  return null;
}

function requireAdmin(req, res, next) {
  const info = findSessionAdmin(req);
  if (!info) {
    if (!req.session.adminUserId && !req.session.userId) {
      return res.status(401).json({ error: '请先登录管理员后台' });
    }
    return res.status(403).json({ error: '需要管理员权限' });
  }
  req.adminUser = info.user;
  next();
}

app.get('/api/me', (req, res) => {
  if (!req.session.userId) {
    return res.json({ user: null });
  }
  const user = db.prepare('SELECT id, username, created_at, is_admin FROM users WHERE id = ?').get(req.session.userId);
  res.json({ user: toPublicUser(user) });
});

app.post('/api/register', (req, res) => {
  const { username, password } = req.body;
  if (!username || !password) {
    return res.status(400).json({ error: '用户名和密码不能为空' });
  }
  if (username.trim().length < 2) {
    return res.status(400).json({ error: '用户名至少2个字符' });
  }
  if (password.length < 3) {
    return res.status(400).json({ error: '密码至少3个字符' });
  }

  const existing = db.prepare('SELECT id FROM users WHERE username = ?').get(username.trim());
  if (existing) {
    return res.status(400).json({ error: '用户名已存在' });
  }

  const salt = crypto.randomBytes(16).toString('hex');
  const password_hash = hashPassword(password, salt);
  const isFirstUser = db.prepare('SELECT COUNT(*) AS n FROM users').get().n === 0;

  const result = db.prepare(
    'INSERT INTO users (username, password_hash, password_salt, is_admin) VALUES (?, ?, ?, ?)'
  ).run(username.trim(), password_hash, salt, isFirstUser ? 1 : 0);
  req.session.userId = result.lastInsertRowid;
  res.json({ success: true, user: { id: result.lastInsertRowid, username: username.trim(), is_admin: isFirstUser } });
});

app.post('/api/login', (req, res) => {
  const { username, password } = req.body;
  if (!username || !password) {
    return res.status(400).json({ error: '用户名和密码不能为空' });
  }

  const user = db.prepare('SELECT * FROM users WHERE username = ?').get(username.trim());
  if (!user) {
    return res.status(400).json({ error: '用户名或密码错误' });
  }

  const hash = hashPassword(password, user.password_salt);
  if (hash !== user.password_hash) {
    return res.status(400).json({ error: '用户名或密码错误' });
  }

  req.session.userId = user.id;
  res.json({ success: true, user: toPublicUser(user) });
});

app.post('/api/logout', (req, res) => {
  req.session.destroy(() => {
    res.json({ success: true });
  });
});

app.get('/api/contests', (req, res) => {
  const contests = db.prepare(`
    SELECT c.id, c.name, c.creator_id, c.created_at, c.started_at, c.scheduled_at, c.is_finished, u.username as creator_name
    FROM contests c JOIN users u ON c.creator_id = u.id
    ORDER BY c.created_at DESC
  `).all();
  res.json({ contests });
});

app.post('/api/contests', requireAdmin, (req, res) => {
  const { name } = req.body;
  if (!name || !name.trim()) {
    return res.status(400).json({ error: '比赛名不能为空' });
  }

  const result = db.prepare('INSERT INTO contests (name, creator_id) VALUES (?, ?)').run(name.trim(), req.adminUser.id);
  const contest = db.prepare('SELECT * FROM contests WHERE id = ?').get(result.lastInsertRowid);
  res.json({ success: true, contest });
});

app.delete('/api/contests/:id', requireAdmin, (req, res) => {
  const contestId = parseInt(req.params.id, 10);
  const contest = db.prepare('SELECT id FROM contests WHERE id = ?').get(contestId);
  if (!contest) {
    return res.status(404).json({ error: '比赛不存在' });
  }

  db.transaction(() => deleteContestCascade(contestId))();
  res.json({ success: true });
});

function getContest(id) {
  return db.prepare(`
    SELECT c.*, u.username as creator_name,
      (SELECT COUNT(*) FROM contest_srk k WHERE k.contest_id = c.id) AS has_srk
    FROM contests c JOIN users u ON c.creator_id = u.id
    WHERE c.id = ?
  `).get(id);
}

app.get('/api/contests/:id', (req, res) => {
  const contest = getContest(req.params.id);
  if (!contest) {
    return res.status(404).json({ error: '比赛不存在' });
  }
  res.json({ contest });
});

app.get('/api/contests/:id/records/:recordId/code', (req, res) => {
  const record = db.prepare('SELECT code FROM contest_records WHERE contest_id = ? AND id = ?')
    .get(req.params.id, req.params.recordId);
  if (!record) return res.status(404).json({ error: '记录不存在' });
  res.json(record);
});

app.get('/api/contests/:id/live', (req, res) => {
  const id = req.params.id;
  const contest = getContest(id);
  if (!contest) return res.status(404).json({ error: '比赛不存在' });
  const data = { contest, scoreboard: computeScoreboard(id, false) };
  if (req.query.board !== '1') {
    data.activities = getActivities(id, 30);
    data.user = machineUser();
    data.submitted = db.prepare(`
      SELECT s.problem, u.username FROM submissions s JOIN users u ON u.id = s.user_id
      WHERE s.contest_id = ? AND s.code <> ''
    `).all(id);
  }
  res.json(data);
});

app.get('/api/contests/:id/submissions', (req, res) => {
  const { problem } = req.query;
  const contestId = req.params.id;

  let submissions;
  if (problem) {
    submissions = db.prepare(`
      SELECT s.id, s.user_id, u.username, s.contest_id, s.problem, s.code, s.updated_at
      FROM submissions s JOIN users u ON s.user_id = u.id
      WHERE s.contest_id = ? AND s.problem = ?
      ORDER BY u.username
    `).all(contestId, problem.toUpperCase());
  } else {
    submissions = db.prepare(`
      SELECT s.id, s.user_id, u.username, s.contest_id, s.problem, s.code, s.updated_at
      FROM submissions s JOIN users u ON s.user_id = u.id
      WHERE s.contest_id = ?
      ORDER BY s.problem, u.username
    `).all(contestId);
  }

  res.json({ submissions });
});

app.get('/api/contests/:id/submissions/:problem/versions', (req, res) => {
  const problem = req.params.problem.toUpperCase();
  const owner = req.query.owner;

  if (!/^[A-Z]$/.test(problem) || !owner) {
    return res.status(400).json({ error: '缺少题目或代码作者参数' });
  }

  const ownerUser = db.prepare('SELECT id FROM users WHERE username = ?').get(owner);
  if (!ownerUser) {
    return res.status(404).json({ error: '代码作者不存在' });
  }

  const versions = db.prepare(`
    SELECT id, code, name, created_at FROM submission_versions
    WHERE contest_id = ? AND problem = ? AND user_id = ?
    ORDER BY created_at ASC, id ASC
  `).all(req.params.id, problem, ownerUser.id);

  res.json({ versions });
});

app.put('/api/submission-versions/:id', requireAuth, (req, res) => {
  const version = db.prepare('SELECT * FROM submission_versions WHERE id = ?').get(req.params.id);
  if (!version) {
    return res.status(404).json({ error: '版本不存在' });
  }
  if (version.user_id !== req.session.userId) {
    return res.status(403).json({ error: '只能重命名自己的版本' });
  }

  const name = String((req.body || {}).name || '').trim();
  if (name.length > 50) {
    return res.status(400).json({ error: '版本名称最多 50 字' });
  }

  db.prepare('UPDATE submission_versions SET name = ? WHERE id = ?').run(name, version.id);
  res.json({ success: true });
});

app.delete('/api/submission-versions/:id', requireAuth, (req, res) => {
  const version = db.prepare('SELECT * FROM submission_versions WHERE id = ?').get(req.params.id);
  if (!version) {
    return res.status(404).json({ error: '版本不存在' });
  }
  if (version.user_id !== req.session.userId) {
    return res.status(403).json({ error: '只能删除自己的版本' });
  }

  db.prepare('DELETE FROM submission_versions WHERE id = ?').run(version.id);

  const latest = db.prepare(`
    SELECT code FROM submission_versions
    WHERE contest_id = ? AND problem = ? AND user_id = ?
    ORDER BY created_at DESC, id DESC LIMIT 1
  `).get(version.contest_id, version.problem, version.user_id);

  if (latest) {
    db.prepare(`
      UPDATE submissions SET code = ?, updated_at = CURRENT_TIMESTAMP
      WHERE user_id = ? AND contest_id = ? AND problem = ?
    `).run(latest.code || '', version.user_id, version.contest_id, version.problem);
  } else {
    db.prepare(`
      DELETE FROM submissions WHERE user_id = ? AND contest_id = ? AND problem = ?
    `).run(version.user_id, version.contest_id, version.problem);
  }

  res.json({ success: true });
});

app.put('/api/contests/:id/submissions/:problem', requireAuth, (req, res) => {
  const contestId = req.params.id;
  const problem = req.params.problem.toUpperCase();
  const userId = req.session.userId;
  const { code } = req.body;

  if (!/^[A-Z]$/.test(problem)) {
    return res.status(400).json({ error: '题目必须是 A-Z' });
  }

  const latestVersion = db.prepare(`
    SELECT code FROM submission_versions
    WHERE user_id = ? AND contest_id = ? AND problem = ?
    ORDER BY created_at DESC, id DESC LIMIT 1
  `).get(userId, contestId, problem);

  if (latestVersion && (latestVersion.code || '') === (code || '')) {
    return res.status(400).json({ error: '代码与上一版本相同，无需重复提交' });
  }

  const existing = db.prepare(
    'SELECT id FROM submissions WHERE user_id = ? AND contest_id = ? AND problem = ?'
  ).get(userId, contestId, problem);

  if (existing) {
    db.prepare(
      'UPDATE submissions SET code = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?'
    ).run(code || '', existing.id);
  } else {
    db.prepare(
      'INSERT INTO submissions (user_id, contest_id, problem, code) VALUES (?, ?, ?, ?)'
    ).run(userId, contestId, problem, code || '');
  }

  db.prepare(
    'INSERT INTO submission_versions (contest_id, problem, user_id, code) VALUES (?, ?, ?, ?)'
  ).run(contestId, problem, userId, code || '');

  db.prepare(
    'INSERT INTO activities (contest_id, user_id, problem, action) VALUES (?, ?, ?, ?)'
  ).run(contestId, userId, problem, 'update');

  res.json({ success: true });
});

app.delete('/api/contests/:id/submissions/:problem', requireAuth, (req, res) => {
  const contestId = req.params.id;
  const problem = req.params.problem.toUpperCase();
  const userId = req.session.userId;

  if (!/^[A-Z]$/.test(problem)) {
    return res.status(400).json({ error: '题目必须是 A-Z' });
  }

  db.prepare(
    'DELETE FROM submissions WHERE user_id = ? AND contest_id = ? AND problem = ?'
  ).run(userId, contestId, problem);

  db.prepare(
    'DELETE FROM submission_versions WHERE user_id = ? AND contest_id = ? AND problem = ?'
  ).run(userId, contestId, problem);

  db.prepare(
    'INSERT INTO activities (contest_id, user_id, problem, action) VALUES (?, ?, ?, ?)'
  ).run(contestId, userId, problem, 'delete');

  res.json({ success: true });
});

function getActivities(contestId, limit) {
  return db.prepare(`
    SELECT a.id, a.contest_id, a.user_id, u.username, a.problem, a.action, a.created_at
    FROM activities a JOIN users u ON a.user_id = u.id
    WHERE a.contest_id = ?
    ORDER BY a.created_at DESC
    LIMIT ?
  `).all(contestId, limit);
}

app.get('/api/contests/:id/activities', (req, res) => {
  const activities = getActivities(req.params.id, parseInt(req.query.limit) || 20);

  res.json({ activities });
});

app.post('/api/contests/:id/start', requireAuth, (req, res) => {
  const contest = db.prepare('SELECT id, started_at FROM contests WHERE id = ?').get(req.params.id);
  if (!contest) {
    return res.status(404).json({ error: '比赛不存在' });
  }
  if (contest.started_at) {
    return res.status(400).json({ error: '比赛已经开始' });
  }

  db.prepare('UPDATE contests SET started_at = CURRENT_TIMESTAMP WHERE id = ?').run(contest.id);
  res.json({ success: true });
});

app.get('/api/contests/:id/scoreboard', (req, res) => {
  const data = computeScoreboard(req.params.id);
  if (!data) {
    return res.status(404).json({ error: '比赛不存在' });
  }
  res.json(data);
});

app.post('/api/contests/:id/records', requireAuth, (req, res) => {
  const contestId = req.params.id;
  const body = req.body || {};
  const problem = String(body.problem || '').toUpperCase();
  const status = String(body.status || '').toUpperCase();

  const contest = db.prepare('SELECT id, started_at, duration_minutes, problem_count FROM contests WHERE id = ?').get(contestId);
  if (!contest) {
    return res.status(404).json({ error: '比赛不存在' });
  }
  if (contestProblems(contest).indexOf(problem) < 0) {
    return res.status(400).json({ error: '题目超出本场比赛题数范围' });
  }
  if (RECORD_STATUSES.indexOf(status) < 0) {
    return res.status(400).json({ error: '判题结果无效' });
  }
  if (!contest.started_at) {
    return res.status(400).json({ error: '比赛尚未开始，请先开始比赛' });
  }
  const startTime = parseUtcTime(contest.started_at);
  if (Date.now() >= startTime.getTime() + contestDurationMinutes(contest) * 60000) {
    return res.status(400).json({ error: '比赛已结束，无法添加记录' });
  }

  const code = String(body.code || '');
  if (!code.trim()) {
    return res.status(400).json({ error: '请上传或填写代码' });
  }
  if (code.length > 200000) {
    return res.status(400).json({ error: '代码内容过长' });
  }

  const result = db.prepare(
    'INSERT INTO contest_records (contest_id, problem, status, created_by, code, screenshots) VALUES (?, ?, ?, ?, ?, ?)'
  ).run(contestId, problem, status, req.session.userId, code, JSON.stringify([]));

  res.json({ success: true, id: result.lastInsertRowid });
});

app.post('/api/contests/:id/record-images', requireAuth, rawUpload('15mb'), (req, res) => {
  const contestId = req.params.id;
  const contest = db.prepare('SELECT id, started_at FROM contests WHERE id = ?').get(contestId);
  if (!contest) {
    return res.status(404).json({ error: '比赛不存在' });
  }
  if (!canViewContestAssets(req, contest)) {
    return res.status(403).json({ error: '比赛开始后才可以上传截图' });
  }
  const ext = detectImageExt(req.body);
  if (!ext) {
    return res.status(400).json({ error: '仅支持 PNG / JPG / WebP 图片' });
  }
  const dir = recordImageDir(contestId);
  fs.mkdirSync(dir, { recursive: true });
  const fname = crypto.randomBytes(12).toString('hex') + '.' + ext;
  fs.writeFileSync(path.join(dir, fname), req.body);
  res.json({ url: `/api/contests/${contestId}/record-images/${fname}` });
});

app.get('/api/contests/:id/record-images/:file', (req, res) => {
  const contestId = req.params.id;
  const fname = String(req.params.file || '');
  if (!/^[a-f0-9]{24}\.(png|jpg|webp)$/.test(fname)) {
    return res.status(400).json({ error: '文件名无效' });
  }
  const contest = db.prepare('SELECT id, started_at FROM contests WHERE id = ?').get(contestId);
  if (!contest || !canViewContestAssets(req, contest)) {
    return res.status(403).json({ error: '比赛开始后才可以查看' });
  }
  const filePath = path.join(recordImageDir(contestId), fname);
  if (!fs.existsSync(filePath)) {
    return res.status(404).json({ error: '图片不存在' });
  }
  res.sendFile(filePath);
});

app.post('/api/admin/contests/:id/statement', requireAdmin, rawUpload('50mb'), (req, res) => {
  const id = parseInt(req.params.id, 10);
  const contest = db.prepare('SELECT id FROM contests WHERE id = ?').get(id);
  if (!contest) {
    return res.status(404).json({ error: '比赛不存在' });
  }
  if (!Buffer.isBuffer(req.body) || req.body.length < 5 || req.body.toString('latin1', 0, 5) !== '%PDF-') {
    return res.status(400).json({ error: '请上传有效的 PDF 文件' });
  }
  const dir = contestUploadDir(id);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'statement.pdf'), req.body);
  db.prepare('UPDATE contests SET statement_pdf = ? WHERE id = ?').run('statement.pdf', id);
  res.json({ success: true });
});

app.delete('/api/admin/contests/:id/statement', requireAdmin, (req, res) => {
  const id = parseInt(req.params.id, 10);
  db.prepare('UPDATE contests SET statement_pdf = NULL WHERE id = ?').run(id);
  const fp = path.join(contestUploadDir(id), 'statement.pdf');
  if (fs.existsSync(fp)) fs.unlinkSync(fp);
  res.json({ success: true });
});

app.get('/api/contests/:id/statement', (req, res) => {
  const id = parseInt(req.params.id, 10);
  const contest = db.prepare('SELECT id, started_at, statement_pdf FROM contests WHERE id = ?').get(id);
  if (!contest || !contest.statement_pdf) {
    return res.status(404).json({ error: '未上传题面 PDF' });
  }
  if (!canViewContestAssets(req, contest)) {
    return res.status(403).json({ error: '比赛开始后才会开放题面' });
  }
  const fp = path.join(contestUploadDir(id), 'statement.pdf');
  if (!fs.existsSync(fp)) {
    return res.status(404).json({ error: '题面文件不存在' });
  }
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', 'inline; filename="statement.pdf"');
  res.sendFile(fp);
});

app.post('/api/admin/contests/:id/srk', requireAdmin, rawUpload('30mb'), (req, res) => {
  const id = parseInt(req.params.id, 10);
  const contest = db.prepare('SELECT id FROM contests WHERE id = ?').get(id);
  if (!contest) {
    return res.status(404).json({ error: '比赛不存在' });
  }
  let data;
  try {
    data = JSON.parse(req.body.toString('utf8'));
  } catch (e) {
    return res.status(400).json({ error: 'SRK 文件不是有效 JSON' });
  }
  if (!data || !Array.isArray(data.problems) || !Array.isArray(data.rows)) {
    return res.status(400).json({ error: 'SRK 文件缺少 problems 或 rows 字段' });
  }
  db.prepare(`
    INSERT INTO contest_srk (contest_id, data, updated_at) VALUES (?, ?, CURRENT_TIMESTAMP)
    ON CONFLICT(contest_id) DO UPDATE SET data = excluded.data, updated_at = CURRENT_TIMESTAMP
  `).run(id, JSON.stringify(data));
  res.json({ success: true, teams: data.rows.length, problems: data.problems.length });
});

app.delete('/api/admin/contests/:id/srk', requireAdmin, (req, res) => {
  db.prepare('DELETE FROM contest_srk WHERE contest_id = ?').run(req.params.id);
  res.json({ success: true });
});

app.get('/api/contests/:id/srk', (req, res) => {
  const id = parseInt(req.params.id, 10);
  const contest = db.prepare('SELECT id, started_at FROM contests WHERE id = ?').get(id);
  if (!contest) {
    return res.status(404).json({ error: '比赛不存在' });
  }
  if (!canViewContestAssets(req, contest)) {
    return res.status(403).json({ error: '比赛开始后才会开放榜单' });
  }
  const row = db.prepare('SELECT data FROM contest_srk WHERE contest_id = ?').get(id);
  if (!row) {
    return res.status(404).json({ error: '尚未上传模拟榜单' });
  }
  res.json({ srk: JSON.parse(row.data) });
});

app.delete('/api/contests/:id/records/:recordId', requireAuth, (req, res) => {
  const record = db.prepare('SELECT * FROM contest_records WHERE id = ?').get(req.params.recordId);
  if (!record || String(record.contest_id) !== String(req.params.id)) {
    return res.status(404).json({ error: '记录不存在' });
  }

  db.prepare('DELETE FROM contest_records WHERE id = ?').run(record.id);
  res.json({ success: true });
});

app.get('/api/users', (req, res) => {
  const users = db.prepare('SELECT id, username FROM users ORDER BY username').all();
  res.json({ users });
});

// ===== 机器占用 =====
function machineUser() {
  const row = db.prepare(`
    SELECT u.username FROM machine_status m
    LEFT JOIN users u ON u.id = m.user_id
    WHERE m.id = 1
  `).get();
  return row && row.username ? { username: row.username } : null;
}

app.get('/api/machine-status', (req, res) => {
  res.json({ user: machineUser() });
});

app.post('/api/machine-status', requireAuth, (req, res) => {
  const username = String((req.body || {}).username || '').trim();
  const current = db.prepare('SELECT user_id FROM machine_status WHERE id = 1').get();

  const target = username
    ? db.prepare('SELECT id, username FROM users WHERE username = ?').get(username)
    : null;

  if (username && !target) {
    return res.status(404).json({ error: '用户不存在' });
  }

  // 点击当前占机者视为释放，其余情况切换给被点击的人
  const nextId = (!target || (current && current.user_id === target.id)) ? null : target.id;

  db.prepare(
    'UPDATE machine_status SET user_id = ?, updated_at = CURRENT_TIMESTAMP WHERE id = 1'
  ).run(nextId);

  res.json({ user: nextId ? { username: target.username } : null });
});

// ===== 管理员后台接口（独立会话字段 adminUserId，与前台用户登录互不影响） =====
app.post('/api/admin/login', (req, res) => {
  const { username, password } = req.body || {};
  if (!username || !password) {
    return res.status(400).json({ error: '用户名和密码不能为空' });
  }

  const user = db.prepare('SELECT * FROM users WHERE username = ?').get(String(username).trim());
  if (!user || hashPassword(password, user.password_salt) !== user.password_hash) {
    return res.status(400).json({ error: '用户名或密码错误' });
  }
  if (!user.is_admin) {
    return res.status(403).json({ error: '该账号没有管理员权限' });
  }

  req.session.adminUserId = user.id;
  res.json({ success: true, user: toPublicUser(user) });
});

app.post('/api/admin/logout', (req, res) => {
  delete req.session.adminUserId;
  res.json({ success: true });
});

app.get('/api/admin/me', (req, res) => {
  const info = findSessionAdmin(req);
  if (!info) {
    return res.json({ user: null });
  }
  res.json({ user: toPublicUser(info.user), via: info.via });
});

app.post('/api/admin/machine-status', requireAdmin, (req, res) => {
  const username = String((req.body || {}).username || '').trim();
  const target = username
    ? db.prepare('SELECT id, username FROM users WHERE username = ?').get(username)
    : null;
  if (username && !target) {
    return res.status(404).json({ error: '用户不存在' });
  }
  const nextId = target ? target.id : null;
  db.prepare('UPDATE machine_status SET user_id = ?, updated_at = CURRENT_TIMESTAMP WHERE id = 1').run(nextId);
  res.json({ user: nextId ? { username: target.username } : null });
});

function deleteContestCascade(contestId) {
  db.prepare('DELETE FROM activities WHERE contest_id = ?').run(contestId);
  db.prepare('DELETE FROM contest_records WHERE contest_id = ?').run(contestId);
  db.prepare('DELETE FROM submission_versions WHERE contest_id = ?').run(contestId);
  db.prepare('DELETE FROM submissions WHERE contest_id = ?').run(contestId);
  db.prepare('DELETE FROM contest_srk WHERE contest_id = ?').run(contestId);
  db.prepare('DELETE FROM contests WHERE id = ?').run(contestId);
  try {
    fs.rmSync(contestUploadDir(contestId), { recursive: true, force: true });
  } catch (e) {}
}

app.get('/api/admin/overview', requireAdmin, (req, res) => {
  const one = (sql) => db.prepare(sql).get().n;
  const machine = db.prepare(`
    SELECT u.username FROM machine_status m
    LEFT JOIN users u ON u.id = m.user_id
    WHERE m.id = 1
  `).get();

  let dbSizeBytes = 0;
  try {
    dbSizeBytes = fs.statSync(path.join(__dirname, 'acm.db')).size;
  } catch (e) {}

  res.json({
    stats: {
      users: one('SELECT COUNT(*) AS n FROM users'),
      contests: one('SELECT COUNT(*) AS n FROM contests'),
      runningContests: one("SELECT COUNT(*) AS n FROM contests WHERE started_at IS NOT NULL AND is_finished = 0"),
      submissions: one('SELECT COUNT(*) AS n FROM submissions'),
      versions: one('SELECT COUNT(*) AS n FROM submission_versions'),
      records: one('SELECT COUNT(*) AS n FROM contest_records')
    },
    machine: { user: machine && machine.username ? { username: machine.username } : null },
    system: {
      nodeVersion: process.version,
      uptimeSeconds: Math.floor(process.uptime()),
      serverTime: new Date().toISOString(),
      dbSizeBytes
    }
  });
});

app.get('/api/admin/users', requireAdmin, (req, res) => {
  const users = db.prepare(`
    SELECT u.id, u.username, u.created_at, u.is_admin,
      (SELECT COUNT(*) FROM contests c WHERE c.creator_id = u.id) AS contest_count,
      (SELECT COUNT(*) FROM submissions s WHERE s.user_id = u.id) AS submission_count
    FROM users u
    ORDER BY u.id ASC
  `).all().map(u => ({
    id: u.id,
    username: u.username,
    created_at: u.created_at,
    is_admin: !!u.is_admin,
    contest_count: u.contest_count,
    submission_count: u.submission_count
  }));
  res.json({ users });
});

app.post('/api/admin/users/:id/admin', requireAdmin, (req, res) => {
  const targetId = parseInt(req.params.id, 10);
  const isAdmin = !!(req.body || {}).is_admin;
  const target = db.prepare('SELECT id, username, is_admin FROM users WHERE id = ?').get(targetId);
  if (!target) {
    return res.status(404).json({ error: '用户不存在' });
  }
  if (!isAdmin && targetId === req.adminUser.id) {
    return res.status(400).json({ error: '不能取消自己的管理员权限，请让其他管理员操作' });
  }
  if (!isAdmin && target.is_admin) {
    const admins = db.prepare('SELECT COUNT(*) AS n FROM users WHERE is_admin = 1').get().n;
    if (admins <= 1) {
      return res.status(400).json({ error: '至少需要保留一名管理员' });
    }
  }
  db.prepare('UPDATE users SET is_admin = ? WHERE id = ?').run(isAdmin ? 1 : 0, targetId);
  res.json({ success: true });
});

app.post('/api/admin/users/:id/password', requireAdmin, (req, res) => {
  const targetId = parseInt(req.params.id, 10);
  const password = String((req.body || {}).password || '');
  if (password.length < 3) {
    return res.status(400).json({ error: '密码至少3个字符' });
  }
  const target = db.prepare('SELECT id, is_admin FROM users WHERE id = ?').get(targetId);
  if (!target) {
    return res.status(404).json({ error: '用户不存在' });
  }
  if (target.is_admin && target.id !== req.adminUser.id) {
    return res.status(403).json({ error: '不能重置其他管理员的密码' });
  }
  const salt = crypto.randomBytes(16).toString('hex');
  const passwordHash = hashPassword(password, salt);
  db.prepare('UPDATE users SET password_hash = ?, password_salt = ? WHERE id = ?').run(passwordHash, salt, targetId);
  res.json({ success: true });
});

const deleteUserCascade = db.transaction((userId) => {
  const ownedContests = db.prepare('SELECT id FROM contests WHERE creator_id = ?').all(userId);
  for (const c of ownedContests) {
    deleteContestCascade(c.id);
  }
  db.prepare('DELETE FROM submission_versions WHERE user_id = ?').run(userId);
  db.prepare('DELETE FROM submissions WHERE user_id = ?').run(userId);
  db.prepare('DELETE FROM activities WHERE user_id = ?').run(userId);
  db.prepare('DELETE FROM contest_records WHERE created_by = ?').run(userId);
  db.prepare('UPDATE machine_status SET user_id = NULL, updated_at = CURRENT_TIMESTAMP WHERE user_id = ?').run(userId);
  db.prepare('DELETE FROM users WHERE id = ?').run(userId);
  return ownedContests.length;
});

app.delete('/api/admin/users/:id', requireAdmin, (req, res) => {
  const targetId = parseInt(req.params.id, 10);
  if (targetId === req.adminUser.id) {
    return res.status(400).json({ error: '不能删除当前登录的管理员账号' });
  }
  const target = db.prepare('SELECT id FROM users WHERE id = ?').get(targetId);
  if (!target) {
    return res.status(404).json({ error: '用户不存在' });
  }
  const deletedContests = deleteUserCascade(targetId);
  res.json({ success: true, deletedContests });
});

const ADMIN_CONTEST_SELECT = `
  SELECT c.id, c.name, c.creator_id, u.username AS creator_name,
    c.created_at, c.started_at, c.scheduled_at, c.is_finished,
    c.duration_minutes, c.problem_count, c.team_name, c.statement_pdf,
    (SELECT COUNT(*) FROM contest_srk k WHERE k.contest_id = c.id) AS has_srk,
    (SELECT COUNT(*) FROM submissions s WHERE s.contest_id = c.id) AS submission_count,
    (SELECT COUNT(*) FROM contest_records r WHERE r.contest_id = c.id) AS record_count
  FROM contests c
  LEFT JOIN users u ON u.id = c.creator_id
`;

function getAdminContestRow(id) {
  return db.prepare(ADMIN_CONTEST_SELECT + ' WHERE c.id = ?').get(id);
}

// 解析前端传来的预约时间（支持 ISO 带时区或 UTC 时间串），统一存为 UTC 'YYYY-MM-DD HH:MM:SS'
function parseScheduledInput(value) {
  if (value === undefined || value === null || value === '') {
    return { ok: true, sql: null };
  }
  const d = parseUtcTime(String(value).trim());
  if (!d || isNaN(d.getTime())) {
    return { ok: false, error: '预约时间格式无效' };
  }
  return { ok: true, sql: d.toISOString().slice(0, 19).replace('T', ' ') };
}

function scheduleTooEarly(sql) {
  return sql !== null && new Date(sql + 'Z').getTime() < Date.now() - 30000;
}

app.get('/api/admin/contests', requireAdmin, (req, res) => {
  const contests = db.prepare(ADMIN_CONTEST_SELECT + ' ORDER BY c.id DESC').all();
  res.json({ contests });
});

function parseContestBasicFields(body, contest) {
  const durationRaw = body.duration_minutes !== undefined ? Number(body.duration_minutes) : (contest ? contest.duration_minutes : 300);
  if (!Number.isFinite(durationRaw) || !Number.isInteger(durationRaw) || durationRaw < 1 || durationRaw > 1440) {
    return { ok: false, error: '比赛时长需为 1~1440 的整数分钟' };
  }
  const countRaw = body.problem_count !== undefined ? Number(body.problem_count) : (contest ? contest.problem_count : 14);
  if (!Number.isFinite(countRaw) || !Number.isInteger(countRaw) || countRaw < 1 || countRaw > 26) {
    return { ok: false, error: '题目数量需为 1~26 的整数' };
  }
  const teamRaw = body.team_name !== undefined ? String(body.team_name).trim() : (contest ? String(contest.team_name || '').trim() : '重生之队友是算法大神');
  if (!teamRaw || teamRaw.length > 60) {
    return { ok: false, error: '队名需为 1~60 个字符' };
  }
  return { ok: true, duration_minutes: durationRaw, problem_count: countRaw, team_name: teamRaw };
}

app.post('/api/admin/contests', requireAdmin, (req, res) => {
  const body = req.body || {};
  const name = String(body.name || '').trim();
  if (!name) {
    return res.status(400).json({ error: '比赛名称不能为空' });
  }
  if (name.length > 100) {
    return res.status(400).json({ error: '比赛名称最多 100 个字符' });
  }
  const basic = parseContestBasicFields(body, null);
  if (!basic.ok) {
    return res.status(400).json({ error: basic.error });
  }
  const sched = parseScheduledInput(body.scheduled_at);
  if (!sched.ok) {
    return res.status(400).json({ error: sched.error });
  }
  if (scheduleTooEarly(sched.sql)) {
    return res.status(400).json({ error: '预约开始时间需晚于当前时间' });
  }
  const result = db.prepare(
    'INSERT INTO contests (name, creator_id, scheduled_at, duration_minutes, problem_count, team_name) VALUES (?, ?, ?, ?, ?, ?)'
  ).run(name, req.adminUser.id, sched.sql, basic.duration_minutes, basic.problem_count, basic.team_name);
  res.json({ success: true, contest: getAdminContestRow(result.lastInsertRowid) });
});

app.put('/api/admin/contests/:id', requireAdmin, (req, res) => {
  const id = parseInt(req.params.id, 10);
  const contest = db.prepare('SELECT * FROM contests WHERE id = ?').get(id);
  if (!contest) {
    return res.status(404).json({ error: '比赛不存在' });
  }

  const body = req.body || {};
  const nextName = body.name !== undefined ? String(body.name).trim() : contest.name;
  if (!nextName) {
    return res.status(400).json({ error: '比赛名称不能为空' });
  }
  if (nextName.length > 100) {
    return res.status(400).json({ error: '比赛名称最多 100 个字符' });
  }
  const basic = parseContestBasicFields(body, contest);
  if (!basic.ok) {
    return res.status(400).json({ error: basic.error });
  }

  let nextSchedule = contest.scheduled_at;
  if (Object.prototype.hasOwnProperty.call(body, 'scheduled_at')) {
    const sched = parseScheduledInput(body.scheduled_at);
    if (!sched.ok) {
      return res.status(400).json({ error: sched.error });
    }
    const changed = (sched.sql || null) !== (contest.scheduled_at || null);
    if (changed) {
      if (contest.started_at) {
        return res.status(400).json({ error: '比赛已经开始，不能再设置预约时间' });
      }
      if (scheduleTooEarly(sched.sql)) {
        return res.status(400).json({ error: '预约开始时间需晚于当前时间' });
      }
    }
    nextSchedule = sched.sql;
  }

  db.prepare(
    'UPDATE contests SET name = ?, scheduled_at = ?, duration_minutes = ?, problem_count = ?, team_name = ? WHERE id = ?'
  ).run(nextName, nextSchedule, basic.duration_minutes, basic.problem_count, basic.team_name, id);
  res.json({ success: true, contest: getAdminContestRow(id) });
});

app.post('/api/admin/contests/:id/start', requireAdmin, (req, res) => {
  const id = parseInt(req.params.id, 10);
  const contest = db.prepare('SELECT id, started_at FROM contests WHERE id = ?').get(id);
  if (!contest) {
    return res.status(404).json({ error: '比赛不存在' });
  }
  if (contest.started_at) {
    return res.status(400).json({ error: '比赛已经开始' });
  }
  db.prepare('UPDATE contests SET started_at = CURRENT_TIMESTAMP WHERE id = ?').run(id);
  res.json({ success: true, contest: getAdminContestRow(id) });
});

app.delete('/api/admin/contests/:id', requireAdmin, (req, res) => {
  const contestId = parseInt(req.params.id, 10);
  const contest = db.prepare('SELECT id FROM contests WHERE id = ?').get(contestId);
  if (!contest) {
    return res.status(404).json({ error: '比赛不存在' });
  }
  db.transaction(() => deleteContestCascade(contestId))();
  res.json({ success: true });
});


// ===== 定时预约自动开赛（每 3 秒检查到点且未开赛的比赛） =====
const findDueScheduledStmt = db.prepare(
  'SELECT id FROM contests WHERE started_at IS NULL AND scheduled_at IS NOT NULL AND scheduled_at <= ?'
);
const markScheduledStartedStmt = db.prepare(
  'UPDATE contests SET started_at = scheduled_at WHERE id = ? AND started_at IS NULL'
);

function runScheduledStarts() {
  try {
    const nowSql = new Date().toISOString().slice(0, 19).replace('T', ' ');
    const due = findDueScheduledStmt.all(nowSql);
    for (const row of due) {
      markScheduledStartedStmt.run(row.id);
    }
  } catch (err) {
    console.error('预约开赛调度检查失败：', err);
  }
}

runScheduledStarts();
setInterval(runScheduledStarts, 3000).unref();

require('./vp')(app, db, requireAuth, requireAdmin, UPLOAD_DIR);

app.listen(PORT, () => {
  console.log(`ACM GroupWork server running at http://localhost:${PORT}`);
});
