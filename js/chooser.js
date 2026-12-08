/* CASHINO ROYALE — "HOST a GAME / JOIN a GAME" chooser with an animated casino backdrop */
'use strict';

function showChooser() {
  return new Promise(resolve => {
    const en = LANG === 'en';
    const el = document.createElement('div');
    el.id = 'chooser';
    el.className = 'chooser';
    el.innerHTML = `
      <canvas class="ch-canvas"></canvas>
      <div class="ch-lights"></div>
      <div class="ch-table"></div>
      <div class="ch-content">
        <img class="ch-logo" src="assets/logo.webp" alt="CASHINO ROYALE">
        <div class="ch-tag">TAKE RISK TO WIN</div>
        <div class="ch-cards">
          <button class="ch-card host" id="ch-host">
            <span class="ch-ico">👑</span>
            <span class="ch-t">HOST A GAME</span>
            <span class="ch-d">${en ? 'For teachers & facilitators — runs on the projector' : 'Untuk guru & fasilitator — tampil di proyektor'}</span>
          </button>
          <button class="ch-card join" id="ch-join">
            <span class="ch-ico">📱</span>
            <span class="ch-t">JOIN A GAME</span>
            <span class="ch-d">${en ? 'For players — enter the room code or scan the QR' : 'Untuk pemain — masukkan kode room atau scan QR'}</span>
          </button>
        </div>
        <div class="ch-foot">TECHWINGS • Financial, Decision &amp; Risk Simulation</div>
      </div>`;
    document.body.appendChild(el);
    const stop = casinoBackdrop(el.querySelector('.ch-canvas'));
    const done = role => {
      sfx.lock();
      el.classList.add('out');
      setTimeout(() => { stop(); el.remove(); resolve(role); }, 450);
    };
    el.querySelector('#ch-host').onclick = () => done('host');
    el.querySelector('#ch-join').onclick = () => done('join');
  });
}

// Falling chips, coins, gems, cards and dice under warm casino lights
function casinoBackdrop(cv) {
  const ctx = cv.getContext('2d');
  const icons = ['TERI', 'CUMI', 'KEPITING', 'LOBSTER', 'PENYU', 'PAUS_KECIL', 'PAUS_BESAR'].map(c => { const i = new Image(); i.src = artSrc(c); return i; });
  const CHIP = ['#e11d48', '#0ea5e9', '#16a34a', '#111827', '#7c3aed', '#f59e0b'];
  const SUITS = ['♠', '♥', '♦', '♣'];
  let W = 0, H = 0, dpr = 1, items = [], alive = true, last = performance.now();
  const resize = () => {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    W = cv.clientWidth; H = cv.clientHeight;
    cv.width = W * dpr; cv.height = H * dpr;
  };
  const spawn = (y) => {
    const r = Math.random();
    const kind = r < 0.42 ? 'chip' : r < 0.7 ? 'icon' : r < 0.88 ? 'card' : 'die';
    const s = (kind === 'card' ? 34 : 30) + Math.random() * 26;
    return { kind, x: Math.random() * W, y: y ?? -60, s, vy: 18 + Math.random() * 34, vx: (Math.random() - 0.5) * 12,
      rot: Math.random() * 6.28, vr: (Math.random() - 0.5) * 1.6, col: CHIP[Math.floor(Math.random() * CHIP.length)],
      icon: icons[Math.floor(Math.random() * icons.length)], suit: SUITS[Math.floor(Math.random() * 4)], pip: 1 + Math.floor(Math.random() * 6),
      a: 0.35 + Math.random() * 0.45 };
  };
  resize();
  window.addEventListener('resize', resize);
  const n = Math.round(Math.min(46, Math.max(18, W * H / 32000)));
  for (let i = 0; i < n; i++) items.push(spawn(Math.random() * H));

  const chip = (it) => {
    const r = it.s / 2;
    ctx.fillStyle = it.col; ctx.beginPath(); ctx.arc(0, 0, r, 0, 6.283); ctx.fill();
    ctx.strokeStyle = '#fff'; ctx.lineWidth = r * 0.22; ctx.setLineDash([r * 0.42, r * 0.42]);
    ctx.beginPath(); ctx.arc(0, 0, r * 0.82, 0, 6.283); ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(255,255,255,.9)'; ctx.beginPath(); ctx.arc(0, 0, r * 0.45, 0, 6.283); ctx.fill();
    ctx.fillStyle = it.col; ctx.beginPath(); ctx.arc(0, 0, r * 0.34, 0, 6.283); ctx.fill();
  };
  const card = (it) => {
    const w = it.s * 0.72, h = it.s;
    ctx.fillStyle = '#fbf7ee'; ctx.strokeStyle = 'rgba(0,0,0,.25)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.roundRect ? ctx.roundRect(-w / 2, -h / 2, w, h, 4) : ctx.rect(-w / 2, -h / 2, w, h); ctx.fill(); ctx.stroke();
    ctx.fillStyle = it.suit === '♥' || it.suit === '♦' ? '#d1123f' : '#111';
    ctx.font = `700 ${Math.round(h * 0.5)}px serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(it.suit, 0, 2);
  };
  const die = (it) => {
    const s = it.s * 0.8;
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.roundRect ? ctx.roundRect(-s / 2, -s / 2, s, s, s * 0.2) : ctx.rect(-s / 2, -s / 2, s, s); ctx.fill();
    ctx.fillStyle = '#b91c1c';
    const P = { 1: [[0, 0]], 2: [[-1, -1], [1, 1]], 3: [[-1, -1], [0, 0], [1, 1]], 4: [[-1, -1], [1, -1], [-1, 1], [1, 1]], 5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]], 6: [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]] }[it.pip];
    P.forEach(([x, y]) => { ctx.beginPath(); ctx.arc(x * s * 0.27, y * s * 0.27, s * 0.09, 0, 6.283); ctx.fill(); });
  };
  const frame = (now) => {
    if (!alive) return;
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    items.forEach((it, i) => {
      it.y += it.vy * dt; it.x += it.vx * dt; it.rot += it.vr * dt;
      if (it.y > H + 70) items[i] = spawn();
      ctx.save(); ctx.globalAlpha = it.a; ctx.translate(it.x, it.y); ctx.rotate(it.rot);
      ctx.shadowColor = 'rgba(0,0,0,.45)'; ctx.shadowBlur = 8; ctx.shadowOffsetY = 4;
      if (it.kind === 'chip') chip(it);
      else if (it.kind === 'card') card(it);
      else if (it.kind === 'die') die(it);
      else if (it.icon.complete && it.icon.naturalWidth) ctx.drawImage(it.icon, -it.s / 2, -it.s / 2, it.s, it.s);
      ctx.restore();
    });
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
  return () => { alive = false; window.removeEventListener('resize', resize); };
}
