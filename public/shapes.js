// Cevap şıklarının şekilleri (yıldız, altıgen, daire, üçgen)
window.SHAPES = [
  '<svg viewBox="0 0 100 100"><path fill="#fff" d="M50 6l12.6 27.4 29.9 3.4-22.3 20.3 6.2 29.5L50 71.6 23.6 86.6l6.2-29.5L7.5 36.8l29.9-3.4z"/></svg>',
  '<svg viewBox="0 0 100 100"><path fill="#fff" d="M50 6l38 22v44L50 94 12 72V28z"/></svg>',
  '<svg viewBox="0 0 100 100"><circle fill="#fff" cx="50" cy="50" r="42"/></svg>',
  '<svg viewBox="0 0 100 100"><path fill="#fff" d="M50 10l43 78H7z" stroke="#fff" stroke-linejoin="round" stroke-width="6"/></svg>',
];
window.AVATARS = ['🦊','🐻','🐼','🐨','🐯','🦁','🐸','🐵','🐧','🦉','🐙','🦄','🐝','🐢','🦖','🐳','🐶','🐱','🐰','🦝','🐮','🐷','🦜','🐞','🤖','👷','👩‍🔧','👨‍🔧','🧑‍🚀','🦸'];
window.confetti = function (n = 120) {
  const box = document.createElement('div');
  box.className = 'confetti';
  const colors = ['#ef4f5b', '#2f80ed', '#f2a516', '#14a37f', '#ffffff', '#b47cff'];
  for (let i = 0; i < n; i++) {
    const c = document.createElement('i');
    c.style.left = Math.random() * 100 + 'vw';
    c.style.background = colors[i % colors.length];
    c.style.animationDuration = 2.5 + Math.random() * 2.5 + 's';
    c.style.animationDelay = Math.random() * 1.5 + 's';
    c.style.transform = `rotate(${Math.random() * 360}deg)`;
    box.appendChild(c);
  }
  document.body.appendChild(box);
  setTimeout(() => box.remove(), 7000);
};
window.esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Durmayan konfeti yağmuru (podyum): rate = her 120 ms'de düşen parça sayısı
window.confettiRain = (function () {
  let timer = null, box = null;
  const colors = ['#ef4f5b', '#2f80ed', '#f2a516', '#14a37f', '#ffffff', '#b47cff', '#ffd65a'];
  function piece(i) {
    const c = document.createElement('i');
    c.style.left = Math.random() * 100 + 'vw';
    c.style.background = colors[(Math.random() * colors.length) | 0];
    c.style.width = 7 + Math.random() * 7 + 'px';
    c.style.height = 10 + Math.random() * 10 + 'px';
    if (Math.random() < 0.3) c.style.borderRadius = '50%';
    c.style.animationDuration = 2.8 + Math.random() * 2.8 + 's';
    c.style.animationDelay = (i || 0) + 's';
    c.addEventListener('animationend', () => c.remove());
    box.appendChild(c);
  }
  return {
    start(rate = 5) {
      this.stop();
      box = document.createElement('div');
      box.className = 'confetti';
      document.body.appendChild(box);
      for (let i = 0; i < rate * 30; i++) piece(Math.random() * 1.2); // ilk büyük patlama
      timer = setInterval(() => { if (document.hidden) return; for (let i = 0; i < rate; i++) piece(Math.random() * 0.12); }, 120);
    },
    stop() { clearInterval(timer); timer = null; if (box) box.remove(); box = null; },
  };
})();
