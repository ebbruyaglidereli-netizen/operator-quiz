// Operatör Quiz — canlı quiz sunucusu
// Çalıştırma:  npm install && npm start
// Sunucu ekranı (projeksiyon):  http://<bilgisayar-ip>:3000/host
// Oyuncular (telefon):           http://<bilgisayar-ip>:3000

const express = require('express');
const http = require('http');
const path = require('path');
const fs = require('fs');
const os = require('os');
const QRCode = require('qrcode');
const { Server } = require('socket.io');

const PORT = process.env.PORT || 3000;
const HOST_KEY = process.env.HOST_KEY || ''; // boş değilse sunucu ekranı bu şifreyi ister
const GET_READY_SECONDS = 4;
const START_COUNTDOWN_MS = 3800; // 3-2-1 + "Başla!"

// ---------------------------------------------------------------- sorular
function parseCsvLine(line, sep) {
  const out = [];
  let cur = '', q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) {
      if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (c === '"') q = false;
      else cur += c;
    } else if (c === '"') q = true;
    else if (c === sep) { out.push(cur); cur = ''; }
    else cur += c;
  }
  out.push(cur);
  return out.map(s => s.trim());
}

function letterToIndex(v) {
  const s = String(v).trim().toUpperCase();
  if (/^[A-D]$/.test(s)) return s.charCodeAt(0) - 65;
  const n = parseInt(s, 10);
  if (n >= 1 && n <= 4) return n - 1;
  return -1;
}

// CSV: soru;A;B;C;D;dogru;sure   (dogru: A/B/C/D, birden fazlaysa "A,C" ; sure saniye)
function loadCsv(file) {
  const raw = fs.readFileSync(file, 'utf8').replace(/^﻿/, '');
  const lines = raw.split(/\r?\n/).filter(l => l.trim());
  const sep = (lines[0].match(/;/g) || []).length >= (lines[0].match(/,/g) || []).length ? ';' : ',';
  const questions = [];
  lines.forEach((line, i) => {
    const cols = parseCsvLine(line, sep);
    if (i === 0 && /soru|question/i.test(cols[0])) return; // başlık satırı
    const [text, a, b, c, d, correctRaw, time] = cols;
    if (!text) return;
    const answers = [a, b, c, d].filter(x => x !== undefined && x !== '');
    const correct = String(correctRaw || '').split(/[,/ ]+/).map(letterToIndex).filter(x => x >= 0);
    questions.push({ text, answers, correct, time: parseInt(time, 10) || 20 });
  });
  return { title: path.basename(file, '.csv'), questions };
}

function loadQuiz() {
  const csv = path.join(__dirname, 'questions.csv');
  const json = path.join(__dirname, 'questions.json');
  const quiz = fs.existsSync(csv) ? loadCsv(csv) : JSON.parse(fs.readFileSync(json, 'utf8'));
  quiz.questions = quiz.questions.map((q, i) => {
    const correct = Array.isArray(q.correct) ? q.correct : [q.correct];
    if (!q.text || !Array.isArray(q.answers) || q.answers.length < 2 || q.answers.length > 4)
      throw new Error(`Soru ${i + 1}: 2-4 cevap şıkkı olmalı`);
    if (!correct.length || correct.some(c => c < 0 || c >= q.answers.length))
      throw new Error(`Soru ${i + 1}: doğru cevap geçersiz`);
    return { text: q.text, answers: q.answers, correct, time: q.time || 20, image: q.image || null };
  });
  if (!quiz.questions.length) throw new Error('Hiç soru bulunamadı');
  return quiz;
}

let quiz = loadQuiz();
console.log(`✔ "${quiz.title}" yüklendi: ${quiz.questions.length} soru`);

// ---------------------------------------------------------------- oyun durumu
const game = {
  pin: null,
  phase: 'idle', // idle | lobby | getready | question | reveal | scoreboard | end
  qIndex: -1,
  questionStartedAt: 0,
  timer: null,
  players: new Map(), // id -> player
};

const validAvatar = v => typeof v === 'string' && /^[a-z]{2,12}:[a-z]{2,12}$/.test(v);
function newPin() { return String(Math.floor(100000 + Math.random() * 900000)); }
function newId() { return Math.random().toString(36).slice(2) + Date.now().toString(36); }

function resetGame() {
  clearTimeout(game.timer);
  quiz = loadQuiz();
  game.pin = newPin();
  game.phase = 'lobby';
  game.qIndex = -1;
  game.players.clear();
}

function ranking() {
  return [...game.players.values()]
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name, 'tr'))
    .map((p, i) => ({ ...p, rank: i + 1 }));
}

function publicPlayer(p) {
  return { id: p.id, name: p.name, avatar: p.avatar, score: p.score, online: p.online };
}

function currentQuestion() { return quiz.questions[game.qIndex]; }

// ---------------------------------------------------------------- sunucu
const app = express();
app.set('trust proxy', true); // Render vb. arkasında https adresini doğru üretmek için
const server = http.createServer(app);
const io = new Server(server, { pingInterval: 10000, pingTimeout: 20000 });

app.use(express.static(path.join(__dirname, 'public')));
app.get('/host', (req, res) => res.sendFile(path.join(__dirname, 'public', 'host.html')));

function lanUrls() {
  const urls = [];
  for (const list of Object.values(os.networkInterfaces()))
    for (const a of list || [])
      if (a.family === 'IPv4' && !a.internal) urls.push(`http://${a.address}:${PORT}`);
  return urls;
}

app.get('/api/info', async (req, res) => {
  let base = process.env.PUBLIC_URL || `${req.protocol}://${req.get('host')}`;
  if (!process.env.PUBLIC_URL && /localhost|127\.0\.0\.1/.test(base) && lanUrls()[0]) base = lanUrls()[0];
  const joinUrl = `${base}/?pin=${game.pin || ''}`;
  res.json({ base, joinUrl, qr: await QRCode.toDataURL(joinUrl, { margin: 1, width: 360 }) });
});

app.get('/results.csv', (req, res) => {
  if (HOST_KEY && req.query.key !== HOST_KEY) return res.status(403).send('Yetkisiz');
  const header = ['Sira', 'Ad', 'Puan', 'Dogru', ...quiz.questions.map((_, i) => `S${i + 1}`)];
  const rows = ranking().map(p => [
    p.rank, p.name, p.score, p.correctCount,
    ...quiz.questions.map((q, i) => {
      const a = p.answers[i];
      if (!a) return '-';
      return (a.correct ? 'D' : 'Y') + ` (${String.fromCharCode(65 + a.choice)})`;
    }),
  ]);
  const csv = [header, ...rows].map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(';')).join('\r\n');
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="quiz-sonuclari.csv"');
  res.send('﻿' + csv);
});

// ---------------------------------------------------------------- yayınlar
function hostState() {
  const q = currentQuestion();
  const base = {
    phase: game.phase,
    pin: game.pin,
    title: quiz.title,
    total: quiz.questions.length,
    played: game.qIndex + 1,
    qIndex: game.qIndex,
    players: [...game.players.values()].map(publicPlayer),
  };
  if (game.phase === 'starting') base.countdownMs = Math.max(0, game.countdownEndsAt - Date.now());
  if (q && ['getready', 'question', 'reveal'].includes(game.phase)) {
    base.question = { text: q.text, answers: q.answers, time: q.time, image: q.image };
    base.remaining = game.phase === 'question'
      ? Math.max(0, q.time * 1000 - (Date.now() - game.questionStartedAt)) : 0;
    base.answeredCount = [...game.players.values()].filter(p => p.answers[game.qIndex]).length;
  }
  if (game.phase === 'reveal') {
    base.correct = q.correct;
    base.distribution = q.answers.map((_, i) =>
      [...game.players.values()].filter(p => p.answers[game.qIndex]?.choice === i).length);
  }
  if (['scoreboard', 'end'].includes(game.phase)) {
    base.ranking = ranking().map(p => {
      const points = p.answers[game.qIndex]?.points || 0;
      return { ...publicPlayer(p), rank: p.rank, correctCount: p.correctCount, points, prevScore: p.score - points };
    });
  }
  return base;
}

function playerState(p) {
  const q = currentQuestion();
  const s = {
    phase: game.phase,
    title: quiz.title,
    qIndex: game.qIndex,
    total: quiz.questions.length,
    played: game.qIndex + 1,
    me: { id: p.id, name: p.name, avatar: p.avatar, score: p.score },
  };
  if (game.phase === 'starting') s.countdownMs = Math.max(0, game.countdownEndsAt - Date.now());
  if (game.phase === 'getready' || game.phase === 'question') s.getReadyMs = Math.max(0, game.getReadyEndsAt - Date.now());
  if (game.phase === 'question') {
    s.question = { text: q.text, answers: q.answers, time: q.time, multi: q.correct.length > 1 };
    s.remaining = Math.max(0, q.time * 1000 - (Date.now() - game.questionStartedAt));
    s.answered = !!p.answers[game.qIndex];
  }
  if (['reveal', 'scoreboard', 'end'].includes(game.phase)) {
    const r = ranking();
    const me = r.find(x => x.id === p.id);
    const a = p.answers[game.qIndex];
    s.result = {
      answered: !!a,
      correct: !!a?.correct,
      points: a?.points || 0,
      streak: p.streak,
      rank: me.rank,
      playerCount: r.length,
      behind: me.rank > 1 ? { name: r[me.rank - 2].name, gap: r[me.rank - 2].score - me.score } : null,
      correctCount: p.correctCount,
    };
  }
  return s;
}

function broadcast() {
  io.to('host').emit('state', hostState());
  for (const p of game.players.values())
    if (p.socketId) io.to(p.socketId).emit('state', playerState(p));
}

// ---------------------------------------------------------------- akış
function startQuestion(index) {
  clearTimeout(game.timer);
  game.qIndex = index;
  game.phase = 'getready';
  game.getReadyEndsAt = Date.now() + GET_READY_SECONDS * 1000;
  broadcast();
  game.timer = setTimeout(() => {
    game.phase = 'question';
    game.questionStartedAt = Date.now();
    broadcast();
    game.timer = setTimeout(endQuestion, currentQuestion().time * 1000 + 300);
  }, GET_READY_SECONDS * 1000);
}

function endQuestion() {
  if (game.phase !== 'question') return;
  clearTimeout(game.timer);
  // cevap vermeyenlerin serisi bozulur
  for (const p of game.players.values()) if (!p.answers[game.qIndex]) p.streak = 0;
  game.phase = 'reveal';
  broadcast();
}

function next() {
  if (game.phase === 'lobby') {
    if (!game.players.size) return;
    game.phase = 'starting';
    game.countdownEndsAt = Date.now() + START_COUNTDOWN_MS;
    broadcast();
    game.timer = setTimeout(() => startQuestion(0), START_COUNTDOWN_MS);
    return;
  }
  if (game.phase === 'question') return endQuestion();
  if (game.phase === 'reveal') {
    game.phase = game.qIndex >= quiz.questions.length - 1 ? 'end' : 'scoreboard';
    return broadcast();
  }
  if (game.phase === 'scoreboard') return startQuestion(game.qIndex + 1);
}

// ---------------------------------------------------------------- socket
io.on('connection', socket => {
  // --- sunucu ekranı
  socket.on('host:auth', (key, cb) => {
    if (HOST_KEY && key !== HOST_KEY) return cb({ ok: false });
    socket.join('host');
    socket.data.isHost = true;
    if (game.phase === 'idle') resetGame();
    cb({ ok: true, needKey: !!HOST_KEY });
    socket.emit('state', hostState());
  });
  socket.on('host:next', () => socket.data.isHost && next());
  // Oyunu erken bitir: o ana kadarki puanlarla podyuma geç
  socket.on('host:end', () => {
    if (!socket.data.isHost || ['lobby', 'end', 'idle'].includes(game.phase)) return;
    clearTimeout(game.timer);
    if (game.phase === 'getready') game.qIndex -= 1; // henüz sorulmamış soruyu sayma
    game.phase = game.qIndex < 0 ? 'lobby' : 'end'; // hiç soru sorulmadıysa lobiye dön
    broadcast();
  });
  socket.on('host:reset', () => {
    if (!socket.data.isHost) return;
    try { resetGame(); } catch (e) { socket.emit('host:error', e.message); }
    io.emit('kicked');
    broadcast();
  });
  socket.on('host:kick', id => {
    if (!socket.data.isHost) return;
    const p = game.players.get(id);
    if (!p) return;
    if (p.socketId) io.to(p.socketId).emit('kicked');
    game.players.delete(id);
    broadcast();
  });

  // --- oyuncu
  socket.on('player:checkPin', (pin, cb) => cb({ ok: !!game.pin && String(pin).replace(/\s/g, '') === game.pin && game.phase !== 'idle' }));

  socket.on('player:join', ({ pin, name, avatar }, cb) => {
    pin = String(pin || '').replace(/\s/g, '');
    name = String(name || '').trim().slice(0, 20);
    if (pin !== game.pin) return cb({ ok: false, error: 'PIN hatalı' });
    if (!name) return cb({ ok: false, error: 'Ad girin' });
    if (game.phase !== 'lobby') return cb({ ok: false, error: 'Oyun başladı, katılım kapalı' });
    if ([...game.players.values()].some(p => p.name.toLocaleLowerCase('tr') === name.toLocaleLowerCase('tr')))
      return cb({ ok: false, error: 'Bu ad alınmış, başka bir ad deneyin' });
    const p = {
      id: newId(), name, avatar: validAvatar(avatar) ? avatar : 'fox:none', score: 0, streak: 0, correctCount: 0,
      answers: [], socketId: socket.id, online: true,
    };
    game.players.set(p.id, p);
    socket.data.playerId = p.id;
    cb({ ok: true, id: p.id, pin: game.pin });
    broadcast();
  });

  socket.on('player:rejoin', ({ id, pin }, cb) => {
    const p = game.players.get(id);
    if (!p || pin !== game.pin) return cb({ ok: false });
    p.socketId = socket.id;
    p.online = true;
    socket.data.playerId = p.id;
    cb({ ok: true });
    broadcast();
  });

  socket.on('player:avatar', avatar => {
    const p = game.players.get(socket.data.playerId);
    if (!p) return;
    if (!validAvatar(avatar)) return;
    p.avatar = avatar;
    broadcast();
  });

  socket.on('player:answer', ({ qIndex, choice }) => {
    const p = game.players.get(socket.data.playerId);
    const q = currentQuestion();
    if (!p || game.phase !== 'question' || qIndex !== game.qIndex || p.answers[qIndex]) return;
    if (!(choice >= 0 && choice < q.answers.length)) return;
    const elapsed = Math.min(Date.now() - game.questionStartedAt, q.time * 1000);
    const correct = q.correct.includes(choice);
    let points = 0;
    if (correct) {
      p.streak += 1;
      p.correctCount += 1;
      points = Math.round(1000 * (1 - elapsed / (q.time * 1000) / 2));
      points += Math.min((p.streak - 1) * 100, 500); // seri bonusu
    } else p.streak = 0;
    p.score += points;
    p.answers[qIndex] = { choice, correct, points, ms: elapsed };
    socket.emit('state', playerState(p));
    io.to('host').emit('state', hostState());
    const all = [...game.players.values()];
    if (all.every(x => x.answers[qIndex] || !x.online)) endQuestion();
  });

  socket.on('disconnect', () => {
    const p = game.players.get(socket.data.playerId);
    if (p && p.socketId === socket.id) {
      p.online = false;
      p.socketId = null;
      io.to('host').emit('state', hostState());
    }
  });
});

server.listen(PORT, () => {
  console.log(`\n  Sunucu ekranı : http://localhost:${PORT}/host`);
  for (const u of lanUrls()) console.log(`  Telefonlar    : ${u}   (sunucu ekranı: ${u}/host)`);
  if (HOST_KEY) console.log('  Sunucu ekranı şifreli (HOST_KEY)');
  console.log('');
});
