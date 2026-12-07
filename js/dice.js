/* D'booming v6 — 3D dice (CSS transforms) + dice sounds */
'use strict';

const PIPS = { 1: [5], 2: [1, 9], 3: [1, 5, 9], 4: [1, 3, 7, 9], 5: [1, 3, 5, 7, 9], 6: [1, 3, 4, 6, 7, 9] };
// face placement: value -> [cssTransformOfFace]; cube rotation that brings value to the front
const FACE_POS = { 1: 'rotateY(0deg)', 6: 'rotateY(180deg)', 3: 'rotateY(90deg)', 4: 'rotateY(-90deg)', 5: 'rotateX(90deg)', 2: 'rotateX(-90deg)' };
const SHOW = { 1: [0, 0], 6: [0, 180], 3: [0, -90], 4: [0, 90], 5: [-90, 0], 2: [90, 0] };

function diceHtml(size = 90) {
  const face = v => `<div class="face" style="transform:${FACE_POS[v]} translateZ(${size / 2}px)">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(i => `<span class="${PIPS[v].includes(i) ? 'pip' : ''}"></span>`).join('')}</div>`;
  const cube = i => `<div class="die3d" data-i="${i}" style="--s:${size}px"><div class="cube">${[1, 2, 3, 4, 5, 6].map(face).join('')}</div><div class="shadow"></div></div>`;
  return `<div class="dice3d">${cube(0)}${cube(1)}</div>`;
}

function diceCube(root, i) { return root && root.querySelector(`.die3d[data-i="${i}"] .cube`); }

function diceRoll(root, which = [0, 1]) {
  which.forEach(i => {
    const c = diceCube(root, i);
    if (!c) return;
    c.style.transition = 'none';
    c.style.transform = '';
    c.parentElement.classList.remove('landed');
    c.parentElement.classList.add('rolling');
  });
}

function diceLand(root, i, value, instant = false) {
  const c = diceCube(root, i);
  if (!c || !value) return;
  const [x, y] = SHOW[value];
  const wrap = c.parentElement;
  const wasRolling = wrap.classList.contains('rolling');
  wrap.classList.remove('rolling');
  if (instant || !wasRolling) {
    c.style.transition = 'none';
    c.style.transform = `rotateX(${x - 12}deg) rotateY(${y + 18}deg)`;
  } else {
    c.style.transition = 'none';
    c.style.transform = `rotateX(${(Math.random() * 360) | 0}deg) rotateY(${(Math.random() * 360) | 0}deg)`;
    void c.offsetWidth;
    c.style.transition = 'transform 0.75s cubic-bezier(.15,1.35,.35,1)';
    c.style.transform = `rotateX(${720 + x - 12}deg) rotateY(${720 + y + 18}deg)`;
  }
  wrap.classList.add('landed');
}

// Keep a dice container in sync with a game state: phase + die1/die2
function diceSync(root, phase, d1, d2, prev) {
  if (!root) return;
  const rollingPhases = ['ROLLING', 'REVEAL_D1'];
  if (phase === 'ROLLING') { if (prev !== 'ROLLING') { diceRoll(root); sfx.rattle(); } return; }
  if (phase === 'REVEAL_D1') {
    if (prev !== 'REVEAL_D1') {
      if (prev !== 'ROLLING') diceRoll(root, [0, 1]);
      diceLand(root, 0, d1); sfx.clack();
      const r1 = root.querySelector('.die3d[data-i="1"]');
      if (r1 && !r1.classList.contains('rolling')) diceRoll(root, [1]);
    }
    return;
  }
  if (phase === 'MOVING' || phase === 'RESULT') {
    const fresh = rollingPhases.includes(prev);
    if (d1) diceLand(root, 0, d1, !fresh);
    if (d2) { diceLand(root, 1, d2, !fresh); if (fresh) { sfx.clack(); setTimeout(() => sfx.diceSting(), 260); } }
  }
}
