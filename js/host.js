/* CASHINO ROYALE — HOST (facilitator / projector screen) */
'use strict';

// Apps Script web app (CASHINO ROYALE Report) that emails the end-of-game report
const REPORT_URL = 'https://script.google.com/macros/s/AKfycbx_zPyaunt1xW5s6FOECPANvv-hdcOrTmcRSHyGPV2O5nSYuT8VHozIOBjDjPzNokQ/exec';
const DEFAULT_SETTINGS = { mode: 'school', dice: 'digital', timer: 45, showProb: true, revealSteps: true, insMode: 'percent', events: 'some', bank: true, conf: true, quotes: true, reportUrl: REPORT_URL, autoReport: true };
const BANK = { saveRate: 0.02, loanRate: 0.05, maxLoan: 500 };
const PRESET_SCHEDULE = [
  { from: 1, minBet: 10, maxBet: 150, chipStep: 10, maxBetsPerRound: 1 },
  { from: 6, minBet: 20, maxBet: 300, chipStep: 10, maxBetsPerRound: 2 },
  { from: 11, minBet: 50, maxBet: 500, chipStep: 50, maxBetsPerRound: 2 }
];

const H = {
  phase: 'LOBBY', round: 0, maxRounds: 15, pawnPos: 0, die1: null, die2: null, timerEndsAt: null, roundStart: 0,
  settings: { ...DEFAULT_SETTINGS }, schedule: PRESET_SCHEDULE.map(r => ({ ...r })), rules: null, rulesChanged: false,
  players: {}, presence: {}, trend: [], lastLanded: null, quote: null, quoteSeed: 0,
  unsubs: [], betUnsub: null, timerInt: null, animPos: null, view: null, dicePrev: null
};

try { Object.assign(H.settings, JSON.parse(localStorage.getItem('dbooming_host_settings') || '{}')); } catch (e) {}
H.settings.reportUrl = REPORT_URL;
if (H.settings.autoReport == null) H.settings.autoReport = true;
try { const sc = JSON.parse(localStorage.getItem('dbooming_host_schedule') || 'null'); if (Array.isArray(sc) && sc.length) H.schedule = sc; } catch (e) {}
const saveSettings = () => { try { localStorage.setItem('dbooming_host_settings', JSON.stringify(H.settings)); localStorage.setItem('dbooming_host_schedule', JSON.stringify(H.schedule)); } catch (e) {} };

function rulesForRound(r) {
  const rows = [...H.schedule].sort((a, b) => a.from - b.from);
  let cur = rows[0];
  for (const row of rows) if (row.from <= r) cur = row;
  return { minBet: cur.minBet, maxBet: Math.max(cur.minBet, cur.maxBet), chipStep: cur.chipStep, maxBetsPerRound: cur.maxBetsPerRound, insMode: H.settings.insMode, bank: Boolean(H.settings.bank), ...BANK };
}

const playersArr = () => Object.values(H.players).sort((a, b) => (a.joinedAt || 0) - (b.joinedAt || 0));
const ranked = () => Object.values(H.players).sort((a, b) => netWorth(b) - netWorth(a) || (a.joinedAt || 0) - (b.joinedAt || 0));
const joinUrl = () => `${location.href.split('#')[0].split('?')[0]}?room=${encodeURIComponent(NET.room)}&join=1`;

// =====================================================================
// Room lifecycle
// =====================================================================
function newRoomCode() { return 'DBM-' + Math.floor(1000 + Math.random() * 9000); }

async function hostOpenRoom(code, attempt = 0) {
  hostCloseRoom();
  NET.room = code;
  try {
    const meta = await NET.api.get(R('meta'));
    if (meta && meta.hostUid && meta.hostUid !== NET.uid) {
      if (attempt < 8) return hostOpenRoom(newRoomCode(), attempt + 1);
      throw new Error('room taken');
    }
    if (!meta) await NET.api.set(R('meta'), { hostUid: NET.uid, createdAt: NET.api.serverNow(), status: 'lobby' });
    await publishConfig();
  } catch (e) {
    console.error(e);
    toast('Room error: ' + (e.code || e.message), 'bad');
  }
  H.unsubs.push(NET.api.on(R('roster'), onRoster));
  H.unsubs.push(NET.api.on(R('presence'), v => { H.presence = v || {}; refreshPlayers(); }));
}

function hostCloseRoom() {
  H.unsubs.forEach(u => { try { u(); } catch (e) {} });
  H.unsubs = [];
  if (H.betUnsub) { H.betUnsub(); H.betUnsub = null; }
}

async function changeRoom() {
  if (H.phase !== 'LOBBY') return;
  try { const m = await NET.api.get(R('meta')); if (m && m.hostUid === NET.uid) await NET.api.remove(R()); } catch (e) {}
  H.players = {};
  await hostOpenRoom(newRoomCode());
  renderHost();
  sfx.tap();
}

function onRoster(v) {
  const roster = v || {};
  const active = H.phase !== 'LOBBY';
  for (const [uid, r] of Object.entries(roster)) {
    if (!r || typeof r !== 'object') continue;
    const name = String(r.name || 'Pemain').slice(0, 40);
    if (!H.players[uid]) {
      if (active) { // room locked once the game has started
        NET.api.remove(R('roster/' + uid)).catch(() => {});
        toast(t('lateRejected', { n: name }));
        continue;
      }
      H.players[uid] = {
        uid, name, email: String(r.email || '').slice(0, 80), birthDate: r.birthDate || '', birthCity: String(r.birthCity || '').slice(0, 60),
        joinedAt: r.joinedAt || Date.now(), capital: START_CAPITAL, savings: 0, loan: 0, ledger: [], bet: null, lockSec: null,
        team: String(r.team || '').slice(0, 120)
      };
      sfx.join();
      toast(t('joinedToast', { n: name }), 'ok');
    } else {
      H.players[uid].name = name;
      H.players[uid].team = String(r.team || '').slice(0, 120);
    }
  }
  for (const uid of Object.keys(H.players)) if (!roster[uid]) delete H.players[uid];
  refreshPlayers();
}

function kickPlayer(uid) {
  NET.api.remove(R('roster/' + uid)).catch(() => {});
  NET.api.remove(R('scores/' + uid)).catch(() => {});
  delete H.players[uid];
  refreshPlayers();
}

// =====================================================================
// Publishing (host = single source of truth)
// =====================================================================
function publishConfig() {
  const st = H.settings;
  return NET.api.set(R('config'), { mode: st.mode, showProb: st.showProb, revealSteps: st.revealSteps, dice: st.dice, insMode: st.insMode, bank: st.bank, conf: st.conf, events: st.events, quotes: st.quotes, maxRounds: H.maxRounds });
}

function publishGame(extra = {}) {
  const g = {
    round: H.round, roundKey: 'r' + H.round, maxRounds: H.maxRounds, phase: H.phase, pawnPos: H.pawnPos,
    die1: H.die1, die2: H.die2, timerEndsAt: H.timerEndsAt, roundStartAt: H.roundStart, rules: H.rules, rulesChanged: H.rulesChanged, ...extra
  };
  return NET.api.set(R('game'), g).catch(e => console.warn('publish game', e));
}

const standings = () => ranked().map((p, i) => ({ rank: i + 1, uid: p.uid, name: p.name, capital: netWorth(p), cash: p.capital }));

function publishResults() {
  const upd = { standings: standings() };
  for (const p of Object.values(H.players)) {
    const last = p.ledger[p.ledger.length - 1];
    const fresh = last && last.round === H.round;
    upd['scores/' + p.uid] = { capital: p.capital, savings: p.savings || 0, loan: p.loan || 0, round: H.round, net: fresh ? last.net : 0, note: fresh ? last.note : null, intS: fresh ? last.intS : 0, intL: fresh ? last.intL : 0 };
    if (fresh) upd['ledger/' + p.uid + '/r' + H.round] = last;
  }
  return NET.api.update(R(), upd).catch(e => console.warn('publish results', e));
}

function saveSnapshot() {
  try {
    const players = {};
    for (const [uid, p] of Object.entries(H.players)) players[uid] = { ...p, bet: null, lockSec: null };
    localStorage.setItem('dbooming_host_snapshot', JSON.stringify({
      room: NET.room, phase: H.phase, round: H.round, pawnPos: H.pawnPos, settings: H.settings, schedule: H.schedule,
      players, trend: H.trend, savedAt: Date.now()
    }));
  } catch (e) {}
}
const clearSnapshot = () => { try { localStorage.removeItem('dbooming_host_snapshot'); } catch (e) {} };

// =====================================================================
// Game flow
// =====================================================================
async function startGame() {
  if (!Object.keys(H.players).length) { toast(t('needPlayers'), 'bad'); return; }
  saveSettings();
  H.round = 0; H.pawnPos = 0; H.trend = []; H.lastLanded = null; H.rules = null; H.quote = null;
  H.quoteSeed = Math.floor(Math.random() * QUOTES.length);
  const scores = {};
  for (const p of Object.values(H.players)) { p.capital = START_CAPITAL; p.savings = 0; p.loan = 0; p.ledger = []; p.bet = null; scores[p.uid] = { capital: START_CAPITAL, savings: 0, loan: 0, round: 0, net: 0 }; }
  await NET.api.update(R(), { 'meta/status': 'playing', ledger: null, bets: null, scores, standings: standings() }).catch(e => console.warn(e));
  await publishConfig();
  sfx.lock();
  nextRound();
}

function nextRound() {
  H.round++;
  const prev = H.rules;
  H.rules = rulesForRound(H.round);
  H.rulesChanged = Boolean(prev) && ['minBet', 'maxBet', 'chipStep', 'maxBetsPerRound'].some(k => (prev.baseMax && k === 'maxBet' ? prev.baseMax : prev[k]) !== H.rules[k]);
  drawEvent(prev);
  H.quote = null; closeQuote();
  H.phase = 'BETTING';
  H.die1 = H.die2 = null;
  H.lastLanded = null;
  H.roundStart = NET.api.serverNow();
  H.timerEndsAt = H.roundStart + H.settings.timer * 1000;
  for (const p of Object.values(H.players)) { p.bet = null; p.lockSec = null; }
  watchBets();
  publishGame();
  saveSnapshot();
  startTimer();
  renderHost();
  if (H.rulesChanged) { sfx.rulesChange(); toast(t('rulesChanged') + ' ' + t('rulesNow', { min: H.rules.minBet, max: H.rules.maxBet, s: H.rules.maxBetsPerRound }), 'ok'); }
}

// Market news: never in round 1, never two rounds in a row
function drawEvent(prev) {
  const chance = { off: 0, some: 0.25, often: 0.4 }[H.settings.events] || 0;
  if (H.round < 2 || (prev && prev.event) || Math.random() >= chance) return;
  const ids = Object.keys(MARKET_EVENTS).filter(id => !MARKET_EVENTS[id].needsBank || H.settings.bank);
  const id = ids[Math.floor(Math.random() * ids.length)];
  const ev = { id };
  if (id === 'boom') { const pool = ANIMAL_ORDER.filter(c => c !== 'TERI'); ev.asset = pool[Math.floor(Math.random() * pool.length)]; }
  if (id === 'liquidity') { H.rules.baseMax = H.rules.maxBet; H.rules.maxBet *= 2; }
  H.rules.event = ev;
  setTimeout(() => { sfx.rulesChange(); toast(eventTitle(ev) + ' — ' + eventDesc(ev), 'ok'); }, 400);
}

function canStillPlay(p) {
  return p.capital >= H.rules.minBet || (H.rules.bank && ((p.savings || 0) > 0 || (p.loan || 0) < H.rules.maxLoan));
}

function watchBets() {
  if (H.betUnsub) H.betUnsub();
  H.betUnsub = NET.api.on(R('bets/r' + H.round), v => {
    if (H.phase !== 'BETTING') return;
    const { byChar } = reachable(H.pawnPos);
    const all = v || {};
    for (const p of Object.values(H.players)) {
      p.bet = sanitizeBet(all[p.uid], { capital: p.capital, savings: p.savings || 0, loan: p.loan || 0 }, H.rules, byChar);
      if (p.bet && p.bet.locked && p.lockSec == null) p.lockSec = Math.round((NET.api.serverNow() - H.roundStart) / 100) / 10;
      if (!p.bet || !p.bet.locked) p.lockSec = null;
    }
    refreshPlayers();
    const ps = Object.values(H.players);
    const btn = document.getElementById('g-primary');
    if (btn) btn.classList.toggle('pulse', ps.length > 0 && ps.every(p => (p.bet && p.bet.locked) || !canStillPlay(p)));
  });
}

function startTimer() {
  clearInterval(H.timerInt);
  H.timerInt = setInterval(() => {
    const el = document.getElementById('g-timer');
    if (H.phase !== 'BETTING') { clearInterval(H.timerInt); if (el) el.textContent = ''; return; }
    const left = Math.max(0, Math.ceil((H.timerEndsAt - NET.api.serverNow()) / 1000));
    Music.setIntensity(1 - left / H.settings.timer);
    if (el) {
      el.textContent = `${String(Math.floor(left / 60)).padStart(2, '0')}:${String(left % 60).padStart(2, '0')}`;
      el.classList.toggle('low', left <= 5);
      if (left <= 5 && left > 0 && el.dataset.last !== String(left)) { el.dataset.last = String(left); sfx.tick(); }
    }
    if (left <= 0) { closeBets(); toast(t('timeUp')); }
  }, 250);
}

function closeBets(thenRoll = false) {
  if (H.phase !== 'BETTING') return;
  clearInterval(H.timerInt);
  H.phase = 'CLOSED';
  H.timerEndsAt = null;
  for (const p of Object.values(H.players)) if (p.bet) p.bet.locked = true;
  publishGame();
  saveSnapshot();
  sfx.lock();
  if (thenRoll && H.settings.dice === 'digital') rollDigital();
  else renderHost();
}

// Digital: both dice are thrown together; die 1 settles first (board narrows), die 2 keeps spinning a moment longer
function rollDigital() {
  if (H.phase === 'BETTING') { closeBets(true); return; }
  if (H.phase !== 'CLOSED') return;
  const d1 = 1 + Math.floor(Math.random() * 6), d2 = 1 + Math.floor(Math.random() * 6);
  H.phase = 'ROLLING'; H.die1 = null; H.die2 = null;
  publishGame(); renderHost();
  setTimeout(() => {
    H.phase = 'REVEAL_D1'; H.die1 = d1;
    publishGame(); sfx.suspense(); renderHost();
    setTimeout(() => startMove(d1, d2), 1700);
  }, 1400);
}

function setDie1(v) {
  if (H.phase !== 'CLOSED') return;
  H.phase = 'REVEAL_D1'; H.die1 = v; H.die2 = null;
  publishGame(); sfx.suspense(); renderHost();
}
function setDie2(v) { if (H.phase === 'REVEAL_D1' && H.die1) startMove(H.die1, v); }

function startMove(d1, d2) {
  if (H.phase !== 'REVEAL_D1') return;
  const startPos = H.pawnPos;
  const { byChar } = reachable(startPos);
  const hadEel = Boolean(byChar.BELUT_KECIL || byChar.BELUT_BESAR);
  H.phase = 'MOVING'; H.die1 = d1; H.die2 = d2;
  publishGame({ startPos });
  renderHost();
  H.animPos = startPos;
  setTimeout(() => animatePawn(startPos, d1 + d2, pos => { H.animPos = pos; drawHostBoard(); }, () => {
    H.animPos = null;
    settleRound(d1, d2, startPos, hadEel);
  }), 900);
}

function popularAnimal() {
  const count = {};
  for (const p of Object.values(H.players)) for (const c of Object.keys((p.bet && p.bet.bets) || {})) count[c] = (count[c] || 0) + 1;
  const best = Object.entries(count).sort((a, b) => b[1] - a[1]);
  return best.length && best[0][1] >= 2 && (!best[1] || best[1][1] < best[0][1]) ? best[0][0] : null;
}

function settleRound(d1, d2, startPos, hadEel) {
  const tile = wrapTile(startPos + d1 + d2);
  const c = tileChar(tile);
  const popular = popularAnimal();
  for (const p of Object.values(H.players)) {
    if (p.bet) p.bet.decideSec = p.lockSec;
    settlePlayer(p, c, { round: H.round, d1, d2, tile, startPos, hadEel, rules: H.rules, popular });
  }
  H.pawnPos = tile;
  H.phase = 'RESULT';
  H.lastLanded = { tile, c, d1, d2 };
  H.trend.push({ round: H.round, d1, d2, sum: d1 + d2, c, tile });
  if (H.settings.quotes && H.round % 3 === 0 && H.round < H.maxRounds) {
    H.quote = (H.quoteSeed + H.round / 3 - 1) % QUOTES.length;
    setTimeout(() => { if (H.phase === 'RESULT' && H.quote != null) openQuote(H.quote); }, 2600);
  }
  publishResults();
  publishGame({ startPos, landed: { tile, c }, quote: H.quote });
  saveSnapshot();
  ({ risk: sfx.eel, safe: sfx.safe }[CHARACTERS[c].type] || sfx.win)();
  renderHost();
}

function continueGame() {
  if (H.phase !== 'RESULT') return;
  closeQuote();
  if (H.round >= H.maxRounds) endGame(); else nextRound();
}

function endGame(confirmFirst = false) {
  if (confirmFirst && !confirm(t('confirmEnd'))) return;
  clearInterval(H.timerInt);
  if (H.betUnsub) { H.betUnsub(); H.betUnsub = null; }
  H.phase = 'ENDED';
  const upd = { 'meta/status': 'ended', 'game/phase': 'ENDED', standings: standings() };
  for (const p of Object.values(H.players)) {
    const a = analyze(p);
    upd['scores/' + p.uid + '/final'] = { arch: a.key, avgRisk: +a.avgRisk.toFixed(1), insRate: a.insRate === null ? null : Math.round(a.insRate) };
  }
  NET.api.update(R(), upd).catch(e => console.warn(e));
  clearSnapshot();
  closeQuote();
  renderHost();
  if (H.settings.autoReport !== false) sendReport(true);
}

async function playAgain() {
  H.phase = 'LOBBY'; H.round = 0; H.pawnPos = 0; H.trend = []; H.lastLanded = null; H.die1 = H.die2 = null; H.rules = null;
  for (const p of Object.values(H.players)) { p.capital = START_CAPITAL; p.savings = 0; p.loan = 0; p.ledger = []; p.bet = null; }
  await NET.api.update(R(), { 'meta/status': 'lobby', game: null, scores: null, ledger: null, bets: null, standings: null }).catch(e => console.warn(e));
  renderHost();
}

async function resumeSnapshot(snap) {
  Object.assign(H, { phase: snap.phase, round: snap.round, pawnPos: snap.pawnPos, trend: snap.trend || [], settings: { ...H.settings, ...snap.settings } });
  if (Array.isArray(snap.schedule) && snap.schedule.length) H.schedule = snap.schedule;
  await hostOpenRoom(snap.room);
  for (const [uid, p] of Object.entries(snap.players || {})) H.players[uid] = { ...p, ledger: p.ledger || [], bet: null };
  H.rules = rulesForRound(Math.max(1, H.round));
  if (['BETTING', 'CLOSED', 'ROLLING', 'REVEAL_D1', 'MOVING'].includes(H.phase)) { H.round--; H.rules = H.round ? rulesForRound(H.round) : null; nextRound(); }
  else { publishGame(H.phase === 'RESULT' ? { landed: { tile: H.pawnPos, c: tileChar(H.pawnPos) } } : {}); renderHost(); }
}

// =====================================================================
// Rendering
// =====================================================================
function hostTopbar() {
  const online = NET.mode === 'firebase';
  const inGame = !['LOBBY', 'ENDED'].includes(H.phase);
  return `
    <div class="topbar">
      <div class="brand">
        <img class="brand-logo" src="assets/emblem.webp" alt="">
        <div style="min-width:0">
          <div class="brand-title">CASHINO ROYALE <span>— TAKE RISK TO WIN</span></div>
          <div class="brand-sub">${esc(t('appSub'))} • ${esc(t('credit'))}</div>
        </div>
      </div>
      <div class="top-actions">
        <span class="pill ${online ? 'teal' : 'gold'}"><span class="dot"></span>${online ? t('online') : t('localMode')}</span>
        ${accountPills()}
        ${NET.room ? `<span class="pill sky">${esc(NET.room)}</span>` : ''}
        <div class="seg"><button class="${LANG === 'id' ? 'on' : ''}" onclick="hostLang('id')">ID</button><button class="${LANG === 'en' ? 'on' : ''}" onclick="hostLang('en')">EN</button></div>
        <button class="icon-btn" title="${esc(t('music'))}" onclick="Music.toggle(); this.style.opacity = Music.enabled ? 1 : .4" style="opacity:${Music.enabled ? 1 : 0.4}">🎵</button>
        <button class="icon-btn" onclick="this.textContent = toggleSound() ? '🔊' : '🔇'">${SOUND ? '🔊' : '🔇'}</button>
        ${fsButton()}
        ${inGame ? `<button class="icon-btn" onclick="openRulesModal()" title="${esc(t('table'))}">⚙️</button><button class="icon-btn" onclick="endGame(true)">⏹ ${esc(t('endGame'))}</button>` : ''}
      </div>
    </div>`;
}

// Signed-in host account, MAIN HOST shortcut and sign-out (sign-out only between games)
function accountPills() {
  const u = NET.api && NET.api.user ? NET.api.user() : null;
  if (!u || u.anon) return '';
  return `<span class="pill acct" title="${esc(u.email)}">👤 ${esc(u.email)}</span>` +
    (isMainHost() ? `<button class="icon-btn" onclick="adminOpen()" title="MAIN HOST">👑</button>` : '') +
    (['LOBBY', 'ENDED'].includes(H.phase) ? `<button class="icon-btn" onclick="gateSignOut()" title="${esc(LX('Keluar', 'Sign out'))}">⎋</button>` : '');
}

function hostLang(l) { setLang(l); H.view = null; renderHost(); }

function hostMood() {
  return { LOBBY: 'lobby', BETTING: 'tension', CLOSED: 'reveal', ROLLING: 'reveal', REVEAL_D1: 'reveal', MOVING: 'reveal', RESULT: 'victory', ENDED: 'victory' }[H.phase];
}

function renderHost() {
  const root = document.getElementById('host-app');
  const view = H.phase === 'LOBBY' ? 'lobby' : (H.phase === 'ENDED' ? 'report' : 'game');
  if (view === 'lobby') root.innerHTML = hostTopbar() + lobbyHtml();
  else if (view === 'report') root.innerHTML = hostTopbar() + reportHtml();
  else {
    if (H.view !== 'game' || !document.getElementById('g-board')) { root.innerHTML = hostTopbar() + gameSkeleton(); H.dicePrev = null; }
    else root.querySelector('.topbar').outerHTML = hostTopbar();
    updateGame();
  }
  H.view = view;
  if (view === 'lobby') { renderQr(); refreshPlayers(); }
  Music.play(hostMood());
}

// ---------- Lobby ----------
function optBtns(key, opts) {
  return `<div class="opt-group">${opts.map(([v, label]) => `<button class="opt ${String(H.settings[key]) === String(v) ? 'on' : ''}" onclick="setSetting('${key}', ${JSON.stringify(v).replace(/"/g, '&quot;')})">${esc(label)}</button>`).join('')}</div>`;
}
function setSetting(k, v) { H.settings[k] = v; saveSettings(); publishConfig(); renderHost(); sfx.tap(); }
function setTextSetting(k, v) { H.settings[k] = String(v || '').trim(); saveSettings(); }

function setStage(i, k, v) {
  const n = parseInt(v, 10);
  if (isNaN(n)) return;
  H.schedule[i][k] = k === 'from' ? Math.max(1, Math.min(15, n)) : n;
  if (k === 'minBet' && H.schedule[i].maxBet < n) H.schedule[i].maxBet = n;
  if (H.schedule.every(r => r.from !== 1)) H.schedule[0].from = 1;
  saveSettings();
}
function addStage() {
  const last = [...H.schedule].sort((a, b) => a.from - b.from).pop();
  H.schedule.push({ ...last, from: Math.min(15, last.from + 5) });
  saveSettings(); renderHost();
}
function removeStage(i) { if (H.schedule.length > 1) { H.schedule.splice(i, 1); if (H.schedule.every(r => r.from !== 1)) H.schedule[0].from = 1; saveSettings(); renderHost(); } }
function presetStages() { H.schedule = PRESET_SCHEDULE.map(r => ({ ...r })); saveSettings(); renderHost(); sfx.tap(); }

function scheduleHtml() {
  const sel = (i, k, opts, v) => `<select class="num-input" onchange="setStage(${i}, '${k}', this.value)">${opts.map(o => `<option ${o === v ? 'selected' : ''}>${o}</option>`).join('')}</select>`;
  const num = (i, k, v, step = 10) => `<input class="num-input" type="number" step="${step}" min="${k === 'from' ? 1 : 10}" ${k === 'from' ? 'max="15"' : ''} value="${v}" onchange="setStage(${i}, '${k}', this.value)">`;
  return `<div class="sched">
    <div class="sched-row head"><span>${esc(t('fromRound'))}</span><span>${esc(t('minBet'))}</span><span>${esc(t('maxBet'))}</span><span>${esc(t('chipStep'))}</span><span>${esc(t('slots'))}</span><span></span></div>
    ${H.schedule.map((r, i) => `<div class="sched-row">
      ${num(i, 'from', r.from, 1)}${num(i, 'minBet', r.minBet)}${num(i, 'maxBet', r.maxBet)}${sel(i, 'chipStep', [10, 20, 50, 100], r.chipStep)}${sel(i, 'maxBetsPerRound', [1, 2, 3], r.maxBetsPerRound)}
      <button class="kick" onclick="removeStage(${i})" ${H.schedule.length > 1 ? '' : 'disabled style="opacity:.2"'}>✕</button></div>`).join('')}
    <div style="display:flex;gap:8px;margin-top:8px"><button class="btn btn-ghost" style="padding:8px 12px" onclick="addStage()">${esc(t('addStage'))}</button><button class="btn btn-ghost" style="padding:8px 12px" onclick="presetStages()">${esc(t('preset3'))}</button></div>
    <div class="muted" style="font-size:12px;font-weight:700;margin-top:6px">${esc(t('scheduleHint'))}</div>
  </div>`;
}

function lobbyHtml() {
  return `
  <div class="host-wrap">
    <div class="lobby-grid">
      <div class="card join-card">
        <div class="card-title">${esc(t('scanToJoin'))}</div>
        <div class="qr-box" id="qr" onclick="openQrModal()" title="${esc(t('tapToZoom'))}"><span class="qr-hint">🔍 ${esc(t('tapToZoom'))}</span></div>
        <div class="muted" style="font-weight:800">${esc(t('roomCode'))}</div>
        <div class="room-code">${esc(NET.room)}</div>
        <div class="join-url"><input id="join-url" readonly value="${esc(joinUrl())}" onclick="this.select()"><button class="btn btn-ghost" style="padding:8px 12px" onclick="copyJoin(this)">${esc(t('copy'))}</button></div>
        <button class="btn btn-ghost" style="margin-top:10px" onclick="changeRoom()">↻ ${esc(t('newRoom'))}</button>
      </div>
      <div>
        <div class="card players-card">
          <div class="players-head">
            <div class="card-title">${esc(t('participants'))} <span class="gold" id="pcount">0</span></div>
            <span class="pill teal"><span class="dot pulse"></span>live</span>
          </div>
          <div class="player-chips" id="lobby-players"></div>
        </div>
        <div class="card settings">
          <div class="card-title">${esc(t('settings'))}</div>
          <div class="settings-grid">
            <div><div class="setting-label">${esc(t('context'))}</div>${optBtns('mode', [['school', t('school')], ['workshop', t('workshop')]])}</div>
            <div><div class="setting-label">${esc(t('dice'))}</div>${optBtns('dice', [['digital', '🎲 ' + t('digital')], ['physical', '✋ ' + t('physical')]])}</div>
            <div><div class="setting-label">${esc(t('timer'))}</div>${optBtns('timer', [[30, '30 ' + t('seconds')], [45, '45'], [60, '60'], [90, '90']])}</div>
            <div><div class="setting-label">${esc(t('insMode'))}</div>${optBtns('insMode', [['percent', t('insPercent')], ['fixed', t('insFixed')]])}</div>
            <div><div class="setting-label">${esc(t('showProbFull'))}</div>${optBtns('showProb', [[true, t('yes')], [false, t('no')]])}<div class="muted" style="font-size:12px;font-weight:700;margin-top:6px">${esc(t('showProbHint'))}</div></div>
            <div><div class="setting-label">${esc(t('revealSteps'))}</div>${optBtns('revealSteps', [[true, t('yes')], [false, t('no')]])}<div class="muted" style="font-size:12px;font-weight:700;margin-top:6px">${esc(t('revealStepsHint'))}</div></div>
            <div><div class="setting-label">${esc(t('events'))}</div>${optBtns('events', [['off', t('evOff')], ['some', t('evSome')], ['often', t('evOften')]])}</div>
            <div><div class="setting-label">${esc(t('bankOpt'))}</div>${optBtns('bank', [[true, t('on')], [false, t('off')]])}<div class="muted" style="font-size:12px;font-weight:700;margin-top:6px">${esc(t('bankHint', { s: BANK.saveRate * 100, l: BANK.loanRate * 100, m: BANK.maxLoan }))}</div></div>
            <div><div class="setting-label">${esc(t('confOpt'))}</div>${optBtns('conf', [[true, t('on')], [false, t('off')]])}</div>
            <div><div class="setting-label">${esc(t('quotesOpt'))}</div>${optBtns('quotes', [[true, t('on')], [false, t('off')]])}</div>
          </div>
          <div class="report-set">
            <div class="setting-label">📧 ${esc(t('reportEmail'))}</div>
            ${optBtns('autoReport', [[true, t('on')], [false, t('off')]])}
            <div class="muted" style="font-size:12px;font-weight:700;margin-top:6px">${esc(LX('Saat permainan selesai, laporan (ringkasan + CSV) dikirim otomatis ke email akun HOST: ', 'When the game ends, the report (summary + CSV) is emailed automatically to the HOST account: '))}<b>${esc((NET.api.user ? NET.api.user() : {}).email || '—')}</b></div>
          </div>
          <div class="setting-label" style="margin-top:16px">${esc(t('schedule'))}</div>
          ${scheduleHtml()}
        </div>
        <div class="start-row">
          <span class="muted" style="font-weight:800">${esc(t('startCapital', { c: fmt(START_CAPITAL) }))} • 15 ${esc(t('rounds'))}</span>
          <button class="btn btn-primary btn-xl" id="start-btn" onclick="startGame()">▶ ${esc(t('startGame'))}</button>
        </div>
      </div>
    </div>
  </div>`;
}

function renderQr() {
  const box = document.getElementById('qr');
  if (!box || !window.QRCode) return;
  box.querySelectorAll('img,canvas,table').forEach(n => n.remove());
  new QRCode(box, { text: joinUrl(), width: 232, height: 232, colorDark: '#071a3d', colorLight: '#ffffff', correctLevel: QRCode.CorrectLevel.M });
}

function openQrModal() {
  const m = document.createElement('div');
  m.className = 'modal';
  m.onclick = () => m.remove();
  const size = Math.min(window.innerWidth, window.innerHeight) * 0.68;
  m.innerHTML = `<div style="text-align:center">
    <div id="qr-big" style="background:#fff;padding:${Math.round(size * 0.05)}px;border-radius:24px;display:inline-block"></div>
    <div class="room-code" style="font-size:${Math.round(size * 0.1)}px;margin-top:14px">${esc(NET.room)}</div>
    <div class="muted" style="font-weight:800;font-size:18px">${esc(joinUrl())}</div></div>`;
  document.body.appendChild(m);
  new QRCode(m.querySelector('#qr-big'), { text: joinUrl(), width: Math.round(size), height: Math.round(size), colorDark: '#071a3d', colorLight: '#ffffff', correctLevel: QRCode.CorrectLevel.M });
}

function copyJoin(btn) {
  const url = joinUrl();
  const done = () => { btn.textContent = t('copied'); setTimeout(() => { btn.textContent = t('copy'); }, 1500); sfx.tap(); };
  const fallback = () => { document.getElementById('join-url').select(); document.execCommand('copy'); done(); };
  if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(url).then(done).catch(fallback); else fallback();
}

function refreshPlayers() {
  const list = document.getElementById('lobby-players');
  if (list) {
    const ps = playersArr();
    document.getElementById('pcount').textContent = ps.length;
    list.innerHTML = ps.length ? ps.map(p => `
      <div class="pchip ${H.presence[p.uid] ? '' : 'offline'}">
        <div class="avatar" style="background:${avatarColor(p.name)}">${esc(initials(p.name))}</div>
        <div class="pchip-name">${esc(p.name)}</div>
        <button class="kick" onclick="kickPlayer('${esc(p.uid)}')" title="✕">✕</button>
      </div>`).join('') : `<div class="empty-state"><div style="font-size:34px">📱</div><div style="font-weight:800;margin-top:6px">${esc(t('waitingPlayers'))}</div></div>`;
  }
  if (H.view === 'game') updatePlayersPanel();
}

// ---------- Game ----------
function gameSkeleton() {
  return `
  <div class="host-wrap wide">
    <div class="game-head" id="g-head"></div>
    <div class="game-grid">
      <div class="board-col">
        <div class="card board-card">
          <div class="board-frame" id="g-board"><canvas id="host-canvas"></canvas>
            <div id="g-dice" class="board-dice hidden">${diceHtml(118)}</div>
            <div id="g-overlay"></div><div id="g-banner"></div></div>
        </div>
      </div>
      <div class="side">
        <div class="card action-card" id="g-action"></div>
        <div class="card action-card" id="g-reach"></div>
        <div class="card action-card players-card"><div class="card-title" style="font-size:16px;display:flex;justify-content:space-between"><span>${esc(t('participants'))}</span><span class="muted" style="font-size:12px">${esc(H.settings.bank ? t('netWorth') : t('capital'))} • 🧠 ${esc(t('dqShort'))}</span></div><div class="plist" id="g-players"></div></div>
      </div>
    </div>
    <div class="casino" id="g-trend"></div>
  </div>`;
}

const phaseLabel = () => ({ BETTING: t('phBetting'), CLOSED: t('phClosed'), ROLLING: t('phRolling'), REVEAL_D1: t('phReveal'), MOVING: t('phMoving'), RESULT: t('phResult') }[H.phase] || '');

function updateGame() {
  const head = document.getElementById('g-head');
  if (!head) return;
  const pillCls = { BETTING: 'teal', CLOSED: 'gold', ROLLING: 'gold', REVEAL_D1: 'gold', MOVING: 'gold', RESULT: 'sky' }[H.phase];
  const r = H.rules || rulesForRound(H.round || 1);
  head.innerHTML = `
    <div style="display:flex;align-items:center;gap:16px;flex-wrap:wrap">
      <div class="round-box"><span class="lbl">${esc(t('round'))}</span><span class="val">${H.round}<span class="muted" style="font-size:22px"> / ${H.maxRounds}</span></span></div>
      <span class="pill ${pillCls}"><span class="dot ${H.phase === 'BETTING' ? 'pulse' : ''}"></span>${esc(phaseLabel())}</span>
      <span class="pill">🎰 ${esc(t('rulesNow', { min: r.minBet, max: r.maxBet, s: r.maxBetsPerRound }))}</span>
      ${H.rules && H.rules.event ? `<span class="pill gold event-pill">📰 ${esc(eventTitle(H.rules.event))}</span>` : ''}
      <span class="pill">${esc(t('roomLocked'))}</span>
    </div>
    <div style="display:flex;align-items:center;gap:16px">
      ${H.die1 && H.die2 && ['MOVING', 'RESULT'].includes(H.phase) ? `<div class="dice-row"><div class="die">${H.die1}</div><div class="die">${H.die2}</div><span class="big-num">= ${H.die1 + H.die2}</span></div>` : ''}
      <div class="timer" id="g-timer"></div>
    </div>`;
  updateActionPanel();
  updateReachPanel();
  updatePlayersPanel();
  updateOverlay();
  updateDice();
  updateTrend();
  drawHostBoard();
}

function updateDice() {
  const wrap = document.getElementById('g-dice');
  if (!wrap) return;
  const show = ['ROLLING', 'REVEAL_D1', 'MOVING'].includes(H.phase);
  wrap.classList.toggle('hidden', !show);
  if (!show) { H.dicePrev = H.phase; wrap.classList.remove('fade'); return; }
  diceSync(wrap, H.phase, H.die1, H.die2, H.dicePrev);
  H.dicePrev = H.phase;
  if (H.phase === 'MOVING') setTimeout(() => { if (H.phase === 'MOVING') wrap.classList.add('fade'); }, 900);
  else wrap.classList.remove('fade');
}

function updateActionPanel() {
  const el = document.getElementById('g-action');
  if (!el) return;
  const ps = Object.values(H.players);
  const lockedN = ps.filter(p => p.bet && p.bet.locked).length;
  const en = LANG === 'en';
  let html = '';
  if (H.phase === 'BETTING') {
    html = `<div class="phase-title">${esc(t('phBetting'))}</div>
      <p class="card-sub">${esc(t('lockedCount', { n: lockedN, t: ps.length }))}</p>
      <button id="g-primary" class="btn btn-primary btn-block btn-xl" style="margin-top:12px" onclick="${H.settings.dice === 'digital' ? 'rollDigital()' : 'closeBets()'}">${esc(H.settings.dice === 'digital' ? t('closeAndRoll') : t('closeBets'))}</button>`;
  } else if (H.phase === 'CLOSED') {
    html = H.settings.dice === 'digital'
      ? `<div class="phase-title">${esc(t('phClosed'))}</div><button id="g-primary" class="btn btn-primary btn-block btn-xl" style="margin-top:10px" onclick="rollDigital()">🎲 ${en ? 'Roll dice' : 'Lempar dadu'}</button>`
      : `<div class="phase-title">${esc(t('enterDie1'))}</div><div class="die-pick">${[1, 2, 3, 4, 5, 6].map(v => `<button onclick="setDie1(${v})">${v}</button>`).join('')}</div>`;
  } else if (H.phase === 'ROLLING') {
    html = `<div class="phase-title">🎲 ${esc(t('phRolling'))}…</div>`;
  } else if (H.phase === 'REVEAL_D1') {
    html = H.settings.dice === 'digital'
      ? `<div class="phase-title">${esc(t('phReveal'))}…</div><p class="card-sub">${esc(t('die1Is', { d: H.die1 }))}</p>`
      : `<div class="phase-title">${esc(t('enterDie2'))}</div><p class="card-sub">${esc(t('die1Is', { d: H.die1 }))}</p><div class="die-pick">${[1, 2, 3, 4, 5, 6].map(v => `<button onclick="setDie2(${v})">${v}</button>`).join('')}</div>`;
  } else if (H.phase === 'MOVING') {
    html = `<div class="phase-title">${esc(t('phMoving'))}…</div><p class="card-sub">🎲 ${H.die1} + ${H.die2} = ${H.die1 + H.die2}</p>`;
  } else if (H.phase === 'RESULT') {
    const last = H.round >= H.maxRounds;
    const nextRules = !last && rulesForRound(H.round + 1);
    const willChange = nextRules && ['minBet', 'maxBet', 'chipStep', 'maxBetsPerRound'].some(k => nextRules[k] !== H.rules[k]);
    html = `<div class="phase-title">${esc(t('phResult'))}</div>
      ${willChange ? `<div class="pill gold" style="margin-top:6px;white-space:normal">⚡ ${esc(t('round'))} ${H.round + 1}: ${esc(t('rulesNow', { min: nextRules.minBet, max: nextRules.maxBet, s: nextRules.maxBetsPerRound }))}</div>` : ''}
      <button class="btn btn-primary btn-block btn-xl" style="margin-top:10px" onclick="continueGame()">${esc(last ? t('seeFinal') : t('nextRound', { n: H.round + 1 }))}</button>`;
  }
  el.innerHTML = html;
}

function updateReachPanel() {
  const el = document.getElementById('g-reach');
  if (!el) return;
  if (H.phase === 'RESULT' || H.phase === 'MOVING') { el.classList.add('hidden'); return; }
  el.classList.remove('hidden');
  const { byChar } = reachable(H.pawnPos);
  const rank = x => ({ animal: 0, safe: 1, risk: 2 }[x.char.type]);
  const items = Object.values(byChar).sort((a, b) => rank(a) - rank(b) || (a.char.leverage || 0) - (b.char.leverage || 0));
  const possible = s => H.phase !== 'REVEAL_D1' || (s > H.die1 && s <= H.die1 + 6);
  el.innerHTML = `<div class="card-title" style="font-size:16px">${esc(t('reachTitle'))}</div>
    <div class="reach-list">${items.map(it => {
      const risk = it.char.type === 'risk', safe = it.char.type === 'safe';
      const anyPossible = it.steps.some(possible);
      return `<div class="reach-item ${risk ? 'risk' : ''} ${safe ? 'safe' : ''}" style="${anyPossible ? '' : 'opacity:.3'}">
        <img class="art" src="${artSrc(it.c)}" alt="">
        <div class="reach-name">${esc(charName(it.c))}</div>
        <span class="lev ${risk ? 'risk' : ''} ${safe ? 'safe' : ''} ${levOf(it.c, H.rules) > (it.char.leverage || 0) ? 'boost' : ''}">${(it.char.type === 'risk' ? '−' + Math.round(it.char.uninsuredLoss * 100) + '%' : it.char.type === 'safe' ? 'REFUND' : '×' + levOf(it.c, H.rules))}</span>
        ${H.settings.revealSteps ? `<div class="steps" style="justify-content:center">${it.steps.map(s => `<span class="step ${possible(s) ? '' : 'off'}">${s}</span>`).join('')}</div>` : ''}
        ${H.settings.showProb ? `<div class="reach-meta">${Math.round(it.prob * 1000) / 10}%</div>` : ''}
      </div>`;
    }).join('')}</div>`;
}

function updatePlayersPanel() {
  const el = document.getElementById('g-players');
  if (!el) return;
  el.innerHTML = ranked().map((p, i) => {
    const last = p.ledger[p.ledger.length - 1];
    let st = '';
    const dq = p.ledger.length >= 2 ? analyzeDeep(p.ledger).dq : null;
    const dqCls = dq == null ? '' : dq >= 65 ? 'good' : dq >= 45 ? 'mid' : 'low';
    const bankTxt = (p.savings || p.loan) ? `<div class="pbank">🏦 ${fmt(p.savings || 0)}${p.loan ? ` • <span class="neg">−${fmt(p.loan)}</span>` : ''}</div>` : '';
    if (H.rules && !canStillPlay(p) && H.phase !== 'RESULT') st = `<span class="st muted">${esc(t('broke'))}</span>`;
    else if (H.phase === 'BETTING') st = p.bet && p.bet.locked ? `<span class="st pos">✓ ${esc(t('locked'))}</span>` : `<span class="st muted">${esc(t('choosing'))}</span>`;
    else if (H.phase === 'RESULT' && last && last.round === H.round) st = `<span class="st ${last.net > 0 ? 'pos' : last.net < 0 ? 'neg' : 'muted'}">${signed(last.net)}</span>`;
    else if (p.bet && p.bet.locked) st = `<span class="st muted">🔒</span>`;
    return `<div class="prow ${H.presence[p.uid] ? '' : 'offline'}">
      <span class="muted" style="width:22px;font-weight:900">${i + 1}</span>
      <div class="avatar" style="width:28px;height:28px;font-size:12px;background:${avatarColor(p.name)}">${esc(initials(p.name))}</div>
      <span class="nm">${esc(p.name)}${p.team ? `<small class="pteam">👥 ${esc(p.team)}</small>` : ''}${bankTxt}</span>
      <span class="cap">${fmt(netWorth(p))}</span>
      <span class="dq ${dqCls}" title="${esc(t('dqShort'))}">${dq == null ? '—' : Math.round(dq) + '%'}</span>${st}
    </div>`;
  }).join('') || `<div class="muted">—</div>`;
  const sub = document.querySelector('#g-action .card-sub');
  if (sub && H.phase === 'BETTING') {
    const ps = Object.values(H.players);
    sub.textContent = t('lockedCount', { n: ps.filter(p => p.bet && p.bet.locked).length, t: ps.length });
  }
}

function updateOverlay() {
  const el = document.getElementById('g-overlay'), ban = document.getElementById('g-banner');
  if (ban) {
    let b = '';
    if (H.phase === 'BETTING' && H.rulesChanged) b += `<div class="rules-banner">${esc(t('rulesChanged'))}<small>${esc(t('rulesNow', { min: H.rules.minBet, max: H.rules.maxBet, s: H.rules.maxBetsPerRound }))}</small></div>`;
    if (H.phase === 'BETTING' && H.rules && H.rules.event) b += `<div class="event-banner"><span class="eb-k">📰 ${esc(t('breaking'))}</span><b>${esc(eventTitle(H.rules.event))}</b><small>${esc(eventDesc(H.rules.event))}</small></div>`;
    ban.innerHTML = b ? `<div class="banner-stack">${b}</div>` : '';
  }
  if (!el) return;
  if (H.phase !== 'RESULT' || !H.lastLanded) { el.innerHTML = ''; return; }
  const { c, tile } = H.lastLanded;
  const ch = CHARACTERS[c];
  const risk = ch.type === 'risk', safe = ch.type === 'safe';
  const winners = Object.values(H.players).map(p => ({ p, r: p.ledger[p.ledger.length - 1] })).filter(x => x.r && x.r.round === H.round && x.r.net > 0).sort((a, b) => b.r.net - a.r.net);
  el.innerHTML = `<div class="result-stack"><div class="result-overlay ${risk ? 'risk' : ''} ${safe ? 'safe' : ''}">
    <img class="art" src="${artSrc(c)}" alt="">
    <div style="min-width:0">
      <div class="muted" style="font-weight:800">${esc(t('landedOn'))} #${tile}</div>
      <div style="font:800 30px/1.1 var(--font-head)">${esc(charName(c))} <span class="lev ${risk ? 'risk' : ''} ${safe ? 'safe' : ''}" style="font-size:18px;vertical-align:middle">${risk ? '−' + Math.round(ch.uninsuredLoss * 100) + '%' : safe ? 'REFUND' : '×' + ch.leverage}</span></div>
      ${risk ? `<div class="neg" style="font-weight:800">${esc(t('eelHit'))}</div>` : safe ? `<div style="font-weight:800;color:var(--teal)">${esc(t('safeHit'))}</div>` : (winners.length ? `<div class="pos" style="font-weight:800;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">🏆 ${winners.slice(0, 3).map(w => esc(w.p.name) + ' ' + signed(w.r.net)).join(' • ')}</div>` : '')}
    </div></div>${H.round < H.maxRounds ? nextStripHtml(tile) : ''}</div>`;
}

// ---------- Casino-style trend board ----------
function updateTrend() {
  const el = document.getElementById('g-trend');
  if (!el) return;
  const tr = H.trend;
  const n = tr.length;
  const beads = Array.from({ length: H.maxRounds }, (_, i) => {
    const r = tr[i];
    if (!r) return `<div class="bead empty"><span>${i + 1}</span></div>`;
    const risk = CHARACTERS[r.c].type === 'risk', safe = CHARACTERS[r.c].type === 'safe';
    return `<div class="bead ${risk ? 'risk' : ''} ${safe ? 'safe' : ''} ${r.sum <= 6 ? 'lo' : r.sum >= 8 ? 'hi' : 'sev'}" title="R${r.round}">
      <img src="${artSrc(r.c)}" alt=""><b>${r.sum}</b><small>${r.d1}·${r.d2}</small></div>`;
  }).join('');
  const hitCount = {};
  tr.forEach(r => { hitCount[r.c] = (hitCount[r.c] || 0) + 1; });
  const maxHit = Math.max(1, ...Object.values(hitCount));
  const hits = Object.keys(CHARACTERS).map(c => `<div class="hit ${CHARACTERS[c].type === 'risk' ? 'risk' : CHARACTERS[c].type === 'safe' ? 'safe' : ''}"><img src="${artSrc(c)}" alt=""><div class="hb"><i style="height:${(hitCount[c] || 0) / maxHit * 100}%"></i></div><b>${hitCount[c] || 0}</b></div>`).join('');
  const totCount = {};
  tr.forEach(r => { totCount[r.sum] = (totCount[r.sum] || 0) + 1; });
  const maxTot = Math.max(1, ...Object.values(totCount), n * 6 / 36);
  const tots = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(s => {
    const exp = n * DICE_WAYS[s] / 36;
    return `<div class="tot"><div class="tb"><i style="height:${(totCount[s] || 0) / maxTot * 100}%"></i>${n ? `<em style="bottom:${exp / maxTot * 100}%"></em>` : ''}</div><b>${s}</b><small>${totCount[s] || 0}</small></div>`;
  }).join('');
  const lo = tr.filter(r => r.sum <= 6).length, sev = tr.filter(r => r.sum === 7).length, hi = tr.filter(r => r.sum >= 8).length;
  el.innerHTML = `
    <div class="casino-head"><span>${esc(t('trendTitle'))}</span><span class="muted">${n} / ${H.maxRounds} ${esc(t('rounds'))}</span></div>
    <div class="beads">${beads}</div>
    <div class="casino-grid">
      <div><div class="casino-sub">${esc(t('hits'))}</div><div class="hits">${hits}</div></div>
      <div><div class="casino-sub">${esc(t('totals'))} <span class="muted">— ${esc(t('expected'))} ┄</span></div><div class="tots">${tots}</div>
        <div class="lohi"><span class="lo">${esc(t('small'))}: <b>${lo}</b></span><span class="sev">${esc(t('seven'))}: <b>${sev}</b></span><span class="hi">${esc(t('bigT'))}: <b>${hi}</b></span></div></div>
    </div>
    <div class="fallacy">💡 ${esc(t('fallacy'))}</div>`;
}

function drawHostBoard() {
  const cv = document.getElementById('host-canvas');
  if (!cv) return;
  drawBoard(cv, { pawnPos: H.animPos !== null ? H.animPos : H.pawnPos, phase: H.phase, die1: H.die1, moving: H.phase === 'MOVING',
    zoom: ['BETTING', 'CLOSED', 'ROLLING', 'REVEAL_D1', 'MOVING'].includes(H.phase), showSteps: H.settings.revealSteps !== false });
}
boardRedrawers.add(() => drawHostBoard());
window.addEventListener('resize', () => drawHostBoard());

// ---------- Table rules mid-game (applies from next round) ----------
function openRulesModal() {
  const r = rulesForRound(H.round + 1);
  const m = document.createElement('div');
  m.className = 'modal';
  m.innerHTML = `<div class="modal-card" onclick="event.stopPropagation()">
    <div class="card-title">⚙️ ${esc(t('table'))} — ${esc(t('fromRound'))} ${H.round + 1}</div><p class="card-sub">${esc(t('rulesNext'))}</p>
    <div class="rules-grid">
      <div class="field"><label>${esc(t('minBet'))}</label><input id="r-min" type="number" step="10" min="10" value="${r.minBet}"></div>
      <div class="field"><label>${esc(t('maxBet'))}</label><input id="r-max" type="number" step="10" min="10" value="${r.maxBet}"></div>
      <div class="field"><label>${esc(t('chipStep'))}</label><select id="r-step">${[10, 20, 50, 100].map(v => `<option ${r.chipStep === v ? 'selected' : ''}>${v}</option>`).join('')}</select></div>
      <div class="field"><label>${esc(t('slots'))}</label><select id="r-slots">${[1, 2, 3].map(v => `<option ${r.maxBetsPerRound === v ? 'selected' : ''}>${v}</option>`).join('')}</select></div>
    </div>
    <div style="display:flex;gap:10px;justify-content:flex-end;margin-top:16px">
      <button class="btn btn-ghost" onclick="this.closest('.modal').remove()">${esc(t('cancel'))}</button>
      <button class="btn btn-primary" onclick="saveRulesModal(this)">${esc(t('save'))}</button>
    </div></div>`;
  m.onclick = () => m.remove();
  document.body.appendChild(m);
}
function saveRulesModal(btn) {
  const n = id => parseInt(document.getElementById(id).value, 10);
  const minBet = Math.max(10, n('r-min') || 10);
  const row = { from: H.round + 1, minBet, maxBet: Math.max(minBet, n('r-max') || 150), chipStep: n('r-step') || 10, maxBetsPerRound: n('r-slots') || 1 };
  H.schedule = H.schedule.filter(s => s.from !== row.from);
  H.schedule.push(row);
  saveSettings();
  btn.closest('.modal').remove();
  updateActionPanel();
  toast(t('rulesNext'), 'ok');
}

// ---------- Report ----------
function reportHtml() {
  const rk = ranked();
  const workshop = H.settings.mode === 'workshop';
  const medals = ['🥇', '🥈', '🥉'];
  const podOrder = [1, 0, 2].filter(i => rk[i]);
  return `<div class="host-wrap">
    <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap">
      <div><div class="card-title" style="font-size:30px">🏁 ${esc(t('finalTitle'))}</div><p class="card-sub">${esc(NET.room)} • ${H.round} ${esc(t('rounds'))}</p></div>
      <div style="display:flex;gap:10px;flex-wrap:wrap"><button class="btn btn-ghost" onclick="window.print()">🖨 ${esc(t('printAll'))}</button><button class="btn btn-ghost" onclick="exportCsv()">📥 ${esc(t('csv'))}</button><button class="btn btn-ghost" onclick="sendReport()">📧 ${esc(t('sendReport'))}</button><button class="btn btn-primary" onclick="playAgain()">↻ ${esc(t('playAgain'))}</button></div>
    </div>
    <div class="podium">${podOrder.map(i => {
      const p = rk[i];
      return `<div class="pod ${i === 0 ? 'first' : ''}"><div class="medal">${medals[i]}</div>
        <div class="avatar" style="margin:6px auto;width:54px;height:54px;font-size:22px;background:${avatarColor(p.name)}">${esc(initials(p.name))}</div>
        <div style="font:800 20px var(--font-head)">${esc(p.name)}</div>
        <div class="gold big-num">${fmt(netWorth(p))}</div><div class="muted" style="font-weight:800">${signed(netWorth(p) - START_CAPITAL)}</div></div>`;
    }).join('')}</div>
    <div class="card card-pad" style="overflow:auto">
      <table class="rep"><thead><tr><th>#</th><th>${esc(t('thName'))}</th><th class="r">${esc(t('thCap'))}</th><th class="r">${esc(t('thGrowth'))}</th><th class="r">EV ✓</th><th class="r">${esc(t('thRisk'))}</th><th>${esc(t('thArch'))}</th><th></th></tr></thead>
      <tbody>${rk.map((p, i) => {
        const a = analyzeDeep(p.ledger);
        const g = (netWorth(p) - START_CAPITAL) / START_CAPITAL * 100;
        return `<tr><td class="gold" style="font-weight:900">${i + 1}</td><td style="font-weight:800">${esc(p.name)}${p.team ? `<div class="pteam">👥 ${esc(p.team)}</div>` : ''}</td>
          <td class="r" style="font-weight:900">${fmt(netWorth(p))}${p.savings || p.loan ? `<div class="pbank">🏦 ${fmt(p.savings || 0)}${p.loan ? ` • −${fmt(p.loan)}` : ''}</div>` : ''}</td><td class="r ${g >= 0 ? 'pos' : 'neg'}">${g >= 0 ? '+' : ''}${g.toFixed(1)}%</td>
          <td class="r">${a.dq == null ? '—' : Math.round(a.dq) + '%'}</td><td class="r">${(a.avgStake || 0).toFixed(1)}%</td>
          <td><span class="arch" style="background:${ARCH[a.key].color}22;color:${ARCH[a.key].color};border:1px solid ${ARCH[a.key].color}66">${esc(archName(a.key))}</span></td>
          <td><button class="btn btn-ghost" style="padding:7px 12px;white-space:nowrap" onclick="openPlayerDetail('${esc(p.uid)}')">🧠 ${esc(t('detail'))}${workshop ? ' + 🧭' : ''}</button></td></tr>`;
      }).join('')}</tbody></table>
    </div>
    <div id="print-area" class="print-only">${rk.map(p => playerDetailHtml(p, true)).join('')}</div>
  </div>`;
}

function playerDetailHtml(p, forPrint = false) {
  const a = analyzeDeep(p.ledger);
  const astro = H.settings.mode === 'workshop' ? astroProfile(p) : null;
  return `<div class="detail ${forPrint ? 'print-page' : ''}">
    <div style="display:flex;align-items:center;gap:12px;margin-bottom:10px">
      <div class="avatar" style="width:46px;height:46px;font-size:18px;background:${avatarColor(p.name)}">${esc(initials(p.name))}</div>
      <div><div style="font:800 22px var(--font-head)">${esc(p.name)}</div><div class="muted" style="font-weight:800">${fmt(netWorth(p))} pts • ${signed(netWorth(p) - START_CAPITAL)}${p.team ? ' • 👥 ' + esc(p.team) : ''}</div></div>
    </div>
    <div class="ast-title">${esc(t('analysisTitle'))}</div>
    ${insightReport(p.ledger, { audience: H.settings.mode === 'workshop' ? 'adult' : 'student' })}
    <div class="ast-title" style="margin-top:14px">📋 ${esc(t('history'))}</div>
    ${historyTableHtml(p.ledger)}
    ${astro ? `<div class="ast-title" style="margin-top:14px">${esc(t('myAstro'))}</div>${astroHtml(astro, a.lean || 0)}` : ''}
  </div>`;
}

function openPlayerDetail(uid) {
  const p = H.players[uid];
  if (!p) return;
  const m = document.createElement('div');
  m.className = 'modal';
  m.innerHTML = `<div class="modal-card wide" onclick="event.stopPropagation()">${playerDetailHtml(p)}
    <div style="display:flex;justify-content:flex-end;margin-top:14px"><button class="btn btn-ghost" onclick="this.closest('.modal').remove()">${esc(t('close'))}</button></div></div>`;
  m.onclick = () => m.remove();
  document.body.appendChild(m);
}

function reportRows() {
  return ranked().map((p, i) => {
    const a = analyzeDeep(p.ledger);
    const { city } = splitCityTime(p.birthCity);
    return {
      rank: i + 1, name: p.name, team: p.team || '', email: p.email || '', cash: p.capital, savings: p.savings || 0, loan: p.loan || 0,
      netWorth: netWorth(p), growth: +((netWorth(p) - START_CAPITAL) / START_CAPITAL * 100).toFixed(1),
      dq: a.dq == null ? '' : Math.round(a.dq), avgRisk: +(a.avgStake || 0).toFixed(1), longshot: Math.round(a.longshot || 0),
      conformity: a.conformity == null ? '' : Math.round(a.conformity), speed: a.speed == null ? '' : a.speed,
      confidence: a.confAvg == null ? '' : Math.round(a.confAvg), realChance: a.expHit == null ? '' : Math.round(a.expHit),
      luck: Math.round(a.luck || 0), archetype: archName(a.key), birthDate: p.birthDate || '', birthCity: city
    };
  });
}
const CSV_COLS = [['rank', 'Rank'], ['name', 'Name'], ['team', 'Team members'], ['email', 'Email'], ['cash', 'Cash'], ['savings', 'Savings'], ['loan', 'Loan'], ['netWorth', 'Net worth'], ['growth', 'Growth %'],
  ['dq', 'Decision quality (EV) %'], ['avgRisk', 'Avg risk %'], ['longshot', 'Longshot %'], ['conformity', 'Conformity %'], ['speed', 'Median decide sec'],
  ['confidence', 'Avg confidence %'], ['realChance', 'Real chance %'], ['luck', 'Luck vs skill'], ['archetype', 'Archetype'], ['birthDate', 'Birth date'], ['birthCity', 'Birth city']];
function csvText() {
  const rows = [CSV_COLS.map(c => c[1])].concat(reportRows().map(r => CSV_COLS.map(c => r[c[0]])));
  return rows.map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
}
function exportCsv() {
  const el = document.createElement('a');
  el.href = URL.createObjectURL(new Blob(['\ufeff' + csvText()], { type: 'text/csv;charset=utf-8' }));
  el.download = `CashinoRoyale_${NET.room}.csv`;
  el.click();
}

// Email report through the CASHINO ROYALE Apps Script (apps-script/Code.gs). The script checks the host's
// Google sign-in token and sends only to that host's own verified address.
async function sendReport(auto = false) {
  const u = NET.api.user ? NET.api.user() : null;
  if (NET.mode !== 'firebase' || !u || u.anon) { if (!auto) toast(t('reportNeedUrl'), 'bad'); return; }
  const url = REPORT_URL, to = u.email;
  const payload = {
    type: 'report', idToken: await NET.api.idToken(),
    app: 'CASHINO ROYALE', room: NET.room, lang: LANG, rounds: H.round, mode: H.settings.mode,
    date: new Date().toISOString(), players: reportRows(), csv: csvText(),
    trend: H.trend.map(r => ({ round: r.round, dice: r.d1 + '+' + r.d2, asset: charName(r.c) }))
  };
  try {
    await fetch(url, { method: 'POST', mode: 'no-cors', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(payload) });
    toast(t('reportSent', { e: to }), 'ok');
  } catch (e) { toast('Email: ' + (e.message || e), 'bad'); }
}

// Wisdom card (every 3 rounds)
function openQuote(i) {
  closeQuote();
  const m = document.createElement('div');
  m.className = 'modal quote-modal'; m.id = 'quote-modal';
  m.innerHTML = `<div class="flip-card"><div class="flip-in"><div class="flip-back"><img src="assets/emblem.webp" alt=""><span>CASHINO ROYALE</span></div><div class="flip-front">${quoteCardHtml(i)}<div class="muted" style="font-size:12px;font-weight:800;margin-top:10px">${esc(t('tapClose'))}</div></div></div></div>`;
  m.onclick = closeQuote;
  document.body.appendChild(m);
  setTimeout(() => m.classList.add('flipped'), 80);
  sfx.rulesChange();
}
function closeQuote() { const m = document.getElementById('quote-modal'); if (m) m.remove(); }

// =====================================================================
// Boot
// =====================================================================
async function hostBoot() {
  Music.setRole('host');
  let snap = null;
  try { snap = JSON.parse(localStorage.getItem('dbooming_host_snapshot') || 'null'); } catch (e) {}
  if (snap && snap.room && snap.phase && !['LOBBY', 'ENDED'].includes(snap.phase) && Date.now() - (snap.savedAt || 0) < 6 * 3600 * 1000) {
    let meta = null;
    try { NET.room = snap.room; meta = await NET.api.get(R('meta')); } catch (e) {}
    if (meta && meta.hostUid === NET.uid) {
      const root = document.getElementById('host-app');
      root.innerHTML = hostTopbar() + `<div class="host-wrap"><div class="banner" style="margin-top:40px">
        <div style="font-weight:800">${esc(t('resumeQ', { r: snap.room, n: snap.round }))}</div>
        <div style="display:flex;gap:10px"><button class="btn btn-ghost" id="rs-no">${esc(t('discard'))}</button><button class="btn btn-primary" id="rs-yes">${esc(t('resume'))}</button></div></div></div>`;
      document.getElementById('rs-yes').onclick = () => resumeSnapshot(snap);
      document.getElementById('rs-no').onclick = async () => { clearSnapshot(); await hostOpenRoom(newRoomCode()); renderHost(); };
      return;
    }
    clearSnapshot();
  }
  await hostOpenRoom(newRoomCode());
  renderHost();
}
