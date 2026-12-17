/* CASHINO ROYALE — PLAYER (phone) */
'use strict';

const P = {
  meta: undefined, config: null, game: null, score: null, standings: [], ledger: {}, profile: undefined,
  bet: null, selected: null, showBoard: (() => { try { return localStorage.getItem('dbooming_showboard') === '1'; } catch (e) { return false; } })(),
  animating: false, animPos: null, unsubs: [], timerInt: null, lastRoundKey: null, lastPhase: null, pushTimer: null, dicePrev: null
};
const emptyBet = () => ({ bets: {}, insurance: { BELUT_KECIL: false, BELUT_BESAR: false }, locked: false, bank: { save: 0, loan: 0 }, conf: 50 });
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
  if (NET.room) pConnect();
}

// Subscribe to a room (from the QR link, or right after "Find room" — no page reload)
function pConnect() {
  P.unsubs.forEach(u => { try { u(); } catch (e) {} });
  P.unsubs = []; P.meta = undefined; P.config = null; P.game = null; P.profile = undefined; P.board = null;
  const sub = (p, cb) => P.unsubs.push(NET.api.on(R(p), cb));
  P.unsubs.push(NET.api.on(R('narrative/' + NET.uid), v => { const had = Boolean(P.narr); P.narr = v || null; if (P.narr && !had) renderPlayer(); }));
  sub('meta', v => { P.meta = v; renderPlayer(); playerMood(); });
  sub('config', v => {
    P.config = v;
    // phones follow the host's language unless the player picked one in this game
    let own = null; try { own = sessionStorage.getItem('dbooming_lang_own'); } catch (e) {}
    if (v && (v.lang === 'id' || v.lang === 'en') && !own && LANG !== v.lang) LANG = v.lang;
    renderPlayer();
  });
  sub('scores/_board', v => { P.board = v || null; const el = document.getElementById('p-boardlist'); if (el) el.innerHTML = pBoardHtml(); });
  sub('roster/' + NET.uid, v => {
    const had = P.profile;
    P.profile = v;
    if (v) { NET.api.set(R('presence/' + NET.uid), true); NET.api.onDisconnectRemove(R('presence/' + NET.uid)); }
    else if (had) toast(t(P.meta && P.meta.full && P.meta.status === 'lobby' ? 'roomFull' : 'kicked'), 'bad');
    renderPlayer();
  });
  sub('game', onGame);
  sub('scores/' + NET.uid, v => { P.score = v; renderPlayer(); syncQuoteOverlay(P.game); });
  sub('standings', v => { P.standings = Array.isArray(v) ? v.filter(Boolean) : (v ? Object.values(v) : []); renderPlayer(); });
  sub('ledger/' + NET.uid, v => { P.ledger = v || {}; renderPlayer(); });
  if (P.booted) return;
  P.booted = true;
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
  syncQuoteOverlay(g);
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
        P.bet = { ...emptyBet(), bets: b.bets || {}, insurance: { ...emptyBet().insurance, ...(b.insurance || {}) }, locked: Boolean(b.locked), bank: { save: 0, loan: 0, ...(b.bank || {}) }, conf: b.conf == null ? 50 : b.conf };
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
  document.body.classList.toggle('p-rolling', show);
  if (!show) { layer.classList.add('hidden'); layer.classList.remove('fade'); P.dicePrev = ph; return; }
  layer.classList.remove('hidden');
  diceSync(layer, ph, g.die1, g.die2, P.dicePrev);
  if (ph === 'MOVING' && P.dicePrev !== 'MOVING') setTimeout(() => { if (P.game && P.game.phase === 'MOVING') { layer.classList.add('fade'); document.body.classList.remove('p-rolling'); } }, 1100);
  if (ph !== 'MOVING') layer.classList.remove('fade');
  P.dicePrev = ph;
}

function playerMood() {
  const g = P.game, st = P.meta && P.meta.status;
  if (!P.meta) { Music.play(null); return; }
  if (st === 'lobby' || !g) { Music.play('lobby'); return; }
  if (st === 'ended' || g.phase === 'ENDED') { Music.play('victory'); return; }
  Music.play({ BRIEF: 'lobby', BETTING: 'tension', CLOSED: 'reveal', ROLLING: 'reveal', REVEAL_D1: 'reveal', MOVING: 'reveal', RESULT: 'result' }[g.phase] || null);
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
const mySavings = () => (P.score && P.score.savings) || 0;
const myLoan = () => (P.score && P.score.loan) || 0;
const bankOn = () => Boolean(rules().bank);
const cashNow = () => myCapital() - (bankOn() ? P.bet.bank.save - P.bet.bank.loan : 0);   // cash after this round's bank moves
const myNetWorth = () => myCapital() + mySavings() - myLoan();
const insPrice = id => premium(id, cashNow(), rules().insMode, insMult(rules()));
const myStake = () => betTotal(P.bet.bets) + insCost(P.bet.insurance, cashNow(), rules().insMode, insMult(rules()));
const canAct = () => myCapital() >= rules().minBet || (bankOn() && (mySavings() > 0 || myLoan() < (rules().maxLoan || 0)));
const canEdit = () => P.game && P.game.phase === 'BETTING' && !P.bet.locked && P.meta && P.meta.status === 'playing' && canAct();
const cfg = k => (P.game && P.game.trial && (k === 'showProb' || k === 'revealSteps')) || !P.config || P.config[k] !== false;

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
  if (others + next > cashNow()) { toast(t('notEnough'), 'bad'); return; }
  if (next <= 0) delete P.bet.bets[c]; else P.bet.bets[c] = next;
  sfx.chip(); pushBet(); renderPlayer();
}

function pIns(id) {
  if (!canEdit()) return;
  const on = !P.bet.insurance[id];
  if (on && myStake() + insPrice(id) > cashNow()) { toast(t('notEnough'), 'bad'); return; }
  P.bet.insurance[id] = on;
  sfx.chip(); pushBet(); renderPlayer();
}

// Bank moves for this round: kind 'save' (+ deposit / − withdraw) or 'loan' (+ borrow / − repay)
function pBank(kind, delta) {
  if (!canEdit() || !bankOn()) return;
  const r = rules(), b = { ...P.bet.bank };
  if (kind === 'save') b.save = Math.max(-mySavings(), Math.min(myCapital(), b.save + delta));
  else b.loan = Math.max(-myLoan(), Math.min((r.maxLoan || 0) - myLoan(), b.loan + delta));
  const cash = myCapital() - b.save + b.loan;
  if (cash < myStake() - 0 || cash < 0) { toast(t('notEnough'), 'bad'); return; }
  P.bet.bank = b;
  sfx.chip(); pushBet(); renderPlayer();
}
function pConf(v) {
  if (!canEdit()) return;
  P.bet.conf = Math.max(0, Math.min(100, Number(v) || 0));
  const out = document.getElementById('conf-val'); if (out) out.textContent = P.bet.conf + '%';
  pushBet();
}
function pTeamToggle(on) { const box = document.getElementById('j-team-box'); if (box) box.style.display = on ? '' : 'none'; }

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
  const workshop = P.config && astroMode(P.config.mode);
  const data = { name, joinedAt: NET.api.serverNow() };
  const teamOn = (document.getElementById('j-team') || {}).checked;
  const members = teamOn ? ((document.getElementById('j-members') || {}).value || '').split(',').map(x => x.trim()).filter(Boolean).slice(0, 4).join(', ').slice(0, 120) : '';
  if (members) data.team = members;
  if (document.getElementById('j-ai') && document.getElementById('j-ai').checked) data.aiOk = true;
  const email = (document.getElementById('j-email') || {}).value;
  if (email && email.trim()) data.email = email.trim().slice(0, 80);
  if (workshop) {
    const bd = document.getElementById('j-bd').value, bc = document.getElementById('j-bc').value.trim().slice(0, 60);
    if (!bd || !bc) { toast(t('birthDate') + ' / ' + t('birthCity') + '?', 'bad'); return; }
    const bt = ((document.getElementById('j-bt') || {}).value || '').trim();
    const gd = ((document.getElementById('j-gd') || {}).value || '').trim();
    // birthCity carries "Kota|HH:MM|m" so the existing database rules (string ≤ 60) still accept it
    data.birthDate = bd; data.birthCity = bc.replace(/\|/g, ' ').slice(0, 50) + (bt || gd ? '|' + bt : '') + (/^[mf]$/.test(gd) ? '|' + gd : '');
  }
  try { await NET.api.set(R('roster/' + NET.uid), data); sfx.join(); }
  catch (e) {
    if (data.team) { // older database rules without the 'team' field: fold members into the name instead
      const fallback = { ...data, name: (name + ' (' + data.team + ')').slice(0, 40) };
      delete fallback.team;
      try { await NET.api.set(R('roster/' + NET.uid), fallback); sfx.join(); return; } catch (e2) {}
    }
    toast(e.code || e.message, 'bad');
  }
}

function pFindRoom() {
  const code = document.getElementById('j-room').value.trim().toUpperCase();
  if (!code || code === 'DBM-') return;
  const u = new URL(location.href);
  u.searchParams.set('room', code); u.searchParams.set('join', '1');
  history.replaceState(null, '', u.toString());
  NET.room = code;
  pConnect();
  renderPlayer();
  // once the room is found the name form replaces the code field — put the cursor there
  const focus = () => { const el = document.getElementById('j-name'); if (el) el.focus(); else if (P.meta === undefined) setTimeout(focus, 200); };
  setTimeout(focus, 200);
}

function pLang(l) { setLang(l); try { sessionStorage.setItem('dbooming_lang_own', '1'); } catch (e) {} renderPlayer(); syncQuoteOverlay(P.game); }

// ---------------- rendering ----------------
function renderPlayer() {
  const root = document.getElementById('player-app');
  const focusId = document.activeElement && document.activeElement.id;
  if (!P.profile) {
    // keep typed values when re-rendering the join form
    const keep = {};
    ['j-name', 'j-email', 'j-bd', 'j-bt', 'j-bc', 'j-gd', 'j-room', 'j-members'].forEach(id => { const el = document.getElementById(id); if (el) keep[id] = el.value; });
    root.innerHTML = joinHtml();
    Object.entries(keep).forEach(([id, v]) => { const el = document.getElementById(id); if (el && v) el.value = v; });
    if (focusId && document.getElementById(focusId)) document.getElementById(focusId).focus();
    return;
  }
  // keep each fold open or closed as the player left it, so a re-render (new data, a topic pick, a language switch) does not shut it
  const folds = {};
  root.querySelectorAll('details').forEach((d, i) => { folds[foldKey(d, i)] = d.open; });
  root.innerHTML = headerHtml() + `<div class="p-body">${bodyHtml()}</div>` + bottomHtml();
  root.querySelectorAll('details').forEach((d, i) => { const k = foldKey(d, i); if (k in folds) d.open = folds[k]; });
  const bar = root.querySelector('.p-bottom');
  root.style.paddingBottom = (bar ? bar.offsetHeight + 16 : 24) + 'px';
  drawPlayerBoard();
  tickPlayerTimer();
}

function foldKey(d, i) { return d.dataset.k ? 'k:' + d.dataset.k : d.className + ':' + i; }

function langSeg(fn) {
  return `<div class="seg"><button class="${LANG === 'id' ? 'on' : ''}" onclick="${fn}('id')">ID</button><button class="${LANG === 'en' ? 'on' : ''}" onclick="${fn}('en')">EN</button></div>`;
}

function joinHtml() {
  const workshop = P.config && astroMode(P.config.mode), adultWs = P.config && P.config.mode === 'workshop';
  let status = '';
  if (NET.error) status = `<div class="pill coral">${esc(t('connFail'))}</div>`;
  else if (!NET.room) status = '';
  else if (P.meta === undefined) status = `<div class="pill sky"><span class="dot pulse"></span>${esc(t('searching'))}</div>`;
  else if (!P.meta) status = `<div class="pill coral">${esc(t('roomNotFound'))}</div>`;
  else status = `<div class="pill teal"><span class="dot"></span>${esc(NET.room)}</div>`;
  const roomOk = P.meta && P.meta.hostUid;
  const lateLocked = roomOk && P.meta.status && P.meta.status !== 'lobby';
  const roomFull = roomOk && !lateLocked && P.meta.full === true;
  return `
    <div style="display:flex;justify-content:flex-end;gap:8px;padding:12px 14px 0">${fsButton()}${langSeg('pLang')}</div>
    <div class="join-hero">
      <img class="join-logo" src="assets/logo.webp" alt="CASHINO ROYALE — Financial, Decision & Risk Simulation">
      <div class="join-tag">TAKE RISK TO WIN</div>
      ${status}
    </div>
    <div class="p-body">
      <div class="card card-pad" style="display:flex;flex-direction:column;gap:12px">
        ${lateLocked ? `<div style="text-align:center"><div style="font-size:40px">🔒</div><p style="font-weight:800">${esc(t('lateClosed'))}</p></div>` : roomFull ? `<div style="text-align:center"><div style="font-size:40px">👥</div><p style="font-weight:800">${esc(t('roomFull'))}</p></div>` : roomOk ? `
          <div class="card-title">${esc(t('joinTitle'))}</div>
          <div class="field"><label>${esc(t('yourName'))}</label><input id="j-name" maxlength="40" autocomplete="nickname" placeholder="${esc(t('namePh'))}" onkeydown="if(event.key==='Enter')pJoin()"></div>
          <label class="team-check"><input type="checkbox" id="j-team" onchange="pTeamToggle(this.checked)"> 👥 ${esc(t('teamPlay'))}</label>
          <div id="j-team-box" style="display:none"><div class="field"><label>${esc(t('members'))}</label><input id="j-members" maxlength="120" placeholder="Ani, Budi, Citra"></div>
            <div class="muted" style="font-size:12px;font-weight:700;margin-top:4px">${esc(t('teamName'))}: ${esc(t('yourName'))} ↑</div></div>
          ${workshop ? `<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
            <div class="field"><label>${esc(t('birthDate'))} *</label><input id="j-bd" type="date"></div>
            <div class="field"><label>${esc(t('birthTime'))}</label><input id="j-bt" type="time"></div></div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
            <div class="field"><label>${esc(t('birthCity'))} *</label><input id="j-bc" maxlength="50" placeholder="Denpasar"></div>
            <div class="field"><label>${esc(t('gender'))}</label><select id="j-gd"><option value="">—</option><option value="m">${esc(LX('Laki-laki', 'Male'))}</option><option value="f">${esc(LX('Perempuan', 'Female'))}</option></select></div></div>
            <div class="muted" style="font-size:12px;font-weight:700">${esc(LX('Jenis kelamin hanya dipakai untuk menghitung pilar keberuntungan 10 tahunan. Boleh dikosongkan.', 'Gender is only used to work out the 10-year luck pillars. You can leave it blank.'))}</div>
            ${adultWs ? `<div class="field"><label>${esc(t('email'))}</label><input id="j-email" type="email" maxlength="80"></div>` : `<div class="muted" style="font-size:12px;font-weight:700">${esc(LX('Data lahir dipakai untuk profil refleksi BaZi/Astro di laporanmu. Tanggal, jam & kota lahir tidak dikirim ke AI.', 'Birth data is used for the BaZi/Astro reflection profile in your report. Your birth date, time and city are never sent to the AI.'))}</div>`}` : ''}
          ${P.config && P.config.ai ? aiConsentHtml('j-ai') : ''}
          <button class="btn btn-teal btn-block btn-xl" onclick="pJoin()">${esc(t('joinBtn'))}</button>`
        : `
          <div class="field"><label>${esc(t('roomCode'))}</label>
            <div style="display:flex;gap:8px"><input id="j-room" value="${esc(NET.room || 'DBM-')}" onkeydown="if(event.key==='Enter')pFindRoom()" style="text-transform:uppercase;font-weight:900;letter-spacing:2px;text-align:center"><button class="btn btn-ghost" onclick="pFindRoom()">${esc(t('findRoom'))}</button></div></div>`}
      </div>
      ${isIOS() && !isStandalone() ? `<div class="muted" style="font-size:12px;font-weight:700;text-align:center">📲 ${esc(t('iosTip'))}</div>` : ''}
    </div>`;
}

function headerHtml() {
  const g = P.game, cap = myCapital();
  const myRank = (myStanding() || {}).rank;
  const sub = g && P.meta && P.meta.status !== 'lobby' ? (g.trial ? `🎓 ${LX('Latihan', 'Practice')} ${g.trial}/3` : `${t('round')} ${g.round}/${g.maxRounds}${myRank ? ` • ${t('rank')} #${myRank}` : ''}`) : NET.room;
  return `<div class="p-top"><div class="p-top-row">
    <div style="display:flex;align-items:center;gap:10px;min-width:0">
      <div class="avatar" style="background:${avatarColor(P.profile.name)}">${esc(initials(P.profile.name))}</div>
      <div style="min-width:0"><div class="p-name">${esc(P.profile.name)}</div><div class="p-meta">${g && g.demo ? `<span class="demo-pill sm">🧪 ${esc(LX('MODE COBA', 'TRY MODE'))}</span> ` : ''}${esc(sub)}</div></div>
    </div>
    <div style="display:flex;align-items:center;gap:8px">
      <div class="seg seg-sm" title="${esc(LX('Bahasa', 'Language'))}"><button class="${LANG === 'id' ? 'on' : ''}" onclick="pLang('id')">ID</button><button class="${LANG === 'en' ? 'on' : ''}" onclick="pLang('en')">EN</button></div>
      <button class="icon-btn" title="${esc(t('music'))}" onclick="Music.toggle(); this.style.opacity = Music.enabled ? 1 : .4" style="opacity:${Music.enabled ? 1 : 0.4}">🎵</button>
      ${fsButton()}
      <div class="p-cap"><div class="p-meta">${esc(bankOn() || mySavings() || myLoan() ? t('cash') : t('capital'))}</div><div class="num">${fmt(cap)}</div>
        ${mySavings() || myLoan() ? `<div class="p-meta">🏦 ${fmt(mySavings())}${myLoan() ? ` • <span class="neg">−${fmt(myLoan())}</span>` : ''}</div>` : ''}</div>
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
    </div>${howToHtml()}<div style="display:flex;justify-content:center">${langSeg('pLang')}</div>`;
  }
  if (status === 'ended' || g.phase === 'ENDED') return endedHtml();

  if (g.phase === 'BRIEF') return briefHtml(g.trial, true) + standingsHtml();
  let main = '';
  if (g.phase === 'BETTING' && !canAct()) main += `<div class="outcome lose"><p style="font-weight:800">${esc(t('brokeMsg'))}</p></div>`;
  else if (g.phase === 'BETTING') main += bettingHtml();
  else if (['CLOSED', 'ROLLING', 'REVEAL_D1', 'MOVING'].includes(g.phase) || P.animating) main += choiceSummary();
  else if (g.phase === 'RESULT') main += resultHtml();
  main += (P.board ? '' : standingsHtml()) + historyHtml();
  // phone: one column • tablet/landscape: board left, decisions right
  return phaseBanner() + `<div class="p-cols ${P.showBoard ? 'with-board' : ''}">
    <div class="p-col-board">${boardBlock()}<div id="p-boardlist">${pBoardHtml()}</div></div>
    <div class="p-col-main">${main}</div></div>`;
}

function phaseBanner() {
  const g = P.game;
  if (g.phase === 'BETTING') {
    const r = rules();
    return (r.event ? `<div class="event-banner small blink"><span class="eb-k">📰 ${esc(t('breaking'))}</span><b>${esc(eventTitle(r.event))}</b><small>${esc(eventDesc(r.event))}</small></div>` : '') + (g.rulesChanged ? `<div class="rules-banner small blink">${esc(t('rulesChanged'))}<small>${esc(g.prevRules ? rulesDiffText(g.prevRules, r) : t('rulesNow', { min: r.minBet, max: r.maxBet, s: r.maxBetsPerRound }))}</small></div>` : '') +
      (g.realStart && g.round === 1 ? `<div class="rules-banner small">${esc(LX('Permainan sungguhan dimulai!', 'The real game begins!'))}<small>${esc(LX('Semua kembali ke 1.000 poin.', 'Everyone is back to 1,000 points.'))}</small></div>` : '') +
      (g.trial ? `<div class="phase-banner trial"><span>🎓 ${esc(LX('Latihan', 'Practice'))} ${g.trial}/3 — ${esc(LX(['', 'peluang & pengali', 'asuransi', 'tabungan & pinjaman'][g.trial], ['', 'odds & multipliers', 'insurance', 'savings & loans'][g.trial]))}</span></div>` : '') +
      `<div class="phase-banner betting"><span>● ${esc(P.bet.locked ? t('locked') : t('phBetting'))}</span><span class="t" id="p-timer"></span></div>`;
  }
  if (g.phase === 'ROLLING') return `<div class="phase-banner closed"><span>🎲 ${esc(t('phRolling'))}…</span><span>🔒</span></div>`;
  if (g.phase === 'CLOSED') return `<div class="phase-banner closed"><span>🔒 ${esc(t('betsClosed'))}</span><span>🎲 …</span></div>`;
  if (g.phase === 'REVEAL_D1') return `<div class="phase-banner closed"><span>🎲 ${esc(t('die1Is', { d: g.die1 }))}</span><span>🎲 ?</span></div>`;
  if (g.phase === 'MOVING' || P.animating) return `<div class="phase-banner closed"><span>🎲 ${g.die1} + ${g.die2} = <b>${g.die1 + g.die2}</b></span><span>${esc(t('phMoving'))}…</span></div>`;
  return `<div class="phase-banner result"><span>${esc(t('phResult'))} • ${g.trial ? esc(LX('Latihan', 'Practice')) + ' ' + g.trial + '/3' : esc(t('round')) + ' ' + g.round}</span><span>🎲 ${g.die1}+${g.die2}=${(g.die1 || 0) + (g.die2 || 0)}</span></div>`;
}

function bettingHtml() {
  const g = P.game, r = rules(), showProb = cfg('showProb'), showSteps = cfg('revealSteps');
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
      const lev = levOf(a.c, r);
      const ev = evPerPoint(a.prob, lev, q) * 100;
      return `<button class="acard ${P.selected === a.c ? 'sel' : ''} ${bet ? 'has-bet' : ''} ${!editable && !bet ? 'dim' : ''}" onclick="pSelect('${a.c}')">
        ${bet ? `<span class="bet-badge">${fmt(bet)}</span>` : ''}<span class="lev ${lev > a.char.leverage ? 'boost' : ''}">×${lev}</span>
        <img class="art" src="${artSrc(a.c)}" alt="">
        <div class="nm">${esc(charName(a.c))}</div>
        ${showSteps ? `<div class="steps">${a.steps.map(s => `<span class="step">${s}</span>`).join('')}</div>` : ''}
        ${showProb ? `<div class="prob">${(a.prob * 100).toFixed(1)}% • <span class="${ev >= 0 ? 'pos' : 'neg'}">EV ${ev >= 0 ? '+' : ''}${ev.toFixed(0)}</span></div>` : ''}
      </button>`;
    }).join('')}</div>`;
  if (byChar.SAFE && showSteps) html += `<div class="safe-note">${esc(t('safeReach', { s: byChar.SAFE.steps.join(', ') }))}</div>`;

  if (eels.length) {
    html += `<div class="sec-title"><span>${esc(t('insurance'))}</span></div><div class="muted" style="font-size:12px;font-weight:700;margin:-6px 2px 0">${esc(t('insHint'))}</div>`;
    html += eels.map(e => {
      const on = Boolean(P.bet.insurance[e.c]);
      return `<button class="ins-card ${on ? 'on' : ''}" onclick="pIns('${e.c}')" ${editable ? '' : 'disabled'}>
        <img class="art" src="${artSrc(e.c)}" alt="">
        <div style="min-width:0"><div class="nm">${esc(charName(e.c))}</div>
          <div class="steps">${showSteps ? e.steps.map(s => `<span class="step">${s}</span>`).join('') : ''}${showProb ? `<span class="muted" style="font-size:12px;font-weight:800;margin-left:4px">${(e.prob * 100).toFixed(1)}%</span>` : ''}</div>
          <div class="info">${esc(t('insInfo', { u: Math.round(e.char.uninsuredLoss * 100), i: Math.round(e.char.insuredLoss * 100) }))}</div></div>
        <span class="ins-toggle">${esc(on ? t('insured') : t('buyIns', { c: insPrice(e.c) }))}</span>
      </button>`;
    }).join('');
  }
  if (cfg('conf') && P.config && Object.keys(P.bet.bets).length) {
    html += `<div class="sec-title"><span>🎯 ${esc(t('howSure'))}</span><b class="gold" id="conf-val">${P.bet.conf}%</b></div>
      <input class="conf-range" type="range" min="0" max="100" step="10" value="${P.bet.conf}" oninput="pConf(this.value)" ${editable ? '' : 'disabled'}>`;
  }
  if (bankOn()) {
    const b = P.bet.bank;
    html += `<div class="sec-title"><span>${esc(t('bankTitle'))}</span></div>
      <div class="bank-box">
        <div class="muted" style="font-size:12px;font-weight:700">${esc(t('bankHint', { s: Math.round((r.saveRate || 0) * 100), l: Math.round((r.loanRate || 0) * 100), m: r.maxLoan || 0 }))}</div>
        <div class="bank-row"><span>${esc(t('savings'))} <b>${fmt(mySavings())}</b>${b.save ? ` <span class="${b.save > 0 ? 'pos' : 'neg'}">${b.save > 0 ? '+' : ''}${fmt(b.save)}</span>` : ''}</span>
          <span class="bank-btns"><button class="btn btn-ghost" onclick="pBank('save', -50)" ${editable ? '' : 'disabled'}>${esc(t('withdraw'))} 50</button><button class="btn btn-ghost" onclick="pBank('save', 50)" ${editable ? '' : 'disabled'}>${esc(t('deposit'))} 50</button></span></div>
        <div class="bank-row"><span>${esc(t('loan'))} <b class="${myLoan() ? 'neg' : ''}">${fmt(myLoan())}</b>${b.loan ? ` <span class="${b.loan > 0 ? 'neg' : 'pos'}">${b.loan > 0 ? '+' : ''}${fmt(b.loan)}</span>` : ''}</span>
          <span class="bank-btns"><button class="btn btn-ghost" onclick="pBank('loan', -100)" ${editable ? '' : 'disabled'}>${esc(t('repay'))} 100</button><button class="btn btn-ghost" onclick="pBank('loan', 100)" ${editable ? '' : 'disabled'}>${esc(t('borrow'))} 100</button></span></div>
        <div class="muted" style="font-size:12px;font-weight:800">${esc(t('cash'))} ${esc(t('thisRound'))}: <b>${fmt(cashNow())}</b> • ${esc(t('netWorth'))}: <b>${fmt(myNetWorth())}</b></div>
      </div>`;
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
      return `<div class="lrow"><span style="display:flex;align-items:center;gap:8px"><img class="art" src="${artSrc(c)}" style="width:44px;height:44px">${esc(charName(c))} ×${levOf(c, rules())}</span>
        <span style="text-align:right"><b class="gold">${fmt(amt)}</b>${g.phase === 'REVEAL_D1' ? `<div style="font-size:12px;font-weight:900" class="${alive ? 'pos' : 'neg'}">${esc(alive ? t('stillPossible') : t('impossible'))}</div>` : ''}</span></div>`;
    }).join('')}
    ${insList.map(c => `<div class="lrow"><span>🛡 ${esc(charName(c))}</span><b>${fmt(insPrice(c))}</b></div>`).join('')}
  </div>`;
}

function resultHtml() {
  const g = P.game;
  const c = tileChar(g.pawnPos), ch = CHARACTERS[c];
  const mine = P.score && P.score.round === g.round && (P.score.trial || null) === (g.trial || null);
  const net = mine ? P.score.net : null;
  const cls = net === null ? '' : net > 0 ? 'win' : net < 0 ? 'lose' : '';
  return `<div class="outcome ${cls}">
    <div class="muted" style="font-weight:800">${esc(t('landedOn'))} #${g.pawnPos}</div>
    <img class="art" src="${artSrc(c)}" alt="">
    <div style="font:800 24px var(--font-head)">${esc(charName(c))} ${ch.type === 'animal' ? `<span class="lev">×${ch.leverage}</span>` : ''}</div>
    ${net !== null ? `<div class="delta ${net > 0 ? 'pos' : net < 0 ? 'neg' : 'muted'}">${signed(net)}</div><div class="muted" style="font-weight:800">${esc(noteText(P.score.note))}</div>` : `<div class="muted">…</div>`}
    ${mine ? roundDetailHtml(P.score, g) : ''}
    <div class="muted" style="font-size:12px;margin-top:8px">${esc(t('waitingNext'))}</div>
  </div>` + (g.trial ? lessonHtml(g.lesson, true) : (g.round < g.maxRounds ? nextStripHtml(g.pawnPos, true) : ''));
}

function endedHtml() {
  const myRank = (myStanding() || {}).rank;
  const fin = (P.score && P.score.final) || null;
  return `<div class="outcome win">
      <div style="font-size:40px">🏁</div>
      <div class="muted" style="font-weight:900;text-transform:uppercase">${esc(t('gameOver'))}</div>
      <div class="delta gold">${fmt(myNetWorth())}</div>
      <div style="font-weight:800">${esc(t('finalRank'))}: <span class="gold">#${myRank || '—'}</span></div>
      ${fin && ARCH[fin.arch] ? `<div style="margin-top:10px"><span class="arch" style="background:${ARCH[fin.arch].color}22;color:${ARCH[fin.arch].color};border:1px solid ${ARCH[fin.arch].color}66;font-size:14px">${esc(archName(fin.arch))}</span>
        <p class="muted" style="font-weight:700">${esc(archDesc(fin.arch))}</p></div>` : ''}
    </div>` + (P.standings.length ? `<div class="card card-pad">${podiumHtml(P.standings.slice(0, 3).map(x => ({ name: x.name, value: x.capital })), true)}</div>` : '') + endAnalysisHtml();
}

function endAnalysisHtml() {
  const rows = Object.values(P.ledger || {}).filter(r => r && typeof r === 'object').sort((a, b) => a.round - b.round);
  if (!rows.length) return historyHtml(true);
  const a = analyzeDeep(rows);
  const aud = audOf(P.config && P.config.mode);
  const topic = myTopic();
  let ai = '';
  if (P.narr) ai = narrativeCard(P.narr);
  else if (P.config && P.config.ai) ai = P.profile && P.profile.aiOk
    ? `<div class="card card-pad nar-card"><div class="card-title" style="font-size:18px">🤖 ${esc(LX('Cerita analisamu', 'Your analysis story'))}</div><p class="muted" style="font-weight:700">⏳ ${esc(LX('Sedang ditulis oleh AI… biasanya kurang dari satu menit.', 'The AI is writing it… usually under a minute.'))}</p></div>`
    : `<div class="card card-pad nar-card">${aiConsentHtml('e-ai')}<button class="btn btn-teal btn-block" style="margin-top:10px" onclick="pAiConsent()">🤖 ${esc(LX('Minta cerita analisa AI', 'Ask for an AI analysis story'))}</button></div>`;
  let html = topic ? '' : `<div class="card card-pad topic-card"><div class="card-title" style="font-size:18px">💬 ${esc(LX('Satu langkah lagi', 'One more step'))}</div>
    <p class="muted" style="font-weight:700;margin:4px 0 10px">${esc(LX('Pertanyaan refleksimu mau dihubungkan dengan bagian hidup yang mana? Pilih yang paling terasa dekat — tidak ada jawaban benar atau salah.', 'Which part of life should your reflection questions connect to? Pick what feels closest — there is no right or wrong answer.'))}</p>
    <div class="topic-pick big">${TOPICS.map(k => `<button class="opt" onclick="pTopic('${k}')">${topicIcon(k)} ${esc(topicLabel(k, aud))}</button>`).join('')}</div></div>`;
  html = ai + html;
  html += `<div class="card card-pad acc-card"><div class="acc-head"><div class="card-title" style="font-size:18px">${esc(t('myAnalysis'))}</div>${langSeg('pLang')}</div><div class="muted acc-hint">${esc(LX('Ketuk tiap bagian untuk membuka atau menutup.', 'Tap a section to open or close it.'))}</div>${insightReport(rows, { audience: aud, hideStyle: true, topic: topic || 'free', topicPicker: true, accordion: true, historyHtml: `<details class="acc-sub"><summary>📋 ${esc(t('history'))} <span class="muted">${rows.length}</span></summary>${historyTableHtml(rows)}</details>` })}</div>`;
  if (P.config && astroMode(P.config.mode) && P.profile && P.profile.birthDate) {
    const astro = astroProfile(P.profile);
    if (astro) html += `<details class="card list-card fold acc" data-k="astro"><summary>${esc(t('myAstro'))}</summary><div style="padding-top:8px">${astroHtml(astro, rows, a, aud)}</div></details>`;
    const mir = astro ? mirrorHtml(astro, rows, a, aud) : '';
    if (mir) html += `<details class="card list-card fold acc" data-k="mirror"><summary>${esc(mirrorTitle(aud))}</summary><div style="padding-top:8px">${mir}</div></details>`;
  }
  return html;
}

// Waiting room: how to play in 3 steps
function howToHtml() {
  const trial = P.config && P.config.trial;
  const steps = [
    ['🎯', LX('Lihat batu yang bisa dicapai', 'See which gems are reachable'), LX('Tiap ronde, pion bisa berhenti di beberapa kotak. Setiap batu punya peluang (%) dan pengali (×1 sampai ×30). Peluang besar biasanya hadiahnya kecil — dan sebaliknya.', 'Each round the pawn can stop on a few tiles. Each gem has a chance (%) and a multiplier (×1 to ×30). Big chances usually pay little — and the other way round.'), ['TERI', 'CUMI', 'LOBSTER']],
    ['🪙', LX('Pilih batu & pasang poin', 'Pick a gem & place points'), LX('Ketuk batu, lalu tambah poin dengan chip. Ada Audit Lock / Vault Breach di jalur? Kamu bisa beli asuransi. Kalau tabungan aktif, kamu juga bisa menabung atau meminjam.', 'Tap a gem, then add points with the chips. A crisis tile on the path? You can buy insurance. If the bank is on, you can save or borrow too.'), ['BELUT_KECIL', 'BELUT_BESAR']],
    ['🔒', LX('Kunci & tunggu dadu', 'Lock & wait for the dice'), LX('Tekan KUNCI sebelum waktu habis. Dadu dilempar di layar depan, pion berjalan — kalau berhenti di batumu, poinmu berlipat sesuai pengalinya.', 'Press LOCK before time runs out. The dice roll on the big screen and the pawn moves — land on your gem and your points multiply.'), ['SAFE']]
  ];
  return `<div class="card card-pad howto"><div class="card-title" style="font-size:18px">📘 ${esc(LX('Cara main', 'How to play'))}</div>
    ${steps.map(([ic, h, d, arts], i) => `<div class="howto-step"><div class="howto-n">${i + 1}</div><div style="min-width:0"><div class="howto-h">${ic} ${esc(h)}</div><div class="howto-d">${esc(d)}</div>
      <div class="howto-art">${arts.map(c => `<img src="${artSrc(c)}" alt="">`).join('')}</div></div></div>`).join('')}
    <div class="howto-goal">🏆 ${esc(LX('Tujuan: kekayaan terbesar setelah 15 ronde — tapi yang dinilai juga KUALITAS keputusanmu, bukan cuma keberuntungan.', 'Goal: the highest net worth after 15 rounds — but the quality of your decisions counts too, not just luck.'))}</div>
    ${trial ? `<div class="howto-trial">🎓 ${esc(LX('Kita mulai dengan 3 ronde latihan. Poin latihan tidak dihitung — santai saja dan coba-coba.', 'We start with 3 practice rounds. Practice points do not count — relax and experiment.'))}</div>` : ''}
  </div>`;
}

// Reflection topic chosen by the player (also shared with the host for the printed report)
// Consent to AI analysis (what is sent is spelled out)
function aiConsentHtml(id) {
  const school = P.config && P.config.mode !== 'workshop';
  return `<label class="ai-consent"><input type="checkbox" id="${id}"> <span>🤖 ${esc(LX('Saya setuju analisa permainan saya ditulis oleh AI (Claude, Anthropic).', 'I agree that an AI (Claude, Anthropic) writes my game analysis.'))}
    <small>${esc(LX('Yang dikirim: pilihan di permainan dan hasil hitungan analisa — tanpa nama, tanpa tanggal & kota lahir.', 'Sent: your game choices and computed results — no name, no birth date or city.'))}${school ? ' <b>' + esc(LX('Untuk murid: centang hanya dengan izin guru atau orang tua.', 'Students: tick only with a teacher\'s or parent\'s permission.')) + '</b>' : ''}</small></span></label>`;
}
function pAiConsent() {
  const el = document.getElementById('e-ai');
  if (!el || !el.checked) { toast(LX('Centang persetujuan dulu.', 'Please tick the consent first.'), 'bad'); return; }
  if (P.profile) P.profile.aiOk = true;
  NET.api.update(R('roster/' + NET.uid), { aiOk: true }).catch(e => toast(e.code || e.message, 'bad'));
  renderPlayer();
}

function myTopic() {
  if (P.profile && P.profile.topic) return P.profile.topic;
  try { return localStorage.getItem('cr_topic_' + NET.room) || ''; } catch (e) { return ''; }
}
function pTopic(k) {
  if (!TOPICS.includes(k)) return;
  try { localStorage.setItem('cr_topic_' + NET.room, k); } catch (e) {}
  if (P.profile) P.profile.topic = k;
  NET.api.update(R('roster/' + NET.uid), { topic: k }).catch(() => {});
  sfx.tap(); renderPlayer();
}

// The host sends only the top 10; outside it, this phone's own rank comes with its score
function myStanding() {
  const top = P.standings.find(s => s.uid === NET.uid);
  if (top) return top;
  const sc = P.score;
  return sc && sc.rank ? { rank: sc.rank, uid: NET.uid, name: (P.profile && P.profile.name) || LX('Kamu', 'You'), capital: sc.worth != null ? sc.worth : sc.capital } : null;
}
function standingsHtml() {
  if (!P.standings.length) return '';
  const me = myStanding();
  const top = P.standings.slice(0, 3);
  const showMe = me && !top.includes(me);
  return `<div class="card list-card"><div class="card-title" style="font-size:16px">🏆 ${esc(t('standings'))}</div>
    ${top.map(s => `<div class="lrow ${s.uid === NET.uid ? 'me' : ''}"><span>#${s.rank} ${esc(s.name)}</span><span>${fmt(s.capital)}</span></div>`).join('')}
    ${showMe ? `<div class="lrow me"><span>#${me.rank} ${esc(me.name)}</span><span>${fmt(me.capital)}</span></div>` : ''}</div>`;
}

function historyHtml(open = false) {
  const rows = Object.values(P.ledger || {});
  if (!rows.length) return '';
  return `<details class="card list-card fold" ${open ? 'open' : ''}><summary>📋 ${esc(t('history'))} <span class="muted">${rows.length}</span></summary>
    ${historyTableHtml(rows)}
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
  if (!g || !P.meta || P.meta.status !== 'playing' || g.phase !== 'BETTING' || !canAct()) return '';
  const stake = myStake(), cap = Math.max(1, cashNow());
  return `<div class="p-bottom"><div style="max-width:520px;margin:0 auto">${betSheetHtml()}</div><div class="p-bottom-inner">
    <div class="tot"><div class="lbl">${esc(t('total'))}</div><div class="v">${fmt(stake)} <span class="muted" style="font-size:14px">(${(stake / Math.max(1, cap) * 100).toFixed(1)}%)</span></div></div>
    <button class="btn ${P.bet.locked ? 'btn-teal' : 'btn-primary'} btn-xl" onclick="pLock()">${esc(P.bet.locked ? t('unlockBtn') : t('lockBtn'))}</button>
  </div></div>`;
}

function tickPlayerTimer() {
  const el = document.getElementById('p-timer');
  const g = P.game;
  if (el && g && g.phase === 'BETTING' && g.paused) { el.textContent = '⏸ ' + LX('Jeda', 'Paused'); el.style.color = 'var(--gold)'; return; }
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
    die1: P.game.die1, moving: P.animating, focusChar: P.selected,
    zoom: ['BETTING', 'CLOSED', 'ROLLING', 'REVEAL_D1', 'MOVING'].includes(P.game.phase) || P.animating, showSteps: cfg('revealSteps')
  });
}

// Interest earned (savings) and paid (loan) this round, shown as clear badges
function interestHtml(sc, g) {
  if (!sc || !(sc.intS || sc.intL)) return '';
  const hike = g && g.rules && g.rules.event && g.rules.event.id === 'rate';
  return `<div class="int-badges">${sc.intS ? `<span class="int-badge good">💰 ${esc(LX('Bunga tabungan', 'Savings interest'))} <b>+${fmt(sc.intS)}</b>${hike ? ' <i>×2</i>' : ''}</span>` : ''}${sc.intL ? `<span class="int-badge bad">💳 ${esc(LX('Bunga utang', 'Loan interest'))} <b>−${fmt(sc.intL)}</b>${hike ? ' <i>×2</i>' : ''}</span>` : ''}</div>`;
}

// Wisdom card: full screen on every phone, locked until the host taps it on the host screen
function syncQuoteOverlay(g) {
  const show = g && g.phase === 'RESULT' && (g.quote != null || g.recap) && !g.trial;
  let el = document.getElementById('p-quote');
  const sc = P.score || {};
  const key = show ? [g.roundKey, g.quote, sc.rank, sc.worth, LANG].join(':') : '';
  if (!show) { if (el) el.remove(); return; }
  if (el && el.dataset.key === key) return;
  const fresh = !el;
  if (el) el.remove();
  el = document.createElement('div');
  el.id = 'p-quote'; el.className = 'p-quote' + (fresh ? '' : ' now'); el.dataset.key = key;
  const mine = g.recap && sc.rank ? `<div class="recap-me">${esc(LX('Posisi kamu', 'Your position'))}: <b>#${sc.rank}</b> • ${fmt(sc.worth != null ? sc.worth : myNetWorth())}</div>` : '';
  el.innerHTML = `<div class="p-quote-in">${g.quote != null ? quoteCardHtml(g.quote) : ''}${g.recap ? recapHtml(g.recap) + mine : ''}<div class="p-quote-wait"><span class="dot pulse"></span> ${esc(LX('Tunggu host melanjutkan permainan…', 'Waiting for the host to continue…'))}</div></div>`;
  el.addEventListener('click', e => e.stopPropagation());
  document.body.appendChild(el);
}

// What I picked this round and where each point went
function roundDetailHtml(sc, g) {
  const d = sc && sc.det;
  if (!d) return interestHtml(sc, g);
  const c = tileChar(g.pawnPos), ch = CHARACTERS[c], n = sc.note || {};
  const line = (label, val, cls = '') => `<div class="rd-row"><span>${label}</span><b class="${cls}">${val}</b></div>`;
  const pic = k => `<img src="${artSrc(k)}" alt="">`;
  const out = [];
  const bets = Object.entries(d.bets || {}).filter(([, v]) => v > 0);
  bets.forEach(([k, v]) => {
    let res, cls;
    if (ch.type === 'safe') { res = LX('kembali', 'returned'); cls = 'muted'; }
    else if (ch.type === 'animal' && k === c) { res = '+' + fmt(n.gain != null ? n.gain : v * CHARACTERS[k].leverage); cls = 'pos'; }
    else { res = '−' + fmt(v); cls = 'neg'; }
    out.push(line(`${pic(k)} ${esc(charName(k))} ×${CHARACTERS[k].leverage} • ${esc(LX('pasang', 'stake'))} ${fmt(v)}`, res, cls));
  });
  if (!bets.length) out.push(line('🙅 ' + esc(LX('Tidak berinvestasi ronde ini', 'No investment this round')), '0', 'muted'));
  if (n.insCost) out.push(line(`🛡 ${esc(LX('Asuransi', 'Insurance'))} ${(d.ins || []).map(pic).join('')}`, '−' + fmt(n.insCost), 'neg'));
  if (n.kind === 'eel') out.push(line(`${n.insured ? '🛡' : '💥'} ${esc(LX('Kena krisis', 'Crisis hit'))} (−${Math.round(n.rate * 100)}% ${esc(LX('sisa modal', 'of remaining cash'))})`, '−' + fmt(n.penalty), 'neg'));
  out.push(`<div class="rd-row total"><span>${esc(LX('Hasil investasi ronde ini', 'This round\'s result'))}</span><b class="${sc.net > 0 ? 'pos' : sc.net < 0 ? 'neg' : 'muted'}">${signed(sc.net)}</b></div>`);
  const bank = [];
  if (d.save > 0) bank.push(line('🏦 ' + esc(LX('Ditabung', 'Saved')), fmt(d.save)));
  if (d.save < 0) bank.push(line('🏦 ' + esc(LX('Diambil dari tabungan', 'Taken from savings')), fmt(-d.save)));
  if (d.borrow > 0) bank.push(line('💳 ' + esc(LX('Pinjaman baru', 'New loan')), fmt(d.borrow)));
  if (d.borrow < 0) bank.push(line('💳 ' + esc(LX('Bayar pinjaman', 'Loan repaid')), fmt(-d.borrow)));
  const hike = g && g.rules && g.rules.event && g.rules.event.id === 'rate';
  if (sc.intS) bank.push(line('💰 ' + esc(LX('Bunga tabungan', 'Savings interest')) + (hike ? ' <i class="x2">×2</i>' : ''), '+' + fmt(sc.intS), 'pos'));
  if (sc.intL) bank.push(line('💳 ' + esc(LX('Bunga pinjaman', 'Loan interest')) + (hike ? ' <i class="x2">×2</i>' : ''), '−' + fmt(sc.intL), 'neg'));
  return `<div class="round-detail"><div class="rd-h">🧾 ${esc(LX('Rincian ronde ini', 'This round in detail'))}</div>${out.join('')}
    ${bank.length ? `<div class="rd-sub">${esc(LX('Tabungan & pinjaman (di luar modal main)', 'Savings & loan (outside your playing cash)'))}</div>${bank.join('')}` : ''}</div>`;
}

// Live table of players (same as the big screen): top 5 (or 10), win/loss marks, locked picks
function pBoardHtml() {
  const b = P.board, g = P.game;
  if (!b || !Array.isArray(b.rows) || !g || ['BRIEF', 'ENDED'].includes(g.phase)) return '';
  const rows = b.rows.filter(Boolean);
  const shown = rows.slice(0, P.boardAll ? 10 : 3);
  const sc = P.score || {};
  const meIn = shown.some(r => r.uid === NET.uid);
  const dots = h => h ? `<span class="hdots">${String(h).slice(-15).split('').map(x => `<i class="${x}"></i>`).join('')}</span>` : '';
  const pick = pk => {
    if (!pk) return '';
    const parts = Object.entries(pk.bets || {}).filter(([, v]) => v > 0).map(([k, v]) => `<span class="bchip"><img src="${artSrc(k)}" alt="">${fmt(v)}</span>`);
    (pk.ins || []).forEach(k => parts.push(`<span class="bchip ins">🛡<img src="${artSrc(k)}" alt=""></span>`));
    if (!parts.length) parts.push(`<span class="bchip pass">${esc(LX('tidak berinvestasi', 'pass'))}</span>`);
    return `<span class="bchips">${parts.join('')}</span>`;
  };
  const row = (r, rank) => `<div class="tb-row ${r.uid === NET.uid ? 'me' : ''}"><span class="bl-rk">${rank}</span>
    <div class="bl-nm"><div class="bl-line"><b>${esc(r.name)}</b>${dots(r.hist)}</div><div class="bl-line">${pick(r.pick)}${g.phase === 'BETTING' && !r.lk ? `<span class="muted" style="font-size:11px">${esc(t('choosing'))}</span>` : ''}</div></div>
    <div class="tb-num"><b>${fmt(r.worth)}</b>${r.last != null ? `<small class="${r.last > 0 ? 'pos' : r.last < 0 ? 'neg' : 'muted'}">${signed(r.last)}</small>` : ''}</div></div>`;
  let me = '';
  if (!meIn && sc.rank) {
    const led = Object.values(P.ledger || {}).filter(x => x && typeof x === 'object').sort((x, y) => x.round - y.round);
    me = `<div class="tb-gap">⋯</div>` + row({ uid: NET.uid, name: (P.profile && P.profile.name) || '—', worth: sc.worth != null ? sc.worth : myNetWorth(), last: sc.net, hist: led.map(x => x.net > 0 ? 'w' : x.net < 0 ? 'l' : 'z').join(''), pick: P.bet && P.bet.locked ? { bets: P.bet.bets, ins: Object.keys(P.bet.insurance || {}).filter(k => P.bet.insurance[k]) } : null, lk: P.bet && P.bet.locked }, sc.rank);
  }
  return `<div class="card list-card pboard"><div class="bl-head"><span>🏆 ${esc(t('standings'))} • ${esc(LX('pilihan pemain', 'players\' picks'))}</span>${g.phase === 'BETTING' ? `<span class="bl-lock ${b.locked === b.total ? 'all' : ''}">🔒 ${esc(fill(LX('{n}/{t} terkunci', '{n}/{t} locked'), { n: b.locked, t: b.total }))}</span>` : ''}</div>
    ${shown.map((r, i) => row(r, i + 1)).join('')}${me}
    ${rows.length > 3 ? `<button class="tb-more" onclick="P.boardAll=!P.boardAll;document.getElementById('p-boardlist').innerHTML=pBoardHtml()">${esc(P.boardAll ? LX('Tampilkan 3 teratas', 'Show top 3') : LX('Tampilkan 10 teratas', 'Show top 10'))}</button>` : ''}
    <div class="tb-legend"><span class="hdots"><i class="w"></i></span> ${esc(LX('untung', 'gain'))} <span class="hdots"><i class="l"></i></span> ${esc(LX('rugi', 'loss'))} • ${esc(LX('urut kekayaan terbanyak', 'sorted by most money'))}</div></div>`;
}
