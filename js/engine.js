/* CASHINO ROYALE — game rules: settlement, validation, behaviour analysis */
'use strict';

// Insurance premium: 'fixed' = original board rule (30 / 50 pts); 'percent' = 3% / 5% of current capital (realistic)
const INS_PCT = { BELUT_KECIL: 0.03, BELUT_BESAR: 0.05 };
function premium(id, capital, mode, mult = 1) {
  const base = mode === 'percent' ? Math.max(5, Math.round(capital * INS_PCT[id])) : CHARACTERS[id].cost;
  return Math.max(1, Math.round(base * mult));
}
const insCost = (ins, capital, mode, mult = 1) => (ins && ins.BELUT_KECIL ? premium('BELUT_KECIL', capital, mode, mult) : 0) + (ins && ins.BELUT_BESAR ? premium('BELUT_BESAR', capital, mode, mult) : 0);

// ---------------- market news events (host draws one now and then) ----------------
const MARKET_EVENTS = {
  boom:      { icon: '🚀', t: ['Rally {a}!', '{a} rally!'], d: ['Harga {a} melonjak — pengalinya ×2 ronde ini.', '{a} is surging — its multiplier is doubled this round.'] },
  fear:      { icon: '😱', t: ['Pasar panik', 'Market panic'], d: ['Premi asuransi naik 2× ronde ini.', 'Insurance premiums are doubled this round.'] },
  calm:      { icon: '🕊', t: ['Pasar tenang', 'Calm markets'], d: ['Premi asuransi diskon 50% ronde ini.', 'Insurance premiums are 50% off this round.'] },
  liquidity: { icon: '💧', t: ['Likuiditas melimpah', 'Flood of liquidity'], d: ['Batas investasi maksimal ×2 ronde ini.', 'The maximum stake is doubled this round.'] },
  rate:      { icon: '🏦', t: ['Bunga naik', 'Rate hike'], d: ['Bunga tabungan & pinjaman ×2 ronde ini.', 'Savings and loan interest are doubled this round.'], needsBank: true }
};
const evOf = rules => (rules && rules.event && MARKET_EVENTS[rules.event.id]) ? rules.event : null;
function levOf(c, rules) {
  const e = evOf(rules);
  return (CHARACTERS[c].leverage || 0) * (e && e.id === 'boom' && e.asset === c ? 2 : 1);
}
function insMult(rules) {
  const e = evOf(rules);
  return e ? (e.id === 'fear' ? 2 : e.id === 'calm' ? 0.5 : 1) : 1;
}
function rateMult(rules) { const e = evOf(rules); return e && e.id === 'rate' ? 2 : 1; }
function eventTitle(e) { const m = MARKET_EVENTS[e.id]; return m.icon + ' ' + m.t[LANG === 'en' ? 1 : 0].replace('{a}', e.asset ? charName(e.asset) : ''); }
function eventDesc(e) { const m = MARKET_EVENTS[e.id]; return m.d[LANG === 'en' ? 1 : 0].replace('{a}', e.asset ? charName(e.asset) : ''); }
const rulesOf = r => (typeof r === 'string' || !r) ? { insMode: r || 'fixed' } : r;
const netWorth = p => (p.capital || 0) + (p.savings || 0) - (p.loan || 0);
const betTotal = bets => Object.values(bets || {}).reduce((a, b) => a + (Number(b) || 0), 0);

// Validate a bet coming from a phone against table rules, reach and capital. Returns clean bet or null.
// acct = { capital, savings, loan }. Bank moves happen first (save / withdraw, borrow / repay), then stakes must fit in the cash left.
function sanitizeBet(raw, acct, rules, byChar) {
  if (!raw) return null;
  if (typeof acct === 'number') acct = { capital: acct, savings: 0, loan: 0 };
  const mode = rules.insMode, mult = insMult(rules);
  let save = 0, loan = 0;
  if (rules.bank && raw.bank) {
    save = Math.round(Number(raw.bank.save) || 0);
    loan = Math.round(Number(raw.bank.loan) || 0);
    save = Math.max(-(acct.savings || 0), Math.min(acct.capital, save));
    const room = Math.max(0, (rules.maxLoan || 0) - (acct.loan || 0));
    loan = Math.max(-(acct.loan || 0), Math.min(room, loan));
    if (acct.capital - save + loan < 0) loan = Math.max(-(acct.loan || 0), save - acct.capital);
  }
  const cash = acct.capital - save + loan;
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
  if (cash < 0 || betTotal(bets) + insCost(insurance, cash, mode, mult) > cash) return null;
  const conf = raw.conf == null || raw.conf === '' ? null : Math.max(0, Math.min(100, Math.round(Number(raw.conf) / 10) * 10));
  return { bets, insurance, locked: Boolean(raw.locked), bank: { save, loan }, conf: Number.isFinite(conf) ? conf : null };
}

// Outcome for one landing character. Rules (confirmed by Mr. Wang):
// - Animal tile: bet on that animal pays stake × leverage profit (stake returned); other animal bets lost; premium paid.
// - Eel tile: ALL animal bets + premium lost, then disaster for EVERY player: −% of remaining capital (small % if insured for that eel).
function outcomeFor(capBefore, bets, ins, landedChar, rulesOrMode) {
  const rules = rulesOf(rulesOrMode);
  const stake = betTotal(bets);
  const prem = insCost(ins, capBefore, rules.insMode, insMult(rules));
  const invested = stake + prem;
  const c = CHARACTERS[landedChar];
  if (c.type === 'animal') {
    const won = bets[landedChar] || 0;
    const gain = won * levOf(landedChar, rules);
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

// ctx: { round, d1, d2, tile, startPos, hadEel, rules, popular }
function settlePlayer(p, landedChar, ctx) {
  const rules = rulesOf(ctx.rules || ctx.mode);
  const bet = p.bet || {};
  const bets = bet.bets || {}, ins = bet.insurance || {};
  const bank = bet.bank || { save: 0, loan: 0 };
  const capStart = p.capital;
  p.savings = (p.savings || 0) + bank.save;
  p.loan = (p.loan || 0) + bank.loan;
  const capBefore = Math.max(0, capStart - bank.save + bank.loan);   // cash at risk this round
  const res = outcomeFor(capBefore, bets, ins, landedChar, rules);
  // Expected net of this decision over all 11 possible dice totals (decision quality, independent of luck)
  let expNet = 0, expPass = 0;
  for (let s = 2; s <= 12; s++) {
    const tc = tileChar(wrapTile(ctx.startPos + s));
    expNet += DICE_WAYS[s] / 36 * outcomeFor(capBefore, bets, ins, tc, rules).net;
    expPass += DICE_WAYS[s] / 36 * outcomeFor(capBefore, {}, {}, tc, rules).net;
  }
  p.capital = Math.max(0, capBefore + res.net);
  // interest after the round: savings earn, loans cost
  const rm = rateMult(rules);
  const intS = rules.bank ? Math.round(p.savings * (rules.saveRate || 0) * rm) : 0;
  const intL = rules.bank ? Math.ceil(p.loan * (rules.loanRate || 0) * rm) : 0;
  p.savings += intS; p.loan += intL;
  const won = res.note && res.note.kind === 'win';
  const row = {
    round: ctx.round, d1: ctx.d1, d2: ctx.d2, sum: ctx.d1 + ctx.d2, tile: ctx.tile, c: landedChar, startPos: ctx.startPos,
    bets: clean(bets) || {}, insurance: clean(ins) || {}, hadEel: ctx.hadEel, mode: rules.insMode || 'fixed',
    capBefore, invested: res.invested, net: p.capital - capBefore, endCapital: p.capital, note: res.note,
    expNet: Math.round(expNet * 10) / 10, expPass: Math.round(expPass * 10) / 10,
    popular: ctx.popular || null, decideSec: bet.decideSec != null ? bet.decideSec : null,
    conf: betTotal(bets) > 0 && bet.conf != null ? bet.conf : null, won,
    event: evOf(rules) ? rules.event.id : null,
    save: bank.save, borrow: bank.loan, savings: p.savings, loanBal: p.loan, intS, intL, netWorth: netWorth(p)
  };
  p.ledger.push(row);
  return row;
}

// ---------------- behaviour analysis (end report) ----------------
const ARCH = {
  observer:   { id: ['Pengamat', 'Observer'], color: '#9fb3d6', d: ['Lebih banyak mengamati daripada berinvestasi.', 'Watched more than they invested.'] },
  protector:  { id: ['Penjaga Modal', 'Capital Keeper'], color: '#4cc3ff',
                d: ['Mengutamakan keamanan modal: investasi kecil dan rajin memakai proteksi.', 'Puts safety first: small stakes and regular protection.'] },
  strategic:  { id: ['Penyeimbang', 'Balancer'], color: '#2ee6c5',
                d: ['Menyeimbangkan peluang dan perlindungan.', 'Balances opportunity and protection.'] },
  aggressive: { id: ['Pemburu Peluang', 'Opportunity Hunter'], color: '#ffa94d',
                d: ['Berani memasang besar demi hasil besar.', 'Willing to stake big for a big result.'] },
  chaser:     { id: ['Pemain Reaktif', 'Reactive Player'], color: '#ff8fa0',
                d: ['Pilihan cenderung berubah setelah menang atau kalah — perasaan ikut berperan.', 'Choices tend to shift after wins or losses — feelings play a part.'] }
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
