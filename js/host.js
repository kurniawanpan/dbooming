/* CASHINO ROYALE — HOST (facilitator / projector screen) */
'use strict';

// Apps Script web app (CASHINO ROYALE Report) that emails the end-of-game report
const REPORT_URL = 'https://script.google.com/macros/s/AKfycbx_zPyaunt1xW5s6FOECPANvv-hdcOrTmcRSHyGPV2O5nSYuT8VHozIOBjDjPzNokQ/exec';
const DEFAULT_SETTINGS = { mode: 'school', dice: 'digital', timer: 45, showProb: true, revealSteps: true, insMode: 'percent', events: 'some', bank: true, conf: true, quotes: true, trial: false, ai: false, reportUrl: REPORT_URL, autoReport: true };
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
  unsubs: [], betUnsub: null, timerInt: null, animPos: null, view: null, dicePrev: null,
  trialNo: 0, scripted: null, lesson: null, realStart: false,
  demo: false, demoSaved: null, paused: false, pausedLeft: 0, botTimers: []
};
const roundKey = () => H.trialNo ? 't' + H.trialNo : 'r' + H.round;
const digitalDice = () => Boolean(H.trialNo) || H.settings.dice === 'digital';
const showOpt = k => Boolean(H.trialNo) || H.settings[k] !== false;
const lastRow = p => H.trialNo ? p.trialLast : p.ledger[p.ledger.length - 1];

try { Object.assign(H.settings, JSON.parse(localStorage.getItem('dbooming_host_settings') || '{}')); } catch (e) {}
H.settings.reportUrl = REPORT_URL;
if (H.settings.autoReport == null) H.settings.autoReport = true;
try { const sc = JSON.parse(localStorage.getItem('dbooming_host_schedule') || 'null'); if (Array.isArray(sc) && sc.length) H.schedule = sc; } catch (e) {}
const saveSettings = () => { if (H.demo) return; try { localStorage.setItem('dbooming_host_settings', JSON.stringify(H.settings)); localStorage.setItem('dbooming_host_schedule', JSON.stringify(H.schedule)); } catch (e) {} };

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
  H.unsubs.push(NET.api.on(R('presence'), v => { H.presence = Object.assign(v || {}, botPresence()); refreshPlayers(); }));
  H.unsubs.push(NET.api.on(R('narrative'), v => { H.narr = v || {}; }));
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

// Players this host can still take into games (kuota left). MAIN HOST: no limit
const hostCap = () => NET.isAdmin ? Infinity : leftOf(NET.hostRec);
function setRoomFull(full) {
  if (H.roomFull === full) return;
  H.roomFull = full;
  NET.api.update(R('meta'), { full }).catch(() => {});
}

function onRoster(v) {
  const roster = v || {};
  const active = H.phase !== 'LOBBY';
  const cap = hostCap();
  const realN = () => Object.values(H.players).filter(p => !p.bot).length;
  // newcomers in the order they joined, so the first ones in get the seats
  const entries = Object.entries(roster).sort((a, b) => ((a[1] && a[1].joinedAt) || 0) - ((b[1] && b[1].joinedAt) || 0));
  for (const [uid, r] of entries) {
    if (!r || typeof r !== 'object') continue;
    const name = String(r.name || 'Pemain').slice(0, 40);
    if (!H.players[uid]) {
      if (active) { // room locked once the game has started
        NET.api.remove(R('roster/' + uid)).catch(() => {});
        toast(t('lateRejected', { n: name }));
        continue;
      }
      if (realN() >= cap) { // package limit reached for this game
        NET.api.remove(R('roster/' + uid)).catch(() => {});
        toast(fill(LX('{n} tidak bisa masuk: sisa kuota Anda {c} pemain. Tambah kuota supaya lebih banyak pemain bisa ikut.', '{n} could not join: you have player quota for {c}. Add quota so more players can join.'), { n: name, c: cap }), 'bad');
        continue;
      }
      H.players[uid] = {
        uid, name, email: String(r.email || '').slice(0, 80), birthDate: r.birthDate || '', birthCity: String(r.birthCity || '').slice(0, 60),
        joinedAt: r.joinedAt || Date.now(), capital: START_CAPITAL, savings: 0, loan: 0, ledger: [], bet: null, lockSec: null,
        team: String(r.team || '').slice(0, 120), aiOk: r.aiOk === true, topic: r.topic ? String(r.topic).slice(0, 12) : ''
      };
      sfx.join();
      toast(t('joinedToast', { n: name }), 'ok');
    } else {
      H.players[uid].name = name;
      H.players[uid].team = String(r.team || '').slice(0, 120);
      if (r.topic) H.players[uid].topic = String(r.topic).slice(0, 12);
      const wasOk = H.players[uid].aiOk;
      H.players[uid].aiOk = r.aiOk === true;
      // consent given after the game ended → write that player's story now
      if (H.phase === 'ENDED' && H.players[uid].aiOk && !wasOk) requestNarrative(H.players[uid]);
    }
  }
  for (const uid of Object.keys(H.players)) if (!roster[uid] && !H.players[uid].bot) delete H.players[uid];
  setRoomFull(realN() >= cap);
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
  return NET.api.set(R('config'), { mode: st.mode, showProb: st.showProb, revealSteps: st.revealSteps, dice: st.dice, insMode: st.insMode, bank: st.bank, conf: st.conf, events: st.events, quotes: st.quotes, trial: Boolean(st.trial), ai: Boolean(st.ai), maxRounds: H.maxRounds, lang: LANG });
}

function publishGame(extra = {}) {
  const g = {
    round: H.round, roundKey: roundKey(), trial: H.trialNo || null, realStart: H.realStart || null, lesson: H.lesson || null, maxRounds: H.maxRounds, phase: H.phase, pawnPos: H.pawnPos,
    die1: H.die1, die2: H.die2, timerEndsAt: H.timerEndsAt, roundStartAt: H.roundStart, rules: H.rules, rulesChanged: H.rulesChanged, prevRules: H.prevRules || null, demo: H.demo || null, paused: H.paused || null, ...extra
  };
  return NET.api.set(R('game'), g).catch(e => console.warn('publish game', e));
}

const standings = () => ranked().map((p, i) => ({ rank: i + 1, uid: p.uid, name: p.name, capital: netWorth(p), cash: p.capital }));
// Phones only receive the top 10; each phone reads its own rank from its scores entry (keeps traffic small in big games)
const TOP_N = 10;
const topStandings = (all = standings()) => all.slice(0, TOP_N);
const rankMap = (all = standings()) => Object.fromEntries(all.map(s => [s.uid, s.rank]));

function publishResults() {
  const all = standings(), rk = rankMap(all);
  const upd = { standings: topStandings(all) };
  for (const p of Object.values(H.players)) {
    const last = lastRow(p);
    const fresh = Boolean(last) && (H.trialNo ? last.trial === H.trialNo : last.round === H.round);
    upd['scores/' + p.uid] = { capital: p.capital, savings: p.savings || 0, loan: p.loan || 0, round: H.round, trial: H.trialNo || null, net: fresh ? last.net : 0, note: fresh ? last.note : null, intS: fresh ? last.intS : 0, intL: fresh ? last.intL : 0, rank: rk[p.uid] || null, worth: netWorth(p), det: fresh ? { bets: clean(last.bets) || {}, ins: Object.keys(last.insurance || {}).filter(k => last.insurance[k]), save: last.save || 0, borrow: last.borrow || 0 } : null };
    if (fresh && !H.trialNo) upd['ledger/' + p.uid + '/r' + H.round] = last;
  }
  return NET.api.update(R(), upd).catch(e => console.warn('publish results', e));
}

function saveSnapshot() {
  if (H.trialNo || H.demo) return; // practice rounds and Mode Coba are not resumable
  try {
    const players = {};
    for (const [uid, p] of Object.entries(H.players)) players[uid] = { ...p, bet: null, lockSec: null };
    localStorage.setItem('dbooming_host_snapshot', JSON.stringify({
      room: NET.room, phase: H.phase, round: H.round, pawnPos: H.pawnPos, settings: H.settings, schedule: H.schedule,
      players, trend: H.trend, gameId: H.gameId, savedAt: Date.now()
    }));
  } catch (e) {}
}
const clearSnapshot = () => { try { localStorage.removeItem('dbooming_host_snapshot'); } catch (e) {} };

// =====================================================================
// Game flow
// =====================================================================
// Take one kuota per player in this game, read fresh from the database (MAIN HOST: free)
async function chargePulsa(n) {
  if (NET.isAdmin) return true;
  const path = 'hosts/' + NET.uid;
  let rec;
  try { rec = await NET.api.get(path); } catch (e) { toast(LX('Tidak bisa membaca sisa kuota. Cek internet lalu coba lagi.', 'Could not read your player quota. Check the internet and try again.'), 'bad'); return false; }
  if (rec) NET.hostRec = rec;
  const left = leftOf(rec);
  if (n > left) {
    toast(fill(LX('Kuota kurang: ada {n} pemain, sisa kuota {l}. Tambah kuota atau keluarkan {d} pemain.', 'Not enough quota: {n} players, {l} left. Add quota or remove {d} players.'), { n, l: left, d: n - left }), 'bad');
    openTopup();
    return false;
  }
  try { await NET.api.set(path + '/used', usedOf(rec) + n); }
  catch (e) { toast(LX('Gagal memotong kuota: ', 'Could not use quota: ') + (e.code || e.message), 'bad'); return false; }
  NET.hostRec = Object.assign({}, rec, { used: usedOf(rec) + n });
  { const hc = document.getElementById('hdr-credit'); if (hc) hc.textContent = leftOf(NET.hostRec); }
  toast(fill(LX('{n} kuota terpakai • sisa {l}', '{n} players used • {l} left'), { n, l: leftOf(NET.hostRec) }), 'ok');
  return true;
}

async function startGame(demo = false) {
  trialClamp();
  if (!demo && !Object.keys(H.players).length) { toast(t('needPlayers'), 'bad'); return; }
  if (H.starting) return;
  if (!demo) {
    H.starting = true;
    try { if (!(await chargePulsa(Object.keys(H.players).length))) return; } finally { H.starting = false; }
    saveSettings();
  }
  H.round = 0; H.pawnPos = 0; H.trend = []; H.lastLanded = null; H.rules = null; H.quote = null; H.trialNo = 0; H.lesson = null; H.realStart = false;
  H.quoteSeed = Math.floor(Math.random() * QUOTES.length);
  H.aiBlocked = false;
  H.gameId = Date.now();
  const scores = {};
  for (const p of Object.values(H.players)) { p.capital = START_CAPITAL; p.savings = 0; p.loan = 0; p.ledger = []; p.trialLedger = []; p.trialLast = null; p.bet = null; scores[p.uid] = { capital: START_CAPITAL, savings: 0, loan: 0, round: 0, net: 0 }; }
  const all0 = standings(), rk0 = rankMap(all0);
  for (const uid of Object.keys(scores)) { scores[uid].rank = rk0[uid] || null; scores[uid].worth = START_CAPITAL; }
  H.boardJs = null;
  await NET.api.update(R(), { 'meta/status': 'playing', 'meta/startedAt': NET.api.serverNow(), 'meta/demo': H.demo || null, ledger: null, bets: null, scores, standings: topStandings(all0) }).catch(e => console.warn(e));
  await publishConfig();
  sfx.lock();
  if (H.settings.trial) startTrial(1); else nextRound();
}

function nextRound() {
  H.round++;
  H.lesson = null;
  if (H.round > 1) H.realStart = false;
  const prev = H.rules;
  H.rules = rulesForRound(H.round);
  H.rulesChanged = Boolean(prev) && ['minBet', 'maxBet', 'chipStep', 'maxBetsPerRound'].some(k => (prev.baseMax && k === 'maxBet' ? prev.baseMax : prev[k]) !== H.rules[k]);
  H.prevRules = H.rulesChanged ? { minBet: prev.minBet, maxBet: prev.baseMax || prev.maxBet, chipStep: prev.chipStep, maxBetsPerRound: prev.maxBetsPerRound } : null;
  drawEvent(prev);
  H.quote = null; H.recap = null; closeQuote();
  if (H.demo && H.round === 2) demoCrisis();
  H.phase = 'BETTING'; H.paused = false; H.pausedLeft = 0;
  H.die1 = H.die2 = null;
  H.lastLanded = null;
  H.roundStart = NET.api.serverNow();
  H.timerEndsAt = H.roundStart + H.settings.timer * 1000;
  for (const p of Object.values(H.players)) { p.bet = null; p.lockSec = null; }
  watchBets();
  publishGame();
  saveSnapshot();
  startTimer();
  scheduleBots();
  renderHost();
  if (H.rulesChanged) { sfx.rulesChange(); toast(t('rulesChanged') + ' ' + rulesDiffText(H.prevRules, H.rules), 'ok'); }
}

// Market news: never in round 1, never two rounds in a row
function drawEvent(prev) {
  if (H.demo) { if (H.round === 4) { H.rules.event = { id: 'rate' }; setTimeout(() => { sfx.rulesChange(); toast(eventTitle(H.rules.event) + ' — ' + eventDesc(H.rules.event), 'ok'); }, 400); } return; }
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
  H.betUnsub = NET.api.on(R('bets/' + roundKey()), v => {
    if (H.phase !== 'BETTING') return;
    const { byChar } = reachable(H.pawnPos);
    const all = v || {};
    for (const p of Object.values(H.players)) {
      if (p.bot) continue;
      p.bet = sanitizeBet(all[p.uid], { capital: p.capital, savings: p.savings || 0, loan: p.loan || 0 }, H.rules, byChar);
      if (p.bet && p.bet.locked && p.lockSec == null) p.lockSec = Math.round((NET.api.serverNow() - H.roundStart) / 100) / 10;
      if (!p.bet || !p.bet.locked) p.lockSec = null;
    }
    refreshPlayers();
    pulseIfAllLocked();
  });
}
function pulseIfAllLocked() {
  const ps = Object.values(H.players);
  const btn = document.getElementById('g-primary');
  if (btn) btn.classList.toggle('pulse', ps.length > 0 && ps.every(p => (p.bet && p.bet.locked) || !canStillPlay(p)));
}

function roundSeconds() { return H.trialNo ? Math.max(60, H.settings.timer) : H.settings.timer; }
function startTimer() {
  clearInterval(H.timerInt);
  H.timerInt = setInterval(() => {
    const el = document.getElementById('g-timer');
    if (H.phase !== 'BETTING') { clearInterval(H.timerInt); if (el) el.textContent = ''; return; }
    if (H.paused) { if (el) { el.textContent = '⏸ ' + LX('Jeda', 'Paused'); el.classList.remove('low'); } return; }
    const left = Math.max(0, Math.ceil((H.timerEndsAt - NET.api.serverNow()) / 1000));
    Music.setIntensity(1 - left / roundSeconds());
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
  clearBotTimers();
  for (const p of Object.values(H.players)) if (p.bot && !p.bet) p.bet = botBet(p);
  H.phase = 'CLOSED';
  H.timerEndsAt = null; H.paused = false; H.pausedLeft = 0;
  for (const p of Object.values(H.players)) if (p.bet) p.bet.locked = true;
  publishGame();
  saveSnapshot();
  sfx.lock();
  if (thenRoll && digitalDice()) rollDigital();
  else renderHost();
}

// Digital: both dice are thrown together; die 1 settles first (board narrows), die 2 keeps spinning a moment longer
function rollDigital() {
  if (H.phase === 'BETTING') { closeBets(true); return; }
  if (H.phase !== 'CLOSED') return;
  let d1 = 1 + Math.floor(Math.random() * 6), d2 = 1 + Math.floor(Math.random() * 6);
  if (H.scripted) { [d1, d2] = H.scripted; H.scripted = null; }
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
    const row = settlePlayer(p, c, { round: H.round, d1, d2, tile, startPos, hadEel, rules: H.rules, popular });
    if (H.trialNo) { p.ledger.pop(); row.trial = H.trialNo; p.trialLast = row; (p.trialLedger = p.trialLedger || []).push(row); }
  }
  H.pawnPos = tile;
  H.phase = 'RESULT';
  H.lastLanded = { tile, c, d1, d2 };
  if (H.trialNo) H.lesson = trialLesson(H.trialNo, c, startPos);
  else H.trend.push({ round: H.round, d1, d2, sum: d1 + d2, c, tile });
  if (!H.trialNo && H.round % 3 === 0 && H.round < H.maxRounds) {
    H.recap = recapData();
    if (H.settings.quotes) H.quote = (H.quoteSeed + H.round / 3 - 1) % QUOTES.length;
    setTimeout(() => { if (H.phase === 'RESULT' && H.recap) openQuote(H.quote); }, 2600);
  }
  publishResults();
  publishGame({ startPos, landed: { tile, c }, quote: H.quote, recap: H.recap || null });
  saveSnapshot();
  ({ risk: sfx.eel, safe: sfx.safe }[CHARACTERS[c].type] || sfx.win)();
  renderHost();
}

function continueGame() {
  if (H.phase !== 'RESULT') return;
  closeQuote();
  if (H.trialNo) { if (H.trialNo < 3) startTrial(H.trialNo + 1); else endTrial(); return; }
  if (H.round >= H.maxRounds) endGame(); else nextRound();
}

// =====================================================================
// Mode Coba (try mode): 5 robots, 5 rounds, no quota, no email, no AI
// =====================================================================
const BOTS = [
  { uid: 'bot1', name: 'Robot Andi', style: 'bold' },
  { uid: 'bot2', name: 'Robot Sari', style: 'careful' },
  { uid: 'bot3', name: 'Robot Budi', style: 'saver' },
  { uid: 'bot4', name: 'Robot Citra', style: 'borrower' },
  { uid: 'bot5', name: 'Robot Dewi', style: 'random' }
];
const botPresence = () => Object.fromEntries(Object.values(H.players).filter(p => p.bot).map(p => [p.uid, true]));

async function startDemo() {
  if (H.starting || H.phase !== 'LOBBY') return;
  const real = Object.values(H.players).filter(p => !p.bot);
  if (real.length > 1) { toast(LX('Mode Coba hanya untuk Anda dengan 1 HP lain. Keluarkan pemain lain dulu, atau mulai permainan biasa.', 'Try mode is for you with 1 other phone. Remove the other players first, or start a normal game.'), 'bad'); return; }
  H.demoSaved = { settings: { ...H.settings }, maxRounds: H.maxRounds };
  H.demo = true;
  Object.assign(H.settings, { bank: true, quotes: true, ai: false, autoReport: false, trial: false, dice: 'digital', events: 'some' });
  H.maxRounds = 5;
  const t0 = Date.now();
  BOTS.forEach((b, i) => {
    H.players[b.uid] = { uid: b.uid, name: b.name, bot: true, style: b.style, email: '', birthDate: '', birthCity: '', joinedAt: t0 + 1 + i,
      capital: START_CAPITAL, savings: 0, loan: 0, ledger: [], bet: null, lockSec: null, team: '', aiOk: false, topic: '' };
  });
  Object.assign(H.presence, botPresence());
  toast(LX('🧪 Mode Coba dimulai: 5 robot ikut main, kuota tidak terpakai.', '🧪 Try mode started: 5 robots join in, no quota used.'), 'ok');
  await startGame(true);
}

function endDemo() {
  clearBotTimers();
  for (const uid of Object.keys(H.players)) if (H.players[uid].bot) { delete H.players[uid]; delete H.presence[uid]; }
  if (H.demoSaved) { H.settings = { ...H.demoSaved.settings }; H.maxRounds = H.demoSaved.maxRounds; }
  H.demo = false; H.demoSaved = null;
  publishConfig();
}

// Round 2 of Mode Coba always lands on a crisis tile
function demoCrisis() {
  const { byChar } = reachable(H.pawnPos);
  const eel = byChar.BELUT_BESAR || byChar.BELUT_KECIL;
  if (!eel) { setupCrisisScenario(); return; }
  const step = eel.steps[Math.floor(Math.random() * eel.steps.length)];
  const lo = Math.max(1, step - 6), hi = Math.min(6, step - 1);
  const d1 = lo + Math.floor(Math.random() * (hi - lo + 1));
  H.scripted = [d1, step - d1];
}

function clearBotTimers() { (H.botTimers || []).forEach(clearTimeout); H.botTimers = []; }
function scheduleBots() {
  clearBotTimers();
  for (const p of Object.values(H.players)) {
    if (!p.bot) continue;
    H.botTimers.push(setTimeout(() => {
      if (H.phase !== 'BETTING' || p.bet) return;
      p.bet = botBet(p);
      if (p.bet) p.lockSec = Math.round((NET.api.serverNow() - H.roundStart) / 100) / 10;
      refreshPlayers(); updateActionPanel(); pulseIfAllLocked();
    }, 2000 + Math.random() * 6000));
  }
}

// A robot's choice, shaped by its personality, then checked like any phone's bet
function botBet(p) {
  const r = H.rules;
  if (!r) return null;
  const { byChar } = reachable(H.pawnPos);
  const pick = arr => arr[Math.floor(Math.random() * arr.length)];
  const st = p.style === 'random' ? pick(['bold', 'careful', 'saver', 'borrower']) : p.style;
  const step = r.chipStep || 10;
  const roundTo = v => Math.max(0, Math.floor(v / step) * step);
  const bank = { save: 0, loan: 0 };
  if (r.bank) {
    if (st === 'saver' && p.capital > 200) bank.save = roundTo(p.capital * 0.3);
    if (st === 'careful' && p.capital > 200) bank.save = roundTo(p.capital * 0.2);
    if (st === 'borrower' && !(p.loan > 0) && H.round <= 2) bank.loan = 200;
    if (st === 'borrower' && p.loan > 0 && H.round >= 4 && p.capital > p.loan + 200) bank.loan = -p.loan;
  }
  const cash = p.capital - bank.save + bank.loan;
  const animals = Object.values(byChar).filter(x => x.char.type === 'animal').sort((a, b) => b.prob - a.prob);
  let chosen = [];
  if (animals.length) {
    if (st === 'bold') chosen = animals.slice(-2);
    else if (st === 'careful' || st === 'saver') chosen = animals.slice(0, 1);
    else chosen = [pick(animals)];
  }
  chosen = chosen.slice(0, r.maxBetsPerRound);
  const frac = { bold: 0.3, careful: 0.08, saver: 0.08, borrower: 0.2 }[st] || 0.1;
  const bets = {};
  for (const x of chosen) bets[x.c] = Math.min(r.maxBet, Math.max(r.minBet, roundTo(cash * frac / chosen.length) || r.minBet));
  const insure = st === 'careful' || ((st === 'saver' || st === 'borrower') && Math.random() < 0.6);
  const insurance = { BELUT_KECIL: insure && Boolean(byChar.BELUT_KECIL), BELUT_BESAR: insure && Boolean(byChar.BELUT_BESAR) };
  const acct = { capital: p.capital, savings: p.savings || 0, loan: p.loan || 0 };
  const conf = { bold: 80, careful: 40, saver: 50, borrower: 60 }[st] || 50;
  let bet = sanitizeBet({ bets, insurance, bank, locked: true, conf }, acct, r, byChar);
  if (!bet) bet = sanitizeBet({ bets, insurance: {}, bank, locked: true, conf }, acct, r, byChar);
  if (!bet) bet = sanitizeBet({ bets: {}, insurance: {}, bank: { save: 0, loan: 0 }, locked: true, conf }, acct, r, byChar);
  return bet;
}

// Pause and extra time while players choose
function togglePause() {
  if (H.phase !== 'BETTING') return;
  if (H.paused) { H.paused = false; H.timerEndsAt = NET.api.serverNow() + H.pausedLeft; H.pausedLeft = 0; }
  else { H.paused = true; H.pausedLeft = Math.max(1000, H.timerEndsAt - NET.api.serverNow()); H.timerEndsAt = null; }
  publishGame(); updateActionPanel(); sfx.tap();
}
function addTime(sec) {
  if (H.phase !== 'BETTING') return;
  if (H.paused) H.pausedLeft += sec * 1000;
  else H.timerEndsAt = Math.max(H.timerEndsAt || 0, NET.api.serverNow()) + sec * 1000;
  publishGame(); sfx.tap();
  toast(fill(LX('+{s} detik untuk memilih', '+{s} seconds to choose'), { s: sec }), 'ok');
}

// Summary every 3 rounds: top 3 and the biggest climber over the last 3 rounds
function recapData() {
  const rk = ranked();
  const top = rk.slice(0, 3).map(p => ({ name: p.name, worth: netWorth(p), bot: Boolean(p.bot) }));
  let riser = null;
  for (const p of rk) {
    const before = p.ledger.length >= 4 ? p.ledger[p.ledger.length - 4].netWorth : START_CAPITAL;
    const gain = netWorth(p) - before;
    if (!riser || gain > riser.gain) riser = { name: p.name, gain };
  }
  return { round: H.round, top, riser: riser && riser.gain > 0 ? riser : null };
}
function recapHtml(rc) {
  if (!rc) return '';
  const medal = ['🥇', '🥈', '🥉'];
  return `<div class="recap-card"><div class="wisdom-k">📊 ${esc(fill(LX('Ringkasan setelah ronde {r}', 'Summary after round {r}'), { r: rc.round }))}</div>
    <div class="recap-top">${rc.top.map((x, i) => `<div class="recap-row"><span>${medal[i]} ${esc(x.name)}</span><b>${fmt(x.worth)}</b></div>`).join('')}</div>
    ${rc.riser ? `<div class="recap-riser">🚀 ${esc(LX('Naik paling tinggi 3 ronde terakhir:', 'Biggest climb in the last 3 rounds:'))} <b>${esc(rc.riser.name)}</b> <span class="pos">+${fmt(rc.riser.gain)}</span></div>` : ''}</div>`;
}

// =====================================================================
// Trial rounds (practice before round 1 — never counted)
// =====================================================================
const TRIAL_INFO = {
  1: { icon: '🎯', title: ['Latihan 1 — Membaca peluang & pengali', 'Practice 1 — Reading odds & multipliers'],
       focus: [['Pilih 1 batu saja.', 'Pick just 1 gem.'],
               ['Setiap kartu menunjukkan peluang (%) — seberapa sering pion bisa berhenti di sana.', 'Each card shows the chance (%) — how often the pawn can stop there.'],
               ['Pengali (×) = berapa kali lipat poinmu kalau menang. Batu yang sering muncul pengalinya kecil; yang jarang, pengalinya besar.', 'The multiplier (×) is how many times your points grow if you win. Common gems pay little; rare ones pay a lot.'],
               ['Coba hitung: peluang × pengali. Hasil di atas ~1 artinya pilihan itu "layak" dalam jangka panjang.', 'Try: chance × multiplier. A result above ~1 means the choice is "worth it" over time.']] },
  2: { icon: '🛡', title: ['Latihan 2 — Kenapa asuransi penting', 'Practice 2 — Why insurance matters'],
       focus: [['Sekarang boleh pilih 2 batu — membagi risiko (diversifikasi).', 'You may now pick 2 gems — spreading risk (diversification).'],
               ['Skenario latihan: pion dipindah ke dekat zona krisis. Audit Lock memotong 30% modal, Vault Breach 50%.', 'Practice scenario: the pawn is moved near a crisis zone. Audit Lock cuts 30% of capital, Vault Breach 50%.'],
               ['Asuransi punya harga kecil, tapi memotong kerugian menjadi 5% / 10%.', 'Insurance costs a little, but cuts the loss to 5% / 10%.'],
               ['Putuskan sendiri: beli asuransi atau tidak? Setelah dadu, kita bandingkan hasilnya.', 'Your call: buy insurance or not? After the dice we compare the results.']] },
  3: { icon: '🏦', title: ['Latihan 3 — Tabungan & pinjaman', 'Practice 3 — Savings & loans'],
       focus: [['Tabungan: poin yang disimpan aman dari krisis dan bertambah 2% per ronde — tapi tidak ikut berinvestasi.', 'Savings: stored points are safe from crises and grow 2% per round — but they are not in play.'],
               ['Pinjaman: menambah kas untuk berinvestasi, tapi berbunga 5% per ronde (maks 500) dan tetap harus dibayar.', 'Loan: adds cash to invest with, but costs 5% per round (max 500) and must be repaid.'],
               ['Kekayaan bersih = kas + tabungan − utang. Itu yang menentukan peringkat.', 'Net worth = cash + savings − debt. That decides the ranking.'],
               ['Coba salah satu: menabung sedikit, atau meminjam sedikit — lalu lihat efeknya.', 'Try one: save a little, or borrow a little — then watch the effect.']] }
};

function trialRules(n) {
  const base = { minBet: 10, maxBet: 100, chipStep: 10, maxBetsPerRound: n === 1 ? 1 : 2, insMode: H.settings.insMode, bank: n === 3 };
  return n === 3 ? { ...base, ...BANK } : base;
}

// Trial 2: put the pawn where a crisis tile is likely and script the dice to land on it
function setupCrisisScenario() {
  const cands = [];
  for (let s = 1; s <= TILE_COUNT; s++) {
    const { byChar } = reachable(s);
    for (const id of ['BELUT_BESAR', 'BELUT_KECIL']) {
      const x = byChar[id];
      if (!x) continue;
      const step = x.steps.find(v => v >= 6 && v <= 8);
      const animals = Object.values(byChar).filter(y => y.char.type === 'animal').length;
      if (step && animals >= 3) cands.push({ s, step, w: (id === 'BELUT_BESAR' ? 2 : 1) });
    }
  }
  const pick = cands.sort((a, b) => b.w - a.w)[Math.floor(Math.random() * Math.min(3, cands.length))] || cands[0];
  if (!pick) return;
  H.pawnPos = pick.s;
  const lo = Math.max(1, pick.step - 6), hi = Math.min(6, pick.step - 1);
  const d1 = lo + Math.floor(Math.random() * (hi - lo + 1));
  H.scripted = [d1, pick.step - d1];
}

function startTrial(n) {
  H.trialNo = n; H.round = 0; H.phase = 'BRIEF';
  H.rules = trialRules(n); H.rulesChanged = false; H.prevRules = null;
  H.die1 = H.die2 = null; H.lastLanded = null; H.lesson = null; H.scripted = null; H.timerEndsAt = null;
  if (n === 2) setupCrisisScenario();
  for (const p of Object.values(H.players)) { p.bet = null; p.lockSec = null; }
  if (H.betUnsub) { H.betUnsub(); H.betUnsub = null; }
  publishGame();
  renderHost();
  sfx.rulesChange();
}

function beginTrialBetting() {
  if (H.phase !== 'BRIEF') return;
  H.phase = 'BETTING';
  H.roundStart = NET.api.serverNow();
  H.timerEndsAt = H.roundStart + roundSeconds() * 1000;
  watchBets();
  publishGame();
  startTimer();
  renderHost();
}

// What we learned this practice round — built from the class's own choices
function trialLesson(n, c, startPos) {
  const rows = Object.values(H.players).map(p => p.trialLast).filter(Boolean);
  const L = { n, landed: c, points: [] };
  const add = (id, en) => L.points.push([id, en]);
  const { byChar } = reachable(startPos);
  if (n === 1) {
    const q = byChar.SAFE ? byChar.SAFE.prob : 0;
    L.table = Object.values(byChar).filter(x => x.char.type === 'animal').sort((a, b) => a.char.leverage - b.char.leverage)
      .map(x => ({ c: x.c, p: Math.round(x.prob * 1000) / 10, lev: x.char.leverage, ev: Math.round(evPerPoint(x.prob, x.char.leverage, q) * 100), n: rows.filter(r => r.bets && r.bets[x.c]).length }));
    const best = [...L.table].sort((a, b) => b.ev - a.ev)[0];
    const fav = [...L.table].sort((a, b) => b.n - a.n)[0];
    const winners = rows.filter(r => r.net > 0).length;
    if (best) add(`Secara hitungan, pilihan terbaik ronde ini adalah ${charName(best.c)} (${best.p}% × ${best.lev} → EV ${best.ev >= 0 ? '+' : ''}${best.ev} per 100 poin).`, `By the numbers, the best choice this round was ${charName(best.c)} (${best.p}% × ${best.lev} → EV ${best.ev >= 0 ? '+' : ''}${best.ev} per 100 pts).`);
    if (fav && fav.n) add(`Paling banyak dipilih: ${charName(fav.c)} (${fav.n} pemain). ${fav.c === (best && best.c) ? 'Kelas sudah memilih dengan hitungan yang tepat.' : 'Yang paling populer belum tentu yang paling menguntungkan.'}`, `Most picked: ${charName(fav.c)} (${fav.n} players). ${fav.c === (best && best.c) ? 'The class chose by the numbers.' : 'The most popular choice is not always the most profitable.'}`);
    add(`${winners} pemain menang di ronde ini. Ingat: satu hasil bisa karena untung — keputusan yang baik terlihat setelah banyak ronde.`, `${winners} players won this round. Remember: one result can be luck — good decisions show over many rounds.`);
  } else if (n === 2) {
    const hit = CHARACTERS[c].type === 'risk';
    const pct = r => r.capBefore ? -r.net / r.capBefore * 100 : 0;
    const ins = rows.filter(r => r.note && r.note.insured), un = rows.filter(r => r.note && r.note.kind === 'eel' && !r.note.insured);
    const avg = a => a.length ? Math.round(a.reduce((x, r) => x + pct(r), 0) / a.length) : null;
    L.compare = { insured: ins.length, uninsured: un.length, insLoss: avg(ins), unLoss: avg(un) };
    if (hit) {
      add(`Krisis ${charName(c)} terjadi! Semua pemain terkena — bedanya ada pada proteksi.`, `${charName(c)} hit! Everyone was affected — the difference was protection.`);
      if (ins.length) add(`${ins.length} pemain berasuransi kehilangan rata-rata ${avg(ins)}% modal.`, `${ins.length} insured players lost ${avg(ins)}% of capital on average.`);
      if (un.length) add(`${un.length} pemain tanpa asuransi kehilangan rata-rata ${avg(un)}% modal.`, `${un.length} uninsured players lost ${avg(un)}% of capital on average.`);
      add('Asuransi itu seperti payung: terasa "rugi" saat cerah, sangat berharga saat hujan. Belilah ketika peluang krisisnya cukup besar.', 'Insurance is like an umbrella: it feels wasted when sunny and priceless when it rains. Buy it when the crisis chance is meaningful.');
    } else {
      add('Kali ini krisis tidak terjadi — biaya asuransi "hilang". Itu wajar: proteksi dibayar untuk berjaga-jaga, bukan untuk untung.', 'No crisis this time — the insurance cost was "lost". That is normal: protection is paid to be safe, not to profit.');
    }
  } else {
    const savers = Object.values(H.players).filter(p => (p.savings || 0) > 0), debtors = Object.values(H.players).filter(p => (p.loan || 0) > 0);
    const intS = rows.reduce((x, r) => x + (r.intS || 0), 0), intL = rows.reduce((x, r) => x + (r.intL || 0), 0);
    L.bank = { savers: savers.length, debtors: debtors.length, intS, intL };
    add(`${savers.length} pemain menabung (bunga diterima total +${fmt(intS)}), ${debtors.length} pemain berutang (bunga dibayar total −${fmt(intL)}).`, `${savers.length} players saved (interest earned +${fmt(intS)} in total), ${debtors.length} borrowed (interest paid −${fmt(intL)}).`);
    add('Tabungan tumbuh pelan tapi pasti dan aman dari krisis. Utang memperbesar peluang, tapi bunganya berjalan setiap ronde — menang atau kalah.', 'Savings grow slowly but surely and are safe from crises. Debt enlarges your chances, but interest runs every round — win or lose.');
  }
  return L;
}

function endTrial() {
  H.trialNo = 0; H.lesson = null; H.scripted = null; H.pawnPos = 0; H.realStart = true;
  const scores = {};
  for (const p of Object.values(H.players)) {
    p.capital = START_CAPITAL; p.savings = 0; p.loan = 0; p.ledger = []; p.bet = null; p.trialLast = null;
    scores[p.uid] = { capital: START_CAPITAL, savings: 0, loan: 0, round: 0, net: 0 };
  }
  const all1 = standings(), rk1 = rankMap(all1);
  for (const uid of Object.keys(scores)) { scores[uid].rank = rk1[uid] || null; scores[uid].worth = START_CAPITAL; }
  NET.api.update(R(), { scores, standings: topStandings(all1), bets: null }).catch(e => console.warn(e));
  toast(LX('Latihan selesai — semua kembali ke 1.000 poin. Permainan sungguhan dimulai!', 'Practice over — everyone is back to 1,000 points. The real game begins!'), 'ok');
  nextRound();
}

function briefHtml(n, forPlayer = false) {
  const I = TRIAL_INFO[n];
  if (!I) return '';
  const L = i => i[LANG === 'en' ? 1 : 0];
  return `<div class="brief-card ${forPlayer ? 'small' : ''}">
    <div class="brief-k">🎓 ${esc(LX('Ronde latihan', 'Practice round'))} ${n}/3 • ${esc(LX('poin tidak dihitung', 'points do not count'))}</div>
    <div class="brief-t">${I.icon} ${esc(L(I.title))}</div>
    <ol class="brief-list">${I.focus.map(f => `<li>${esc(L(f))}</li>`).join('')}</ol>
    ${forPlayer ? `<div class="muted" style="font-weight:800;font-size:13px">${esc(LX('Tunggu host memulai…', 'Waiting for the host to start…'))}</div>` : ''}
  </div>`;
}

function lessonHtml(L, forPlayer = false) {
  if (!L) return '';
  const pick = x => x[LANG === 'en' ? 1 : 0];
  let extra = '';
  if (L.table) extra = `<table class="lesson-tab"><tr><th></th><th>${esc(LX('Peluang', 'Chance'))}</th><th>×</th><th>EV/100</th><th>${esc(LX('Pemilih', 'Picked'))}</th></tr>${L.table.map(r => `<tr class="${r.c === L.landed ? 'hit' : ''}"><td><img src="${artSrc(r.c)}" alt=""> ${esc(charName(r.c))}</td><td>${r.p}%</td><td>×${r.lev}</td><td class="${r.ev >= 0 ? 'pos' : 'neg'}">${r.ev >= 0 ? '+' : ''}${r.ev}</td><td>${r.n}</td></tr>`).join('')}</table>`;
  if (L.compare && (L.compare.insured || L.compare.uninsured)) extra = `<div class="lesson-vs"><div class="ok"><b>🛡 ${L.compare.insured}</b><span>${esc(LX('berasuransi', 'insured'))}</span>${L.compare.insLoss != null ? `<em>−${L.compare.insLoss}%</em>` : ''}</div><div class="bad"><b>⚠️ ${L.compare.uninsured}</b><span>${esc(LX('tanpa asuransi', 'uninsured'))}</span>${L.compare.unLoss != null ? `<em>−${L.compare.unLoss}%</em>` : ''}</div></div>`;
  return `<div class="lesson-card ${forPlayer ? 'small' : ''}"><div class="brief-k">💡 ${esc(LX('Yang kita pelajari', 'What we learned'))} — ${esc(LX('latihan', 'practice'))} ${L.n}/3</div>${extra}<ul class="brief-list">${L.points.map(x => `<li>${esc(pick(x))}</li>`).join('')}</ul></div>`;
}

function endGame(confirmFirst = false) {
  if (confirmFirst && !confirm(t('confirmEnd'))) return;
  clearInterval(H.timerInt);
  if (H.betUnsub) { H.betUnsub(); H.betUnsub = null; }
  H.phase = 'ENDED';
  const upd = { 'meta/status': 'ended', 'meta/endedAt': NET.api.serverNow(), 'game/phase': 'ENDED', standings: topStandings() };
  for (const p of Object.values(H.players)) {
    const a = analyze(p);
    upd['scores/' + p.uid + '/final'] = { arch: a.key, avgRisk: +a.avgRisk.toFixed(1), insRate: a.insRate === null ? null : Math.round(a.insRate) };
  }
  NET.api.update(R(), upd).catch(e => console.warn(e));
  clearSnapshot();
  closeQuote();
  renderHost();
  if (H.demo) return; // Mode Coba: no email, no AI story
  if (H.settings.autoReport !== false) sendReport(true);
  requestAllNarratives();
}

async function playAgain() {
  const wasDemo = H.demo;
  if (wasDemo) endDemo();
  H.phase = 'LOBBY'; H.round = 0; H.pawnPos = 0; H.trend = []; H.lastLanded = null; H.die1 = H.die2 = null; H.rules = null;
  for (const p of Object.values(H.players)) { p.capital = START_CAPITAL; p.savings = 0; p.loan = 0; p.ledger = []; p.bet = null; }
  H.narr = {};
  await NET.api.update(R(), { 'meta/status': 'lobby', 'meta/demo': null, game: null, scores: null, ledger: null, bets: null, standings: null, narrative: null }).catch(e => console.warn(e));
  if (wasDemo) setRoomFull(Object.keys(H.players).length >= hostCap());
  renderHost();
}

async function resumeSnapshot(snap) {
  Object.assign(H, { phase: snap.phase, round: snap.round, pawnPos: snap.pawnPos, trend: snap.trend || [], gameId: snap.gameId || snap.savedAt, settings: { ...H.settings, ...snap.settings } });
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
          <div class="brand-sub">${esc(t('appSub'))}</div>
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
  if (isTrialHost()) return `<span class="pill acct" title="${esc(u.email)}">👤 ${esc(u.email)}</span>` +
    `<button class="icon-btn credit-btn trial-pill" onclick="openTrialInfo()" title="${esc(LX('Trial gratis: sisa kuota pemain', 'Free trial: player quota left'))}">🎁 Trial • <b id="hdr-credit">${leftOf(NET.hostRec)}</b>/${quotaOf(NET.hostRec)}</button>` +
    `<button class="icon-btn upgrade-btn" onclick="openUpgrade()">👑 Upgrade</button>` +
    (NET.mode === 'firebase' ? `<button class="icon-btn ref-btn" onclick="openReferral()" title="${esc(LX('Ajak host lain', 'Invite a host'))}">🤝 ${LX('Ajak', 'Invite')}</button>` : '') +
    (['LOBBY', 'ENDED'].includes(H.phase) ? `<button class="icon-btn" onclick="gateSignOut()" title="${esc(LX('Keluar', 'Sign out'))}">⎋</button>` : '');
  return `<span class="pill acct" title="${esc(u.email)}">👤 ${esc(u.email)}</span>` +
    (NET.mode === 'firebase' && !isMainHost() && NET.hostRec ? `<button class="icon-btn credit-btn" onclick="openTopup()" title="${esc(LX('Sisa kuota pemain — ketuk untuk tambah kuota', 'Player quota left — tap to add quota'))}">🎫 <b id="hdr-credit">${leftOf(NET.hostRec)}</b> ${LX('kuota', 'quota')}</button>` : '') +
    (NET.mode === 'firebase' ? `<button class="icon-btn ref-btn" onclick="openReferral()" title="${esc(LX('Ajak host lain', 'Invite a host'))}">🤝 ${LX('Ajak host', 'Invite')}</button>` : '') +
    (isMainHost() ? `<button class="icon-btn" onclick="adminOpen()" title="MAIN HOST">👑</button>` : '') +
    (['LOBBY', 'ENDED'].includes(H.phase) ? `<button class="icon-btn" onclick="gateSignOut()" title="${esc(LX('Keluar', 'Sign out'))}">⎋</button>` : '');
}

function hostLang(l) { setLang(l); H.view = null; renderHost(); if (NET.room) publishConfig(); }

function hostMood() {
  return { LOBBY: 'lobby', BRIEF: 'lobby', BETTING: 'tension', CLOSED: 'reveal', ROLLING: 'reveal', REVEAL_D1: 'reveal', MOVING: 'reveal', RESULT: 'result', ENDED: 'victory' }[H.phase];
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
  return `<div class="opt-group">${opts.map(([v, label]) => {
    const tip = optTip(key, v);
    if (trialLocked(key, v)) return `<button class="opt locked" data-tip="${esc(LX('Terbuka setelah upgrade dari trial', 'Opens after upgrading from the trial'))}" onclick="openTrialInfo()">🔒 ${esc(label)}</button>`;
    return `<button class="opt ${String(H.settings[key]) === String(v) ? 'on' : ''}" ${tip ? `data-tip="${esc(tip)}"` : ''} onclick="setSetting('${key}', ${JSON.stringify(v).replace(/"/g, '&quot;')})">${esc(label)}</button>`;
  }).join('')}</div>`;
}
// What happens when each option is chosen (shown on hover)
const OPT_TIPS = {
  'mode:school': ['Bahasa analisa & pertanyaan refleksi untuk pelajar (SMP/SMA): sederhana, dikaitkan dengan uang jajan, pertemanan, sekolah. Tanpa data lahir.', 'Analysis and reflection written for students: simple words, linked to pocket money, friendships and school. No birth data asked.'],
  'mode:schoolAstro': ['Untuk pelajar, plus peta lahir: murid mengisi tanggal, jam & kota lahir; laporan berisi profil BaZi/Astro dengan bahasa pelajar (kamu, sekolah, teman, keluarga). Minta izin orang tua/sekolah dulu.', 'For students, plus birth chart: students add birth date, time & city; the report adds a BaZi/Astro profile in student language (school, friends, family). Ask parents/school first.'],
  'mode:workshop': ['Untuk peserta dewasa: pemain mengisi tanggal & kota lahir, laporan berisi profil BaZi/Astro, dan refleksi dikaitkan dengan pekerjaan, pasangan, keluarga.', 'For adults: players add birth date & city, the report adds a BaZi/Astro profile, and reflection links to work, partners and family.'],
  'dice:digital': ['Dadu dilempar oleh aplikasi dengan animasi 3D di proyektor dan HP.', 'The app rolls the dice with a 3D animation on the projector and phones.'],
  'dice:physical': ['Anda melempar dadu sungguhan, lalu memasukkan angka dadu 1 dan dadu 2 di layar host.', 'You throw real dice and type die 1 and die 2 on the host screen.'],
  'timer:30': ['Pemain punya 30 detik untuk memilih & mengunci. Cepat, menekan, cocok untuk pemain yang sudah paham.', 'Players get 30 seconds to choose and lock. Fast and pressured — for experienced groups.'],
  'timer:45': ['45 detik per ronde — seimbang untuk kebanyakan kelas.', '45 seconds per round — balanced for most groups.'],
  'timer:60': ['60 detik per ronde — lebih santai, cocok untuk pemula atau main dalam tim.', '60 seconds per round — relaxed, good for beginners or teams.'],
  'timer:90': ['90 detik per ronde — banyak waktu untuk berdiskusi dan berhitung.', '90 seconds per round — plenty of time to discuss and calculate.'],
  'insMode:percent': ['Harga asuransi = 3% (Audit Lock) / 5% (Vault Breach) dari modal pemain. Makin kaya, makin mahal proteksinya.', 'Insurance costs 3% (Audit Lock) / 5% (Vault Breach) of the player\'s capital — the richer you are, the more protection costs.'],
  'insMode:fixed': ['Harga asuransi tetap 30 / 50 poin seperti permainan papan aslinya.', 'Insurance has a fixed price of 30 / 50 points, as in the original board game.'],
  'showProb:true': ['Kartu aset di HP menampilkan peluang (%) dan nilai harapan (EV). Membantu pemain belajar berhitung.', 'Asset cards on phones show the probability (%) and expected value (EV) — helps players learn the maths.'],
  'showProb:false': ['Peluang & EV disembunyikan. Pemain harus menghitung sendiri — lebih menantang.', 'Probability and EV are hidden; players work it out themselves — more challenging.'],
  'revealSteps:true': ['Angka langkah dadu (2–12) tampil di papan dan kartu aset.', 'Step numbers (2–12) appear on the board and asset cards.'],
  'revealSteps:false': ['Angka langkah disembunyikan, pemain menghitung kotak sendiri di papan.', 'Step numbers are hidden; players count the tiles themselves.'],
  'events:off': ['Tidak ada kartu berita pasar. Aturan tiap ronde selalu sama.', 'No market news cards; every round follows the same rules.'],
  'events:some': ['Sesekali (±25% ronde) muncul berita pasar yang mengubah aturan satu ronde, mis. harga asuransi naik atau batas investasi dilipatgandakan.', 'Occasionally (~25% of rounds) a news card changes one round\'s rules, e.g. pricier insurance or a doubled investment limit.'],
  'events:often': ['Berita pasar lebih sering (±40% ronde) — suasana pasar lebih bergejolak.', 'News cards appear more often (~40% of rounds) — a more volatile market.'],
  'bank:true': ['Pemain bisa menabung (+2%/ronde, aman dari krisis) dan meminjam (bunga 5%/ronde, maks 500).', 'Players can save (+2%/round, safe from crises) and borrow (5%/round interest, max 500).'],
  'bank:false': ['Tanpa tabungan & pinjaman — fokus pada peluang dan asuransi saja.', 'No savings or loans — focus on odds and insurance only.'],
  'conf:true': ['Sebelum mengunci, pemain menggeser "seberapa yakin" (0–100%). Laporan membandingkan rasa yakin dengan peluang nyata.', 'Before locking, players set "how sure" (0–100%); the report compares confidence with the real chance.'],
  'conf:false': ['Slider keyakinan tidak ditampilkan.', 'The confidence slider is hidden.'],
  'quotes:true': ['Setiap 3 ronde muncul kartu kata bijak tentang uang & keputusan, di proyektor dan HP.', 'Every 3 rounds a wisdom card about money and decisions appears on the projector and phones.'],
  'quotes:false': ['Tanpa kartu kata bijak.', 'No wisdom cards.'],
  'trial:true': ['Sebelum ronde 1 ada 3 ronde latihan: T1 peluang & pengali, T2 asuransi (krisis pasti terjadi), T3 tabungan & pinjaman. Poin latihan tidak dihitung — semua kembali ke 1.000.', 'Before round 1 there are 3 practice rounds: T1 odds & multipliers, T2 insurance (a crisis will happen), T3 savings & loans. Practice points do not count — everyone restarts at 1,000.'],
  'trial:false': ['Langsung masuk ronde 1 tanpa latihan.', 'Go straight to round 1 without practice.'],
  'ai:true': ['Di akhir permainan, AI (Claude Haiku) menulis "cerita analisa" pribadi untuk setiap peserta yang mencentang persetujuan. Yang dikirim hanya pilihan di game dan hasil hitungan — tanpa nama dan tanggal lahir. Sudah termasuk dalam paket Anda, untuk semua pemain di setiap game.', 'At the end, AI (Claude Haiku) writes a personal "analysis story" for each player who ticked consent. Only game choices and computed results are sent — no name or birth date. Included in your package, for every player in every game.'],
  'ai:false': ['Tanpa AI — semua peserta tetap mendapat analisa biasa (otomatis, tanpa biaya).', 'No AI — everyone still gets the standard analysis (automatic, free).'],
  'autoReport:true': ['Saat permainan selesai, laporan + CSV otomatis dikirim ke email akun Google Anda.', 'When the game ends, the report + CSV is emailed automatically to your Google account.'],
  'autoReport:false': ['Laporan tidak dikirim otomatis. Anda tetap bisa menekan "Email report" di halaman hasil.', 'No automatic email; you can still press "Email report" on the results page.']
};
function optTip(key, v) { const x = OPT_TIPS[key + ':' + v]; return x ? x[LANG === 'en' ? 1 : 0] : ''; }

// One floating tooltip for every [data-tip] element (never clipped by cards)
(function () {
  let tip = null;
  const hide = () => { if (tip) tip.style.opacity = '0'; };
  document.addEventListener('mouseover', e => {
    const el = e.target.closest && e.target.closest('[data-tip]');
    if (!el) { hide(); return; }
    if (!tip) { tip = document.createElement('div'); tip.className = 'tip-float'; document.body.appendChild(tip); }
    tip.textContent = el.getAttribute('data-tip');
    const r = el.getBoundingClientRect();
    tip.style.opacity = '1';
    const w = Math.min(320, window.innerWidth - 20);
    tip.style.maxWidth = w + 'px';
    const tw = tip.offsetWidth, th = tip.offsetHeight;
    let x = r.left + r.width / 2 - tw / 2; x = Math.max(10, Math.min(window.innerWidth - tw - 10, x));
    let y = r.top - th - 10; if (y < 8) y = r.bottom + 10;
    tip.style.left = x + 'px'; tip.style.top = y + 'px';
  });
  document.addEventListener('scroll', hide, true);
})();
// Free trial hosts: no AI story, no email report, no Workshop / astro modes
function trialLocked(k, v) { return isTrialHost() && ((k === 'ai' && v === true) || (k === 'autoReport' && v === true) || (k === 'mode' && astroMode(v))); }
function trialClamp() {
  if (!isTrialHost()) return;
  H.settings.ai = false; H.settings.autoReport = false;
  if (astroMode(H.settings.mode)) H.settings.mode = 'school';
}
function setSetting(k, v) { if (trialLocked(k, v)) { openTrialInfo(); return; } H.settings[k] = v; saveSettings(); publishConfig(); renderHost(); sfx.tap(); if (k === 'ai' && v) aiQuotaCheck(); }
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
    <div class="sched-row head"><span data-tip="${esc(LX('Aturan di baris ini berlaku mulai ronde ini sampai baris berikutnya.', 'This row applies from this round until the next row.'))}">${esc(t('fromRound'))} ⓘ</span><span data-tip="${esc(LX('Investasi terkecil per aset. Memaksa pemain ikut menanggung risiko minimal.', 'Smallest investment per asset — forces a minimum risk.'))}">${esc(t('minBet'))} ⓘ</span><span data-tip="${esc(LX('Investasi terbesar per aset. Membatasi pemain agar tidak menanam semuanya sekaligus.', 'Largest investment per asset — stops players putting everything in at once.'))}">${esc(t('maxBet'))} ⓘ</span><span data-tip="${esc(LX('Kelipatan tombol chip di HP (mis. 10 → +10, +20, +50, +100).', 'Chip button step on phones (e.g. 10 → +10, +20, +50, +100).'))}">${esc(t('chipStep'))} ⓘ</span><span data-tip="${esc(LX('Berapa aset berbeda yang boleh dipilih dalam satu ronde (diversifikasi).', 'How many different assets may be picked in one round (diversification).'))}">${esc(t('slots'))} ⓘ</span><span></span></div>
    ${H.schedule.map((r, i) => `<div class="sched-row">
      ${num(i, 'from', r.from, 1)}${num(i, 'minBet', r.minBet)}${num(i, 'maxBet', r.maxBet)}${sel(i, 'chipStep', [10, 20, 50, 100], r.chipStep)}${sel(i, 'maxBetsPerRound', [1, 2, 3], r.maxBetsPerRound)}
      <button class="kick" onclick="removeStage(${i})" ${H.schedule.length > 1 ? '' : 'disabled style="opacity:.2"'}>✕</button></div>`).join('')}
    <div style="display:flex;gap:8px;margin-top:8px"><button class="btn btn-ghost" style="padding:8px 12px" onclick="addStage()">${esc(t('addStage'))}</button><button class="btn btn-ghost" style="padding:8px 12px" onclick="presetStages()">${esc(t('preset3'))}</button></div>
    <div class="muted" style="font-size:12px;font-weight:700;margin-top:6px">${esc(t('scheduleHint'))}</div>
  </div>`;
}

function lobbyHtml() {
  const lbl = (txt, hint) => `<div class="setting-label">${esc(txt)}</div>`;
  const hint = h => `<div class="muted set-hint">${esc(h)}</div>`;
  return `
  <div class="host-wrap lobby-wrap">
    <div class="lobby-grid">
      <div class="lobby-left">
        <div class="card join-card compact">
          <div class="qr-box" id="qr" onclick="openQrModal()" data-tip="${esc(LX('Klik untuk memperbesar QR di layar penuh.', 'Click to show the QR full screen.'))}"><span class="qr-hint">🔍 ${esc(t('tapToZoom'))}</span></div>
          <div class="join-info">
            <div class="card-title" style="font-size:16px">${esc(t('scanToJoin'))}</div>
            <div class="muted" style="font-weight:800;font-size:12px">${esc(t('roomCode'))}</div>
            <div class="room-code">${esc(NET.room)}</div>
            <div class="join-url"><input id="join-url" readonly value="${esc(joinUrl())}" onclick="this.select()"><button class="btn btn-ghost" style="padding:6px 10px" onclick="copyJoin(this)">${esc(t('copy'))}</button></div>
            <button class="btn btn-ghost" style="margin-top:8px;padding:7px 12px;font-size:13px" onclick="changeRoom()" data-tip="${esc(LX('Membuat kode room baru. Pemain yang sudah masuk harus scan ulang.', 'Creates a new room code; players who joined must scan again.'))}">↻ ${esc(t('newRoom'))}</button>
          </div>
        </div>
        <div class="card players-card lobby-players-card">
          <div class="players-head">
            <div class="card-title">${esc(t('participants'))} <span class="gold" id="pcount">0</span></div>
            <span class="pill teal"><span class="dot pulse"></span>live</span>
          </div>
          <div class="pulsa-line" id="pulsa-line"></div>
          <div class="player-chips" id="lobby-players"></div>
        </div>
        <div class="start-btns lobby-start"><button class="btn btn-ghost btn-xl demo-btn" id="demo-btn" onclick="startDemo()" data-tip="${esc(LX('Coba permainan sendiri: 5 robot ikut main, 5 ronde, tidak memakai kuota. Scan QR dengan 1 HP lain untuk ikut sebagai pemain.', 'Try the game yourself: 5 robots play along, 5 rounds, no quota used. Scan the QR with 1 other phone to join as a player.'))}">🧪 ${esc(LX('Mode Coba', 'Try mode'))}</button>
          <button class="btn btn-primary btn-xl" id="start-btn" onclick="startGame()">▶ ${esc(t('startGame'))}</button></div>
      </div>
      <div class="lobby-right">
        <div class="card settings">
          <div class="card-title">${esc(t('settings'))} ${isTrialHost() ? `<span class="trial-lock-line">🔒 ${esc(LX('Trial: AI, laporan email & Workshop terbuka setelah upgrade', 'Trial: AI, email reports & Workshop open after the upgrade'))} <button class="btn btn-ghost" onclick="openTrialInfo()">👑 Upgrade</button></span>` : `<span class="muted" style="font-size:13px;font-weight:700">— ${esc(LX('arahkan mouse ke tombol untuk penjelasan', 'hover a button to see what it does'))}</span>`}</div>
          <div class="settings-grid">
            <div>${lbl(t('context'))}${optBtns('mode', [['school', t('school')], ['schoolAstro', t('schoolAstro')], ['workshop', t('workshop')]])}</div>
            <div>${lbl(t('dice'))}${optBtns('dice', [['digital', '🎲 ' + t('digital')], ['physical', '✋ ' + t('physical')]])}</div>
            <div>${lbl(t('timer'))}${optBtns('timer', [[30, '30 ' + t('seconds')], [45, '45'], [60, '60'], [90, '90']])}</div>
            <div>${lbl(t('insMode'))}${optBtns('insMode', [['percent', t('insPercent')], ['fixed', t('insFixed')]])}</div>
            <div class="trial-set">${lbl('🎓 ' + LX('Trial round (3 ronde latihan)', 'Trial round (3 practice rounds)'))}${optBtns('trial', [[true, t('yes')], [false, t('no')]])}${hint(LX('T1 peluang & pengali • T2 asuransi • T3 tabungan & pinjaman. Poin latihan tidak dihitung.', 'T1 odds & multipliers • T2 insurance • T3 savings & loans. Practice points do not count.'))}</div>
            <div>${lbl(t('showProbFull'))}${optBtns('showProb', [[true, t('yes')], [false, t('no')]])}</div>
            <div>${lbl(t('revealSteps'))}${optBtns('revealSteps', [[true, t('yes')], [false, t('no')]])}</div>
            <div>${lbl(t('events'))}${optBtns('events', [['off', t('evOff')], ['some', t('evSome')], ['often', t('evOften')]])}</div>
            <div>${lbl(t('bankOpt'))}${optBtns('bank', [[true, t('on')], [false, t('off')]])}</div>
            <div>${lbl(t('confOpt'))}${optBtns('conf', [[true, t('on')], [false, t('off')]])}</div>
            <div>${lbl(t('quotesOpt'))}${optBtns('quotes', [[true, t('on')], [false, t('off')]])}</div>
            <div>${lbl('📧 ' + t('reportEmail'))}${optBtns('autoReport', [[true, t('on')], [false, t('off')]])}${hint(LX('Ke: ', 'To: ') + ((NET.api.user ? NET.api.user() : {}).email || '—'))}</div>
            <div class="trial-set">${lbl('🤖 ' + LX('Analisa naratif AI', 'AI narrative analysis'))}${optBtns('ai', [[true, t('on')], [false, t('off')]])}${hint(LX('Hanya untuk peserta yang mencentang persetujuan di HP.', 'Only for players who tick consent on their phone.'))}<div class="muted set-hint" id="ai-quota">${H.settings.ai ? aiPlanText() : ''}</div></div>
          </div>
          <div class="setting-label sched-label">${esc(t('schedule'))} <span class="sched-cap">• ${esc(t('startCapital', { c: fmt(START_CAPITAL) }))} • ${H.settings.trial ? '3 trial + ' : ''}15 ${esc(t('rounds'))}</span></div>
          ${scheduleHtml()}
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
    const cap = hostCap();
    document.getElementById('pcount').textContent = ps.length;
    if (H.phase === 'LOBBY' && H.view === 'lobby') setRoomFull(ps.length >= cap); // a top-up reopens the room
    const pl = document.getElementById('pulsa-line');
    if (pl) pl.innerHTML = cap === Infinity ? '' : `<span class="${cap < ps.length || cap === 0 ? 'bad' : cap - ps.length <= 10 ? 'warn' : ''}">🎫 ${esc(fill(LX('Sisa kuota: {l} pemain', 'Player quota left: {l}'), { l: cap }))}${ps.length ? ' • ' + esc(fill(LX('game ini memakai {n}', 'this game uses {n}'), { n: ps.length })) : ''}</span>${isTrialHost() ? `<button class="btn btn-ghost pulsa-btn" onclick="openTrialInfo()">👑 ${esc(LX('Upgrade', 'Upgrade'))}</button>` : `<button class="btn btn-ghost pulsa-btn" onclick="openTopup()">➕ ${esc(LX('Tambah kuota', 'Add quota'))}</button>`}`;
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
            <div class="g-inner" id="g-inner"><div id="g-banner"></div><div id="g-overlay"></div><div class="board-list zoomable" id="g-boardlist" onclick="zoomPanel('list')"></div></div></div>
        </div>
      </div>
      <div class="side">
        <div class="card action-card" id="g-action"></div>
        <div class="card action-card" id="g-reach"></div>
        <div class="casino side-trend" id="g-trend"></div>
      </div>
    </div>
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
      ${H.trialNo ? `<div class="round-box trial"><span class="lbl">🎓 ${esc(LX('Latihan', 'Practice'))}</span><span class="val">${H.trialNo}<span class="muted" style="font-size:22px"> / 3</span></span></div>` : `<div class="round-box"><span class="lbl">${esc(t('round'))}</span><span class="val">${H.round}<span class="muted" style="font-size:22px"> / ${H.maxRounds}</span></span></div>`}
      ${H.phase === 'BRIEF' ? '' : `<span class="pill ${pillCls}"><span class="dot ${H.phase === 'BETTING' ? 'pulse' : ''}"></span>${esc(phaseLabel())}</span>`}
      <span class="pill">📋 ${esc(t('rulesNow', { min: r.minBet, max: r.maxBet, s: r.maxBetsPerRound }))}</span>
      ${H.rules && H.rules.event ? `<span class="pill gold event-pill">📰 ${esc(eventTitle(H.rules.event))}</span>` : ''}
      ${H.demo ? `<span class="pill demo-pill">🧪 ${esc(LX('MODE COBA', 'TRY MODE'))}</span>` : `<span class="pill">${esc(t('roomLocked'))}</span>`}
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
  const inner = document.getElementById('g-inner');
  wrap.classList.toggle('hidden', !show);
  // the players list steps aside while the dice are on the board, so it never covers them
  if (inner) inner.classList.toggle('dice-on', show);
  if (!show) { H.dicePrev = H.phase; wrap.classList.remove('fade'); return; }
  diceSync(wrap, H.phase, H.die1, H.die2, H.dicePrev);
  H.dicePrev = H.phase;
  if (H.phase === 'MOVING') setTimeout(() => { if (H.phase === 'MOVING') { wrap.classList.add('fade'); if (inner) inner.classList.remove('dice-on'); } }, 900);
  else wrap.classList.remove('fade');
}

function updateActionPanel() {
  const el = document.getElementById('g-action');
  if (!el) return;
  const ps = Object.values(H.players);
  const lockedN = ps.filter(p => p.bet && p.bet.locked).length;
  const en = LANG === 'en';
  let html = '';
  if (H.phase === 'BRIEF') {
    html = `<div class="phase-title">🎓 ${esc(LX('Latihan', 'Practice'))} ${H.trialNo}/3</div>
      <p class="card-sub">${esc(LX('Bacakan kartu fokus di papan, lalu mulai.', 'Read the focus card on the board aloud, then start.'))}</p>
      <button id="g-primary" class="btn btn-primary btn-block btn-xl pulse" style="margin-top:12px" onclick="beginTrialBetting()">▶ ${esc(LX('Mulai latihan', 'Start practice'))} ${H.trialNo}</button>`;
  } else if (H.phase === 'BETTING') {
    html = `<div class="act-row"><div class="act-info"><div class="phase-title">${esc(t('phBetting'))}</div>
      <p class="card-sub">${esc(t('lockedCount', { n: lockedN, t: ps.length }))}</p></div>
      <div class="time-btns"><button class="btn btn-ghost" id="g-pause" onclick="togglePause()">${H.paused ? '▶ ' + esc(LX('Lanjut', 'Resume')) : '⏸ ' + esc(LX('Jeda', 'Pause'))}</button><button class="btn btn-ghost" id="g-plus" onclick="addTime(15)">＋15 ${esc(LX('detik', 'sec'))}</button></div>
      <button id="g-primary" class="btn btn-primary act-main" onclick="${digitalDice() ? 'rollDigital()' : 'closeBets()'}">${esc(digitalDice() ? t('closeAndRoll') : t('closeBets'))}</button></div>`;
  } else if (H.phase === 'CLOSED') {
    html = digitalDice()
      ? `<div class="phase-title">${esc(t('phClosed'))}</div><button id="g-primary" class="btn btn-primary btn-block btn-xl" style="margin-top:10px" onclick="rollDigital()">🎲 ${en ? 'Roll dice' : 'Lempar dadu'}</button>`
      : `<div class="phase-title">${esc(t('enterDie1'))}</div><div class="die-pick">${[1, 2, 3, 4, 5, 6].map(v => `<button onclick="setDie1(${v})">${v}</button>`).join('')}</div>`;
  } else if (H.phase === 'ROLLING') {
    html = `<div class="phase-title">🎲 ${esc(t('phRolling'))}…</div>`;
  } else if (H.phase === 'REVEAL_D1') {
    html = digitalDice()
      ? `<div class="phase-title">${esc(t('phReveal'))}…</div><p class="card-sub">${esc(t('die1Is', { d: H.die1 }))}</p>`
      : `<div class="phase-title">${esc(t('enterDie2'))}</div><p class="card-sub">${esc(t('die1Is', { d: H.die1 }))}</p><div class="die-pick">${[1, 2, 3, 4, 5, 6].map(v => `<button onclick="setDie2(${v})">${v}</button>`).join('')}</div>`;
  } else if (H.phase === 'MOVING') {
    html = `<div class="phase-title">${esc(t('phMoving'))}…</div><p class="card-sub">🎲 ${H.die1} + ${H.die2} = ${H.die1 + H.die2}</p>`;
  } else if (H.phase === 'RESULT' && H.trialNo) {
    html = `<div class="phase-title">${esc(t('phResult'))} — ${esc(LX('latihan', 'practice'))} ${H.trialNo}/3</div>
      <button class="btn btn-primary btn-block btn-xl" style="margin-top:10px" onclick="continueGame()">${esc(H.trialNo < 3 ? LX('Latihan berikutnya', 'Next practice') + ` (${H.trialNo + 1}/3)` : LX('Selesai latihan → mulai ronde 1', 'End practice → start round 1'))}</button>
      ${H.trialNo === 3 ? `<div class="muted" style="font-size:12px;font-weight:800;margin-top:8px">${esc(LX('Semua poin akan kembali ke 1.000.', 'All points will reset to 1,000.'))}</div>` : ''}`;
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
        ${showOpt('revealSteps') ? `<div class="steps" style="justify-content:center">${it.steps.map(s => `<span class="step ${possible(s) ? '' : 'off'}">${s}</span>`).join('')}</div>` : ''}
        ${showOpt('showProb') ? `<div class="reach-meta">${Math.round(it.prob * 1000) / 10}%</div>` : ''}
      </div>`;
    }).join('')}</div>`;
}

function updatePlayersPanel() {
  const el = document.getElementById('g-boardlist');
  const ps = Object.values(H.players);
  const nLocked = ps.filter(p => p.bet && p.bet.locked).length;
  const sub = document.querySelector('#g-action .card-sub');
  if (sub && H.phase === 'BETTING') sub.textContent = t('lockedCount', { n: nLocked, t: ps.length });
  queueBoardPublish();
  if (!el) return;
  if (H.phase === 'BRIEF') { el.innerHTML = ''; return; }
  const head = `<div class="bl-head"><span>👥 ${esc(t('participants'))} <b>${ps.length}</b></span>${H.phase === 'BETTING'
    ? `<span class="bl-lock ${nLocked === ps.length && ps.length ? 'all' : ''}">🔒 ${esc(fill(LX('{n}/{t} terkunci', '{n}/{t} locked'), { n: nLocked, t: ps.length }))}</span>`
    : `<span class="muted">${esc(H.settings.bank ? t('netWorth') : t('capital'))} • 🧠 ${esc(t('dqShort'))}</span>`}</div>`;
  const rows = ranked().map((p, i) => {
    const dq = p.ledger.length >= 2 ? analyzeDeep(p.ledger).dq : null;
    const dqCls = dq == null ? '' : dq >= 65 ? 'good' : dq >= 45 ? 'mid' : 'low';
    const lr = lastRow(p);
    const fresh = lr && (H.trialNo ? lr.trial === H.trialNo : lr.round === H.round);
    let st = '';
    if (H.rules && !canStillPlay(p) && H.phase !== 'RESULT') st = `<span class="st muted">${esc(t('broke'))}</span>`;
    else if (H.phase === 'BETTING') st = p.bet && p.bet.locked ? `<span class="st pos">🔒</span>` : `<span class="st muted">${esc(t('choosing'))}</span>`;
    else if (H.phase === 'RESULT' && fresh) st = `<span class="st ${lr.net > 0 ? 'pos' : lr.net < 0 ? 'neg' : 'muted'}">${signed(lr.net)}</span>`;
    const showBet = p.bet && (p.bet.locked || H.phase !== 'BETTING') && H.phase !== 'LOBBY';
    const bankTxt = (p.savings || p.loan) ? `<span class="pbank">🏦 ${fmt(p.savings || 0)}${p.loan ? ` • <span class="neg">−${fmt(p.loan)}</span>` : ''}</span>` : '';
    return `<div class="bl-row ${H.presence[p.uid] ? '' : 'offline'} ${i < 3 ? 'top' : ''}">
      <span class="bl-rk">${i + 1}</span>
      <div class="avatar" style="background:${avatarColor(p.name)}">${esc(initials(p.name))}</div>
      <div class="bl-nm"><div class="bl-line"><b>${esc(p.name)}</b>${p.team ? `<small class="pteam">👥 ${esc(p.team)}</small>` : ''}${histDots(p.ledger.map(r => r.net))}</div>
        <div class="bl-line">${showBet ? betChipsHtml(p.bet) : ''}${bankTxt}</div></div>
      <span class="bl-cap">${fmt(netWorth(p))}</span>
      <span class="dq ${dqCls}" title="${esc(t('dqShort'))}">${dq == null ? '—' : Math.round(dq) + '%'}</span>${st}
    </div>`;
  }).join('') || `<div class="muted" style="padding:8px">—</div>`;
  el.innerHTML = head + `<div class="bl-rows">${rows}</div>`;
  if (H.zoom === 'list') fillZoom();
}

// ---------- Click a panel on the board to see it large (the game screen stays behind) ----------
function zoomPanel(kind) {
  if (kind === 'list' && !document.querySelector('#g-boardlist .bl-row')) return;
  if (kind === 'next' && !(H.phase === 'RESULT' && H.lastLanded)) return;
  closeZoom();
  H.zoom = kind;
  const m = document.createElement('div');
  m.className = 'modal zoom-modal'; m.id = 'zoom-modal';
  m.onclick = closeZoom;
  m.innerHTML = `<div class="zoom-card" title="${esc(LX('Klik untuk menutup', 'Click to close'))}"><button class="zoom-x" aria-label="close">✕</button><div class="zoom-body ${kind}" id="zoom-body"></div></div>`;
  document.body.appendChild(m);
  fillZoom();
}
function fillZoom() {
  const body = document.getElementById('zoom-body');
  if (!body) { H.zoom = null; return; }
  if (H.zoom === 'list') body.innerHTML = `<div class="board-list">${document.getElementById('g-boardlist')?.innerHTML || ''}</div>`;
  else body.innerHTML = H.lastLanded ? nextStripHtml(H.lastLanded.tile) : '';
  // scale the panel up to fill the popup (a long list scrolls instead of shrinking)
  body.style.zoom = 1;
  const card = body.parentElement, cw = card.clientWidth - 44, ch = card.clientHeight - 30;
  const w = body.scrollWidth || 1, h = body.scrollHeight || 1;
  const z = H.zoom === 'list' ? Math.min(cw / w, 2.4) : Math.min(cw / w, (window.innerHeight * 0.8) / h, 3);
  body.style.zoom = Math.max(1, z).toFixed(2);
}
function closeZoom() {
  H.zoom = null;
  document.getElementById('zoom-modal')?.remove();
}
document.addEventListener('keydown', e => { if (e.key === 'Escape' && H.zoom) closeZoom(); });

// Win / loss mark for each real round (green = earned money, red = lost, grey = nothing changed)
function histDots(nets) {
  if (!nets || !nets.length) return '';
  return `<span class="hdots">${nets.slice(-15).map(n => `<i class="${n > 0 ? 'w' : n < 0 ? 'l' : 'z'}"></i>`).join('')}</span>`;
}

// Keep the on-board list inside the board's empty centre, following the camera zoom
function placeInner(cam) {
  const el = document.getElementById('g-inner');
  if (!el) return;
  const A = 0.165, B = 0.835, x0s = cam.cx - cam.s / 2, y0s = cam.cy - cam.s / 2;
  const fx = v => (v - x0s) / cam.s, fy = v => (v - y0s) / cam.s;
  const l = Math.max(0.015, fx(A)), r = Math.min(0.985, fx(B)), tp = Math.max(0.015, fy(A)), bt = Math.min(0.985, fy(B));
  const w = r - l, h = bt - tp;
  const tiny = w < 0.32 || h < 0.22;
  const key = [l, tp, w, h].map(v => v.toFixed(3)).join(',') + tiny;
  if (el._key === key) return;
  el._key = key;
  el.classList.toggle('tiny', tiny);
  if (tiny) return;
  Object.assign(el.style, { left: l * 100 + '%', top: tp * 100 + '%', width: w * 100 + '%', height: h * 100 + '%' });
}

// Phones get the same table (top 10 + locked count), sent at most every ~0.8 s
function queueBoardPublish() {
  if (!NET.room || H.phase === 'LOBBY' || !H.phase) return;
  clearTimeout(H.boardT);
  H.boardT = setTimeout(publishBoard, 800);
}
function publishBoard() {
  const ps = Object.values(H.players);
  const betShown = H.phase !== 'BETTING';
  const rows = ranked().slice(0, TOP_N).map(p => {
    const lr = lastRow(p), b = p.bet;
    const pick = b && (b.locked || betShown) ? { bets: clean(b.bets) || null, ins: Object.keys(b.insurance || {}).filter(k => b.insurance[k]) } : null;
    return { uid: p.uid, name: p.name, worth: netWorth(p), last: lr ? lr.net : null, hist: p.ledger.map(r => r.net > 0 ? 'w' : r.net < 0 ? 'l' : 'z').join(''), pick, lk: Boolean(b && b.locked) };
  });
  const data = { round: H.round, trial: H.trialNo || null, phase: H.phase, locked: ps.filter(p => p.bet && p.bet.locked).length, total: ps.length, rows };
  const js = JSON.stringify(data);
  if (js === H.boardJs) return;
  H.boardJs = js;
  // stored under scores/ because phones may already read that node (no database rule change needed)
  NET.api.set(R('scores/_board'), data).catch(e => console.warn('publish board', e));
}

// What a player has locked in — shown live on the projector
function betChipsHtml(b) {
  const parts = Object.entries(b.bets || {}).filter(([, v]) => v > 0).map(([c, v]) => `<span class="bchip" title="${esc(charName(c))}"><img src="${artSrc(c)}" alt="">${fmt(v)}</span>`);
  Object.entries(b.insurance || {}).filter(([, v]) => v).forEach(([c]) => parts.push(`<span class="bchip ins" title="${esc(LX('Asuransi', 'Insurance'))} ${esc(charName(c))}">🛡<img src="${artSrc(c)}" alt=""></span>`));
  const bk = b.bank || {};
  if (bk.save > 0) parts.push(`<span class="bchip bank">🏦 +${fmt(bk.save)}</span>`);
  if (bk.save < 0) parts.push(`<span class="bchip bank">🏦 −${fmt(-bk.save)}</span>`);
  if (bk.loan > 0) parts.push(`<span class="bchip loan">💳 +${fmt(bk.loan)}</span>`);
  if (bk.loan < 0) parts.push(`<span class="bchip bank">💳 −${fmt(-bk.loan)}</span>`);
  if (!parts.length) parts.push(`<span class="bchip pass">${esc(LX('tidak berinvestasi', 'pass'))}</span>`);
  return `<span class="bchips">${parts.join('')}</span>`;
}

function updateOverlay() {
  const el = document.getElementById('g-overlay'), ban = document.getElementById('g-banner');
  if (ban) {
    let b = '';
    if (H.phase === 'BETTING' && H.rulesChanged) b += `<div class="rules-banner blink">${esc(t('rulesChanged'))}<small>${esc(rulesDiffText(H.prevRules, H.rules))}</small></div>`;
    if (H.phase === 'BETTING' && H.realStart && H.round === 1) b += `<div class="rules-banner">${esc(LX('Permainan sungguhan dimulai!', 'The real game begins!'))}<small>${esc(LX('Semua pemain kembali ke 1.000 poin.', 'Everyone is back to 1,000 points.'))}</small></div>`;
    if (H.phase === 'BETTING' && H.rules && H.rules.event) b += `<div class="event-banner blink"><span class="eb-k">📰 ${esc(t('breaking'))}</span><b>${esc(eventTitle(H.rules.event))}</b><small>${esc(eventDesc(H.rules.event))}</small></div>`;
    ban.innerHTML = b ? `<div class="banner-stack">${b}</div>` : '';
  }
  if (!el) return;
  const setHtml = h => { if (el._html !== h) { el._html = h; el.innerHTML = h; } }; // avoid restarting animations
  if (H.phase === 'BRIEF') { setHtml(`<div class="result-stack">${briefHtml(H.trialNo)}</div>`); return; }
  if (H.phase !== 'RESULT' || !H.lastLanded) { if (H.zoom === 'next') closeZoom(); setHtml(''); return; }
  const { c, tile } = H.lastLanded;
  const ch = CHARACTERS[c];
  const risk = ch.type === 'risk', safe = ch.type === 'safe';
  const winners = Object.values(H.players).map(p => ({ p, r: lastRow(p) })).filter(x => x.r && (H.trialNo ? x.r.trial === H.trialNo : x.r.round === H.round) && x.r.net > 0).sort((a, b) => b.r.net - a.r.net);
  setHtml(`<div class="result-stack"><div class="result-overlay ${risk ? 'risk' : ''} ${safe ? 'safe' : ''}">
    <img class="art" src="${artSrc(c)}" alt="">
    <div style="min-width:0">
      <div class="muted" style="font-weight:800">${esc(t('landedOn'))} #${tile}</div>
      <div style="font:800 30px/1.1 var(--font-head)">${esc(charName(c))} <span class="lev ${risk ? 'risk' : ''} ${safe ? 'safe' : ''}" style="font-size:18px;vertical-align:middle">${risk ? '−' + Math.round(ch.uninsuredLoss * 100) + '%' : safe ? 'REFUND' : '×' + ch.leverage}</span></div>
      ${risk ? `<div class="neg" style="font-weight:800">${esc(t('eelHit'))}</div>` : safe ? `<div style="font-weight:800;color:var(--teal)">${esc(t('safeHit'))}</div>` : (winners.length ? `<div class="pos" style="font-weight:800;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">🏆 ${winners.slice(0, 3).map(w => esc(w.p.name) + ' ' + signed(w.r.net)).join(' • ')}</div>` : '')}
    </div></div>${H.trialNo ? lessonHtml(H.lesson) : H.round < H.maxRounds ? `<div class="zoomable zw" onclick="zoomPanel('next')">${nextStripHtml(tile)}</div>` : ''}</div>`);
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
  cv._onCam = placeInner;
  drawBoard(cv, { pawnPos: H.animPos !== null ? H.animPos : H.pawnPos, phase: H.phase, die1: H.die1, moving: H.phase === 'MOVING',
    zoom: ['BETTING', 'CLOSED', 'ROLLING', 'REVEAL_D1', 'MOVING'].includes(H.phase), showSteps: showOpt('revealSteps') });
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
  const workshop = astroMode(H.settings.mode);
  return `<div class="host-wrap">
    <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap">
      <div><div class="card-title" style="font-size:30px">🏁 ${esc(t('finalTitle'))}</div><p class="card-sub">${H.demo ? `<span class="pill demo-pill">🧪 ${esc(LX('MODE COBA', 'TRY MODE'))}</span> ` : ''}${esc(NET.room)} • ${H.round} ${esc(t('rounds'))}</p></div>
      <div style="display:flex;gap:10px;flex-wrap:wrap"><button class="btn btn-ghost" onclick="window.print()">🖨 ${esc(t('printAll'))}</button><button class="btn btn-ghost" onclick="exportCsv()">📥 ${esc(t('csv'))}</button>${H.demo ? '' : `<button class="btn btn-ghost" onclick="sendReport()">${isTrialHost() ? '🔒' : '📧'} ${esc(t('sendReport'))}</button>`}<button class="btn btn-primary" onclick="playAgain()">↻ ${esc(t('playAgain'))}</button></div>
    </div>
    ${podiumHtml(rk.slice(0, 3).map(p => ({ name: p.name, value: netWorth(p), team: p.team })))}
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

// Top-3 podium (2 – 1 – 3), shared by the projector and the phones
function podiumHtml(top, small = false) {
  if (!top.length) return '';
  const medals = ['🥇', '🥈', '🥉'], order = [1, 0, 2];
  return `<div class="podium3 ${small ? 'small' : ''}">${order.map(i => {
    const p = top[i];
    if (!p) return `<div class="pod3 empty p${i + 1}"><div class="pod3-step">${i + 1}</div></div>`;
    return `<div class="pod3 p${i + 1}">
      <div class="pod3-who"><div class="medal">${medals[i]}</div>
        <div class="avatar" style="background:${avatarColor(p.name)}">${esc(initials(p.name))}</div>
        <div class="pod3-name">${esc(p.name)}</div>${p.team ? `<div class="pteam">👥 ${esc(p.team)}</div>` : ''}
        <div class="pod3-val">${fmt(p.value)}</div><div class="pod3-d ${p.value >= START_CAPITAL ? 'pos' : 'neg'}">${signed(p.value - START_CAPITAL)}</div></div>
      <div class="pod3-step">${i + 1}</div></div>`;
  }).join('')}</div>`;
}

function playerDetailHtml(p, forPrint = false) {
  const a = analyzeDeep(p.ledger);
  const astro = astroMode(H.settings.mode) ? astroProfile(p) : null;
  return `<div class="detail ${forPrint ? 'print-page' : ''}">
    <div style="display:flex;align-items:center;gap:12px;margin-bottom:10px">
      <div class="avatar" style="width:46px;height:46px;font-size:18px;background:${avatarColor(p.name)}">${esc(initials(p.name))}</div>
      <div><div style="font:800 22px var(--font-head)">${esc(p.name)}</div><div class="muted" style="font-weight:800">${fmt(netWorth(p))} pts • ${signed(netWorth(p) - START_CAPITAL)}${p.team ? ' • 👥 ' + esc(p.team) : ''}</div></div>
    </div>
    ${H.narr && H.narr[p.uid] ? narrativeCard(H.narr[p.uid]) : ''}
    <div class="ast-title">${esc(t('analysisTitle'))}</div>
    ${insightReport(p.ledger, { audience: audOf(H.settings.mode), topic: p.topic || 'free' })}
    <div class="ast-title" style="margin-top:14px">📋 ${esc(t('history'))}</div>
    ${historyTableHtml(p.ledger)}
    ${astro ? `<div class="ast-title" style="margin-top:14px">${esc(t('myAstro'))}</div>${astroHtml(astro, p.ledger, a, audOf(H.settings.mode))}` : ''}
    ${astro && p.ledger.length ? `<div class="ast-title" style="margin-top:14px">${esc(mirrorTitle(audOf(H.settings.mode)))}</div>${mirrorHtml(astro, p.ledger, a, audOf(H.settings.mode))}` : ''}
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
  if (isTrialHost()) { if (!auto) { toast(LX('Laporan email terbuka setelah upgrade', 'Email reports open after the upgrade'), 'bad'); openTrialInfo(); } return; }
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
  const card = i == null ? '' : `<div class="flip-card"><div class="flip-in"><div class="flip-back"><img src="assets/emblem.webp" alt=""><span>CASHINO ROYALE</span></div><div class="flip-front">${quoteCardHtml(i)}</div></div></div>`;
  m.innerHTML = `<div class="quote-stack">${card}${recapHtml(H.recap)}<div class="quote-go">▶ ${esc(LX('Ketuk layar untuk lanjut ke ronde', 'Tap the screen to go on to round'))} ${H.round + 1}</div></div>`;
  m.onclick = quoteDone;
  document.body.appendChild(m);
  setTimeout(() => m.classList.add('flipped'), 80);
  sfx.rulesChange();
}
// Host taps the card: it closes on every screen and the next round starts
function quoteDone() { closeQuote(); continueGame(); }
function closeQuote() { const m = document.getElementById('quote-modal'); if (m) m.remove(); }

// =====================================================================
// Boot
// =====================================================================
async function hostBoot() {
  Music.setRole('host');
  trialClamp();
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
  if (H.settings.ai) aiQuotaCheck();
}
