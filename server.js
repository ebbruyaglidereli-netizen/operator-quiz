// Operatör Quiz — canlı quiz sunucusu (birden fazla ekip aynı anda)
// Çalıştırma:  npm install && npm start
// Sunucu ekranı (projeksiyon):  http://<adres>/host        (her sınıf kendi ekibini seçer)
// Oyuncular (telefon):           http://<adres>/            (ekip butonuyla ya da QR ile girer)
// Genel sonuçlar:                http://<adres>/sonuclar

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
const TEAM_COUNT = Math.max(1, Math.min(12, parseInt(process.env.TEAMS, 10) || 4));

// ---------------------------------------------------------------- kalıcı kayıt
// Firebase ayarlıysa sonuçlar Firestore'a ("quizSonuclari" koleksiyonu) yazılır; sunucu yeniden
// başlayınca her ekibin en son oyunu oradan geri yüklenir. Firebase anahtarı şu yollardan biriyle verilir:
//   - Render "Secret Files": firebase.json  (/etc/secrets/firebase.json)
//   - FIREBASE_SERVICE_ACCOUNT ortam değişkeni (JSON metni)
// Firebase yoksa aynı kayıt yerel data/sonuclar.json dosyasına yapılır (kendi bilgisayarında çalıştırırken).
const COLLECTION = 'quizSonuclari';
const store = (() => {
  // Metindeki JSON nesnelerini sırayla bul; içinde private_key olanı al (iki kez yapıştırma vb. hatalara dayanıklı)
  function findKey(text, src) {
    text = text.replace(/^\uFEFF/, '');
    const objs = [];
    let depth = 0, start = -1, inStr = false, esc = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (inStr) { if (esc) esc = false; else if (ch === '\\') esc = true; else if (ch === '"') inStr = false; continue; }
      if (ch === '"') inStr = true;
      else if (ch === '{') { if (depth++ === 0) start = i; }
      else if (ch === '}' && depth > 0 && --depth === 0) { try { objs.push(JSON.parse(text.slice(start, i + 1))); } catch {} }
    }
    const key = objs.find(o => o && o.private_key && o.client_email);
    if (key) return key;
    // Gizli değerleri yazmadan neyin yanlış olduğunu göster
    console.error(`Firebase anahtarı okunamadı (${src}): ${text.length} karakter, ${text.split('\n').length} satır, ` +
      `${objs.length} JSON nesnesi bulundu; alan adları: ${objs.map(o => '[' + Object.keys(o || {}).join(', ') + ']').join(' ') || 'yok'}. ` +
      `Hizmet hesabı dosyasında "private_key" ve "client_email" olmalı (Proje ayarları → Hizmet hesapları → Yeni özel anahtar).`);
    return null;
  }
  let cred = null;
  try {
    if (process.env.FIREBASE_SERVICE_ACCOUNT) cred = findKey(process.env.FIREBASE_SERVICE_ACCOUNT, 'FIREBASE_SERVICE_ACCOUNT');
    else for (const f of [process.env.FIREBASE_KEY_FILE, '/etc/secrets/firebase.json', path.join(__dirname, 'firebase.json')])
      if (f && fs.existsSync(f)) { cred = findKey(fs.readFileSync(f, 'utf8'), f); break; }
  } catch (e) { console.error('Firebase anahtarı okunamadı:', e.message); }

  if (cred) {
    try {
      const admin = require('firebase-admin');
      admin.initializeApp({ credential: admin.credential.cert(cred) });
      const db = admin.firestore();
      db.settings({ ignoreUndefinedProperties: true });
      console.log('  Kayıt: Firebase / Firestore (' + cred.project_id + ')');
      return {
        kind: 'firebase',
        save: doc => db.collection(COLLECTION).doc(doc.id).set(doc),
        async removeTeam(team) {
          const snap = await db.collection(COLLECTION).where('team', '==', team).get();
          const batch = db.batch();
          snap.docs.forEach(d => batch.delete(d.ref));
          await batch.commit();
          return snap.size;
        },
        async latest() {
          const snap = await db.collection(COLLECTION).orderBy('updatedAt', 'desc').limit(40).get();
          return snap.docs.map(d => d.data());
        },
      };
    } catch (e) { console.error('Firebase başlatılamadı:', e.message); }
  }

  const file = process.env.DATA_FILE || path.join(__dirname, 'data', 'sonuclar.json');
  const read = () => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return {}; } };
  console.log('  Kayıt: yerel dosya (' + file + ')');
  return {
    kind: 'file',
    async save(doc) {
      const all = read(); all[doc.id] = doc;
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file + '.tmp', JSON.stringify(all)); fs.renameSync(file + '.tmp', file);
    },
    async latest() { return Object.values(read()).sort((a, b) => b.updatedAt - a.updatedAt); },
    async removeTeam(team) {
      const all = read(); let n = 0;
      for (const [k, d] of Object.entries(all)) if (d.team === team) { delete all[k]; n++; }
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, JSON.stringify(all));
      return n;
    },
  };
})();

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

// ---------------------------------------------------------------- oyun durumu (ekip başına bir oyun)
const games = new Map(); // ekip no -> oyun
const archive = new Map(); // ekip no -> "Yeni oyun"dan önceki son sonuçlar (yanlışlıkla sıfırlamaya karşı)

const validAvatar = v => typeof v === 'string' && /^[a-z]{2,12}:[a-z]{2,12}$/.test(v);
function newPin() {
  let p;
  do p = String(Math.floor(100000 + Math.random() * 900000));
  while ([...games.values()].some(g => g.pin === p));
  return p;
}
function newId() { return Math.random().toString(36).slice(2) + Date.now().toString(36); }
const teamName = t => `Ekip ${t}`;

function newGame(team) {
  return { team, id: null, startedAt: 0, pin: newPin(), phase: 'lobby', qIndex: -1, questionStartedAt: 0, timer: null, players: new Map() };
}

// Oyunun güncel sonuçlarını kalıcı kayda yaz (her soru sonunda ve oyun bitince)
function persist(game) {
  if (game.qIndex < 0 || !game.id) return;
  const doc = {
    id: game.id, team: game.team, title: quiz.title, total: quiz.questions.length,
    startedAt: game.startedAt, updatedAt: Date.now(), played: game.qIndex + 1, finished: game.phase === 'end',
    players: snapshot(game).map(p => ({ ...p, answers: quiz.questions.map((_, i) => p.answers[i] || null) })),
  };
  store.save(doc).catch(e => console.error('Kayıt yapılamadı:', e.message));
}

// Bitmiş/sıfırlanmış oyunların sonuçları kayıttan (Firebase) okunur; kayıttan silinen oyun sayfadan da kalkar.
// En fazla 30 sn'de bir okunur (Firebase ücretsiz okuma kotası için).
let archiveLoadedAt = 0, archiveLoading = null;
function refreshArchive(force) {
  if (archiveLoading) return archiveLoading;
  if (!force && Date.now() - archiveLoadedAt < 30000) return Promise.resolve();
  archiveLoading = store.latest().then(docs => {
    archive.clear();
    for (const d of docs) {
      if (!games.has(d.team) || archive.has(d.team)) continue;
      archive.set(d.team, { at: d.updatedAt, saved: true, players: d.players.map(p => ({ ...p, answers: p.answers.map(a => a || undefined) })) });
    }
    if (!archiveLoadedAt && archive.size) console.log(`  ${archive.size} ekibin son sonuçları kayıttan yüklendi`);
  }).catch(e => console.error('Kayıtlar okunamadı:', e.message)).finally(() => {
    archiveLoadedAt = Date.now();
    archiveLoading = null;
    io.to('overall').emit('overall', overall());
  });
  return archiveLoading;
}
setImmediate(() => refreshArchive(true));
for (let t = 1; t <= TEAM_COUNT; t++) games.set(t, newGame(t));
function gameOf(team) { return games.get(parseInt(team, 10)); }

function resetGame(game) {
  clearTimeout(game.timer);
  setTimeout(() => refreshArchive(true), 1500); // sonuçlar zaten her soru sonunda kaydedildi
  quiz = loadQuiz();
  const fresh = newGame(game.team);
  Object.assign(game, fresh);
}

function snapshot(game) {
  return [...game.players.values()].map(p => ({ id: p.id, name: p.name, avatar: p.avatar, score: p.score, correctCount: p.correctCount, answers: p.answers.slice(), team: game.team }));
}

function ranking(game) {
  return [...game.players.values()]
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name, 'tr'))
    .map((p, i) => ({ ...p, rank: i + 1 }));
}

function publicPlayer(p) {
  return { id: p.id, name: p.name, avatar: p.avatar, score: p.score, online: p.online };
}

function currentQuestion(game) { return quiz.questions[game.qIndex]; }

// Tüm ekiplerin birleşik sıralaması
function overall() {
  refreshArchive();
  const all = [];
  const teams = [];
  for (const game of games.values()) {
    let players, source = 'live';
    if (game.qIndex >= 0 || !archive.has(game.team)) players = snapshot(game);
    else { players = archive.get(game.team).players; source = 'archive'; }
    teams.push({ team: game.team, name: teamName(game.team), phase: game.phase, played: game.qIndex + 1, players: players.length, source, savedAt: archive.get(game.team)?.at || null });
    all.push(...players);
  }
  all.sort((a, b) => b.score - a.score || a.name.localeCompare(b.name, 'tr'));
  return {
    title: quiz.title, total: quiz.questions.length, teams, storage: store.kind,
    ranking: all.map((p, i) => ({ rank: i + 1, team: p.team, teamName: teamName(p.team), name: p.name, avatar: p.avatar, score: p.score, correctCount: p.correctCount })),
  };
}

// ---------------------------------------------------------------- sunucu
const app = express();
app.set('trust proxy', true); // Render vb. arkasında https adresini doğru üretmek için
const server = http.createServer(app);
const io = new Server(server, { pingInterval: 10000, pingTimeout: 20000 });

app.use(express.static(path.join(__dirname, 'public')));
app.get('/host', (req, res) => res.sendFile(path.join(__dirname, 'public', 'host.html')));
app.get('/sonuclar', (req, res) => res.sendFile(path.join(__dirname, 'public', 'sonuclar.html')));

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
  const team = parseInt(req.query.team, 10);
  const joinUrl = gameOf(team) ? `${base}/?ekip=${team}` : `${base}/`;
  res.json({ base, joinUrl, qr: await QRCode.toDataURL(joinUrl, { margin: 1, width: 360 }) });
});

app.get('/api/overall', (req, res) => res.json(overall()));

function csvSend(res, filename, header, rows) {
  const csv = [header, ...rows].map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(';')).join('\r\n');
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.send('﻿' + csv);
}
const answerCells = p => quiz.questions.map((q, i) => {
  const a = p.answers[i];
  if (!a) return '-';
  return (a.correct ? 'D' : 'Y') + ` (${String.fromCharCode(65 + a.choice)})`;
});

// /results.csv?team=2  -> tek ekip,  /results.csv?team=all (veya boş) -> tüm ekipler
app.get('/results.csv', (req, res) => {
  if (HOST_KEY && req.query.key !== HOST_KEY) return res.status(403).send('Yetkisiz');
  const game = gameOf(req.query.team);
  const qCols = quiz.questions.map((_, i) => `S${i + 1}`);
  if (game) {
    const rows = ranking(game).map(p => [p.rank, teamName(game.team), p.name, p.score, p.correctCount, ...answerCells(p)]);
    return csvSend(res, `quiz-ekip${game.team}.csv`, ['Sira', 'Ekip', 'Ad', 'Puan', 'Dogru', ...qCols], rows);
  }
  const ov = overall();
  const byKey = new Map();
  for (const g of games.values()) for (const p of (g.qIndex >= 0 || !archive.has(g.team) ? snapshot(g) : archive.get(g.team).players)) byKey.set(g.team + '|' + p.name, p);
  const rows = ov.ranking.map(r => [r.rank, r.teamName, r.name, r.score, r.correctCount, ...answerCells(byKey.get(r.team + '|' + r.name) || { answers: [] })]);
  csvSend(res, 'quiz-tum-ekipler.csv', ['Genel Sira', 'Ekip', 'Ad', 'Puan', 'Dogru', ...qCols], rows);
});

// ---------------------------------------------------------------- yayınlar
function hostState(game) {
  const q = currentQuestion(game);
  const base = {
    phase: game.phase,
    pin: game.pin,
    team: game.team,
    teamName: teamName(game.team),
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
    base.ranking = ranking(game).map(p => {
      const points = p.answers[game.qIndex]?.points || 0;
      return { ...publicPlayer(p), rank: p.rank, correctCount: p.correctCount, points, prevScore: p.score - points };
    });
  }
  return base;
}

function playerState(game, p) {
  const q = currentQuestion(game);
  const s = {
    phase: game.phase,
    title: quiz.title,
    team: game.team,
    teamName: teamName(game.team),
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
    const r = ranking(game);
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

let overallTimer = null;
function broadcast(game) {
  io.to('host:' + game.team).emit('state', hostState(game));
  for (const p of game.players.values())
    if (p.socketId) io.to(p.socketId).emit('state', playerState(game, p));
  // genel sonuç sayfasını en fazla saniyede bir güncelle
  if (!overallTimer) overallTimer = setTimeout(() => { overallTimer = null; io.to('overall').emit('overall', overall()); }, 1000);
}

// ---------------------------------------------------------------- akış
function startQuestion(game, index) {
  clearTimeout(game.timer);
  game.qIndex = index;
  game.phase = 'getready';
  game.getReadyEndsAt = Date.now() + GET_READY_SECONDS * 1000;
  broadcast(game);
  game.timer = setTimeout(() => {
    game.phase = 'question';
    game.questionStartedAt = Date.now();
    broadcast(game);
    game.timer = setTimeout(() => endQuestion(game), currentQuestion(game).time * 1000 + 300);
  }, GET_READY_SECONDS * 1000);
}

function endQuestion(game) {
  if (game.phase !== 'question') return;
  clearTimeout(game.timer);
  // cevap vermeyenlerin serisi bozulur
  for (const p of game.players.values()) if (!p.answers[game.qIndex]) p.streak = 0;
  game.phase = 'reveal';
  broadcast(game);
  persist(game);
}

function next(game) {
  if (game.phase === 'lobby') {
    if (!game.players.size) return;
    game.phase = 'starting';
    game.id = `ekip${game.team}-${new Date().toISOString().replace(/[:.]/g, '-')}`;
    game.startedAt = Date.now();
    game.countdownEndsAt = Date.now() + START_COUNTDOWN_MS;
    broadcast(game);
    game.timer = setTimeout(() => startQuestion(game, 0), START_COUNTDOWN_MS);
    return;
  }
  if (game.phase === 'question') return endQuestion(game);
  if (game.phase === 'reveal') {
    game.phase = game.qIndex >= quiz.questions.length - 1 ? 'end' : 'scoreboard';
    broadcast(game);
    if (game.phase === 'end') persist(game);
    return;
  }
  if (game.phase === 'scoreboard') return startQuestion(game, game.qIndex + 1);
}

// ---------------------------------------------------------------- socket
io.on('connection', socket => {
  const hostGame = () => socket.data.isHost ? gameOf(socket.data.team) : null;
  const playerCtx = () => {
    const game = gameOf(socket.data.team);
    const p = game && game.players.get(socket.data.playerId);
    return p ? { game, p } : null;
  };

  // --- sunucu ekranı (her sınıf kendi ekibini seçer)
  socket.on('host:teams', cb => cb({ teams: [...games.values()].map(g => ({ team: g.team, name: teamName(g.team), phase: g.phase, players: g.players.size, hosts: io.sockets.adapter.rooms.get('host:' + g.team)?.size || 0 })), needKey: !!HOST_KEY }));
  socket.on('host:auth', ({ key, team } = {}, cb = () => {}) => {
    if (HOST_KEY && key !== HOST_KEY) return cb({ ok: false, reason: 'key' });
    const game = gameOf(team);
    if (!game) return cb({ ok: false, reason: 'team' });
    if (socket.data.team) socket.leave('host:' + socket.data.team);
    socket.join('host:' + game.team);
    socket.data.isHost = true;
    socket.data.team = game.team;
    cb({ ok: true, team: game.team });
    socket.emit('state', hostState(game));
  });
  socket.on('host:next', () => { const g = hostGame(); if (g) next(g); });
  // Oyunu erken bitir: o ana kadarki puanlarla podyuma geç
  socket.on('host:end', () => {
    const game = hostGame();
    if (!game || ['lobby', 'end'].includes(game.phase)) return;
    clearTimeout(game.timer);
    if (game.phase === 'getready') game.qIndex -= 1; // henüz sorulmamış soruyu sayma
    game.phase = game.qIndex < 0 ? 'lobby' : 'end'; // hiç soru sorulmadıysa lobiye dön
    broadcast(game);
    persist(game);
  });
  socket.on('host:reset', () => {
    const game = hostGame();
    if (!game) return;
    const old = [...game.players.values()];
    try { resetGame(game); } catch (e) { return socket.emit('host:error', e.message); }
    for (const p of old) if (p.socketId) io.to(p.socketId).emit('kicked');
    broadcast(game);
  });
  socket.on('host:kick', id => {
    const game = hostGame();
    const p = game && game.players.get(id);
    if (!p) return;
    if (p.socketId) io.to(p.socketId).emit('kicked');
    game.players.delete(id);
    broadcast(game);
  });

  // --- genel sonuç sayfası
  socket.on('overall:watch', cb => { socket.join('overall'); (cb || (() => {}))(overall()); });

  // Genel sonuç sayfasından bir ekibin sonuçlarını sil (deneme oyunları için).
  // Oynanmakta olan bir oyun silinemez; bitmiş oyun sıfırlanır ve o ekibin tüm kayıtları silinir.
  socket.on('overall:clearTeam', async ({ team, key } = {}, cb = () => {}) => {
    if (HOST_KEY && key !== HOST_KEY) return cb({ ok: false, error: 'Şifre gerekli' });
    const game = gameOf(team);
    if (!game) return cb({ ok: false, error: 'Ekip bulunamadı' });
    if (!['lobby', 'end'].includes(game.phase)) return cb({ ok: false, error: `${teamName(game.team)} şu an oyunda. Önce oyunu bitirin.` });
    try {
      if (game.qIndex >= 0) {
        const old = [...game.players.values()];
        clearTimeout(game.timer);
        Object.assign(game, newGame(game.team));
        for (const p of old) if (p.socketId) io.to(p.socketId).emit('kicked');
        broadcast(game);
      }
      const n = await store.removeTeam(game.team);
      console.log(`  ${teamName(game.team)} sonuçları silindi (${n} kayıt)`);
      await refreshArchive(true);
      cb({ ok: true, removed: n });
    } catch (e) { cb({ ok: false, error: e.message }); }
  });

  // --- oyuncu
  socket.on('player:teams', cb => cb({ title: quiz.title, teams: [...games.values()].map(g => ({ team: g.team, name: teamName(g.team), open: g.phase === 'lobby' })) }));

  socket.on('player:checkPin', (pin, cb = () => {}) => {
    pin = String(pin || '').replace(/\D/g, '');
    const game = [...games.values()].find(g => g.pin === pin);
    if (!game) return cb({ ok: false, error: 'Bu PIN ile bir oyun bulunamadı' });
    if (game.phase !== 'lobby') return cb({ ok: false, error: `${teamName(game.team)} oyunu başladı, katılım kapalı` });
    cb({ ok: true, team: game.team });
  });

  socket.on('player:join', ({ team, name, avatar } = {}, cb = () => {}) => {
    const game = gameOf(team);
    name = String(name || '').trim().slice(0, 20);
    if (!game) return cb({ ok: false, error: 'Ekip seçin' });
    if (!name) return cb({ ok: false, error: 'Ad girin' });
    if (game.phase !== 'lobby') return cb({ ok: false, error: `${teamName(game.team)} oyunu başladı, katılım kapalı` });
    if ([...game.players.values()].some(p => p.name.toLocaleLowerCase('tr') === name.toLocaleLowerCase('tr')))
      return cb({ ok: false, error: 'Bu ad bu ekipte alınmış, başka bir ad deneyin' });
    const p = {
      id: newId(), name, avatar: validAvatar(avatar) ? avatar : 'fox:none', score: 0, streak: 0, correctCount: 0,
      answers: [], socketId: socket.id, online: true,
    };
    game.players.set(p.id, p);
    socket.data.playerId = p.id;
    socket.data.team = game.team;
    cb({ ok: true, id: p.id, pin: game.pin, team: game.team });
    broadcast(game);
  });

  socket.on('player:rejoin', ({ id, pin, team } = {}, cb = () => {}) => {
    const game = gameOf(team);
    const p = game && game.players.get(id);
    if (!p || pin !== game.pin) return cb({ ok: false });
    p.socketId = socket.id;
    p.online = true;
    socket.data.playerId = p.id;
    socket.data.team = game.team;
    cb({ ok: true });
    broadcast(game);
  });

  socket.on('player:avatar', avatar => {
    const c = playerCtx();
    if (!c || !validAvatar(avatar)) return;
    c.p.avatar = avatar;
    broadcast(c.game);
  });

  socket.on('player:answer', ({ qIndex, choice } = {}) => {
    const c = playerCtx();
    if (!c) return;
    const { game, p } = c;
    const q = currentQuestion(game);
    if (game.phase !== 'question' || qIndex !== game.qIndex || p.answers[qIndex]) return;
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
    socket.emit('state', playerState(game, p));
    io.to('host:' + game.team).emit('state', hostState(game));
    const all = [...game.players.values()];
    if (all.every(x => x.answers[qIndex] || !x.online)) endQuestion(game);
  });

  socket.on('disconnect', () => {
    const c = playerCtx();
    if (c && c.p.socketId === socket.id) {
      c.p.online = false;
      c.p.socketId = null;
      io.to('host:' + c.game.team).emit('state', hostState(c.game));
    }
  });
});

server.listen(PORT, () => {
  console.log(`\n  ${TEAM_COUNT} ekip hazır`);
  console.log(`  Sunucu ekranı : http://localhost:${PORT}/host`);
  console.log(`  Genel sonuç   : http://localhost:${PORT}/sonuclar`);
  for (const u of lanUrls()) console.log(`  Telefonlar    : ${u}`);
  if (HOST_KEY) console.log('  Sunucu ekranı şifreli (HOST_KEY)');
  console.log('');
});
