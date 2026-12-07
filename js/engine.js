/* CASHINO ROYALE — game rules: settlement, validation, behaviour analysis */
'use strict';

// Insurance premium: 'fixed' = original board rule (30 / 50 pts); 'percent' = 3% / 5% of current capital (realistic)
const INS_PCT = { BELUT_KECIL: 0.03, BELUT_BESAR: 0.05 };
function premium(id, capital, mode) {
  if (mode === 'percent') return Math.max(5, Math.round(capital * INS_PCT[id]));
  return CHARACTERS[id].cost;
}
const insCost = (ins, capital, mode) => (ins && ins.BELUT_KECIL ? premium('BELUT_KECIL', capital, mode) : 0) + (ins && ins.BELUT_BESAR ? premium('BELUT_BESAR', capital, mode) : 0);
const betTotal = bets => Object.values(bets || {}).reduce((a, b) => a + (Number(b) || 0), 0);

// Validate a bet coming from a phone against table rules, reach and capital. Returns clean bet or null.
function sanitizeBet(raw, capital, rules, byChar) {
  const mode = rules.insMode;
  if (!raw) return null;
  const bets = {};
  let count = 0;
  for (const [c, v] of Object.entries(raw.bets || {})) {
    const amt = Math.floor(Number(v) || 0);
    if (amt <= 0 || !byChar[c] || !CHARACTERS[c] || CHARACTERS[c].type !== 'animal') continue;
    if (count >= rules.maxBetsPerRound) break;
    bets[c] = Math.min(rules.maxBet, Math.max(rules.minBet, amt));
    count++;
  }
  const insurance = {
    BELUT_KECIL: Boolean(raw.insurance && raw.insurance.BELUT_KECIL && byChar.BELUT_KECIL),
    BELUT_BESAR: Boolean(raw.insurance && raw.insurance.BELUT_BESAR && byChar.BELUT_BESAR)
  };
  if (betTotal(bets) + insCost(insurance, capital, mode) > capital) return null;
  return { bets, insurance, locked: Boolean(raw.locked) };
}

// Outcome for one landing character. Rules (confirmed by Mr. Wang):
// - Animal tile: bet on that animal pays stake × leverage profit (stake returned); other animal bets lost; premium paid.
// - Eel tile: ALL animal bets + premium lost, then disaster for EVERY player: −% of remaining capital (small % if insured for that eel).
function outcomeFor(capBefore, bets, ins, landedChar, mode) {
  const stake = betTotal(bets);
  const prem = insCost(ins, capBefore, mode);
  const invested = stake + prem;
  const c = CHARACTERS[landedChar];
  if (c.type === 'animal') {
    const won = bets[landedChar] || 0;
    const gain = won * c.leverage;
    const note = won > 0 ? { kind: 'win', c: landedChar, gain } : (stake > 0 ? { kind: 'miss', lost: stake - won } : { kind: 'pass' });
    if (prem) note.insCost = prem;
    return { net: gain - (stake - won) - prem, invested, note };
  }
  if (c.type === 'safe') { // Safe Haven: every bet comes back; only the insurance premium is spent
    const note = { kind: 'safe' };
    if (prem) note.insCost = prem;
    return { net: -prem, invested, note };
  }
  const insured = Boolean(ins[landedChar]);
  const rate = insured ? c.insuredLoss : c.uninsuredLoss;
  const penalty = Math.round(Math.max(0, capBefore - invested) * rate);
  const note = { kind: 'eel', c: landedChar, insured, rate, penalty };
  if (prem) note.insCost = prem;
  return { net: -invested - penalty, invested, note };
}

// ctx: { round, d1, d2, tile, startPos, hadEel, mode, popular, decideSec }
function settlePlayer(p, landedChar, ctx) {
  const capBefore = p.capital;
  const bets = (p.bet && p.bet.bets) || {};
  const ins = (p.bet && p.bet.insurance) || {};
  const res = outcomeFor(capBefore, bets, ins, landedChar, ctx.mode);
  // Expected net of this decision over all 11 possible dice totals (decision quality, independent of luck)
  let expNet = 0;
  for (let s = 2; s <= 12; s++) expNet += DICE_WAYS[s] / 36 * outcomeFor(capBefore, bets, ins, tileChar(wrapTile(ctx.startPos + s)), ctx.mode).net;
  // Same expectation if the player had simply passed (no bet, no insurance) — the baseline
  let expPass = 0;
  for (let s = 2; s <= 12; s++) expPass += DICE_WAYS[s] / 36 * outcomeFor(capBefore, {}, {}, tileChar(wrapTile(ctx.startPos + s)), ctx.mode).net;
  p.capital = Math.max(0, capBefore + res.net);
  const row = {
    round: ctx.round, d1: ctx.d1, d2: ctx.d2, sum: ctx.d1 + ctx.d2, tile: ctx.tile, c: landedChar, startPos: ctx.startPos,
    bets: clean(bets) || {}, insurance: clean(ins) || {}, hadEel: ctx.hadEel, mode: ctx.mode || 'fixed',
    capBefore, invested: res.invested, net: p.capital - capBefore, endCapital: p.capital, note: res.note,
    expNet: Math.round(expNet * 10) / 10, expPass: Math.round(expPass * 10) / 10,
    popular: ctx.popular || null, decideSec: (p.bet && p.bet.decideSec != null) ? p.bet.decideSec : null
  };
  p.ledger.push(row);
  return row;
}

// ---------------- behaviour analysis (end report) ----------------
const ARCH = {
  observer:     { id: ['Pengamat', 'Observer'], color: '#9fb3d6', d: ['Belum cukup data keputusan.', 'Not enough decisions yet.'] },
  protector:    { id: ['Pelindung Konservatif', 'Conservative Protector'], color: '#4cc3ff',
                  d: ['Sangat menjaga modal dan disiplin berasuransi, tapi cenderung melewatkan peluang besar.', 'Protects capital and insures with discipline, but tends to pass on big opportunities.'] },
  strategic:    { id: ['Pengambil Risiko Strategis', 'Strategic Risk-Taker'], color: '#2ee6c5',
                  d: ['Menyeimbangkan keberanian mengambil peluang dengan perlindungan saat di zona bahaya.', 'Balances bold moves with protection in danger zones.'] },
  aggressive:   { id: ['Oportunis Agresif', 'Aggressive Opportunist'], color: '#ffa94d',
                  d: ['Berani memasang besar untuk pengali tinggi dan siap menanggung risiko tanpa proteksi.', 'Stakes big on high multipliers and accepts unprotected risk.'] },
  chaser:       { id: ['Pengejar Kerugian', 'Loss Chaser'], color: '#ff5d73',
                  d: ['Sering menaikkan taruhan setelah kalah — waspadai keputusan emosional.', 'Often raises stakes right after losses — watch for emotional decisions.'] }
};

function analyze(p) {
  const rows = p.ledger || [];
  if (!rows.length) return { key: 'observer', avgRisk: 0, insRate: null };
  let sum = 0, opp = 0, insd = 0, chase = 0, played = 0;
  rows.forEach((r, i) => {
    const ratio = r.capBefore > 0 ? r.invested / r.capBefore * 100 : 0;
    sum += ratio;
    if (r.invested > 0) played++;
    if (r.hadEel) { opp++; if (r.insurance && (r.insurance.BELUT_KECIL || r.insurance.BELUT_BESAR)) insd++; }
    if (i > 0 && rows[i - 1].net < 0) {
      const prev = rows[i - 1];
      const prevRatio = prev.capBefore > 0 ? prev.invested / prev.capBefore * 100 : 0;
      if (ratio > prevRatio * 1.25 && ratio > 5) chase++;
    }
  });
  const avgRisk = sum / rows.length;
  const insRate = opp ? insd / opp * 100 : null;
  let key = 'strategic';
  if (played === 0) key = 'observer';
  else if (chase >= 3) key = 'chaser';
  else if (avgRisk < 8 && (insRate === null || insRate >= 60)) key = 'protector';
  else if (avgRisk >= 18 && (insRate === null || insRate < 40)) key = 'aggressive';
  return { key, avgRisk, insRate, chase };
}
const archName = key => ARCH[key].id[LANG === 'en' ? 1 : 0];
const archDesc = key => ARCH[key].d[LANG === 'en' ? 1 : 0];

// Workshop mode: simple Western sun sign + BaZi year stem (beta, for reflection only)
function astroMeta(birthDate) {
  if (!birthDate) return null;
  const d = new Date(birthDate + 'T12:00:00');
  if (isNaN(d)) return null;
  const y = d.getFullYear(), m = d.getMonth() + 1, day = d.getDate();
  const stems = ['Yang Metal (Geng)', 'Yin Metal (Xin)', 'Yang Water (Ren)', 'Yin Water (Gui)', 'Yang Wood (Jia)', 'Yin Wood (Yi)', 'Yang Fire (Bing)', 'Yin Fire (Ding)', 'Yang Earth (Wu)', 'Yin Earth (Ji)'];
  const before = (m === 1) || (m === 2 && day < 4); // tahun BaZi berganti sekitar 4 Februari (Li Chun)
  const yearStem = stems[((before ? y - 1 : y) % 10 + 10) % 10];
  const signs = [[1, 19, 'Capricorn'], [2, 18, 'Aquarius'], [3, 20, 'Pisces'], [4, 19, 'Aries'], [5, 20, 'Taurus'], [6, 20, 'Gemini'], [7, 22, 'Cancer'], [8, 22, 'Leo'], [9, 22, 'Virgo'], [10, 22, 'Libra'], [11, 21, 'Scorpio'], [12, 21, 'Sagittarius'], [12, 31, 'Capricorn']];
  const sun = signs.find(([mm, dd]) => m < mm || (m === mm && day <= dd))[2];
  return { yearStem, sun };
}
