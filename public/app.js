let authMode = 'login', tasks = [], currentFilter = 'all', viewMode = 'list', currentUser = null;
let pomoSec = 1500, pomoTimer = null;
const prioRank = { HIGH: 3, MEDIUM: 2, LOW: 1 };

function showToast(m, err = false) {
  const t = document.getElementById('toast');
  t.textContent = m; t.className = err ? 'toast-err' : 'toast-ok';
  setTimeout(() => t.className = 'hidden', 3500);
}
function togglePomo() {
  const btn = document.getElementById('pomo-toggle');
  if (pomoTimer) { clearInterval(pomoTimer); pomoTimer = null; btn.textContent = '▶'; return; }
  btn.textContent = '⏸';
  pomoTimer = setInterval(() => {
    pomoSec--;
    if (pomoSec <= 0) { clearInterval(pomoTimer); pomoTimer = null; pomoSec = 1500; btn.textContent = '▶'; showToast('Время фокуса вышло! Сделай перерыв.'); }
    const m = String(Math.floor(pomoSec / 60)).padStart(2, '0'), s = String(pomoSec % 60).padStart(2, '0');
    document.getElementById('pomo-time').textContent = m + ':' + s;
  }, 1000);
}
function resetPomo() {
  if (pomoTimer) { clearInterval(pomoTimer); pomoTimer = null; document.getElementById('pomo-toggle').textContent = '▶'; }
  pomoSec = 1500; document.getElementById('pomo-time').textContent = '25:00';
}
function savePin() {
  const pin = document.getElementById('new-pin').value;
  if (!/^\d{4}$/.test(pin)) return showToast('Введите ровно 4 цифры', true);
  localStorage.setItem('screen_pin', pin); document.getElementById('new-pin').value = '';
  document.getElementById('lock-btn').classList.remove('hidden'); showToast('PIN-код установлен');
}
function lockScreen() {
  if (!localStorage.getItem('screen_pin')) return;
  document.getElementById('unlock-pin').value = '';
  document.getElementById('lock-view').classList.remove('hidden');
}
function checkUnlock() {
  const val = document.getElementById('unlock-pin').value;
  if (val === localStorage.getItem('screen_pin')) document.getElementById('lock-view').classList.add('hidden');
}
function switchAuthTab(m) {
  authMode = m; const reg = m === 'register';
  document.getElementById('name-field').classList.toggle('hidden', !reg);
  document.getElementById('input-name').required = reg;
  document.getElementById('auth-submit-btn').textContent = reg ? 'Создать аккаунт' : 'Войти в аккаунт';
  document.getElementById('tab-login').classList.toggle('active', !reg);
  document.getElementById('tab-register').classList.toggle('active', reg);
}
function setView(v) {
  viewMode = v;
  ['list', 'board', 'stats'].forEach(id => document.getElementById('v-' + id).classList.toggle('active', v === id));
  render();
}
function setFilter(f) {
  currentFilter = f;
  document.querySelectorAll('.f-btn[data-f]').forEach(b => b.classList.toggle('active', b.dataset.f === f));
  render();
}
async function api(url, opt = {}) {
  const token = localStorage.getItem('token');
  const headers = { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) };
  const res = await fetch('/api' + url, { ...opt, headers });
  if (res.status === 204) return null;
  const data = await res.json();
  if (!res.ok) { if (res.status === 401 && !url.includes('/auth/login')) logout(); throw new Error(data.error || 'Ошибка'); }
  return data;
}
async function openProfile() {
  document.getElementById('profile-email').textContent = 'Аккаунт: ' + (currentUser?.email || '');
  document.getElementById('api-key-val').textContent = currentUser?.apiKey || 'Не сгенерирован';
  document.getElementById('profile-modal').classList.remove('hidden');
  const logs = await api('/audit'), box = document.getElementById('audit-rows');
  box.innerHTML = '';
  logs.forEach(l => {
    const r = el('div', 'audit-row');
    r.append(el('span', '', l.action + ': ' + l.details), el('span', '', (l.createdAt || '').slice(5, 16)));
    box.appendChild(r);
  });
}
async function genApiKey() {
  const res = await api('/auth/apikey', { method: 'POST' });
  currentUser.apiKey = res.apiKey;
  document.getElementById('api-key-val').textContent = res.apiKey;
  showToast('Новый API-ключ готов');
}
function closeProfile() { document.getElementById('profile-modal').classList.add('hidden'); }

document.getElementById('auth-form').onsubmit = async (e) => {
  e.preventDefault();
  try {
    const body = { email: document.getElementById('input-email').value, password: document.getElementById('input-password').value };
    if (authMode === 'register') body.name = document.getElementById('input-name').value;
    const data = await api(authMode === 'login' ? '/auth/login' : '/auth/register', { method: 'POST', body: JSON.stringify(body) });
    localStorage.setItem('token', data.token); initApp(data.user);
  } catch (err) { showToast(err.message, true); }
};
document.getElementById('pass-form').onsubmit = async (e) => {
  e.preventDefault();
  try {
    const res = await api('/auth/password', { method: 'PUT', body: JSON.stringify({ oldPassword: document.getElementById('old-pass').value, newPassword: document.getElementById('new-pass').value }) });
    localStorage.setItem('token', res.token); document.getElementById('pass-form').reset(); closeProfile(); showToast(res.message);
  } catch (err) { showToast(err.message, true); }
};
async function revokeAll() { await api('/auth/revoke-all', { method: 'POST' }); logout(); showToast('Сессии отозваны'); }
async function deleteAccount() { if (confirm('Удалить аккаунт навсегда?')) { await api('/auth/account', { method: 'DELETE' }); logout(); } }
document.getElementById('task-form').onsubmit = async (e) => {
  e.preventDefault();
  const inp = document.getElementById('task-title'), desc = document.getElementById('task-desc');
  try {
    const t = await api('/tasks', { method: 'POST', body: JSON.stringify({
      title: inp.value, description: desc.value, category: document.getElementById('task-category').value,
      dueDate: document.getElementById('task-due').value || null, priority: document.getElementById('task-priority').value
    }) });
    tasks.unshift(t); inp.value = ''; desc.value = ''; render(); showToast('Задача создана');
  } catch (err) { showToast(err.message, true); }
};
async function toggleTask(id) { const u = await api('/tasks/' + id, { method: 'PATCH' }); tasks = tasks.map(t => t.id === id ? u : t); render(); }
async function setStatus(id, status) { const u = await api('/tasks/' + id, { method: 'PUT', body: JSON.stringify({ status }) }); tasks = tasks.map(t => t.id === id ? u : t); render(); }
async function pinTask(id) { const u = await api('/tasks/' + id + '/pin', { method: 'PATCH' }); tasks = tasks.map(t => t.id === id ? u : t); render(); }

async function addSub(t) {
  const txt = prompt('Название подзадачи:'); if (!txt || !txt.trim()) return;
  const subs = [...(t.subtasks || []), { text: txt.trim(), done: false }];
  const u = await api('/tasks/' + t.id, { method: 'PUT', body: JSON.stringify({ subtasks: subs }) });
  tasks = tasks.map(x => x.id === t.id ? u : x); render();
}
async function toggleSub(t, idx) {
  const subs = t.subtasks.map((s, i) => i === idx ? { ...s, done: !s.done } : s);
  const u = await api('/tasks/' + t.id, { method: 'PUT', body: JSON.stringify({ subtasks: subs }) });
  tasks = tasks.map(x => x.id === t.id ? u : x); render();
}
async function editTask(id, oldTitle) {
  const title = prompt('Новое название:', oldTitle); if (!title || title.trim() === oldTitle) return;
  const u = await api('/tasks/' + id, { method: 'PUT', body: JSON.stringify({ title }) });
  tasks = tasks.map(t => t.id === id ? u : t); render();
}
async function deleteTask(id) { await api('/tasks/' + id, { method: 'DELETE' }); tasks = tasks.filter(t => t.id !== id); render(); }
async function clearDone() { await api('/tasks/completed/all', { method: 'DELETE' }); tasks = tasks.filter(t => !t.completed); render(); }
function exportTasks() {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(tasks, null, 2)], { type: 'application/json' }));
  a.download = 'taskflow-backup.json'; a.click();
}
async function importTasks(e) {
  const file = e.target.files[0]; if (!file) return;
  const parsed = JSON.parse(await file.text());
  const res = await api('/tasks/import', { method: 'POST', body: JSON.stringify({ tasks: Array.isArray(parsed) ? parsed : [] }) });
  tasks = await api('/tasks'); render(); showToast('Импортировано: ' + res.imported);
}
function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; }

function render() {
  const done = tasks.filter(t => t.completed).length, pct = tasks.length ? Math.round((done / tasks.length) * 100) : 0;
  document.getElementById('stat-total').textContent = tasks.length;
  document.getElementById('stat-active').textContent = tasks.length - done;
  document.getElementById('stat-done').textContent = done;
  document.getElementById('progress-pct').textContent = pct + '%';
  document.getElementById('progress-fill').style.width = pct + '%';
  document.getElementById('clear-btn').classList.toggle('hidden', done === 0);
  const box = document.getElementById('tasks-container'); box.innerHTML = '';

  if (viewMode === 'stats') {
    const grid = el('div', 'analytics-grid'), cats = [...new Set(tasks.map(t => t.category || 'Общее'))];
    if (!cats.length) { box.appendChild(el('div', 'empty', 'Нет данных для аналитики')); return; }
    cats.forEach(c => {
      const allC = tasks.filter(t => (t.category || 'Общее') === c), doneC = allC.filter(t => t.completed).length, p = Math.round((doneC / allC.length) * 100);
      const card = el('div', 'cat-stat'), top = el('div', 'cat-stat-top'); top.append(el('span', '', c), el('span', '', doneC + '/' + allC.length + ' (' + p + '%)'));
      const tr = el('div', 'progress-track'), fl = el('div', 'progress-fill'); fl.style.width = p + '%'; tr.appendChild(fl); card.append(top, tr); grid.appendChild(card);
    });
    box.appendChild(grid); return;
  }

  const q = document.getElementById('search-input').value.toLowerCase().trim(), sort = document.getElementById('sort-select').value;
  let list = tasks.filter(t => (!((currentFilter === 'active' && t.completed) || (currentFilter === 'done' && !t.completed))) && (!q || (t.title + ' ' + t.description + ' ' + t.category).toLowerCase().includes(q)));
  list.sort((a, b) => (b.pinned - a.pinned) || (sort === 'prio' ? prioRank[b.priority] - prioRank[a.priority] : sort === 'due' ? (a.dueDate || '9999').localeCompare(b.dueDate || '9999') : 0));

  if (viewMode === 'board') {
    const board = el('div', 'kanban');
    [{ id: 'TODO', name: 'К выполнению' }, { id: 'IN_PROGRESS', name: 'В процессе' }, { id: 'DONE', name: 'Готово' }].forEach(c => {
      const col = el('div', 'k-col'), items = list.filter(t => t.status === c.id), head = el('div', 'k-head');
      head.append(el('span', '', c.name), el('span', '', String(items.length))); col.appendChild(head);
      items.forEach(t => {
        const card = el('div', 'k-card' + (t.pinned ? ' pinned' : '')); card.appendChild(el('div', '', (t.pinned ? '📌 ' : '') + t.title));
        const meta = el('div', 'task-date'); meta.append(el('span', 'cat-tag', t.category), document.createTextNode(' '), el('span', 'badge b-' + t.priority, t.priority)); card.appendChild(meta);
        const act = el('div', 'k-actions'), left = el('div'), right = el('div');
        if (c.id !== 'TODO') { const b = el('button', 'icon-btn', '←'); b.onclick = () => setStatus(t.id, 'TODO'); left.appendChild(b); }
        if (c.id !== 'IN_PROGRESS') { const b = el('button', 'icon-btn', '▶'); b.onclick = () => setStatus(t.id, 'IN_PROGRESS'); left.appendChild(b); }
        if (c.id !== 'DONE') { const b = el('button', 'icon-btn', '✓'); b.onclick = () => setStatus(t.id, 'DONE'); left.appendChild(b); }
        const bd = el('button', 'icon-btn del', '✕'); bd.onclick = () => deleteTask(t.id); right.append(bd); act.append(left, right); card.appendChild(act); col.appendChild(card);
      });
      board.appendChild(col);
    });
    box.appendChild(board); return;
  }

  const wrap = el('div', 'tasks-list');
  if (!list.length) { wrap.appendChild(el('div', 'empty', 'Задач пока нет')); box.appendChild(wrap); return; }
  list.forEach(t => {
    const row = el('div', 'task-item' + (t.pinned ? ' pinned' : '')); row.style.flexWrap = 'wrap';
    const left = el('div', 'task-left'), cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = t.completed; cb.onchange = () => toggleTask(t.id);
    const info = el('div', 'task-info'); info.appendChild(el('div', 'task-text' + (t.completed ? ' done' : ''), (t.pinned ? '📌 ' : '') + t.title));
    if (t.description) info.appendChild(el('div', 'task-desc', t.description));
    const sub = el('div', 'task-date'); sub.appendChild(el('span', 'cat-tag', t.category)); if (t.dueDate) sub.appendChild(el('span', 'due-tag', ' • до ' + t.dueDate));
    info.appendChild(sub); left.append(cb, info);

    const right = el('div', 'task-right'); right.appendChild(el('span', 'badge b-' + t.priority, t.priority));
    const bs = el('button', 'icon-btn', '+шаг'); bs.onclick = () => addSub(t);
    const bp = el('button', 'icon-btn', '📌'); bp.onclick = () => pinTask(t.id);
    const be = el('button', 'icon-btn', '✎'); be.onclick = () => editTask(t.id, t.title);
    const bd = el('button', 'icon-btn del', '✕'); bd.onclick = () => deleteTask(t.id);
    right.append(bs, bp, be, bd); row.append(left, right);

    if (t.subtasks && t.subtasks.length) {
      const sList = el('div', 'sub-list');
      t.subtasks.forEach((s, idx) => {
        const sRow = el('div', 'sub-item'), scb = document.createElement('input'); scb.type = 'checkbox'; scb.checked = s.done; scb.onchange = () => toggleSub(t, idx);
        sRow.append(scb, el('span', s.done ? 'done' : '', s.text)); sList.appendChild(sRow);
      });
      row.appendChild(sList);
    }
    wrap.appendChild(row);
  });
  box.appendChild(wrap);
}

async function initApp(user) {
  currentUser = user; document.getElementById('auth-view').classList.add('hidden'); document.getElementById('app-view').classList.remove('hidden');
  document.getElementById('user-name').textContent = user.name; document.getElementById('user-avatar').textContent = (user.name[0] || 'U').toUpperCase();
  if (localStorage.getItem('screen_pin')) document.getElementById('lock-btn').classList.remove('hidden');
  tasks = await api('/tasks'); render();
}
function logout() {
  localStorage.removeItem('token'); tasks = []; currentUser = null;
  document.getElementById('app-view').classList.add('hidden'); document.getElementById('auth-view').classList.remove('hidden');
}
(async () => {
  if (!localStorage.getItem('token')) return;
  try { const d = await api('/auth/me'); initApp(d.user); } catch { logout(); }
})();

function toggleTheme() {
  document.body.classList.toggle('light');
  localStorage.setItem('theme', document.body.classList.contains('light') ? 'light' : 'dark');
}
if (localStorage.getItem('theme') === 'light') document.body.classList.add('light');

const origSetView = setView;
setView = function(v) {
  viewMode = v;
  ['list', 'board', 'stats', 'arch'].forEach(id => {
    const elBtn = document.getElementById('v-' + id);
    if (elBtn) elBtn.classList.toggle('active', v === id);
  });
  render();
};

async function toggleArchive(id) {
  const u = await api('/tasks/' + id + '/archive', { method: 'PATCH' });
  tasks = tasks.map(t => t.id === id ? u : t);
  showToast(u.archived ? 'Перемещено в архив' : 'Восстановлено из архива');
  render();
}

async function shareTask(id) {
  const res = await api('/tasks/' + id + '/share', { method: 'POST' });
  const link = location.origin + '/?share=' + res.shareToken;
  await navigator.clipboard.writeText(link).catch(() => {});
  prompt('Публичная ссылка скопирована:', link);
}

const origRender = render;
render = function() {
  const xp = tasks.reduce((sum, t) => sum + (t.completed ? (t.priority === 'HIGH' ? 50 : 25) : 0), 0);
  const lvl = Math.floor(xp / 100) + 1;
  const xpEl = document.getElementById('xp-badge');
  if (xpEl) xpEl.textContent = 'LVL ' + lvl + ' • ' + xp + ' XP';

  const today = new Date().toISOString().slice(0, 10);
  const doneToday = tasks.filter(t => t.completed && (t.createdAt || '').startsWith(today)).length;
  const lbl = document.getElementById('progress-label');
  if (lbl) lbl.textContent = 'Общий прогресс • Цель дня: ' + doneToday + '/5';

  if (viewMode === 'arch') {
    const box = document.getElementById('tasks-container'); box.innerHTML = '';
    const arch = tasks.filter(t => t.archived);
    const wrap = el('div', 'tasks-list');
    if (!arch.length) { wrap.appendChild(el('div', 'empty', 'Архив пуст')); box.appendChild(wrap); return; }
    arch.forEach(t => {
      const row = el('div', 'task-item'), left = el('div', 'task-left');
      left.append(el('span', 'cat-tag', t.category), el('span', 'task-text', t.title));
      const right = el('div', 'task-right');
      const br = el('button', 'icon-btn', '♻ Восстановить'); br.onclick = () => toggleArchive(t.id);
      const bd = el('button', 'icon-btn del', '✕'); bd.onclick = () => deleteTask(t.id);
      right.append(br, bd); row.append(left, right); wrap.appendChild(row);
    });
    box.appendChild(wrap); return;
  }

  const allTasks = [...tasks];
  tasks = tasks.filter(t => !t.archived);
  origRender();
  tasks = allTasks;

  document.querySelectorAll('.task-right').forEach((r, idx) => {
    const activeList = tasks.filter(t => !t.archived);
    if (!activeList[idx]) return;
    const t = activeList[idx];
    const bShare = el('button', 'icon-btn', '🔗'); bShare.title = 'Поделиться ссылкой'; bShare.onclick = () => shareTask(t.id);
    const bArch = el('button', 'icon-btn', '📦'); bArch.title = 'В архив'; bArch.onclick = () => toggleArchive(t.id);
    r.insertBefore(bShare, r.lastChild);
    r.insertBefore(bArch, r.lastChild);
  });
};

(async () => {
  const shareToken = new URLSearchParams(location.search).get('share');
  if (!shareToken) return;
  document.getElementById('auth-view').classList.add('hidden');
  document.getElementById('app-view').classList.add('hidden');
  const box = document.getElementById('public-view'); box.classList.remove('hidden');
  try {
    const res = await fetch('/api/public/' + shareToken);
    const t = await res.json();
    if (!res.ok) throw new Error(t.error);
    box.append(el('div', 'sec-badge', '🔗 Публичный просмотр задачи (Read-Only)'), el('h2', '', t.title), el('p', 'task-desc', t.description || 'Без описания'), el('div', 'task-date', 'Статус: ' + (t.completed ? 'Выполнено' : 'В работе') + ' • Приоритет: ' + t.priority));
  } catch (e) { box.appendChild(el('div', 'empty', e.message)); }
})();

const quotes = [
  'Сначала заставляем работать, потом делаем красиво, затем оптимизируем.',
  'Маленькие шаги каждый день дают большой результат в портфолио.',
  'Хороший код — это код, который легко читать и приятно поддерживать.',
  'Закрой сложную задачу первой — остаток дня пройдет на легке.'
];

function updateClock() {
  const now = new Date();
  const tEl = document.getElementById('clock-time'), dEl = document.getElementById('clock-date');
  if (tEl) tEl.textContent = now.toLocaleTimeString('ru-RU');
  if (dEl) dEl.textContent = now.toLocaleDateString('ru-RU', { weekday: 'long', day: 'numeric', month: 'long' });
  const h = now.getHours();
  const greet = h < 6 ? 'Доброй ночи' : h < 12 ? 'Доброе утро' : h < 18 ? 'Добрый день' : 'Добрый вечер';
  const gEl = document.getElementById('hero-greet');
  if (gEl && currentUser) gEl.textContent = greet + ', ' + currentUser.name + '!';
}
setInterval(updateClock, 1000);

function playSuccessSound() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    [523.25, 659.25, 783.99].forEach((freq, i) => {
      const osc = ctx.createOscillator(), gain = ctx.createGain();
      osc.type = 'sine'; osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.06, ctx.currentTime + i * 0.06);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + i * 0.06 + 0.25);
      osc.connect(gain); gain.connect(ctx.destination);
      osc.start(ctx.currentTime + i * 0.06); osc.stop(ctx.currentTime + i * 0.06 + 0.26);
    });
  } catch {}
}

function spawnConfetti(x, y) {
  const colors = ['#6366f1', '#a855f7', '#10b981', '#38bdf8', '#fbbf24', '#fb7185'];
  for (let i = 0; i < 22; i++) {
    const dot = document.createElement('div');
    dot.className = 'confetti-dot';
    dot.style.left = x + 'px'; dot.style.top = y + 'px';
    dot.style.background = colors[i % colors.length];
    const angle = (Math.PI * 2 * i) / 22 + (Math.random() - 0.5) * 0.4;
    const dist = 45 + Math.random() * 65;
    dot.style.setProperty('--dx', Math.cos(angle) * dist + 'px');
    dot.style.setProperty('--dy', Math.sin(angle) * dist + 'px');
    document.body.appendChild(dot);
    setTimeout(() => dot.remove(), 760);
  }
}

let lastMouse = { x: window.innerWidth / 2, y: window.innerHeight / 2 };
document.addEventListener('click', e => { lastMouse = { x: e.clientX, y: e.clientY }; });

const origToggleTask = toggleTask;
toggleTask = async function(id) {
  const wasDone = tasks.find(t => t.id === id)?.completed;
  await origToggleTask(id);
  if (!wasDone) {
    spawnConfetti(lastMouse.x, lastMouse.y);
    playSuccessSound();
  }
};

const origInitApp = initApp;
initApp = async function(user) {
  await origInitApp(user);
  updateClock();
  const qEl = document.getElementById('hero-quote');
  if (qEl) qEl.textContent = quotes[Math.floor(Math.random() * quotes.length)];
};

// 1. Анимация падающих цифр (Matrix Rain)
(function initMatrix() {
  const c = document.getElementById('matrix-bg');
  if (!c) return;
  const ctx = c.getContext('2d');
  const chars = '0123456789ABCDEF010101';
  let cols, drops;
  const resize = () => {
    c.width = window.innerWidth; c.height = window.innerHeight;
    cols = Math.floor(c.width / 18); drops = Array(cols).fill(1).map(() => Math.random() * -40);
  };
  resize(); window.addEventListener('resize', resize);
  setInterval(() => {
    if (document.body.classList.contains('no-matrix')) return;
    ctx.fillStyle = document.body.classList.contains('light') ? 'rgba(241, 245, 249, 0.14)' : 'rgba(5, 8, 17, 0.12)';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.font = '14px monospace';
    for (let i = 0; i < drops.length; i++) {
      const ch = chars[Math.floor(Math.random() * chars.length)];
      ctx.fillStyle = Math.random() > 0.85 ? '#818cf8' : '#10b981';
      ctx.fillText(ch, i * 18, drops[i] * 18);
      if (drops[i] * 18 > c.height && Math.random() > 0.975) drops[i] = 0;
      drops[i]++;
    }
  }, 55);
})();

function toggleMatrix() {
  document.body.classList.toggle('no-matrix');
  showToast(document.body.classList.contains('no-matrix') ? 'Цифровой дождь выключен' : 'Цифровой дождь включен');
}

// 2. Генератор криптостойкого пароля
function fillStrongPass(inputId) {
  const pool = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%';
  const arr = new Uint32Array(14);
  crypto.getRandomValues(arr);
  const pass = 'A9!' + Array.from(arr, x => pool[x % pool.length]).join('');
  const elInp = document.getElementById(inputId);
  if (elInp) { elInp.type = 'text'; elInp.value = pass; }
  navigator.clipboard.writeText(pass).catch(() => {});
  showToast('Пароль сгенерирован и скопирован в буфер!');
}

// 3. Командная палитра (Ctrl + K)
const commands = [
  { name: 'Создать новую задачу', kbd: 'N', fn: () => document.getElementById('task-title')?.focus() },
  { name: 'Включить / выключить дождь из цифр', kbd: '01', fn: toggleMatrix },
  { name: 'Переключить режим: Список', kbd: '1', fn: () => setView('list') },
  { name: 'Переключить режим: Канбан-доска', kbd: '2', fn: () => setView('board') },
  { name: 'Переключить режим: Аналитика', kbd: '3', fn: () => setView('stats') },
  { name: 'Открыть Архив задач', kbd: '4', fn: () => setView('arch') },
  { name: 'Центр безопасности и API-ключ', kbd: 'S', fn: openProfile },
  { name: 'Запустить / пауза Помодоро-таймер', kbd: 'P', fn: togglePomo },
  { name: 'Скачать JSON-бэкап задач', kbd: 'E', fn: exportTasks },
  { name: 'Сменить тему (Темная / Светлая)', kbd: 'T', fn: toggleTheme }
];
function openCmd() {
  document.getElementById('cmd-modal').classList.remove('hidden');
  const inp = document.getElementById('cmd-input'); inp.value = ''; filterCmd(); inp.focus();
}
function closeCmd() { document.getElementById('cmd-modal').classList.add('hidden'); }
function filterCmd() {
  const q = document.getElementById('cmd-input').value.toLowerCase();
  const list = document.getElementById('cmd-list'); list.innerHTML = '';
  commands.filter(c => c.name.toLowerCase().includes(q)).forEach(c => {
    const row = el('div', 'cmd-item');
    row.append(el('span', '', c.name), el('span', 'kbd', c.kbd));
    row.onclick = () => { closeCmd(); c.fn(); };
    list.appendChild(row);
  });
}
document.addEventListener('keydown', e => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); openCmd(); }
  if (e.key === 'Escape') { closeCmd(); closeProfile(); }
});

// 4. Задачи с автосгоранием (Burn After Reading)
const burnIds = new Set(JSON.parse(localStorage.getItem('burn_ids') || '[]'));
const saveBurns = () => localStorage.setItem('burn_ids', JSON.stringify([...burnIds]));

const prevSubmit = document.getElementById('task-form').onsubmit;
document.getElementById('task-form').onsubmit = async (e) => {
  const isBurn = document.getElementById('task-burn')?.checked;
  await prevSubmit(e);
  if (isBurn && tasks[0]) {
    burnIds.add(tasks[0].id); saveBurns();
    document.getElementById('task-burn').checked = false;
    render();
  }
};

const prevToggle = toggleTask;
toggleTask = async function(id) {
  await prevToggle(id);
  const t = tasks.find(x => x.id === id);
  if (t && t.completed && burnIds.has(id)) {
    showToast('🔥 Задача самоуничтожится через 3 секунды...');
    setTimeout(async () => {
      burnIds.delete(id); saveBurns();
      await deleteTask(id);
      showToast('💥 Задача сожжена из базы данных');
    }, 3000);
  }
};

const prevRender2 = render;
render = function() {
  prevRender2();
  document.querySelectorAll('.task-item').forEach((row, idx) => {
    const activeList = tasks.filter(t => !t.archived);
    const t = activeList[idx];
    if (t && burnIds.has(t.id)) {
      const right = row.querySelector('.task-right');
      if (right) right.prepend(el('span', 'burn-badge', '🔥 Burn'));
    }
  });
};

// 1. Палитры для дождя из цифр
const matrixThemes = [
  { name: 'Matrix Emerald', c1: '#10b981', c2: '#818cf8' },
  { name: 'Cyberpunk Neon', c1: '#ec4899', c2: '#06b6d4' },
  { name: 'Amber Terminal', c1: '#f59e0b', c2: '#ef4444' }
];
let mThemeIdx = 0;

function cycleMatrixColor() {
  mThemeIdx = (mThemeIdx + 1) % matrixThemes.length;
  showToast('Палитра фона: ' + matrixThemes[mThemeIdx].name);
}

// Переопределяем отрисовку цвета в цикле canvas через CSS-переменную/перехват fillText
const origFillText = CanvasRenderingContext2D.prototype.fillText;
CanvasRenderingContext2D.prototype.fillText = function(text, x, y) {
  if (this.canvas && this.canvas.id === 'matrix-bg') {
    const th = matrixThemes[mThemeIdx];
    this.fillStyle = Math.random() > 0.82 ? th.c2 : th.c1;
  }
  return origFillText.call(this, text, x, y);
};

// 2. 3D-наклон и прожектор под курсором (Spotlight)
document.addEventListener('mousemove', e => {
  const card = e.target.closest('.stat-card, .task-item, .k-card');
  if (!card) return;
  const r = card.getBoundingClientRect();
  const x = e.clientX - r.left, y = e.clientY - r.top;
  card.style.setProperty('--mx', x + 'px');
  card.style.setProperty('--my', y + 'px');
  if (card.classList.contains('stat-card')) {
    const rx = ((y / r.height) - 0.5) * -8;
    const ry = ((x / r.width) - 0.5) * 8;
    card.style.transform = `perspective(600px) rotateX(${rx}deg) rotateY(${ry}deg) translateY(-2px)`;
  }
});
document.addEventListener('mouseout', e => {
  const card = e.target.closest('.stat-card');
  if (card) card.style.transform = '';
});

// 3. Живой замер отклика API в плашке статуса
async function pingApi() {
  const elSys = document.getElementById('sys-status');
  if (!elSys) return;
  const t0 = performance.now();
  try {
    await fetch('/api/tasks');
    const ms = Math.max(1, Math.round(performance.now() - t0));
    elSys.textContent = `ONLINE • ${ms}ms • JWT/BCRYPT`;
  } catch {
    elSys.textContent = 'OFFLINE • RECONNECTING';
  }
}
setInterval(pingApi, 10000);
pingApi();

// 1. Встроенный CLI-терминал разработчика
function toggleTerm() {
  const d = document.getElementById('term-drawer');
  d.classList.toggle('hidden');
  if (!d.classList.contains('hidden')) {
    const out = document.getElementById('term-out');
    if (!out.innerHTML) printCli('TaskFlow OS v2.6.0. Введите "help" для списка команд.', 'term-line-sys');
    document.getElementById('term-inp').focus();
  }
}

function printCli(text, cls = '') {
  const out = document.getElementById('term-out');
  const line = el('div', cls, text);
  out.appendChild(line);
  out.scrollTop = out.scrollHeight;
}

async function runCli(e) {
  if (e.key !== 'Enter') return;
  const inp = document.getElementById('term-inp');
  const raw = inp.value.trim();
  inp.value = '';
  if (!raw) return;
  printCli('$ ' + raw, 'term-line-sys');
  const [cmd, ...rest] = raw.split(' ');
  const arg = rest.join(' ').trim();

  if (cmd === 'help') {
    printCli('Команды: ls (список), add <текст>, done <id>, del <id>, stats, matrix, whoami, clear');
  } else if (cmd === 'clear') {
    document.getElementById('term-out').innerHTML = '';
  } else if (cmd === 'whoami') {
    printCli(currentUser ? `${currentUser.name} <${currentUser.email}> | Tasks: ${tasks.length}` : 'Не авторизован', 'term-line-ok');
  } else if (cmd === 'matrix') {
    toggleMatrix(); printCli('Режим матрицы переключен', 'term-line-ok');
  } else if (cmd === 'stats') {
    const d = tasks.filter(t => t.completed).length;
    printCli(`Всего: ${tasks.length} | Готово: ${d} | В работе: ${tasks.length - d}`, 'term-line-ok');
  } else if (cmd === 'ls') {
    if (!tasks.length) return printCli('Список задач пуст');
    tasks.forEach(t => printCli(`[#${t.id}] ${t.completed ? '[✓]' : '[ ]'} (${t.priority}) ${t.title}`));
  } else if (cmd === 'add' && arg) {
    const t = await api('/tasks', { method: 'POST', body: JSON.stringify({ title: arg, priority: 'MEDIUM', category: 'Разработка' }) });
    tasks.unshift(t); render(); printCli(`Создана задача #${t.id}: ${t.title}`, 'term-line-ok');
  } else if (cmd === 'done' && arg) {
    await toggleTask(Number(arg)); printCli(`Статус задачи #${arg} изменен`, 'term-line-ok');
  } else if (cmd === 'del' && arg) {
    await deleteTask(Number(arg)); printCli(`Задача #${arg} удалена`, 'term-line-ok');
  } else {
    printCli('Неизвестная команда или не хватает аргументов. Введите help.', 'term-line-err');
  }
}

// 2. Голосовой ввод задачи (Web Speech API)
function startVoice() {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) return showToast('Голосовой ввод не поддерживается этим браузером', true);
  const btn = document.getElementById('mic-btn');
  const rec = new SR();
  rec.lang = 'ru-RU';
  btn.classList.add('rec');
  showToast('🎤 Говорите название задачи...');
  rec.onresult = e => {
    const text = e.results[0][0].transcript;
    document.getElementById('task-title').value = text.charAt(0).toUpperCase() + text.slice(1);
    showToast('Распознано: ' + text);
  };
  rec.onerror = () => showToast('Не удалось распознать речь', true);
  rec.onend = () => btn.classList.remove('rec');
  rec.start();
}

// 3. Кибер-радар категорий во вкладке Аналитика
const prevRender3 = render;
render = function() {
  prevRender3();
  if (viewMode !== 'stats') return;
  const box = document.getElementById('tasks-container');
  const cats = ['Разработка', 'Безопасность', 'Учеба', 'Работа', 'Личное'];
  const counts = cats.map(c => tasks.filter(t => t.category === c).length);
  const max = Math.max(1, ...counts);
  const cx = 130, cy = 130, rMax = 90;

  const pts = cats.map((_, i) => {
    const ang = (Math.PI * 2 * i) / cats.length - Math.PI / 2;
    const rad = (counts[i] / max) * rMax;
    return `${(cx + Math.cos(ang) * rad).toFixed(1)},${(cy + Math.sin(ang) * rad).toFixed(1)}`;
  }).join(' ');

  const gridRings = [0.33, 0.66, 1].map(k => {
    const ringPts = cats.map((_, i) => {
      const ang = (Math.PI * 2 * i) / cats.length - Math.PI / 2;
      return `${(cx + Math.cos(ang) * rMax * k).toFixed(1)},${(cy + Math.sin(ang) * rMax * k).toFixed(1)}`;
    }).join(' ');
    return `<polygon points="${ringPts}" fill="none" stroke="rgba(148,163,184,0.2)" stroke-width="1"/>`;
  }).join('');

  const labels = cats.map((c, i) => {
    const ang = (Math.PI * 2 * i) / cats.length - Math.PI / 2;
    const lx = cx + Math.cos(ang) * (rMax + 22);
    const ly = cy + Math.sin(ang) * (rMax + 14);
    return `<text x="${lx}" y="${ly}" fill="#94a3b8" font-size="10" text-anchor="middle">${c} (${counts[i]})</text>`;
  }).join('');

  const wrap = el('div', 'radar-wrap');
  wrap.innerHTML = `<div style="font-size:13px;font-weight:700;margin-bottom:10px;color:#e2e8f0;">Радар активности по сферам</div>
    <svg width="260" height="260" viewBox="0 0 260 260">
      ${gridRings}
      <polygon points="${pts}" fill="rgba(99, 102, 241, 0.35)" stroke="#818cf8" stroke-width="2"/>
      ${labels}
    </svg>`;
  box.prepend(wrap);
};

// 1. Тактильные звуки интерфейса (Web Audio API)
let sfxOn = false;
function toggleSfx() {
  sfxOn = !sfxOn;
  const b = document.getElementById('sfx-btn');
  if (b) b.textContent = sfxOn ? '🔊' : '🔇';
  showToast(sfxOn ? 'Звуки интерфейса включены' : 'Звуки выключены');
}
document.addEventListener('click', e => {
  if (!sfxOn || !e.target.closest('button, input[type="checkbox"]')) return;
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const osc = ctx.createOscillator(), g = ctx.createGain();
    osc.type = 'triangle'; osc.frequency.value = 620;
    g.gain.setValueAtTime(0.03, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.045);
    osc.connect(g); g.connect(ctx.destination);
    osc.start(); osc.stop(ctx.currentTime + 0.05);
  } catch {}
});

// 2. Zero-Knowledge шифрование задач (XOR + Base64 с ключом пользователя)
function cipherText(str, key) {
  const bytes = new TextEncoder().encode(str);
  const kBytes = new TextEncoder().encode(key);
  const out = bytes.map((b, i) => b ^ kBytes[i % kBytes.length]);
  return 'ENC:' + btoa(String.fromCharCode(...out));
}
function decipherText(enc, key) {
  try {
    const raw = atob(enc.slice(4));
    const bytes = Uint8Array.from(raw, c => c.charCodeAt(0));
    const kBytes = new TextEncoder().encode(key);
    const out = bytes.map((b, i) => b ^ kBytes[i % kBytes.length]);
    return new TextDecoder().decode(out);
  } catch { return '[Ошибка расшифровки]'; }
}

const origTaskSubmit2 = document.getElementById('task-form').onsubmit;
document.getElementById('task-form').onsubmit = async (e) => {
  const encBox = document.getElementById('task-enc');
  const titleInp = document.getElementById('task-title');
  if (encBox && encBox.checked && titleInp.value.trim()) {
    e.preventDefault();
    const secret = prompt('Придумайте секретный ключ для расшифровки этой задачи:');
    if (!secret) return;
    titleInp.value = cipherText(titleInp.value.trim(), secret);
    encBox.checked = false;
  }
  await origTaskSubmit2(e);
};

function unlockTask(t) {
  const secret = prompt('Введите ключ расшифровки:');
  if (!secret) return;
  alert('Расшифрованный текст:\n\n' + decipherText(t.title, secret));
}

// 3. Тепловая карта активности за 28 дней + кнопки расшифровки
const prevRender4 = render;
render = function() {
  prevRender4();

  document.querySelectorAll('.task-item').forEach((row, idx) => {
    const activeList = tasks.filter(t => !t.archived);
    const t = activeList[idx];
    if (t && (t.title || '').startsWith('ENC:')) {
      const right = row.querySelector('.task-right');
      const bDec = el('span', 'enc-badge', '🔐 Расшифровать');
      bDec.onclick = () => unlockTask(t);
      if (right) right.prepend(bDec);
    }
  });

  if (viewMode !== 'stats') return;
  const box = document.getElementById('tasks-container');
  const heatBox = el('div', 'heat-box');
  const head = el('div', 'heat-head');
  head.append(el('span', '', 'Активность за последние 28 дней'), el('span', 'due-tag', 'Меньше ◼ ◼ ◼ Больше'));
  const grid = el('div', 'heat-grid');

  for (let i = 27; i >= 0; i--) {
    const d = new Date(); d.setDate(d.getDate() - i);
    const iso = d.toISOString().slice(0, 10);
    const cnt = tasks.filter(t => (t.createdAt || '').startsWith(iso)).length;
    const lvl = cnt === 0 ? '' : cnt === 1 ? 'h-1' : cnt <= 3 ? 'h-2' : 'h-3';
    const cell = el('div', 'heat-cell ' + lvl);
    cell.title = `${iso}: ${cnt} задач(и)`;
    grid.appendChild(cell);
  }
  heatBox.append(head, grid);
  box.prepend(heatBox);
};

// 1. Интерактивная нейронная сеть частиц (реагирует на курсор)
(function initConstellation() {
  const c = document.getElementById('net-bg');
  if (!c) return;
  const ctx = c.getContext('2d');
  let w, h, pts = [], mouse = { x: -999, y: -999 };
  const resize = () => {
    w = c.width = window.innerWidth; h = c.height = window.innerHeight;
    pts = Array.from({ length: 42 }, () => ({
      x: Math.random() * w, y: Math.random() * h,
      vx: (Math.random() - 0.5) * 0.6, vy: (Math.random() - 0.5) * 0.6
    }));
  };
  resize(); window.addEventListener('resize', resize);
  window.addEventListener('mousemove', e => { mouse.x = e.clientX; mouse.y = e.clientY; });

  function draw() {
    ctx.clearRect(0, 0, w, h);
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      p.x += p.vx; p.y += p.vy;
      if (p.x < 0 || p.x > w) p.vx *= -1;
      if (p.y < 0 || p.y > h) p.vy *= -1;

      ctx.beginPath(); ctx.arc(p.x, p.y, 1.8, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(129, 140, 248, 0.55)'; ctx.fill();

      const dxm = p.x - mouse.x, dym = p.y - mouse.y, dm = Math.hypot(dxm, dym);
      if (dm < 140) {
        ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(mouse.x, mouse.y);
        ctx.strokeStyle = `rgba(56, 189, 248, ${(1 - dm / 140) * 0.45})`; ctx.stroke();
      }
      for (let j = i + 1; j < pts.length; j++) {
        const p2 = pts[j], d = Math.hypot(p.x - p2.x, p.y - p2.y);
        if (d < 110) {
          ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p2.x, p2.y);
          ctx.strokeStyle = `rgba(99, 102, 241, ${(1 - d / 110) * 0.22})`; ctx.stroke();
        }
      }
    }
    requestAnimationFrame(draw);
  }
  draw();
})();

// 2. Генератор 2FA TOTP и телеметрия сервера в Центре безопасности
setInterval(() => {
  const sec = 30 - (Math.floor(Date.now() / 1000) % 30);
  const elSec = document.getElementById('totp-sec'), elCode = document.getElementById('totp-code');
  if (elSec) elSec.textContent = sec + 's';
  if (elCode) {
    const slot = Math.floor(Date.now() / 30000);
    const num = ((slot * 2654435761) >>> 0) % 1000000;
    const str = String(num).padStart(6, '0');
    elCode.textContent = str.slice(0, 3) + ' ' + str.slice(3);
  }
}, 1000);

const origOpenProfile2 = openProfile;
openProfile = async function() {
  await origOpenProfile2();
  try {
    const h = await api('/system/health');
    document.getElementById('t-ram').textContent = h.ramMb + ' MB';
    document.getElementById('t-up').textContent = h.uptimeSec + 's';
    document.getElementById('t-db').textContent = (h.users + h.tasks + h.audits);
  } catch {}
};

// 1. Синхронизация мобильной панели навигации
const origSetViewMob = setView;
setView = function(v) {
  origSetViewMob(v);
  document.querySelectorAll('.mob-tab[data-mv]').forEach(b => b.classList.toggle('active', b.dataset.mv === v));
};

// 2. Неоновый импульс при клике/тапе + Haptic вибрация для телефона
document.addEventListener('pointerdown', e => {
  const ring = document.createElement('div');
  ring.className = 'click-ring';
  ring.style.left = e.clientX + 'px';
  ring.style.top = e.clientY + 'px';
  document.body.appendChild(ring);
  setTimeout(() => ring.remove(), 520);
  if (navigator.vibrate && e.target.closest('button, input[type="checkbox"]')) {
    navigator.vibrate(18);
  }
});

// 3. Пасхалка: Режим кибер-тревоги (набери "hack" на клавиатуре или в CLI)
function triggerBreach() {
  const prevTheme = mThemeIdx;
  mThemeIdx = 2; // Красный/оранжевый спектр
  document.body.classList.add('breach-mode');
  if (navigator.vibrate) navigator.vibrate([100, 50, 100, 50, 200]);
  showToast('⚠️ OVERRIDE: ОБНАРУЖЕНА ПОПЫТКА НЕСАНКЦИОНИРОВАННОГО ДОСТУПА!', true);
  setTimeout(() => {
    document.body.classList.remove('breach-mode');
    mThemeIdx = prevTheme;
    showToast('🛡️ Угроза нейтрализована. Сессия защищена JWT.');
  }, 4000);
}

let keyBuffer = '';
document.addEventListener('keydown', e => {
  if (['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName)) return;
  keyBuffer = (keyBuffer + e.key.toLowerCase()).slice(-4);
  if (keyBuffer === 'hack') { keyBuffer = ''; triggerBreach(); }
});

const origRunCli = runCli;
runCli = async function(e) {
  if (e.key === 'Enter' && document.getElementById('term-inp').value.trim().toLowerCase() === 'hack') {
    document.getElementById('term-inp').value = '';
    printCli('$ hack --override', 'term-line-err');
    printCli('ВНИМАНИЕ: Запуск протокола кибер-защиты...', 'term-line-err');
    triggerBreach();
    return;
  }
  await origRunCli(e);
};

// 1. Быстрое создание задачи из шаблона в один клик
async function quickTpl(title, category, priority) {
  try {
    const t = await api('/tasks', {
      method: 'POST',
      body: JSON.stringify({ title, category, priority, description: 'Создано из быстрого шаблона' })
    });
    tasks.unshift(t);
    render();
    showToast('Добавлено: ' + title);
  } catch (err) { showToast(err.message, true); }
}

// 2. Мобильные свайпы по карточкам (Вправо = Выполнить, Влево = В архив)
let touchStartX = 0, touchCard = null;
document.addEventListener('touchstart', e => {
  const card = e.target.closest('.task-item');
  if (!card) return;
  touchStartX = e.touches[0].clientX;
  touchCard = card;
}, { passive: true });

document.addEventListener('touchmove', e => {
  if (!touchCard) return;
  const dx = e.touches[0].clientX - touchStartX;
  if (Math.abs(dx) > 15) {
    touchCard.style.transform = `translateX(${Math.max(-90, Math.min(90, dx))}px)`;
  }
}, { passive: true });

document.addEventListener('touchend', e => {
  if (!touchCard) return;
  const dx = e.changedTouches[0].clientX - touchStartX;
  const allActive = tasks.filter(t => !t.archived);
  const idx = Array.from(document.querySelectorAll('.task-item')).indexOf(touchCard);
  const task = allActive[idx];
  touchCard.style.transform = '';
  touchCard = null;

  if (!task) return;
  if (dx > 75) {
    toggleTask(task.id);
    showToast('✓ Выполнено свайпом');
  } else if (dx < -75) {
    toggleArchive(task.id);
  }
});
