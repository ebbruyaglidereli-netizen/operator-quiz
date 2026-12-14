// Uygulamaya özel arka plan müziği (Web Audio ile üretilir, dosya gerekmez).
// İsterseniz public/music/ klasörüne telifsiz lobby.mp3, q0.mp3 … q5.mp3, end.mp3 koyun; varsa onlar çalar.
window.Music = (function () {
  let ctx = null, master = null, timer = null, mode = null, step = 0, nextTime = 0, muted = false, files = {};
  const N = n => 440 * Math.pow(2, (n - 69) / 12); // MIDI -> Hz

  const SONGS = {
    // C - Am - F - G, rahat ve neşeli
    lobby: {
      bpm: 112,
      chords: [[60, 64, 67], [57, 60, 64], [53, 57, 60], [55, 59, 62]],
      bass: [36, 33, 29, 31],
      melody: [72, 76, 79, 76, 74, 72, 74, 76, 69, 72, 76, 72, 71, 72, 74, 71,
               72, 76, 79, 81, 79, 76, 74, 72, 77, 76, 74, 72, 74, 71, 67, -1],
      hat: true,
    },
    // Am - F - C - G, daha hızlı ve gerilimli
    question: {
      bpm: 138,
      chords: [[57, 60, 64], [53, 57, 60], [55, 60, 64], [55, 59, 62]],
      bass: [33, 29, 36, 31],
      melody: [69, 72, 76, 72, 69, 72, 76, 72, 65, 69, 72, 69, 65, 69, 72, 69,
               67, 72, 76, 72, 67, 72, 76, 72, 67, 71, 74, 71, 67, 71, 74, 79],
      hat: true, tense: true,
    },
  };
  // Her soruda farklı müzik: akorlardan arpej üreten 5 ek parça
  const arpSong = (bpm, chords, bass, pattern, opts = {}) => {
    const melody = [];
    chords.forEach(c => { const pool = [c[0], c[1], c[2], c[0] + 12, c[1] + 12, c[2] + 12, c[0] + 24];
      pattern.forEach(i => melody.push(i < 0 ? -1 : pool[i] + 12)); });
    return { bpm, chords, bass, melody, hat: true, ...opts };
  };
  SONGS.q0 = SONGS.question;
  SONGS.q1 = arpSong(128, [[62, 66, 69], [59, 62, 66], [55, 59, 62], [57, 61, 64]], [38, 35, 31, 33], [0, 2, 4, 2, 3, 2, 1, 2], { wave: 'triangle', swing: true });
  SONGS.q2 = arpSong(146, [[52, 55, 59], [48, 52, 55], [45, 48, 52], [47, 51, 54]], [28, 24, 33, 35], [0, -1, 0, 1, 2, 1, 3, -1], { tense: true, wave: 'sawtooth', octBass: true });
  SONGS.q3 = arpSong(118, [[53, 57, 60], [50, 53, 57], [58, 62, 65], [48, 52, 55]], [29, 26, 34, 36], [3, -1, 2, 3, -1, 4, 2, 1], { octBass: true, wave: 'square' });
  SONGS.q4 = arpSong(158, [[55, 59, 62], [52, 55, 59], [48, 52, 55], [50, 54, 57]], [31, 28, 36, 38], [0, 1, 2, 3, 4, 3, 2, 1], { wave: 'square' });
  SONGS.q5 = arpSong(134, [[48, 51, 55], [44, 48, 51], [51, 55, 58], [43, 47, 50]], [36, 32, 39, 31], [0, 2, 1, 3, 2, 4, 3, 5], { tense: true, wave: 'triangle' });
  const QUESTION_SONGS = 6;

  function init() {
    if (ctx) return;
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.55;
    const comp = ctx.createDynamicsCompressor();
    master.connect(comp).connect(ctx.destination);
  }

  function tone(freq, t, dur, type = 'triangle', vol = 0.2, attack = 0.01) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(master);
    o.start(t); o.stop(t + dur + 0.05);
  }

  function noise(t, dur, vol, hp = 7000) {
    const len = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    f.type = 'highpass'; f.frequency.value = hp;
    s.buffer = buf;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g).connect(master);
    s.start(t);
  }

  function kick(t) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(40, t + 0.15);
    g.gain.setValueAtTime(0.5, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
    o.connect(g).connect(master); o.start(t); o.stop(t + 0.25);
  }

  function schedule() {
    const song = SONGS[mode];
    if (!song) return;
    const s16 = 60 / song.bpm / 4; // 16'lık nota süresi
    while (nextTime < ctx.currentTime + 0.15) {
      const t = nextTime, bar = Math.floor(step / 16) % 4, pos = step % 16;
      if (pos % 4 === 0) kick(t);
      if (song.hat && pos % 2 === 1) noise(t, 0.04, 0.05);
      if (song.tense && pos % 4 === 2) noise(t, 0.08, 0.04, 3000);
      if (pos % 4 === 0) tone(N(song.bass[bar]), t, s16 * 3.5, 'sawtooth', 0.08, 0.005);
      if (song.octBass && pos % 4 === 2) tone(N(song.bass[bar] + 12), t, s16 * 1.5, 'sawtooth', 0.06, 0.005);
      if (pos === 0 || pos === 8) song.chords[bar].forEach(n => tone(N(n), t, s16 * 7, 'triangle', 0.05, 0.03));
      if (pos % 2 === 0) { const m = song.melody[(step / 2) % song.melody.length]; if (m > 0) tone(N(m), t, s16 * 1.8, song.wave || 'square', song.wave === 'triangle' ? 0.07 : 0.035); }
      nextTime += song.swing ? s16 * (pos % 2 === 0 ? 1.25 : 0.75) : s16; step++;
    }
  }

  function stop() {
    clearInterval(timer); timer = null; mode = null;
    Object.values(files).forEach(a => { a.pause(); a.currentTime = 0; });
  }

  async function play(name) {
    if (mode === name) return;
    stop();
    init();
    if (ctx.state === 'suspended') ctx.resume();
    mode = name;
    if (await tryFile(name)) return;
    step = 0; nextTime = ctx.currentTime + 0.05;
    timer = setInterval(schedule, 40);
  }

  // public/music/<ad>.mp3 varsa onu döngüde çal
  const fileOk = {};
  async function tryFile(name) {
    if (fileOk[name] === undefined) {
      try { fileOk[name] = (await fetch(`music/${name}.mp3`, { method: 'HEAD' })).ok; } catch { fileOk[name] = false; }
    }
    if (!fileOk[name] || mode !== name) return false;
    files[name] = files[name] || Object.assign(new Audio(`music/${name}.mp3`), { loop: name !== 'end' });
    files[name].muted = muted;
    files[name].play().catch(() => {});
    return true;
  }

  function sfx(name, arg) {
    init();
    const t = ctx.currentTime + 0.02;
    if (name === 'blip') tone(600 + (arg || 0) * 900, t, 0.06, 'square', 0.07); // sayaç artışı, giderek tizleşir
    if (name === 'swoosh') {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'sine'; o.frequency.setValueAtTime(250, t); o.frequency.exponentialRampToValueAtTime(1100, t + 0.35);
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.12, t + 0.1); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.45);
      o.connect(g).connect(master); o.start(t); o.stop(t + 0.5);
      noise(t, 0.4, 0.06, 2500);
    }
    if (name === 'pling') { tone(N(84), t, 0.5, 'triangle', 0.14); tone(N(91), t + 0.08, 0.6, 'triangle', 0.12); }
    if (name === 'count') { tone(N(76), t, 0.35, 'square', 0.12); tone(N(64), t, 0.35, 'triangle', 0.12); kick(t); }
    if (name === 'go') { [72, 76, 79, 84].forEach(n => tone(N(n), t, 0.9, 'square', 0.07)); kick(t); noise(t, 1.2, 0.15, 5000); }
    if (name === 'tick') tone(N(84), t, 0.08, 'square', 0.12);
    if (name === 'tock') tone(N(96), t, 0.1, 'square', 0.14);
    if (name === 'gong') { [60, 64, 67, 72].forEach((n, i) => tone(N(n), t + i * 0.06, 1.2, 'triangle', 0.15)); noise(t, 0.3, 0.1, 2000); }
    if (name === 'join') tone(N(88), t, 0.15, 'sine', 0.15);
    if (name === 'drum') {
      // hızlanarak yükselen trampet, sonunda zil + "ta-da"
      let d = 0, gap = 0.09;
      while (d < 1.7) { noise(t + d, 0.06, 0.025 + d * 0.06, 1200); d += gap; gap = Math.max(0.035, gap * 0.94); }
      const hit = t + 1.75;
      kick(hit); noise(hit, 1.6, 0.18, 5000); noise(hit, 0.25, 0.2, 1500);
      [60, 64, 67, 72].forEach(n => tone(N(n), hit, 0.9, 'square', 0.06));
      [[72, 0.25], [76, 0.37], [79, 0.49]].forEach(([n, dl]) => tone(N(n), hit + dl, dl === 0.49 ? 0.8 : 0.15, 'square', 0.07));
    }
    if (name === 'fanfare') {
      [[67, 0], [72, .15], [76, .3], [79, .45], [76, .75], [79, .9]].forEach(([n, d]) => tone(N(n), t + d, d === .9 ? 1.4 : 0.3, 'square', 0.08));
      [[48, 52, 55], [53, 57, 60], [55, 59, 62], [60, 64, 67]].forEach((c, i) => c.forEach(n => tone(N(n), t + i * 0.45, 0.5, 'triangle', 0.07)));
      for (let i = 0; i < 4; i++) kick(t + i * 0.45);
    }
  }

  function setMuted(m) {
    muted = m;
    if (master) master.gain.value = m ? 0 : 0.55;
    Object.values(files).forEach(a => a.muted = m);
  }

  return { play, stop, questionSong: i => 'q' + (i % QUESTION_SONGS), sfx, setMuted, get muted() { return muted; }, unlock: () => { init(); ctx.resume(); } };
})();
