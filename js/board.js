/* CASHINO ROYALE — board renderer (square vault table + spotlight on reachable tiles) */
'use strict';

const boardImg = new Image();
let boardReady = false;
const boardRedrawers = new Set();
boardImg.onload = () => { boardReady = true; boardRedrawers.forEach(fn => fn()); };
boardImg.src = 'assets/board.webp';

function tilePoint(pos, size) {
  if (!pos) return { x: START_POINT.x * size, y: START_POINT.y * size, w: 0.1 * size, h: 0.1 * size };
  const t = BOARD_TILES[wrapTile(pos) - 1];
  return { x: t.x * size, y: t.y * size, w: t.w * size, h: t.h * size };
}
function tileRect(ctx, p, grow = 0) {
  const w = p.w + grow * 2, h = p.h + grow * 2, r = Math.min(w, h) * 0.16;
  ctx.beginPath(); ctx.roundRect ? ctx.roundRect(p.x - w / 2, p.y - h / 2, w, h, r) : ctx.rect(p.x - w / 2, p.y - h / 2, w, h);
}

// view = { pawnPos, phase, die1, focusChar, moving }
function drawBoard(canvas, view) {
  if (!canvas || !canvas.isConnected) return;
  const rect = canvas.getBoundingClientRect();
  if (rect.width < 10) return;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const size = Math.round(rect.width);
  if (canvas.width !== size * dpr) { canvas.width = size * dpr; canvas.height = size * dpr; }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, size, size);
  if (boardReady) ctx.drawImage(boardImg, 0, 0, size, size);
  else { ctx.fillStyle = '#0b3b6b'; ctx.fillRect(0, 0, size, size); }

  const R = size * 0.043;
  const pos = view.pawnPos || 0;
  let hl = [];
  if (view.phase === 'BETTING' || view.phase === 'CLOSED' || view.phase === 'ROLLING') {
    for (let s = 2; s <= 12; s++) hl.push({ step: s, tile: wrapTile(pos + s) });
  } else if (view.phase === 'REVEAL_D1' && view.die1) {
    for (let d = 1; d <= 6; d++) hl.push({ step: view.die1 + d, tile: wrapTile(pos + view.die1 + d) });
  }

  if (hl.length) {
    // Spotlight: darken board except reachable tiles
    const off = document.createElement('canvas');
    off.width = size * dpr; off.height = size * dpr;
    const o = off.getContext('2d');
    o.setTransform(dpr, 0, 0, dpr, 0, 0);
    o.fillStyle = 'rgba(2, 8, 24, 0.62)';
    o.fillRect(0, 0, size, size);
    o.globalCompositeOperation = 'destination-out';
    const holes = hl.map(h => h.tile).concat(pos ? [pos] : []);
    holes.forEach(tile => {
      const p = tilePoint(tile, size);
      o.fillStyle = '#000'; tileRect(o, p, size * 0.002); o.fill();
    });
    if (!pos) { const p = tilePoint(0, size); o.fillStyle = '#000'; o.beginPath(); o.arc(p.x, p.y, R, 0, Math.PI * 2); o.fill(); }
    ctx.drawImage(off, 0, 0, size, size);

    hl.forEach(h => {
      const p = tilePoint(h.tile, size);
      const c = CHARACTERS[tileChar(h.tile)];
      const risk = c.type === 'risk', safe = c.type === 'safe';
      const focus = view.focusChar && view.focusChar === c.id;
      const faded = view.focusChar && !focus;
      ctx.save();
      ctx.globalAlpha = faded ? 0.45 : 1;
      ctx.lineWidth = Math.max(2.5, size * (focus ? 0.009 : 0.006));
      ctx.strokeStyle = risk ? '#ff5d73' : safe ? '#7cf5de' : (focus ? '#2ee6c5' : '#ffd54a');
      ctx.shadowColor = ctx.strokeStyle; ctx.shadowBlur = focus ? 18 : 10;
      tileRect(ctx, p, focus ? size * 0.004 : 0); ctx.stroke();
      ctx.shadowBlur = 0;
      const br = Math.max(8, size * 0.017);
      const bx = p.x + p.w / 2 - br * 0.55, by = p.y - p.h / 2 + br * 0.55;
      ctx.beginPath(); ctx.arc(bx, by, br, 0, Math.PI * 2);
      ctx.fillStyle = risk ? '#e11d48' : safe ? '#0f9488' : (focus ? '#0fb39a' : '#f59e0b'); ctx.fill();
      ctx.lineWidth = 2; ctx.strokeStyle = '#fff'; ctx.stroke();
      ctx.fillStyle = '#fff'; ctx.font = `800 ${Math.round(br * 1.1)}px 'Baloo 2', Nunito, sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(String(h.step), bx, by + 1);
      ctx.restore();
    });
  }

  if (view.phase === 'RESULT' && pos) {
    const p = tilePoint(pos, size);
    const c = CHARACTERS[tileChar(pos)];
    ctx.save();
    ctx.lineWidth = Math.max(4, size * 0.011);
    ctx.strokeStyle = c.type === 'risk' ? '#ff5d73' : c.type === 'safe' ? '#7cf5de' : '#3ddc84';
    ctx.shadowColor = ctx.strokeStyle; ctx.shadowBlur = 24;
    tileRect(ctx, p, size * 0.006); ctx.stroke();
    ctx.restore();
  }

  // Pawn
  const pp = tilePoint(pos, size);
  const pr = Math.max(8, size * 0.021);
  const lift = view.moving ? pr * 1.0 : pr * 0.45;
  ctx.save();
  ctx.beginPath(); ctx.ellipse(pp.x, pp.y + pr * 0.6, pr * 1.1, pr * 0.45, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(0,0,0,0.45)'; ctx.fill();
  const g = ctx.createRadialGradient(pp.x - pr * 0.3, pp.y - lift - pr * 0.35, pr * 0.2, pp.x, pp.y - lift, pr * 1.2);
  g.addColorStop(0, '#fff7cc'); g.addColorStop(0.45, '#facc15'); g.addColorStop(1, '#b45309');
  ctx.beginPath(); ctx.arc(pp.x, pp.y - lift, pr, 0, Math.PI * 2);
  ctx.fillStyle = g; ctx.shadowColor = 'rgba(250,204,21,0.9)'; ctx.shadowBlur = 16; ctx.fill();
  ctx.shadowBlur = 0; ctx.lineWidth = 2.5; ctx.strokeStyle = '#0f172a'; ctx.stroke();
  ctx.fillStyle = '#0f172a'; ctx.font = `900 ${Math.round(pr * 0.95)}px 'Baloo 2', Nunito, sans-serif`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('♛', pp.x, pp.y - lift + pr * 0.08);
  ctx.restore();
}

// Move the pawn tile by tile. Calls redraw(pos) each hop, done() at the end.
function animatePawn(fromPos, steps, redraw, done) {
  let pos = fromPos, i = 0;
  const hop = () => {
    if (i >= steps) { done(pos); return; }
    pos = wrapTile(pos + 1); i++;
    sfx.hop(i);
    redraw(pos);
    setTimeout(hop, steps - i <= 2 ? 320 : 170);
  };
  hop();
}
