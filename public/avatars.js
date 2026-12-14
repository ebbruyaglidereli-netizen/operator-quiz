// Uygulamaya özel çizim avatarlar: "karakter:aksesuar" (ör. "fox:hardhat")
window.Avatars = (function () {
  const eyes = (y = 54, dx = 12, r = 7) => `
    <circle cx="${50 - dx}" cy="${y}" r="${r}" fill="#fff"/><circle cx="${50 + dx}" cy="${y}" r="${r}" fill="#fff"/>
    <circle cx="${51 - dx}" cy="${y + 1}" r="${r * .5}" fill="#23263f"/><circle cx="${51 + dx}" cy="${y + 1}" r="${r * .5}" fill="#23263f"/>
    <circle cx="${52.5 - dx}" cy="${y - 1}" r="${r * .18}" fill="#fff"/><circle cx="${52.5 + dx}" cy="${y - 1}" r="${r * .18}" fill="#fff"/>`;
  const smile = (y = 72, w = 8, c = '#23263f') => `<path d="M${50 - w} ${y} Q50 ${y + w * .9} ${50 + w} ${y}" stroke="${c}" stroke-width="3" fill="none" stroke-linecap="round"/>`;
  const face = (c, extra = '') => `<circle cx="50" cy="56" r="34" fill="${c}"/>${extra}`;

  const CHARS = {
    fox: { name: 'Tilki', shirt: '#2f80ed', svg: `
      <path d="M22 40 L24 8 L44 28Z M78 40 L76 8 L56 28Z" fill="#f08a3c"/><path d="M27 32 L28 16 L38 28Z M73 32 L72 16 L62 28Z" fill="#5a2e1a"/>
      ${face('#f08a3c', '<path d="M18 62 Q50 50 82 62 Q75 90 50 90 Q25 90 18 62Z" fill="#fff4ea"/>')}
      ${eyes(52)}<ellipse cx="50" cy="66" rx="5" ry="4" fill="#23263f"/>${smile(73, 6)}` },
    bear: { name: 'Ayı', shirt: '#14a37f', svg: `
      <circle cx="24" cy="28" r="12" fill="#a9714b"/><circle cx="76" cy="28" r="12" fill="#a9714b"/><circle cx="24" cy="28" r="6" fill="#e3b48c"/><circle cx="76" cy="28" r="6" fill="#e3b48c"/>
      ${face('#a9714b', '<ellipse cx="50" cy="70" rx="17" ry="13" fill="#e3b48c"/>')}
      ${eyes(52)}<ellipse cx="50" cy="65" rx="6" ry="4.5" fill="#23263f"/>${smile(74, 6)}` },
    panda: { name: 'Panda', shirt: '#ef4f5b', svg: `
      <circle cx="24" cy="28" r="12" fill="#23263f"/><circle cx="76" cy="28" r="12" fill="#23263f"/>
      ${face('#f7f7f7', '<ellipse cx="37" cy="54" rx="10" ry="12" fill="#23263f" transform="rotate(-20 37 54)"/><ellipse cx="63" cy="54" rx="10" ry="12" fill="#23263f" transform="rotate(20 63 54)"/>')}
      ${eyes(54, 12, 5.5)}<ellipse cx="50" cy="68" rx="5" ry="3.5" fill="#23263f"/>${smile(75, 6)}` },
    cat: { name: 'Kedi', shirt: '#f2a516', svg: `
      <path d="M20 42 L22 12 L44 30Z M80 42 L78 12 L56 30Z" fill="#9aa3ad"/><path d="M25 34 L26 20 L37 30Z M75 34 L74 20 L63 30Z" fill="#f4a6b4"/>
      ${face('#9aa3ad', '<ellipse cx="50" cy="70" rx="14" ry="10" fill="#e9edf2"/>')}
      ${eyes(54)}<path d="M46 65 h8 l-4 4z" fill="#f47a92"/>${smile(72, 5)}
      <g stroke="#5b6470" stroke-width="2" stroke-linecap="round"><path d="M30 68 h-14 M30 73 l-13 4 M70 68 h14 M70 73 l13 4"/></g>` },
    frog: { name: 'Kurbağa', shirt: '#b47cff', svg: `
      <circle cx="33" cy="30" r="14" fill="#6cc04a"/><circle cx="67" cy="30" r="14" fill="#6cc04a"/>
      <ellipse cx="50" cy="62" rx="38" ry="30" fill="#6cc04a"/><ellipse cx="50" cy="76" rx="26" ry="12" fill="#b6e58f"/>
      ${eyes(30, 17, 8)}<path d="M28 66 Q50 84 72 66" stroke="#23263f" stroke-width="3.5" fill="none" stroke-linecap="round"/>
      <circle cx="44" cy="58" r="1.8" fill="#2f6b22"/><circle cx="56" cy="58" r="1.8" fill="#2f6b22"/>` },
    owl: { name: 'Baykuş', shirt: '#2f80ed', svg: `
      <path d="M20 38 L24 14 L38 28Z M80 38 L76 14 L62 28Z" fill="#8a5230"/>
      ${face('#b0703a', '<path d="M30 76 Q50 96 70 76 Q50 84 30 76Z" fill="#e8c9a0"/>')}
      <circle cx="37" cy="52" r="13" fill="#ffd65a"/><circle cx="63" cy="52" r="13" fill="#ffd65a"/>${eyes(52, 13, 8)}
      <path d="M45 62 L55 62 L50 72Z" fill="#f08a3c"/>` },
    penguin: { name: 'Penguen', shirt: '#14a37f', svg: `
      ${face('#2c3552', '<path d="M22 60 Q24 34 50 42 Q76 34 78 60 Q76 88 50 90 Q24 88 22 60Z" fill="#fff"/>')}
      ${eyes(56, 11)}<path d="M42 66 Q50 62 58 66 Q50 76 42 66Z" fill="#f2a516"/>
      <circle cx="30" cy="70" r="5" fill="#f9b7c2" opacity=".8"/><circle cx="70" cy="70" r="5" fill="#f9b7c2" opacity=".8"/>` },
    robot: { name: 'Robot', shirt: '#ef4f5b', svg: `
      <line x1="50" y1="22" x2="50" y2="8" stroke="#6b7a90" stroke-width="4"/><circle cx="50" cy="8" r="6" fill="#ef4f5b"/>
      <rect x="10" y="48" width="8" height="18" rx="3" fill="#6b7a90"/><rect x="82" y="48" width="8" height="18" rx="3" fill="#6b7a90"/>
      <rect x="16" y="22" width="68" height="64" rx="16" fill="#a9b8cc"/><rect x="24" y="38" width="52" height="30" rx="10" fill="#23263f"/>
      <rect x="32" y="46" width="12" height="10" rx="3" fill="#5ff2d0"/><rect x="56" y="46" width="12" height="10" rx="3" fill="#5ff2d0"/>
      <path d="M38 76 h24" stroke="#6b7a90" stroke-width="4" stroke-linecap="round"/>` },
    rabbit: { name: 'Tavşan', shirt: '#f2a516', svg: `
      <ellipse cx="36" cy="18" rx="9" ry="22" fill="#e9dfd6"/><ellipse cx="64" cy="18" rx="9" ry="22" fill="#e9dfd6"/>
      <ellipse cx="36" cy="20" rx="4.5" ry="15" fill="#f4a6b4"/><ellipse cx="64" cy="20" rx="4.5" ry="15" fill="#f4a6b4"/>
      ${face('#e9dfd6')}${eyes(54)}<ellipse cx="50" cy="66" rx="4.5" ry="3.5" fill="#f47a92"/>
      <rect x="46" y="72" width="8" height="7" rx="1.5" fill="#fff" stroke="#c9bdb2"/>${smile(71, 6)}` },
    lion: { name: 'Aslan', shirt: '#b47cff', svg: `
      <circle cx="50" cy="56" r="44" fill="#c4672a"/>
      <g fill="#c4672a">${Array.from({ length: 12 }, (_, i) => { const a = i * Math.PI / 6; return `<circle cx="${50 + Math.cos(a) * 42}" cy="${56 + Math.sin(a) * 42}" r="10"/>`; }).join('')}</g>
      ${face('#f2b84b', '<ellipse cx="50" cy="70" rx="14" ry="10" fill="#fbe1a6"/>')}
      <circle cx="26" cy="34" r="7" fill="#f2b84b"/><circle cx="74" cy="34" r="7" fill="#f2b84b"/>
      ${eyes(54)}<path d="M45 64 h10 l-5 5z" fill="#6a3a1c"/>${smile(73, 5)}` },
    monkey: { name: 'Maymun', shirt: '#2f80ed', svg: `
      <circle cx="16" cy="56" r="12" fill="#8a5a3c"/><circle cx="84" cy="56" r="12" fill="#8a5a3c"/><circle cx="16" cy="56" r="6" fill="#e6b98f"/><circle cx="84" cy="56" r="6" fill="#e6b98f"/>
      ${face('#8a5a3c', '<path d="M26 56 Q26 38 40 40 Q50 46 60 40 Q74 38 74 56 Q76 86 50 88 Q24 86 26 56Z" fill="#e6b98f"/>')}
      ${eyes(54, 11)}<circle cx="47" cy="66" r="1.8" fill="#5a3a24"/><circle cx="53" cy="66" r="1.8" fill="#5a3a24"/>${smile(74, 9)}` },
    chick: { name: 'Civciv', shirt: '#14a37f', svg: `
      <path d="M50 24 Q44 10 52 6 Q50 16 58 12 Q56 20 50 24Z" fill="#f2a516"/>
      ${face('#ffd13b')}${eyes(52)}<path d="M41 62 Q50 56 59 62 Q50 72 41 62Z" fill="#f08a3c"/>
      <circle cx="28" cy="68" r="6" fill="#ffab76" opacity=".8"/><circle cx="72" cy="68" r="6" fill="#ffab76" opacity=".8"/>` },
  };

  const ACCS = {
    none: { name: 'Yok', svg: '' },
    hardhat: { name: 'Baret', svg: `<path d="M17 38 Q18 12 50 10 Q82 12 83 38Z" fill="#f2c230"/><rect x="11" y="34" width="78" height="8" rx="4" fill="#e0ac14"/><rect x="45" y="11" width="10" height="24" rx="4" fill="#ffe27a"/>` },
    goggles: { name: 'İş gözlüğü', svg: `<rect x="20" y="44" width="60" height="20" rx="9" fill="#9fd4ff" fill-opacity=".45" stroke="#2f80ed" stroke-width="3.5"/><path d="M16 52 h4 M80 52 h4" stroke="#2f80ed" stroke-width="5" stroke-linecap="round"/><path d="M28 48 l8 0" stroke="#fff" stroke-width="3" stroke-linecap="round"/>` },
    cap: { name: 'Şapka', svg: `<path d="M18 40 Q20 14 50 14 Q78 14 82 38Z" fill="#5b3fd1"/><path d="M60 36 Q86 32 96 40 Q80 44 62 42Z" fill="#3a2696"/><circle cx="50" cy="15" r="3" fill="#3a2696"/>` },
    crown: { name: 'Taç', svg: `<path d="M24 34 L22 12 L36 24 L50 6 L64 24 L78 12 L76 34Z" fill="#ffd65a" stroke="#e0a412" stroke-width="2.5" stroke-linejoin="round"/><circle cx="50" cy="26" r="4" fill="#ef4f5b"/><circle cx="34" cy="29" r="3" fill="#2f80ed"/><circle cx="66" cy="29" r="3" fill="#14a37f"/>` },
    headphones: { name: 'Kulaklık', svg: `<path d="M16 54 Q16 14 50 14 Q84 14 84 54" stroke="#23263f" stroke-width="7" fill="none"/><rect x="8" y="44" width="16" height="26" rx="7" fill="#ef4f5b"/><rect x="76" y="44" width="16" height="26" rx="7" fill="#ef4f5b"/>` },
    sunglasses: { name: 'Güneş gözlüğü', svg: `<rect x="24" y="45" width="22" height="16" rx="6" fill="#23263f"/><rect x="54" y="45" width="22" height="16" rx="6" fill="#23263f"/><path d="M46 50 h8 M18 49 h6 M76 49 h6" stroke="#23263f" stroke-width="4" stroke-linecap="round"/><path d="M28 49 l6 0" stroke="#fff" stroke-width="2.5" stroke-linecap="round" opacity=".7"/>` },
    beanie: { name: 'Bere', svg: `<path d="M18 40 Q18 10 50 10 Q82 10 82 40Z" fill="#ef4f5b"/><rect x="15" y="34" width="70" height="11" rx="5" fill="#c93542"/><circle cx="50" cy="8" r="7" fill="#fff"/><path d="M30 18 v14 M42 13 v19 M58 13 v19 M70 18 v14" stroke="#c93542" stroke-width="2.5"/>` },
    party: { name: 'Parti şapkası', svg: `<path d="M34 30 L54 -2 L66 30Z" fill="#14a37f"/><path d="M38 24 L62 24 M42 17 L59 17 M47 9 L56 9" stroke="#ffd65a" stroke-width="3.5"/><circle cx="54" cy="-2" r="5" fill="#ffd65a"/><rect x="30" y="28" width="40" height="5" rx="2.5" fill="#0c7258"/>` },
  };

  const CHAR_IDS = Object.keys(CHARS), ACC_IDS = Object.keys(ACCS);
  function parse(v) {
    const [c, a] = String(v || '').split(':');
    return { c: CHARS[c] ? c : 'fox', a: ACCS[a] ? a : 'none' };
  }
  // kafa (yuvarlak rozetler için)
  function head(v) {
    const { c, a } = parse(v);
    return `<svg class="av" viewBox="0 -8 100 108" aria-hidden="true">${CHARS[c].svg}${ACCS[a].svg}</svg>`;
  }
  // tam boy, kollar havada (podyum, lobi önizleme)
  function full(v) {
    const { c, a } = parse(v), sh = CHARS[c].shirt;
    return `<svg class="av av-full" viewBox="0 -8 100 178" aria-hidden="true">
      <path d="M33 94 L14 62 M67 94 L86 62" stroke="${sh}" stroke-width="11" stroke-linecap="round"/>
      <circle cx="13" cy="60" r="8" fill="#fff" stroke="#d7dbe4" stroke-width="2"/><circle cx="87" cy="60" r="8" fill="#fff" stroke="#d7dbe4" stroke-width="2"/>
      <rect x="37" y="128" width="11" height="26" rx="4" fill="#34405e"/><rect x="52" y="128" width="11" height="26" rx="4" fill="#34405e"/>
      <ellipse cx="40" cy="157" rx="10" ry="6" fill="#23263f"/><ellipse cx="60" cy="157" rx="10" ry="6" fill="#23263f"/>
      <rect x="29" y="84" width="42" height="48" rx="14" fill="${sh}"/>
      <path d="M40 86 Q50 96 60 86" stroke="#fff" stroke-width="3" fill="none" opacity=".6"/>
      ${CHARS[c].svg}${ACCS[a].svg}</svg>`;
  }
  const random = () => CHAR_IDS[Math.floor(Math.random() * CHAR_IDS.length)] + ':none';
  return { CHARS, ACCS, CHAR_IDS, ACC_IDS, parse, head, full, random, valid: v => /^[a-z]+:[a-z]+$/.test(v) };
})();
