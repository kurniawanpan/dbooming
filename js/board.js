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

function addRoundRect(ctx, p, grow = 0) {
  const w = p.w + grow * 2, h = p.h + grow * 2, r = Math.min(w, h) * 0.16;
  if (ctx.roundRect) ctx.roundRect(p.x - w / 2, p.y - h / 2, w, h, r); else ctx.rect(p.x - w / 2, p.y - h / 2, w, h);
}

// Camera: the whole table first, then a smooth zoom onto the reachable stretch while players decide.
const ZOOM_DELAY = 1100;
function cameraTarget(canvas, view, hl, pos) {
  if (!view.zoom) { canvas._zoomAt = null; return { cx: 0.5, cy: 0.5, s: 1 }; }
  const now = performance.now();
  if (!canvas._zoomAt) canvas._zoomAt = now + ZOOM_DELAY;
  if (now < canvas._zoomAt) return { cx: 0.5, cy: 0.5, s: 1, wait: true };
  const tiles = hl.map(h => h.tile).concat([pos]);
  if (hl.length < 2 && canvas._camTarget && canvas._camTarget.s < 1) return canvas._camTarget; // keep framing while the pawn moves
  let x0 = 1, y0 = 1, x1 = 0, y1 = 0;
  tiles.forEach(tl => {
    const t = tl ? BOARD_TILES[wrapTile(tl) - 1] : { x: START_POINT.x, y: START_POINT.y, w: 0.1, h: 0.1 };
    x0 = Math.min(x0, t.x - t.w / 2); x1 = Math.max(x1, t.x + t.w / 2);
    y0 = Math.min(y0, t.y - t.h / 2); y1 = Math.max(y1, t.y + t.h / 2);
  });
  const pad = 0.035;
  let s = Math.min(1, Math.max(0.42, x1 - x0 + pad * 2, y1 - y0 + pad * 2));
  let cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  cx = Math.min(1 - s / 2, Math.max(s / 2, cx)); cy = Math.min(1 - s / 2, Math.max(s / 2, cy));
  const tgt = { cx, cy, s };
  canvas._camTarget = tgt;
  return tgt;
}

// view = { pawnPos, phase, die1, focusChar, moving, zoom, showSteps }
function drawBoard(canvas, view) {
  if (!canvas || !canvas.isConnected) return;
  const rect = canvas.getBoundingClientRect();
  if (rect.width < 10) return;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const size = Math.round(rect.width);
  if (canvas.width !== size * dpr) { canvas.width = size * dpr; canvas.height = size * dpr; }
  const ctx = canvas.getContext('2d');
  canvas._view = view;

  const R = size * 0.043;
  const pos = view.pawnPos || 0;
  let hl = [];
  if (view.phase === 'BETTING' || view.phase === 'CLOSED' || view.phase === 'ROLLING') {
    for (let s = 2; s <= 12; s++) hl.push({ step: s, tile: wrapTile(pos + s) });
  } else if (view.phase === 'REVEAL_D1' && view.die1) {
    for (let d = 1; d <= 6; d++) hl.push({ step: view.die1 + d, tile: wrapTile(pos + view.die1 + d) });
  }

  // camera easing
  const tgt = cameraTarget(canvas, view, hl, pos);
  const cam = canvas._cam || (canvas._cam = { cx: 0.5, cy: 0.5, s: 1 });
  const k = 0.16;
  cam.cx += (tgt.cx - cam.cx) * k; cam.cy += (tgt.cy - cam.cy) * k; cam.s += (tgt.s - cam.s) * k;
  const settled = Math.abs(tgt.cx - cam.cx) + Math.abs(tgt.cy - cam.cy) + Math.abs(tgt.s - cam.s) < 0.0015;
  if (settled) Object.assign(cam, { cx: tgt.cx, cy: tgt.cy, s: tgt.s });
  if ((!settled || tgt.wait) && !canvas._raf) canvas._raf = setTimeout(() => { canvas._raf = null; drawBoard(canvas, canvas._view); }, 16);
  const zk = 1 / cam.s;
  if (canvas._onCam) canvas._onCam(cam);

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, size, size);
  ctx.setTransform(dpr * zk, 0, 0, dpr * zk, -dpr * zk * (cam.cx - cam.s / 2) * size, -dpr * zk * (cam.cy - cam.s / 2) * size);
  if (boardReady) ctx.drawImage(boardImg, 0, 0, size, size);
  else { ctx.fillStyle = '#0b3b6b'; ctx.fillRect(0, 0, size, size); }

  if (hl.length) {
    // Spotlight: darken the table except the reachable tiles (even-odd holes)
    ctx.save();
    ctx.beginPath(); ctx.rect(-size, -size, size * 3, size * 3);
    hl.map(h => h.tile).concat(pos ? [pos] : []).forEach(tile => addRoundRect(ctx, tilePoint(tile, size), size * 0.002));
    if (!pos) { const p = tilePoint(0, size); ctx.moveTo(p.x + R, p.y); ctx.arc(p.x, p.y, R, 0, Math.PI * 2); }
    ctx.fillStyle = 'rgba(2, 8, 24, 0.62)'; ctx.fill('evenodd');
    ctx.restore();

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
      if (view.showSteps === false) { ctx.restore(); return; }
      const br = Math.max(8 / zk, size * 0.017 / Math.sqrt(zk));
      const bx = p.x + p.w / 2 - br * 0.55, by = p.y - p.h / 2 + br * 0.55;
      ctx.beginPath(); ctx.arc(bx, by, br, 0, Math.PI * 2);
      ctx.fillStyle = risk ? '#e11d48' : safe ? '#0f9488' : (focus ? '#0fb39a' : '#f59e0b'); ctx.fill();
      ctx.lineWidth = 2 / zk; ctx.strokeStyle = '#fff'; ctx.stroke();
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
  const pr = Math.max(8 / zk, size * 0.021 / Math.sqrt(zk));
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
