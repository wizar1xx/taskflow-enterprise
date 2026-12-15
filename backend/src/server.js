require('dotenv').config();
const express = require('express');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');

const app = express();
const db = new DatabaseSync(path.join(__dirname, '../database.sqlite'));
const PORT = process.env.PORT || 5000;
const JWT_SECRET = process.env.JWT_SECRET;

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT UNIQUE NOT NULL,
    name TEXT NOT NULL,
    password TEXT NOT NULL,
    tokenVersion INTEGER DEFAULT 0,
    apiKey TEXT DEFAULT NULL,
    createdAt TEXT DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS tasks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    description TEXT DEFAULT '',
    status TEXT DEFAULT 'TODO',
    priority TEXT DEFAULT 'MEDIUM',
    category TEXT DEFAULT 'Разработка',
    dueDate TEXT DEFAULT NULL,
    pinned INTEGER DEFAULT 0,
    subtasks TEXT DEFAULT '[]',
    completed INTEGER DEFAULT 0,
    createdAt TEXT DEFAULT CURRENT_TIMESTAMP,
    userId INTEGER NOT NULL,
    FOREIGN KEY (userId) REFERENCES users(id) ON DELETE CASCADE
  );
  CREATE TABLE IF NOT EXISTS audit_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    userId INTEGER NOT NULL,
    action TEXT NOT NULL,
    details TEXT DEFAULT '',
    ip TEXT DEFAULT '',
    createdAt TEXT DEFAULT CURRENT_TIMESTAMP
  );
`);

['ALTER TABLE users ADD COLUMN tokenVersion INTEGER DEFAULT 0',
 'ALTER TABLE users ADD COLUMN apiKey TEXT DEFAULT NULL',
 "ALTER TABLE tasks ADD COLUMN description TEXT DEFAULT ''",
 "ALTER TABLE tasks ADD COLUMN status TEXT DEFAULT 'TODO'",
 'ALTER TABLE tasks ADD COLUMN pinned INTEGER DEFAULT 0',
 "ALTER TABLE tasks ADD COLUMN subtasks TEXT DEFAULT '[]'"
].forEach(q => { try { db.exec(q); } catch {} });

app.use(cors());
app.use(express.json({ limit: '200kb' }));
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  next();
});
app.use(express.static(path.join(__dirname, '../../public')));

const logAudit = (userId, action, details, req) => {
  try { db.prepare('INSERT INTO audit_logs (userId, action, details, ip) VALUES (?, ?, ?, ?)').run(userId, action, details, req.ip || 'local'); } catch {}
};

const attempts = new Map();
const rateLimit = (req, res, next) => {
  const ip = req.ip || 'local';
  const now = Date.now();
  const rec = attempts.get(ip) || { count: 0, resetAt: now + 900000 };
  if (now > rec.resetAt) { rec.count = 0; rec.resetAt = now + 900000; }
  rec.count++; attempts.set(ip, rec);
  if (rec.count > 20) return res.status(429).json({ error: 'Слишком много попыток. Ждите 15 мин.' });
  next();
};

const auth = (req, res, next) => {
  const apiKey = req.headers['x-api-key'];
  if (apiKey) {
    const u = db.prepare('SELECT id, email FROM users WHERE apiKey = ?').get(String(apiKey));
    if (!u) return res.status(401).json({ error: 'Неверный X-API-Key.' });
    req.user = { userId: u.id, email: u.email };
    return next();
  }
  const token = (req.headers['authorization'] || '').split(' ')[1];
  if (!token) return res.status(401).json({ error: 'Требуется авторизация.' });
  jwt.verify(token, JWT_SECRET, (err, payload) => {
    if (err) return res.status(403).json({ error: 'Токен невалиден.' });
    const u = db.prepare('SELECT id, tokenVersion FROM users WHERE id = ?').get(payload.userId);
    if (!u || (u.tokenVersion || 0) !== (payload.tokenVersion || 0)) return res.status(401).json({ error: 'Сессия отозвана.' });
    req.user = payload; next();
  });
};

const strongPass = p => typeof p === 'string' && p.length >= 6 && /[A-Za-zА-Яа-я]/.test(p) && /\d/.test(p);
const mapTask = r => ({ ...r, completed: Boolean(r.completed), pinned: Boolean(r.pinned), subtasks: JSON.parse(r.subtasks || '[]'), status: r.status || (r.completed ? 'DONE' : 'TODO') });

app.post('/api/auth/register', rateLimit, async (req, res) => {
  try {
    const { name, email, password } = req.body;
    if (!name || !email || !password) return res.status(400).json({ error: 'Заполните все поля.' });
    if (!strongPass(password)) return res.status(400).json({ error: 'Пароль: от 6 симв., буква и цифра.' });
    const cleanEmail = email.toLowerCase().trim();
    if (db.prepare('SELECT id FROM users WHERE email = ?').get(cleanEmail)) return res.status(409).json({ error: 'Email занят.' });
    const hashed = await bcrypt.hash(password, 12);
    const info = db.prepare('INSERT INTO users (name, email, password) VALUES (?, ?, ?)').run(name.trim(), cleanEmail, hashed);
    const userId = Number(info.lastInsertRowid);
    logAudit(userId, 'REGISTER', 'Регистрация аккаунта', req);
    const token = jwt.sign({ userId, email: cleanEmail, tokenVersion: 0 }, JWT_SECRET, { expiresIn: '7d' });
    res.status(201).json({ token, user: { id: userId, name: name.trim(), email: cleanEmail } });
  } catch { res.status(500).json({ error: 'Ошибка сервера.' }); }
});

app.post('/api/auth/login', rateLimit, async (req, res) => {
  try {
    const { email, password } = req.body;
    const user = db.prepare('SELECT * FROM users WHERE email = ?').get((email || '').toLowerCase().trim());
    if (!user || !(await bcrypt.compare(password || '', user.password))) return res.status(401).json({ error: 'Неверные данные.' });
    logAudit(user.id, 'LOGIN', 'Вход в систему', req);
    const token = jwt.sign({ userId: user.id, email: user.email, tokenVersion: user.tokenVersion || 0 }, JWT_SECRET, { expiresIn: '7d' });
    res.json({ token, user: { id: user.id, name: user.name, email: user.email, apiKey: user.apiKey } });
  } catch { res.status(500).json({ error: 'Ошибка сервера.' }); }
});

app.get('/api/auth/me', auth, (req, res) => {
  const user = db.prepare('SELECT id, name, email, apiKey, createdAt FROM users WHERE id = ?').get(req.user.userId);
  if (!user) return res.status(404).json({ error: 'Не найден.' });
  res.json({ user });
});

app.post('/api/auth/apikey', auth, (req, res) => {
  const key = 'tf_live_' + crypto.randomBytes(16).toString('hex');
  db.prepare('UPDATE users SET apiKey = ? WHERE id = ?').run(key, req.user.userId);
  logAudit(req.user.userId, 'API_KEY', 'Сгенерирован новый Personal API Key', req);
  res.json({ apiKey: key });
});

app.put('/api/auth/password', auth, async (req, res) => {
  const { oldPassword, newPassword } = req.body;
  if (!strongPass(newPassword)) return res.status(400).json({ error: 'Слабый пароль.' });
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.userId);
  if (!user || !(await bcrypt.compare(oldPassword || '', user.password))) return res.status(401).json({ error: 'Старый пароль неверен.' });
  const hashed = await bcrypt.hash(newPassword, 12);
  db.prepare('UPDATE users SET password = ?, tokenVersion = tokenVersion + 1 WHERE id = ?').run(hashed, req.user.userId);
  logAudit(req.user.userId, 'PASSWORD', 'Смена пароля и отзыв сессий', req);
  const updated = db.prepare('SELECT id, name, email, tokenVersion FROM users WHERE id = ?').get(req.user.userId);
  const token = jwt.sign({ userId: updated.id, email: updated.email, tokenVersion: updated.tokenVersion }, JWT_SECRET, { expiresIn: '7d' });
  res.json({ message: 'Пароль обновлен', token });
});

app.post('/api/auth/revoke-all', auth, (req, res) => {
  db.prepare('UPDATE users SET tokenVersion = tokenVersion + 1 WHERE id = ?').run(req.user.userId);
  logAudit(req.user.userId, 'REVOKE', 'Выход со всех устройств', req);
  res.json({ message: 'Сессии завершены' });
});

app.delete('/api/auth/account', auth, (req, res) => {
  db.prepare('DELETE FROM audit_logs WHERE userId = ?').run(req.user.userId);
  db.prepare('DELETE FROM users WHERE id = ?').run(req.user.userId);
  res.status(204).send();
});

app.get('/api/audit', auth, (req, res) => {
  res.json(db.prepare('SELECT * FROM audit_logs WHERE userId = ? ORDER BY id DESC LIMIT 25').all(req.user.userId));
});

app.get('/api/tasks', auth, (req, res) => {
  const rows = db.prepare('SELECT * FROM tasks WHERE userId = ? ORDER BY pinned DESC, completed ASC, id DESC').all(req.user.userId);
  res.json(rows.map(mapTask));
});

app.post('/api/tasks', auth, (req, res) => {
  const { title, description, priority, category, dueDate } = req.body;
  if (!title || !title.trim()) return res.status(400).json({ error: 'Введите название.' });
  const prio = ['LOW', 'MEDIUM', 'HIGH'].includes(priority) ? priority : 'MEDIUM';
  const info = db.prepare('INSERT INTO tasks (title, description, status, priority, category, dueDate, userId) VALUES (?, ?, ?, ?, ?, ?, ?)').run(
    title.trim(), (description || '').trim(), 'TODO', prio, (category || 'Разработка').trim(), dueDate || null, req.user.userId
  );
  res.status(201).json(mapTask(db.prepare('SELECT * FROM tasks WHERE id = ?').get(Number(info.lastInsertRowid))));
});

app.post('/api/tasks/import', auth, (req, res) => {
  const items = Array.isArray(req.body.tasks) ? req.body.tasks : [];
  const ins = db.prepare('INSERT INTO tasks (title, description, status, priority, category, dueDate, subtasks, completed, userId) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');
  let count = 0;
  items.slice(0, 100).forEach(t => {
    if (t && t.title) {
      ins.run(String(t.title).slice(0, 200), String(t.description || ''), t.completed ? 'DONE' : 'TODO', ['LOW','MEDIUM','HIGH'].includes(t.priority) ? t.priority : 'MEDIUM', String(t.category || 'Импорт'), t.dueDate || null, JSON.stringify(t.subtasks || []), t.completed ? 1 : 0, req.user.userId);
      count++;
    }
  });
  logAudit(req.user.userId, 'IMPORT', `Импорт задач: ${count}`, req);
  res.json({ imported: count });
});

app.put('/api/tasks/:id', auth, (req, res) => {
  const id = Number(req.params.id);
  const task = db.prepare('SELECT * FROM tasks WHERE id = ? AND userId = ?').get(id, req.user.userId);
  if (!task) return res.status(404).json({ error: 'Не найдено.' });
  const title = req.body.title !== undefined ? req.body.title.trim() : task.title;
  const description = req.body.description !== undefined ? req.body.description.trim() : task.description;
  const status = ['TODO', 'IN_PROGRESS', 'DONE'].includes(req.body.status) ? req.body.status : task.status;
  const completed = status === 'DONE' ? 1 : 0;
  const subtasks = req.body.subtasks !== undefined ? JSON.stringify(req.body.subtasks) : task.subtasks;
  db.prepare('UPDATE tasks SET title = ?, description = ?, status = ?, completed = ?, subtasks = ? WHERE id = ?').run(title, description, status, completed, subtasks, id);
  res.json(mapTask(db.prepare('SELECT * FROM tasks WHERE id = ?').get(id)));
});

app.patch('/api/tasks/:id/pin', auth, (req, res) => {
  const id = Number(req.params.id);
  const task = db.prepare('SELECT * FROM tasks WHERE id = ? AND userId = ?').get(id, req.user.userId);
  if (!task) return res.status(404).json({ error: 'Не найдено.' });
  db.prepare('UPDATE tasks SET pinned = ? WHERE id = ?').run(task.pinned ? 0 : 1, id);
  res.json(mapTask(db.prepare('SELECT * FROM tasks WHERE id = ?').get(id)));
});

app.patch('/api/tasks/:id', auth, (req, res) => {
  const id = Number(req.params.id);
  const task = db.prepare('SELECT * FROM tasks WHERE id = ? AND userId = ?').get(id, req.user.userId);
  if (!task) return res.status(404).json({ error: 'Не найдено.' });
  const completed = task.completed ? 0 : 1;
  db.prepare('UPDATE tasks SET completed = ?, status = ? WHERE id = ?').run(completed, completed ? 'DONE' : 'TODO', id);
  res.json(mapTask(db.prepare('SELECT * FROM tasks WHERE id = ?').get(id)));
});

app.delete('/api/tasks/completed/all', auth, (req, res) => {
  db.prepare('DELETE FROM tasks WHERE userId = ? AND completed = 1').run(req.user.userId);
  res.status(204).send();
});

app.delete('/api/tasks/:id', auth, (req, res) => {
  db.prepare('DELETE FROM tasks WHERE id = ? AND userId = ?').run(Number(req.params.id), req.user.userId);
  res.status(204).send();
});

app.listen(PORT, () => console.log(`Сервер запущен: http://localhost:${PORT}`));

try { db.exec("ALTER TABLE tasks ADD COLUMN archived INTEGER DEFAULT 0"); } catch {}
try { db.exec("ALTER TABLE tasks ADD COLUMN shareToken TEXT DEFAULT NULL"); } catch {}

app.get('/api/public/:token', (req, res) => {
  const t = db.prepare('SELECT title, description, status, priority, category, dueDate, completed, createdAt FROM tasks WHERE shareToken = ?').get(req.params.token);
  if (!t) return res.status(404).json({ error: 'Публичная задача не найдена.' });
  res.json({ ...t, completed: Boolean(t.completed) });
});

app.post('/api/tasks/:id/share', auth, (req, res) => {
  const id = Number(req.params.id);
  const t = db.prepare('SELECT * FROM tasks WHERE id = ? AND userId = ?').get(id, req.user.userId);
  if (!t) return res.status(404).json({ error: 'Не найдено.' });
  const token = t.shareToken || crypto.randomBytes(8).toString('hex');
  db.prepare('UPDATE tasks SET shareToken = ? WHERE id = ?').run(token, id);
  logAudit(req.user.userId, 'SHARE', `Создана публичная ссылка для задачи #${id}`, req);
  res.json({ shareToken: token });
});

app.patch('/api/tasks/:id/archive', auth, (req, res) => {
  const id = Number(req.params.id);
  const t = db.prepare('SELECT * FROM tasks WHERE id = ? AND userId = ?').get(id, req.user.userId);
  if (!t) return res.status(404).json({ error: 'Не найдено.' });
  const next = t.archived ? 0 : 1;
  db.prepare('UPDATE tasks SET archived = ? WHERE id = ?').run(next, id);
  res.json({ ...mapTask(t), archived: Boolean(next) });
});

app.listen(PORT, () => console.log(`Сервер запущен: http://localhost:${PORT}`));

app.get('/api/system/health', auth, (req, res) => {
  const mem = process.memoryUsage();
  const uCount = db.prepare('SELECT COUNT(*) as c FROM users').get().c;
  const tCount = db.prepare('SELECT COUNT(*) as c FROM tasks').get().c;
  const lCount = db.prepare('SELECT COUNT(*) as c FROM audit_logs').get().c;
  res.json({
    uptimeSec: Math.floor(process.uptime()),
    ramMb: Math.round(mem.rss / 1024 / 1024),
    nodeVer: process.version,
    platform: process.platform,
    users: uCount,
    tasks: tCount,
    audits: lCount
  });
});

app.listen(PORT, () => console.log(`Сервер запущен: http://localhost:${PORT}`));
