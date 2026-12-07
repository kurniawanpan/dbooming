/* CASHINO ROYALE — PLAYER (phone) */
'use strict';

const P = {
  meta: undefined, config: null, game: null, score: null, standings: [], ledger: {}, profile: undefined,
  bet: null, selected: null, showBoard: (() => { try { return localStorage.getItem('dbooming_showboard') === '1'; } catch (e) { return false; } })(),
  animating: false, animPos: null, unsubs: [], timerInt: null, lastRoundKey: null, lastPhase: null, pushTimer: null, dicePrev: null
};
const emptyBet = () => ({ bets: {}, insurance: { BELUT_KECIL: false, BELUT_BESAR: false }, locked: false });
P.bet = emptyBet();

function playerBoot() {
  const params = new URLSearchParams(location.search);
  NET.room = (params.get('room') || params.get('play') || '').trim().toUpperCase() || null;
  Music.setRole('player');
  const layer = document.createElement('div');
  layer.id = 'p-dice'; layer.className = 'p-dice hidden';
  layer.innerHTML = diceHtml(86);
  document.body.appendChild(layer);
  renderPlayer();
  if (!NET.room) return;
  const sub = (p, cb) => P.unsubs.push(NET.api.on(R(p), cb));
  sub('meta', v => { P.meta = v; renderPlayer(); playerMood(); });
  sub('config', v => { P.config = v; renderPlayer(); });
  sub('roster/' + NET.uid, v => {
    const had = P.profile;
    P.profile = v;
    if (v) { NET.api.set(R('presence/' + NET.uid), true); NET.api.onDisconnectRemove(R('presence/' + NET.uid)); }
    else if (had) toast(t('kicked'), 'bad');
    renderPlayer();
  });
  sub('game', onGame);
  sub('scores/' + NET.uid, v => { P.score = v; renderPlayer(); });
  sub('standings', v => { P.standings = Array.isArray(v) ? v.filter(Boolean) : (v ? Object.values(v) : []); renderPlayer(); });
  sub('ledger/' + NET.uid, v => { P.ledger = v || {}; renderPlayer(); });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && P.profile) NET.api.set(R('presence/' + NET.uid), true);
  });
  P.timerInt = setInterval(tickPlayerTimer, 500);
  window.addEventListener('resize', drawPlayerBoard);
  boardRedrawers.add(drawPlayerBoard);
}

function onGame(g) {
  const prev = P.game;
  P.game = g;
  syncPlayerDice();
  playerMood();
  if (!g) { renderPlayer(); return; }
  if (g.phase === 'BETTING' && g.rulesChanged && (!prev || prev.roundKey !== g.roundKey)) sfx.rulesChange();
  if (g.roundKey !== P.lastRoundKey) {
    P.lastRoundKey = g.roundKey;
    P.bet = emptyBet();
    P.selected = null;
    NET.api.get(R(`bets/${g.roundKey}/${NET.uid}`)).then(b => {
      if (b && P.game && P.game.roundKey === g.roundKey) {
        P.bet = { bets: b.bets || {}, insurance: { ...emptyBet().insurance, ...(b.insurance || {}) }, locked: Boolean(b.locked) };
        renderPlayer();
      }
    }).catch(() => {});
  }
  if (g.phase === 'MOVING' && (!prev || prev.phase !== 'MOVING') && !P.animating) {
    P.animating = true;
    P.animPos = g.pawnPos;
    renderPlayer();
    animatePawn(g.pawnPos, (g.die1 || 0) + (g.die2 || 0), pos => { P.animPos = pos; drawPlayerBoard(); }, () => {
      P.animating = false; P.animPos = null; renderPlayer(); landedSfx();
    });
    return;
  }
  if (g.phase === 'RESULT' && prev && prev.phase !== 'RESULT' && !P.animating) landedSfx();
  if (g.phase === 'REVEAL_D1' && (!prev || prev.phase !== 'REVEAL_D1')) sfx.suspense();
  renderPlayer();
}
function syncPlayerDice() {
  const layer = document.getElementById('p-dice'), g = P.game;
  if (!layer) return;
  const ph = g ? g.phase : null;
  const show = ['ROLLING', 'REVEAL_D1', 'MOVING'].includes(ph);
  if (!show) { layer.classList.add('hidden'); layer.classList.remove('fade'); P.dicePrev = ph; return; }
  layer.classList.remove('hidden');
  diceSync(layer, ph, g.die1, g.die2, P.dicePrev);
  if (ph === 'MOVING' && P.dicePrev !== 'MOVING') setTimeout(() => { if (P.game && P.game.phase === 'MOVING') layer.classList.add('fade'); }, 1100);
  if (ph !== 'MOVING') layer.classList.remove('fade');
  P.dicePrev = ph;
}

function playerMood() {
  const g = P.game, st = P.meta && P.meta.status;
  if (!P.meta) { Music.play(null); return; }
  if (st === 'lobby' || !g) { Music.play('lobby'); return; }
  if (st === 'ended' || g.phase === 'ENDED') { Music.play('victory'); return; }
  Music.play({ BETTING: 'tension', CLOSED: 'reveal', ROLLING: 'reveal', REVEAL_D1: 'reveal', MOVING: 'reveal', RESULT: 'victory' }[g.phase] || null);
}

function landedSfx() {
  const g = P.game;
  if (!g || g.phase !== 'RESULT') return;
  const c = tileChar(g.pawnPos);
  const mine = P.score && P.score.round === g.round ? P.score.net : 0;
  if (CHARACTERS[c].type === 'safe') sfx.safe(); else if (CHARACTERS[c].type === 'risk' || mine < 0) sfx.eel(); else sfx.win();
}

// ---------------- actions ----------------
const myCapital = () => (P.score && typeof P.score.capital === 'number') ? P.score.capital : START_CAPITAL;
const rules = () => (P.game && P.game.rules) || { minBet: 10, maxBet: 150, chipStep: 10, maxBetsPerRound: 1, insMode: (P.config && P.config.insMode) || 'percent' };
const insPrice = id => premium(id, myCapital(), rules().insMode);
const myStake = () => betTotal(P.bet.bets) + insCost(P.bet.insurance, myCapital(), rules().insMode);
const canEdit = () => P.game && P.game.phase === 'BETTING' && !P.bet.locked && P.meta && P.meta.status === 'playing' && myCapital() >= rules().minBet;

function pushBet() {
  if (!P.game) return;
  clearTimeout(P.pushTimer);
  P.pushTimer = setTimeout(() => {
    NET.api.set(R(`bets/${P.game.roundKey}/${NET.uid}`), { ...P.bet, updatedAt: NET.api.serverNow() })
      .catch(e => toast((e.code || e.message), 'bad'));
  }, 120);
}

function pSelect(c) {
  if (!canEdit()) return;
  P.selected = P.selected === c ? null : c;
  sfx.tap();
  renderPlayer();
}

function pChip(delta) {
  if (!canEdit()) return;
  if (!P.selected) { toast(t('pickFirst')); return; }
  const r = rules(), c = P.selected, cur = P.bet.bets[c] || 0;
  if (delta === 0) { delete P.bet.bets[c]; pushBet(); renderPlayer(); return; }
  const active = Object.keys(P.bet.bets).filter(k => P.bet.bets[k] > 0);
  if (cur === 0 && delta > 0 && active.length >= r.maxBetsPerRound) {
    if (r.maxBetsPerRound === 1 && active.length === 1) { delete P.bet.bets[active[0]]; }
    else { toast(t('maxSlots', { m: r.maxBetsPerRound }), 'bad'); return; }
  }
  let next = cur + delta;
  if (cur === 0 && delta > 0) next = Math.max(next, r.minBet);
  next = Math.min(next, r.maxBet);
  if (next > 0 && next < r.minBet) next = 0;
  const others = myStake() - (P.bet.bets[c] || 0);
  if (others + next > myCapital()) { toast(t('notEnough'), 'bad'); return; }
  if (next <= 0) delete P.bet.bets[c]; else P.bet.bets[c] = next;
  sfx.chip(); pushBet(); renderPlayer();
}

function pIns(id) {
  if (!canEdit()) return;
  const on = !P.bet.insurance[id];
  if (on && myStake() + insPrice(id) > myCapital()) { toast(t('notEnough'), 'bad'); return; }
  P.bet.insurance[id] = on;
  sfx.chip(); pushBet(); renderPlayer();
}

function pLock() {
  if (!P.game || P.game.phase !== 'BETTING') return;
  P.bet.locked = !P.bet.locked;
  if (P.bet.locked) P.selected = null;
  sfx.lock(); pushBet(); renderPlayer();
}

function pToggleBoard() {
  P.showBoard = !P.showBoard;
  try { localStorage.setItem('dbooming_showboard', P.showBoard ? '1' : '0'); } catch (e) {}
  renderPlayer();
}

async function pJoin() {
  enterFullscreen();
  const name = document.getElementById('j-name').value.trim().slice(0, 40);
  if (!name) { toast(t('yourName') + '?', 'bad'); return; }
  const workshop = P.config && P.config.mode === 'workshop';
  const data = { name, joinedAt: NET.api.serverNow() };
  const email = (document.getElementById('j-email') || {}).value;
  if (email && email.trim()) data.email = email.trim().slice(0, 80);
  if (workshop) {
    const bd = document.getElementById('j-bd').value, bc = document.getElementById('j-bc').value.trim().slice(0, 60);
    if (!bd || !bc) { toast(t('birthDate') + ' / ' + t('birthCity') + '?', 'bad'); return; }
    const bt = ((document.getElementById('j-bt') || {}).value || '').trim();
    data.birthDate = bd; data.birthCity = (bt ? bc.replace(/\|/g, ' ').slice(0, 54) + '|' + bt : bc.replace(/\|/g, ' '));
  }
  try { await NET.api.set(R('roster/' + NET.uid), data); sfx.join(); }
  catch (e) { toast(e.code || e.message, 'bad'); }
}

function pFindRoom() {
  const code = document.getElementById('j-room').value.trim().toUpperCase();
  if (!code) return;
  const u = new URL(location.href);
  u.searchParams.set('room', code); u.searchParams.set('join', '1');
  location.href = u.toString();
}

function pLang(l) { setLang(l); renderPlayer(); }

// ---------------- rendering ----------------
function renderPlayer() {
  const root = document.getElementById('player-app');
  const focusId = document.activeElement && document.activeElement.id;
  if (!P.profile) {
    // keep typed values when re-rendering the join form
    const keep = {};
    ['j-name', 'j-email', 'j-bd', 'j-bt', 'j-bc', 'j-room'].forEach(id => { const el = document.getElementById(id); if (el) keep[id] = el.value; });
    root.innerHTML = joinHtml();
    Object.entries(keep).forEach(([id, v]) => { const el = document.getElementById(id); if (el && v) el.value = v; });
    if (focusId && document.getElementById(focusId)) document.getElementById(focusId).focus();
    return;
  }
  root.innerHTML = headerHtml() + `<div class="p-body">${bodyHtml()}</div>` + bottomHtml();
  const bar = root.querySelector('.p-bottom');
  root.style.paddingBottom = (bar ? bar.offsetHeight + 16 : 24) + 'px';
  drawPlayerBoard();
  tickPlayerTimer();
}

function langSeg(fn) {
  return `<div class="seg"><button class="${LANG === 'id' ? 'on' : ''}" onclick="${fn}('id')">ID</button><button class="${LANG === 'en' ? 'on' : ''}" onclick="${fn}('en')">EN</button></div>`;
}

function joinHtml() {
  const workshop = P.config && P.config.mode === 'workshop';
  let status = '';
  if (NET.error) status = `<div class="pill coral">${esc(t('connFail'))}</div>`;
  else if (!NET.room) status = '';
  else if (P.meta === undefined) status = `<div class="pill sky"><span class="dot pulse"></span>${esc(t('searching'))}</div>`;
  else if (!P.meta) status = `<div class="pill coral">${esc(t('roomNotFound'))}</div>`;
  else status = `<div class="pill teal"><span class="dot"></span>${esc(NET.room)}</div>`;
  const roomOk = P.meta && P.meta.hostUid;
  const lateLocked = roomOk && P.meta.status && P.meta.status !== 'lobby';
  return `
    <div style="display:flex;justify-content:flex-end;gap:8px;padding:12px 14px 0">${fsButton()}${langSeg('pLang')}</div>
    <div class="join-hero">
      <img class="join-logo" src="assets/logo.webp" alt="CASHINO ROYALE — Financial, Decision & Risk Simulation">
      <div class="join-tag">TAKE RISK TO WIN</div>
      ${status}
    </div>
    <div class="p-body">
      <div class="card card-pad" style="display:flex;flex-direction:column;gap:12px">
        ${lateLocked ? `<div style="text-align:center"><div style="font-size:40px">🔒</div><p style="font-weight:800">${esc(t('lateClosed'))}</p></div>` : roomOk ? `
          <div class="card-title">${esc(t('joinTitle'))}</div>
          <div class="field"><label>${esc(t('yourName'))}</label><input id="j-name" maxlength="40" autocomplete="nickname" placeholder="${esc(t('namePh'))}" onkeydown="if(event.key==='Enter')pJoin()"></div>
          ${workshop ? `<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
            <div class="field"><label>${esc(t('birthDate'))} *</label><input id="j-bd" type="date"></div>
            <div class="field"><label>${esc(t('birthTime'))}</label><input id="j-bt" type="time"></div></div>
            <div class="field"><label>${esc(t('birthCity'))} *</label><input id="j-bc" maxlength="54" placeholder="Denpasar"></div>
            <div class="field"><label>${esc(t('email'))}</label><input id="j-email" type="email" maxlength="80"></div>` : ''}
          <button class="btn btn-teal btn-block btn-xl" onclick="pJoin()">${esc(t('joinBtn'))}</button>`
        : `
          <div class="field"><label>${esc(t('roomCode'))}</label>
            <div style="display:flex;gap:8px"><input id="j-room" value="${esc(NET.room || 'DBM-')}" style="text-transform:uppercase;font-weight:900;letter-spacing:2px;text-align:center"><button class="btn btn-ghost" onclick="pFindRoom()">${esc(t('findRoom'))}</button></div></div>`}
      </div>
      ${isIOS() && !isStandalone() ? `<div class="muted" style="font-size:12px;font-weight:700;text-align:center">📲 ${esc(t('iosTip'))}</div>` : ''}
    </div>`;
}

function headerHtml() {
  const g = P.game, cap = myCapital();
  const myRank = (P.standings.find(s => s.uid === NET.uid) || {}).rank;
  const sub = g && P.meta && P.meta.status !== 'lobby' ? `${t('round')} ${g.round}/${g.maxRounds}${myRank ? ` • ${t('rank')} #${myRank}` : ''}` : NET.room;
  return `<div class="p-top"><div class="p-top-row">
    <div style="display:flex;align-items:center;gap:10px;min-width:0">
      <div class="avatar" style="background:${avatarColor(P.profile.name)}">${esc(initials(P.profile.name))}</div>
      <div style="min-width:0"><div class="p-name">${esc(P.profile.name)}</div><div class="p-meta">${esc(sub)}</div></div>
    </div>
    <div style="display:flex;align-items:center;gap:8px">
      <button class="icon-btn" title="${esc(t('music'))}" onclick="Music.toggle(); this.style.opacity = Music.enabled ? 1 : .4" style="opacity:${Music.enabled ? 1 : 0.4}">🎵</button>
      ${fsButton()}
      <div class="p-cap"><div class="p-meta">${esc(t('capital'))}</div><div class="num">${fmt(cap)}</div></div>
    </div></div></div>`;
}

function boardBlock() {
  return `<button class="board-toggle" onclick="pToggleBoard()">${esc(P.showBoard ? t('hideBoard') : t('showBoard'))}</button>
    ${P.showBoard ? `<div class="p-board"><canvas id="p-canvas"></canvas></div>` : ''}`;
}

function bodyHtml() {
  const g = P.game, status = P.meta ? P.meta.status : 'lobby';
  if (!P.meta) return `<div class="pill coral">${esc(t('roomNotFound'))}</div>`;
  if (status === 'lobby' || !g) {
    return `<div class="outcome">
      <div class="art-row" style="display:flex;justify-content:center">${['CUMI', 'PENYU', 'LOBSTER'].map(c => `<img class="art" style="width:84px;height:84px" src="${artSrc(c)}">`).join('')}</div>
      <div class="card-title" style="font-size:24px">${esc(t('youreIn'))}</div>
      <p class="muted" style="font-weight:700">${esc(t('waitHost'))}</p>
      <span class="pill gold">${esc(t('startCapital', { c: fmt(START_CAPITAL) }))}</span>
    </div><div style="display:flex;justify-content:center">${langSeg('pLang')}</div>`;
  }
  if (status === 'ended' || g.phase === 'ENDED') return endedHtml();

  let main = '';
  if (g.phase === 'BETTING' && myCapital() < rules().minBet) main += `<div class="outcome lose"><p style="font-weight:800">${esc(t('brokeMsg'))}</p></div>`;
  else if (g.phase === 'BETTING') main += bettingHtml();
  else if (['CLOSED', 'ROLLING', 'REVEAL_D1', 'MOVING'].includes(g.phase) || P.animating) main += choiceSummary();
  else if (g.phase === 'RESULT') main += resultHtml();
  main += standingsHtml() + historyHtml();
  // phone: one column • tablet/landscape: board left, decisions right
  return phaseBanner() + `<div class="p-cols ${P.showBoard ? 'with-board' : ''}">
    <div class="p-col-board">${boardBlock()}</div>
    <div class="p-col-main">${main}</div></div>`;
}

function phaseBanner() {
  const g = P.game;
  if (g.phase === 'BETTING') {
    const r = rules();
    return (g.rulesChanged ? `<div class="rules-banner small">${esc(t('rulesChanged'))}<small>${esc(t('rulesNow', { min: r.minBet, max: r.maxBet, s: r.maxBetsPerRound }))}</small></div>` : '') +
      `<div class="phase-banner betting"><span>● ${esc(P.bet.locked ? t('locked') : t('phBetting'))}</span><span class="t" id="p-timer"></span></div>`;
  }
  if (g.phase === 'ROLLING') return `<div class="phase-banner closed"><span>🎲 ${esc(t('phRolling'))}…</span><span>🔒</span></div>`;
  if (g.phase === 'CLOSED') return `<div class="phase-banner closed"><span>🔒 ${esc(t('betsClosed'))}</span><span>🎲 …</span></div>`;
  if (g.phase === 'REVEAL_D1') return `<div class="phase-banner closed"><span>🎲 ${esc(t('die1Is', { d: g.die1 }))}</span><span>🎲 ?</span></div>`;
  if (g.phase === 'MOVING' || P.animating) return `<div class="phase-banner closed"><span>🎲 ${g.die1} + ${g.die2} = <b>${g.die1 + g.die2}</b></span><span>${esc(t('phMoving'))}…</span></div>`;
  return `<div class="phase-banner result"><span>${esc(t('phResult'))} • ${esc(t('round'))} ${g.round}</span><span>🎲 ${g.die1}+${g.die2}=${(g.die1 || 0) + (g.die2 || 0)}</span></div>`;
}

function bettingHtml() {
  const g = P.game, r = rules(), showProb = !P.config || P.config.showProb !== false;
  const { byChar } = reachable(g.pawnPos);
  const animals = Object.values(byChar).filter(x => x.char.type === 'animal').sort((a, b) => a.char.leverage - b.char.leverage);
  const eels = Object.values(byChar).filter(x => x.char.type === 'risk');
  const editable = canEdit();
  const q = byChar.SAFE ? byChar.SAFE.prob : 0;
  const nBets = Object.keys(P.bet.bets).length;
  let html = `<div class="sec-title"><span>${esc(t('pickAnimal'))}</span><small>${esc(t('slotInfo', { n: nBets, m: r.maxBetsPerRound }))}</small></div>
    <div class="muted" style="font-size:12px;font-weight:700;margin:-6px 2px 0">${esc(t('pickHint'))}</div>
    <div class="animal-grid">${animals.map(a => {
      const bet = P.bet.bets[a.c] || 0;
      const ev = evPerPoint(a.prob, a.char.leverage, q) * 100;
      return `<button class="acard ${P.selected === a.c ? 'sel' : ''} ${bet ? 'has-bet' : ''} ${!editable && !bet ? 'dim' : ''}" onclick="pSelect('${a.c}')">
        ${bet ? `<span class="bet-badge">${fmt(bet)}</span>` : ''}<span class="lev">×${a.char.leverage}</span>
        <img class="art" src="${artSrc(a.c)}" alt="">
        <div class="nm">${esc(charName(a.c))}</div>
        <div class="steps">${a.steps.map(s => `<span class="step">${s}</span>`).join('')}</div>
        ${showProb ? `<div class="prob">${(a.prob * 100).toFixed(1)}% • <span class="${ev >= 0 ? 'pos' : 'neg'}">EV ${ev >= 0 ? '+' : ''}${ev.toFixed(0)}</span></div>` : ''}
      </button>`;
    }).join('')}</div>`;
  if (byChar.SAFE) html += `<div class="safe-note">${esc(t('safeReach', { s: byChar.SAFE.steps.join(', ') }))}</div>`;

  if (eels.length) {
    html += `<div class="sec-title"><span>${esc(t('insurance'))}</span></div><div class="muted" style="font-size:12px;font-weight:700;margin:-6px 2px 0">${esc(t('insHint'))}</div>`;
    html += eels.map(e => {
      const on = Boolean(P.bet.insurance[e.c]);
      return `<button class="ins-card ${on ? 'on' : ''}" onclick="pIns('${e.c}')" ${editable ? '' : 'disabled'}>
        <img class="art" src="${artSrc(e.c)}" alt="">
        <div style="min-width:0"><div class="nm">${esc(charName(e.c))}</div>
          <div class="steps">${e.steps.map(s => `<span class="step">${s}</span>`).join('')}${showProb ? `<span class="muted" style="font-size:12px;font-weight:800;margin-left:4px">${(e.prob * 100).toFixed(1)}%</span>` : ''}</div>
          <div class="info">${esc(t('insInfo', { u: Math.round(e.char.uninsuredLoss * 100), i: Math.round(e.char.insuredLoss * 100) }))}</div></div>
        <span class="ins-toggle">${esc(on ? t('insured') : t('buyIns', { c: insPrice(e.c) }))}</span>
      </button>`;
    }).join('');
  }
  return html;
}

function choiceSummary() {
  const g = P.game;
  const entries = Object.entries(P.bet.bets);
  const insList = Object.entries(P.bet.insurance).filter(([, v]) => v).map(([k]) => k);
  const possible = s => g.phase !== 'REVEAL_D1' || (s > g.die1 && s <= g.die1 + 6);
  const { byChar } = reachable(g.phase === 'MOVING' || P.animating ? g.pawnPos : g.pawnPos);
  if (!entries.length && !insList.length) return `<div class="card card-pad muted" style="font-weight:800;text-align:center">${esc(t('noBet'))}</div>`;
  return `<div class="card card-pad"><div class="card-title" style="font-size:16px">${esc(t('yourChoice'))}</div>
    ${entries.map(([c, amt]) => {
      const steps = (byChar[c] && byChar[c].steps) || [];
      const alive = steps.some(possible);
      return `<div class="lrow"><span style="display:flex;align-items:center;gap:8px"><img class="art" src="${artSrc(c)}" style="width:44px;height:44px">${esc(charName(c))} ×${CHARACTERS[c].leverage}</span>
        <span style="text-align:right"><b class="gold">${fmt(amt)}</b>${g.phase === 'REVEAL_D1' ? `<div style="font-size:12px;font-weight:900" class="${alive ? 'pos' : 'neg'}">${esc(alive ? t('stillPossible') : t('impossible'))}</div>` : ''}</span></div>`;
    }).join('')}
    ${insList.map(c => `<div class="lrow"><span>🛡 ${esc(charName(c))}</span><b>${fmt(insPrice(c))}</b></div>`).join('')}
  </div>`;
}

function resultHtml() {
  const g = P.game;
  const c = tileChar(g.pawnPos), ch = CHARACTERS[c];
  const mine = P.score && P.score.round === g.round;
  const net = mine ? P.score.net : null;
  const cls = net === null ? '' : net > 0 ? 'win' : net < 0 ? 'lose' : '';
  return `<div class="outcome ${cls}">
    <div class="muted" style="font-weight:800">${esc(t('landedOn'))} #${g.pawnPos}</div>
    <img class="art" src="${artSrc(c)}" alt="">
    <div style="font:800 24px var(--font-head)">${esc(charName(c))} ${ch.type === 'animal' ? `<span class="lev">×${ch.leverage}</span>` : ''}</div>
    ${net !== null ? `<div class="delta ${net > 0 ? 'pos' : net < 0 ? 'neg' : 'muted'}">${signed(net)}</div><div class="muted" style="font-weight:800">${esc(noteText(P.score.note))}</div>` : `<div class="muted">…</div>`}
    <div class="muted" style="font-size:12px;margin-top:8px">${esc(t('waitingNext'))}</div>
  </div>`;
}

function endedHtml() {
  const myRank = (P.standings.find(s => s.uid === NET.uid) || {}).rank;
  const fin = (P.score && P.score.final) || null;
  return `<div class="outcome win">
      <div style="font-size:40px">🏁</div>
      <div class="muted" style="font-weight:900;text-transform:uppercase">${esc(t('gameOver'))}</div>
      <div class="delta gold">${fmt(myCapital())}</div>
      <div style="font-weight:800">${esc(t('finalRank'))}: <span class="gold">#${myRank || '—'}</span></div>
      ${fin && ARCH[fin.arch] ? `<div style="margin-top:10px"><span class="arch" style="background:${ARCH[fin.arch].color}22;color:${ARCH[fin.arch].color};border:1px solid ${ARCH[fin.arch].color}66;font-size:14px">${esc(archName(fin.arch))}</span>
        <p class="muted" style="font-weight:700">${esc(archDesc(fin.arch))}</p></div>` : ''}
    </div>` + endAnalysisHtml() + standingsHtml() + historyHtml(true);
}

function endAnalysisHtml() {
  const rows = Object.values(P.ledger || {}).filter(r => r && typeof r === 'object').sort((a, b) => a.round - b.round);
  if (!rows.length) return '';
  const a = analyzeDeep(rows);
  let html = `<details class="card list-card fold" open><summary>${esc(t('myAnalysis'))}</summary><div style="padding-top:8px">${analysisHtml(a)}</div></details>`;
  if (P.config && P.config.mode === 'workshop' && P.profile && P.profile.birthDate) {
    const astro = astroProfile(P.profile);
    if (astro) html += `<details class="card list-card fold"><summary>${esc(t('myAstro'))}</summary><div style="padding-top:8px">${astroHtml(astro, a.lean || 0)}</div></details>`;
  }
  return html;
}

function standingsHtml() {
  if (!P.standings.length) return '';
  const me = P.standings.find(s => s.uid === NET.uid);
  const top = P.standings.slice(0, 5);
  const showMe = me && !top.includes(me);
  return `<div class="card list-card"><div class="card-title" style="font-size:16px">🏆 ${esc(t('standings'))}</div>
    ${top.map(s => `<div class="lrow ${s.uid === NET.uid ? 'me' : ''}"><span>#${s.rank} ${esc(s.name)}</span><span>${fmt(s.capital)}</span></div>`).join('')}
    ${showMe ? `<div class="lrow me"><span>#${me.rank} ${esc(me.name)}</span><span>${fmt(me.capital)}</span></div>` : ''}</div>`;
}

function historyHtml(open = false) {
  const rows = Object.values(P.ledger || {}).sort((a, b) => b.round - a.round);
  if (!rows.length) return '';
  return `<details class="card list-card fold" ${open ? 'open' : ''}><summary>📋 ${esc(t('history'))} <span class="muted">${rows.length}</span></summary>
    ${rows.map(r => `<div class="lrow"><span class="muted" style="width:32px">R${r.round}</span>
      <img class="art" src="${artSrc(r.c)}" style="width:30px;height:30px"><span style="flex:1;font-size:13px">${esc(noteText(r.note))}</span>
      <b class="${r.net > 0 ? 'pos' : r.net < 0 ? 'neg' : 'muted'}">${signed(r.net)}</b></div>`).join('')}
  </details>`;
}

function betSheetHtml() {
  const r = rules();
  if (!P.selected || !canEdit()) return '';
  const c = P.selected, ch = CHARACTERS[c], cur = P.bet.bets[c] || 0, st = r.chipStep;
  return `<div class="bet-panel" style="margin-bottom:10px">
      <div class="bet-panel-head"><img class="art" src="${artSrc(c)}" alt="">
        <div style="flex:1;min-width:0"><div class="muted" style="font-size:12px;font-weight:800">${esc(t('betOn'))}</div><div style="font:800 19px/1.1 var(--font-head)">${esc(charName(c))} ×${ch.leverage}</div>
          <div class="muted" style="font-size:12px;font-weight:800">${esc(t('ifWin'))}: <span class="pos">+${fmt(cur * ch.leverage)}</span> • Min ${r.minBet} / Max ${r.maxBet}</div></div>
        <div class="big-num gold">${fmt(cur)}</div>
        <button class="icon-btn" onclick="pSelect('${c}')" aria-label="close">✕</button>
      </div>
      <div class="chips">${[st, st * 2, st * 5, st * 10].map((v, i) => `<button class="chip c${i + 1}" onclick="pChip(${v})">+${v}</button>`).join('')}</div>
      <div class="chip-tools"><button class="btn btn-ghost" onclick="pChip(-${st})">−${st}</button><button class="btn btn-danger" onclick="pChip(0)">${esc(t('clear'))}</button></div>
    </div>`;
}

function bottomHtml() {
  const g = P.game;
  if (!g || !P.meta || P.meta.status !== 'playing' || g.phase !== 'BETTING' || myCapital() < rules().minBet) return '';
  const stake = myStake(), cap = myCapital();
  return `<div class="p-bottom"><div style="max-width:520px;margin:0 auto">${betSheetHtml()}</div><div class="p-bottom-inner">
    <div class="tot"><div class="lbl">${esc(t('total'))}</div><div class="v">${fmt(stake)} <span class="muted" style="font-size:14px">(${(stake / Math.max(1, cap) * 100).toFixed(1)}%)</span></div></div>
    <button class="btn ${P.bet.locked ? 'btn-teal' : 'btn-primary'} btn-xl" onclick="pLock()">${esc(P.bet.locked ? t('unlockBtn') : t('lockBtn'))}</button>
  </div></div>`;
}

function tickPlayerTimer() {
  const el = document.getElementById('p-timer');
  const g = P.game;
  if (!el || !g || g.phase !== 'BETTING' || !g.timerEndsAt) return;
  const left = Math.max(0, Math.ceil((g.timerEndsAt - NET.api.serverNow()) / 1000));
  el.textContent = `${String(Math.floor(left / 60)).padStart(2, '0')}:${String(left % 60).padStart(2, '0')}`;
  el.style.color = left <= 5 ? 'var(--coral)' : '';
  const total = Math.max(1, (g.timerEndsAt - (g.roundStartAt || g.timerEndsAt - 45000)) / 1000);
  Music.setIntensity(1 - left / total);
}

function drawPlayerBoard() {
  const cv = document.getElementById('p-canvas');
  if (!cv || !P.game) return;
  drawBoard(cv, {
    pawnPos: P.animPos !== null ? P.animPos : P.game.pawnPos,
    phase: P.animating ? 'MOVING' : P.game.phase,
    die1: P.game.die1, moving: P.animating, focusChar: P.selected
  });
}
