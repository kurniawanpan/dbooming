/* D'booming v6 — "psychologist" lens on decisions.
   Behaviour-based reflection from 15 rounds of choices; NOT a clinical assessment. */
'use strict';

const median = a => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const mean = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0;
const stdev = a => { if (a.length < 2) return 0; const m = mean(a); return Math.sqrt(mean(a.map(x => (x - m) ** 2))); };

function analyzeDeep(rows) {
  rows = (rows || []).filter(Boolean).sort((a, b) => a.round - b.round);
  const n = rows.length;
  const base = analyze({ ledger: rows });
  const out = { key: base.key, rounds: n };
  if (!n) return out;

  const stakePct = r => r.capBefore > 0 ? r.invested / r.capBefore * 100 : 0;
  const played = rows.filter(r => r.invested > 0);
  const betRounds = rows.filter(r => betTotal(r.bets) > 0);

  // 1. Risk appetite & consistency
  out.avgStake = mean(rows.map(stakePct));
  out.stakeVol = stdev(played.map(stakePct));
  out.passRate = (n - played.length) / n * 100;

  // 2. Decision quality: edge of each decision vs simply passing (expected value, independent of luck)
  const edges = played.map(r => (r.expNet ?? 0) - (r.expPass ?? 0));
  out.dq = played.length ? edges.filter(e => e >= 0).length / played.length * 100 : null;
  out.expTotal = rows.reduce((s, r) => s + ((r.expNet ?? 0) - (r.expPass ?? 0)), 0);
  out.actualTotal = rows.reduce((s, r) => s + r.net, 0) - rows.reduce((s, r) => s + (r.expPass ?? 0), 0);
  out.luck = out.actualTotal - out.expTotal;

  // 3. What they bet on: longshots vs favourites; best-option recognition
  let pts = 0, longPts = 0, teriPts = 0, bestHits = 0, bestOpp = 0;
  betRounds.forEach(r => {
    const { byChar } = reachable(r.startPos ?? 0);
    const animals = Object.values(byChar).filter(x => x.char.type === 'animal');
    const q = byChar.SAFE ? byChar.SAFE.prob : 0;
    const best = animals.sort((a, b) => evPerPoint(b.prob, b.char.leverage, q) - evPerPoint(a.prob, a.char.leverage, q))[0];
    for (const [c, amt] of Object.entries(r.bets)) {
      pts += amt;
      if (CHARACTERS[c].leverage >= 10) longPts += amt;
      if (c === 'TERI') teriPts += amt;
    }
    if (best && evPerPoint(best.prob, best.char.leverage, q) > 0) { bestOpp++; if (r.bets[best.c]) bestHits++; }
  });
  out.longshot = pts ? longPts / pts * 100 : 0;
  out.favourite = pts ? teriPts / pts * 100 : 0;
  out.bestSpot = bestOpp ? bestHits / bestOpp * 100 : null;

  // 4. Emotional reactions: after a loss / after a win
  const dAfterLoss = [], dAfterWin = [];
  let chase = 0;
  for (let i = 1; i < n; i++) {
    const prev = rows[i - 1], cur = rows[i];
    const d = stakePct(cur) - stakePct(prev);
    if (prev.net < 0 && prev.invested > 0) { dAfterLoss.push(d); if (d > 0 && stakePct(cur) > stakePct(prev) * 1.25 && stakePct(cur) > 5) chase++; }
    if (prev.net > 0) dAfterWin.push(d);
  }
  out.afterLoss = dAfterLoss.length ? mean(dAfterLoss) : null;
  out.afterWin = dAfterWin.length ? mean(dAfterWin) : null;
  out.chase = chase;

  // 5. Prospect theory: risk when behind vs ahead of the starting capital
  const behind = rows.filter(r => r.capBefore < START_CAPITAL).map(stakePct);
  const ahead = rows.filter(r => r.capBefore >= START_CAPITAL).map(stakePct);
  out.behind = behind.length ? mean(behind) : null;
  out.ahead = ahead.length ? mean(ahead) : null;

  // 6. Insurance rationality: was protection worth its price that round?
  let worthIns = 0, worthSkip = 0, cheapIns = 0, cheapSkip = 0;
  rows.forEach(r => {
    const { byChar } = reachable(r.startPos ?? 0);
    ['BELUT_KECIL', 'BELUT_BESAR'].forEach(id => {
      const e = byChar[id];
      if (!e) return;
      const prem = premium(id, r.capBefore, r.mode);
      const exposed = Math.max(0, r.capBefore - r.invested);
      const saving = e.prob * exposed * (CHARACTERS[id].uninsuredLoss - CHARACTERS[id].insuredLoss);
      const worth = saving >= prem;
      const bought = Boolean(r.insurance && r.insurance[id]);
      if (worth && bought) worthIns++; else if (worth) worthSkip++; else if (bought) cheapIns++; else cheapSkip++;
    });
  });
  Object.assign(out, { worthIns, worthSkip, cheapIns, cheapSkip, insOpp: worthIns + worthSkip + cheapIns + cheapSkip });

  // 7. Social influence: picking the class's most popular animal
  const withPop = betRounds.filter(r => r.popular);
  out.conformity = withPop.length >= 3 ? withPop.filter(r => r.bets[r.popular]).length / withPop.length * 100 : null;

  // 8. Decision speed
  const times = rows.map(r => r.decideSec).filter(v => v != null);
  out.speed = median(times);
  out.timeouts = rows.filter(r => r.decideSec == null && r.invested === 0).length;

  // 9. Confidence calibration: stated confidence vs how often the bet actually won
  const withConf = rows.filter(r => r.conf != null && r.invested > 0);
  if (withConf.length >= 3) {
    out.confAvg = mean(withConf.map(r => r.conf));
    out.hitRate = withConf.filter(r => r.won).length / withConf.length * 100;
    out.expHit = mean(withConf.map(r => { // the real chance of the bet winning, from the board
      const { byChar } = reachable(r.startPos ?? 0);
      return Object.keys(r.bets || {}).reduce((a, c) => a + (byChar[c] ? byChar[c].prob : 0), 0) * 100;
    }));
    out.overconf = out.confAvg - out.expHit;
  }
  // 10. Bank use
  out.saved = rows.some(r => r.save > 0);
  out.borrowed = rows.some(r => r.borrow > 0);
  const last = rows[rows.length - 1];
  out.endLoan = last && last.loanBal ? last.loanBal : 0;

  // ---- pick insights ----
  const S = [], B = [], Q = [];
  if (out.dq != null && out.dq >= 65) S.push(['dqHigh', Math.round(out.dq)]);
  if (out.bestSpot != null && out.bestSpot >= 50) S.push(['bestSpot', Math.round(out.bestSpot)]);
  if (worthIns >= 2 && worthIns >= worthSkip * 2) S.push(['insSmart']);
  if (out.afterLoss != null && out.afterLoss <= 0 && chase === 0 && dAfterLoss.length >= 2) S.push(['calmLoss']);
  if (out.conformity != null && out.conformity < 30) S.push(['independent']);
  if (played.length >= 5 && out.stakeVol < 4) S.push(['consistent']);
  if (out.speed != null && out.speed >= 12 && out.timeouts <= 1) S.push(['deliberate']);
  if (out.overconf != null && Math.abs(out.overconf) <= 10) S.push(['calibrated', Math.round(out.confAvg), Math.round(out.expHit)]);
  if (out.saved && !out.endLoan) S.push(['saver']);

  if (out.dq != null && out.dq < 45) B.push(['dqLow', Math.round(out.dq)]);
  if (out.longshot >= 50 && (out.dq ?? 100) < 60) B.push(['longshot', Math.round(out.longshot)]);
  if (out.favourite >= 55) B.push(['favourite', Math.round(out.favourite)]);
  if (chase >= 2) B.push(['chase', chase]);
  if (out.afterWin != null && out.afterWin > 6) B.push(['houseMoney']);
  if (out.behind != null && out.ahead != null && out.behind > out.ahead * 1.3 && out.behind - out.ahead > 3) B.push(['prospect', Math.round(out.behind), Math.round(out.ahead)]);
  if (worthSkip >= 2) B.push(['underIns', worthSkip]);
  if (cheapIns >= 3) B.push(['overIns', cheapIns]);
  if (out.conformity != null && out.conformity >= 60) B.push(['herding', Math.round(out.conformity)]);
  if (out.speed != null && out.speed < 6) B.push(['fast']);
  if (out.timeouts >= 3) B.push(['hesitant', out.timeouts]);
  if (played.length <= 2 && n >= 8) B.push(['frozen']);
  if (out.overconf != null && out.overconf > 15) B.unshift(['overconf', Math.round(out.confAvg), Math.round(out.expHit)]);
  if (out.overconf != null && out.overconf < -15) B.push(['underconf', Math.round(out.confAvg), Math.round(out.expHit)]);
  if (out.endLoan > 0) B.push(['debt', out.endLoan]);

  const first = B[0] && B[0][0];
  const QMAP = { dqLow: 'qOdds', longshot: 'qOdds', favourite: 'qSafe', chase: 'qEmotion', houseMoney: 'qEmotion', prospect: 'qEmotion', underIns: 'qRisk', overIns: 'qRisk', herding: 'qSocial', fast: 'qPause', hesitant: 'qPause', frozen: 'qSafe' };
  Q.push(QMAP[first] || 'qGeneral');
  Q.push(out.luck > 150 ? 'qLuckUp' : out.luck < -150 ? 'qLuckDown' : 'qProcess');
  Object.assign(out, { strengths: S.slice(0, 3), blind: B.slice(0, 3), questions: Q });
  out.lean = out.avgStake >= 14 || out.longshot >= 50 ? 1 : (out.avgStake < 6 || out.passRate > 50) ? -1 : 0;
  return out;
}

const PSY = {
  calibrated: ['Keyakinanmu terkalibrasi: rata-rata yakin {0}%, peluang nyata investasimu {1}%.', 'Well calibrated: you felt {0}% sure on average and the real chance was {1}%.'],
  saver: ['Menyisihkan modal ke tabungan — sebagian kekayaan aman dari krisis.', 'You set capital aside in savings — part of your wealth stayed safe from crises.'],
  overconf: ['Terlalu percaya diri: rata-rata yakin {0}%, padahal peluang nyata investasimu hanya {1}%.', 'Overconfident: you felt {0}% sure on average, but the real chance was only {1}%.'],
  underconf: ['Kurang percaya diri: rata-rata yakin {0}%, padahal peluang nyata investasimu {1}%.', 'Underconfident: you felt {0}% sure on average while the real chance was {1}%.'],
  debt: ['Masih menyisakan utang {0} di akhir permainan — bunga pinjaman diam-diam menggerus kekayaan.', 'Ended with {0} still owed — loan interest quietly eats into wealth.'],
  dqHigh: ['Membaca peluang dengan baik: {0}% keputusanmu bernilai harapan (EV) lebih baik daripada tidak berinvestasi.', 'Reads the odds well: {0}% of your decisions had better expected value than passing.'],
  bestSpot: ['Saat ada peluang emas (EV positif), kamu menangkapnya {0}% dari kesempatan.', 'When a golden opportunity (positive EV) appeared, you took it {0}% of the time.'],
  insSmart: ['Disiplin proteksi: membeli asuransi justru saat risikonya nyata.', 'Disciplined protection: you insured exactly when the risk was real.'],
  calmLoss: ['Tenang setelah kalah — tidak "membalas dendam" dengan investasi lebih besar.', 'Calm after losses — no "revenge" investments.'],
  independent: ['Berpikir mandiri — jarang ikut-ikutan pilihan mayoritas kelas.', 'Independent thinker — rarely followed the crowd.'],
  consistent: ['Konsisten mengatur besar investasi; tidak mudah terombang-ambing.', 'Consistent position sizing; not easily swayed.'],
  deliberate: ['Mengambil waktu untuk menimbang sebelum mengunci keputusan.', 'Takes time to weigh options before locking in.'],
  dqLow: ['Hanya {0}% keputusan yang secara matematis lebih baik daripada tidak berinvestasi — banyak pilihan "terasa menarik" tapi merugi jangka panjang.', 'Only {0}% of decisions beat passing mathematically — many choices "felt good" but lose long-term.'],
  longshot: ['{0}% investasimu di pengali besar (Ruby/Gold/Diamond) — tanda longshot bias: tertarik hadiah besar walau peluangnya kecil.', '{0}% of your stakes went to big multipliers — a sign of longshot bias.'],
  favourite: ['{0}% investasimu di Bronze Coin — terasa "aman" karena sering muncul, padahal ×1 hampir selalu merugi jangka panjang.', '{0}% of your stakes were on Bronze Coin — feels "safe" because it appears often, yet ×1 almost always loses long-term.'],
  chase: ['Menaikkan investasi setelah kalah ({0}×) — pola loss chasing, keputusan yang digerakkan emosi.', 'Raised stakes right after losing ({0}×) — a loss-chasing pattern driven by emotion.'],
  houseMoney: ['Setelah menang, investasi cenderung membesar — "house money effect": merasa sedang beruntung.', 'Stakes grew after wins — the "house money effect": feeling lucky.'],
  prospect: ['Lebih nekat saat sedang rugi ({0}% modal) dibanding saat untung ({1}%) — sesuai Prospect Theory: manusia mengambil risiko lebih besar untuk menghindari rugi.', 'Riskier when behind ({0}% of capital) than when ahead ({1}%) — classic Prospect Theory.'],
  underIns: ['{0}× melewatkan asuransi saat risikonya besar — optimisme berlebih ("tidak akan kena").', 'Skipped insurance {0}× when risk was high — optimism bias ("it won\'t hit me").'],
  overIns: ['{0}× membayar asuransi saat risikonya kecil — kehati-hatian yang mahal.', 'Paid for insurance {0}× when risk was small — costly caution.'],
  herding: ['{0}% pilihanmu sama dengan pilihan terpopuler kelas — kecenderungan ikut arus (herding).', '{0}% of your picks matched the class favourite — herding tendency.'],
  fast: ['Memutuskan sangat cepat (median < 6 detik) — intuitif, tapi berisiko terburu-buru.', 'Decides very fast (median < 6 s) — intuitive but may be rushed.'],
  hesitant: ['{0}× kehabisan waktu tanpa keputusan — ragu-ragu bisa sama mahalnya dengan salah pilih.', 'Ran out of time {0}× — hesitation can be as costly as a wrong pick.'],
  frozen: ['Hampir tidak pernah berinvestasi — menghindari risiko total juga berarti melewatkan peluang bagus.', 'Rarely invested at all — total risk avoidance also means missing good opportunities.'],
  qOdds: ['Saat memilih aset, apa yang paling kamu perhatikan: besar hadiahnya atau peluangnya? Bagaimana kalau keduanya dikalikan?', 'When picking an asset, did you look at the prize or the odds? What if you multiply both?'],
  qSafe: ['Apa arti "aman" bagimu? Apakah pilihan yang sering menang selalu pilihan yang menguntungkan?', 'What does "safe" mean to you? Is the option that wins often always the profitable one?'],
  qEmotion: ['Ingat ronde setelah kamu kalah/menang besar: apa yang kamu rasakan, dan bagaimana itu mengubah investasimu?', 'Recall the round after a big loss/win: what did you feel, and how did it change your investment?'],
  qRisk: ['Kapan asuransi layak dibeli? Coba bandingkan harga premi dengan (peluang × kerugian yang dihindari).', 'When is insurance worth it? Compare the premium with (probability × loss avoided).'],
  qSocial: ['Seberapa sering kamu melirik pilihan teman sebelum memutuskan? Kapan ikut mayoritas itu bijak?', 'How often did you check friends\' choices first? When is following the majority wise?'],
  qPause: ['Apa yang terjadi di kepalamu dalam 5 detik terakhir sebelum mengunci? Apa satu pertanyaan yang bisa kamu tanyakan dulu?', 'What happened in your head in the last 5 seconds before locking? What one question could you ask first?'],
  qGeneral: ['Keputusan mana yang paling kamu banggakan hari ini, terlepas dari hasilnya?', 'Which decision are you proudest of today, regardless of the outcome?'],
  qLuckUp: ['Hasilmu lebih baik daripada kualitas keputusanmu (kamu beruntung). Apa yang akan terjadi jika diulang 100 kali?', 'Your results beat your decision quality (you were lucky). What would happen over 100 replays?'],
  qLuckDown: ['Keputusanmu lebih baik daripada hasilnya (kurang beruntung). Apakah kamu tetap akan mengambil keputusan yang sama?', 'Your decisions were better than the results (unlucky). Would you make the same choices again?'],
  qProcess: ['Pisahkan "keputusan bagus" dari "hasil bagus": di ronde mana keduanya berbeda?', 'Separate "good decision" from "good outcome": in which round were they different?']
};
const psyText = ([k, ...v]) => { let s = PSY[k][LANG === 'en' ? 1 : 0]; v.forEach((x, i) => { s = s.split('{' + i + '}').join(x); }); return s; };

function meter(label, value, max, fmtv, hint) {
  const w = value == null ? 0 : Math.max(3, Math.min(100, value / max * 100));
  return `<div class="meter"><div class="mt-top"><span>${esc(label)}</span><b>${value == null ? '—' : esc(fmtv(value))}</b></div><div class="mt-bar"><i style="width:${w}%"></i></div>${hint ? `<div class="mt-hint">${esc(hint)}</div>` : ''}</div>`;
}

function analysisHtml(a, opts = {}) {
  const en = LANG === 'en';
  if (!a || !a.rounds) return `<p class="muted">${en ? 'No decisions recorded.' : 'Belum ada keputusan tercatat.'}</p>`;
  const pct = v => Math.round(v) + '%';
  const luckTxt = a.luck > 150 ? (en ? 'Luckier than your decisions' : 'Lebih beruntung dari kualitas keputusan') : a.luck < -150 ? (en ? 'Unluckier than your decisions' : 'Kurang beruntung dibanding kualitas keputusan') : (en ? 'Results ≈ decision quality' : 'Hasil ≈ kualitas keputusan');
  return `<div class="psy">
    <div class="psy-head"><span class="arch" style="background:${ARCH[a.key].color}22;color:${ARCH[a.key].color};border:1px solid ${ARCH[a.key].color}66;font-size:14px">${esc(archName(a.key))}</span>
      <span class="muted" style="font-size:13px;font-weight:700">${esc(archDesc(a.key))}</span></div>
    <div class="meters">
      ${meter(en ? 'Decision quality (EV)' : 'Kualitas keputusan (EV)', a.dq, 100, pct, en ? 'share of decisions better than passing' : 'porsi keputusan yang lebih baik daripada tidak berinvestasi')}
      ${meter(en ? 'Risk appetite' : 'Selera risiko', a.avgStake, 30, v => v.toFixed(1) + '% ' + (en ? 'of capital/round' : 'modal/ronde'))}
      ${meter(en ? 'Longshot preference' : 'Suka pengali besar', a.longshot, 100, pct)}
      ${meter(en ? 'Follows the crowd' : 'Ikut mayoritas', a.conformity, 100, pct)}
      ${meter(en ? 'Decision speed (median)' : 'Kecepatan memutuskan (median)', a.speed, 45, v => Math.round(v) + (en ? ' s' : ' dtk'))}
      ${a.confAvg != null ? meter(en ? 'Confidence vs real chance' : 'Keyakinan vs peluang nyata', a.confAvg, 100, v => Math.round(v) + '% / ' + Math.round(a.expHit) + '%', en ? `actual win rate ${Math.round(a.hitRate)}%` : `tingkat menang nyata ${Math.round(a.hitRate)}%`) : ''}
      <div class="meter"><div class="mt-top"><span>${en ? 'Luck vs skill' : 'Hoki vs skill'}</span><b class="${a.luck >= 0 ? 'pos' : 'neg'}">${signed(Math.round(a.luck))}</b></div><div class="mt-hint">${esc(luckTxt)}</div></div>
    </div>
    ${a.strengths.length ? `<div class="psy-sec"><div class="psy-t pos">💪 ${en ? 'Strengths' : 'Kekuatan'}</div><ul>${a.strengths.map(x => `<li>${esc(psyText(x))}</li>`).join('')}</ul></div>` : ''}
    ${a.blind.length ? `<div class="psy-sec"><div class="psy-t neg">🔍 ${en ? 'Blind spots' : 'Titik buta'}</div><ul>${a.blind.map(x => `<li>${esc(psyText(x))}</li>`).join('')}</ul></div>` : ''}
    <div class="psy-sec"><div class="psy-t gold">💬 ${en ? 'Reflection questions' : 'Pertanyaan refleksi'}</div><ul>${a.questions.map(k => `<li>${esc(psyText([k]))}</li>`).join('')}</ul></div>
    <div class="muted" style="font-size:11px">${en ? 'Behaviour-based reflection from the game, not a clinical psychological assessment.' : 'Refleksi berbasis perilaku dalam permainan, bukan asesmen psikologis klinis.'}</div>
  </div>`;
}
