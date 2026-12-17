/* CASHINO ROYALE — player report: Financial • Decision • Risk, written in plain language.
   Two audiences: 'student' (school mode, read with teachers & parents) and 'adult' (workshop mode).
   Behaviour-based reflection from the game — not a clinical or financial assessment. */
'use strict';

const LX = (id, en) => (LANG === 'en' ? en : id);
const fill = (s, v) => s.replace(/\{(\w+)\}/g, (_, k) => (v[k] != null ? v[k] : ''));
const pctTxt = v => (v == null ? '—' : Math.round(v) + '%');
const stakeOf = r => (r.capBefore > 0 ? r.invested / r.capBefore * 100 : 0);
const startCash = r => (r.capBefore || 0) + (r.save || 0) - (r.borrow || 0);
const assetList = bets => Object.keys(bets || {}).map(c => charName(c)).join(' + ');

// ---------- small inline SVG chart: wealth after every round ----------
function wealthChartSvg(rows, marks) {
  const vals = [START_CAPITAL].concat(rows.map(r => r.netWorth != null ? r.netWorth : r.endCapital));
  const W = 640, H = 170, pl = 44, pr = 12, pt = 14, pb = 26;
  const max = Math.max(START_CAPITAL * 1.1, ...vals), min = 0;
  const x = i => pl + (W - pl - pr) * i / Math.max(1, vals.length - 1);
  const y = v => pt + (H - pt - pb) * (1 - (v - min) / (max - min));
  const path = vals.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join('');
  const area = path + `L${x(vals.length - 1).toFixed(1)},${y(0).toFixed(1)}L${x(0).toFixed(1)},${y(0).toFixed(1)}Z`;
  const ticks = [0, START_CAPITAL, Math.round(max / 500) * 500].filter((v, i, a) => a.indexOf(v) === i && v <= max);
  const dots = rows.map((r, i) => {
    const v = vals[i + 1], col = r.net > 0 ? '#2ee6c5' : r.net < 0 ? '#ff5d73' : '#9fb3d6';
    const mk = marks.includes(r.round);
    return `<circle cx="${x(i + 1).toFixed(1)}" cy="${y(v).toFixed(1)}" r="${mk ? 6 : 3.5}" fill="${col}" stroke="${mk ? '#ffd77a' : 'none'}" stroke-width="2"/>` +
      (mk ? `<text x="${x(i + 1).toFixed(1)}" y="${(y(v) - 10).toFixed(1)}" text-anchor="middle" class="wc-mk">R${r.round}</text>` : '');
  }).join('');
  return `<svg class="wealth-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="wealth">
    <defs><linearGradient id="wcg" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#ffd77a" stop-opacity=".35"/><stop offset="1" stop-color="#ffd77a" stop-opacity="0"/></linearGradient></defs>
    ${ticks.map(v => `<line x1="${pl}" x2="${W - pr}" y1="${y(v)}" y2="${y(v)}" class="${v === START_CAPITAL ? 'wc-base' : 'wc-grid'}"/><text x="${pl - 6}" y="${y(v) + 4}" text-anchor="end" class="wc-ax">${fmt(v)}</text>`).join('')}
    <path d="${area}" fill="url(#wcg)"/><path d="${path}" fill="none" stroke="#ffd77a" stroke-width="2.5" stroke-linejoin="round"/>
    ${dots}
    ${vals.map((v, i) => i && (i % 3 === 0 || i === vals.length - 1) ? `<text x="${x(i)}" y="${H - 8}" text-anchor="middle" class="wc-ax">R${i}</text>` : '').join('')}
  </svg>`;
}

// ---------- a metric card with a plain-language note ----------
function rpCard(label, valueTxt, frac, note, tone = '') {
  const w = frac == null ? 0 : Math.max(3, Math.min(100, frac * 100));
  return `<div class="rp-card ${tone}"><div class="rp-top"><span>${esc(label)}</span><b>${esc(valueTxt)}</b></div>
    <div class="mt-bar"><i style="width:${w}%"></i></div><div class="rp-note">${esc(note)}</div></div>`;
}

// ---------- key rounds: what happened + a gentle, hedged "maybe why" ----------
// small, factual context from that round (time taken, the crowd, stated confidence)
function momentContext(r) {
  const bits = [];
  if (r.decideSec != null && r.decideSec < 5) bits.push(fill(LX('Keputusannya diambil dalam {s} detik.', 'It was decided in {s} seconds.'), { s: Math.round(r.decideSec) }));
  else if (r.decideSec != null && r.decideSec > 30) bits.push(fill(LX('Butuh {s} detik untuk memutuskan — tampak ditimbang lama.', 'It took {s} seconds to decide — clearly weighed.'), { s: Math.round(r.decideSec) }));
  if (r.popular && r.bets && r.bets[r.popular]) bits.push(LX('Pilihannya sama dengan pilihan terbanyak di kelas.', 'It matched the most popular pick in the room.'));
  if (r.conf != null && betTotal(r.bets) > 0) bits.push(fill(LX('Rasa yakin saat itu {c}%.', 'Confidence at the time: {c}%.'), { c: r.conf }));
  return bits.length ? ' ' + bits.slice(0, 2).join(' ') : '';
}

function keyMoments(rows) {
  const out = [];
  const add = (r, kind, what, why) => { if (!out.some(m => m.round === r.round)) out.push({ round: r.round, kind, what, why }); };
  const played = rows.filter(r => r.invested > 0 || r.c && CHARACTERS[r.c].type === 'risk');
  const dice = r => `${r.d1}+${r.d2}=${r.sum}`;
  const betTxt = r => betTotal(r.bets) ? `${fmt(betTotal(r.bets))} ${LX('poin di', 'pts on')} ${assetList(r.bets)}` : LX('Tidak berinvestasi', 'No investment');

  // biggest drop
  const worst = [...played].sort((a, b) => a.net - b.net)[0];
  if (worst && worst.net < 0 && worst.net <= -Math.max(60, worst.capBefore * 0.1)) {
    const n = worst.note || {};
    let why;
    if (n.kind === 'eel' && !n.insured) why = LX('Krisis datang saat belum ada asuransi. Semua pemain kena, tapi yang tanpa proteksi kehilangan lebih banyak.', 'A crisis hit while uninsured. Everyone is affected, but those without protection lose more.');
    else if (n.kind === 'eel') why = LX('Krisis datang — asuransi membuat potongannya jauh lebih kecil.', 'A crisis hit — insurance kept the cut much smaller.');
    else if (stakeOf(worst) >= 25) why = LX(`Investasi ronde ini cukup besar (${Math.round(stakeOf(worst))}% modal). Mungkin sedang ingin cepat mengejar hasil.`, `The stake was large this round (${Math.round(stakeOf(worst))}% of capital). Perhaps there was a wish to catch up quickly.`);
    else if (Object.keys(worst.bets || {}).some(c => CHARACTERS[c].leverage >= 10)) why = LX('Memilih pengali besar yang jarang muncul — hadiahnya memang menggoda.', 'Picked a big multiplier that rarely lands — the prize is tempting.');
    else why = LX('Dadu sedang tidak berpihak. Kalah sesekali itu normal, yang penting besar investasinya terkendali.', 'The dice did not cooperate. Losing sometimes is normal; what matters is keeping the stake under control.');
    add(worst, 'down', fill(LX('{b}. Pion berhenti di {a} ({d}). Hasil {n}.', '{b}. The pawn stopped on {a} ({d}). Result {n}.'), { b: betTxt(worst), a: charName(worst.c), d: dice(worst), n: signed(worst.net) }), why + momentContext(worst));
  }
  // biggest gain
  const best = [...played].sort((a, b) => b.net - a.net)[0];
  if (best && best.net > 0) {
    const goodCall = (best.expNet ?? 0) >= (best.expPass ?? 0);
    add(best, 'up', fill(LX('{b}. Pion berhenti di {a} ({d}). Hasil {n}.', '{b}. The pawn stopped on {a} ({d}). Result {n}.'), { b: betTxt(best), a: charName(best.c), d: dice(best), n: signed(best.net) }),
      (goodCall ? LX('Pilihan ini memang punya peluang dan hadiah yang seimbang — keputusan dan hasil sejalan.', 'This choice had a good balance of chance and prize — decision and result matched.')
               : LX('Hasilnya bagus, walau secara hitungan peluangnya kecil — ada peran keberuntungan di sini.', 'A good result, although the odds were low — luck played a part here.')) + momentContext(best));
  }
  // stake jump right after a loss
  for (let i = 1; i < rows.length; i++) {
    const p = rows[i - 1], r = rows[i];
    if (p.net < 0 && p.invested > 0 && stakeOf(r) > stakeOf(p) * 1.25 && stakeOf(r) > 8) {
      add(r, 'mood', fill(LX('Setelah rugi {l} di ronde {pr}, investasi naik dari {a}% ke {b}% modal.', 'After losing {l} in round {pr}, the stake rose from {a}% to {b}% of capital.'), { l: fmt(-p.net), pr: p.round, a: Math.round(stakeOf(p)), b: Math.round(stakeOf(r)) }),
        LX('Mungkin ada dorongan untuk menebus kerugian. Ini sangat manusiawi — jeda sebentar sebelum memutuskan bisa membantu.', 'Perhaps there was an urge to win it back. Very human — a short pause before deciding can help.'));
      break;
    }
  }
  // a golden chance (high expected value) taken or passed
  for (const r of rows) {
    const { byChar } = reachable(r.startPos ?? 0);
    const q = byChar.SAFE ? byChar.SAFE.prob : 0;
    const gold = Object.values(byChar).filter(x => x.char.type === 'animal' && x.char.leverage >= 10)
      .map(x => ({ ...x, ev: evPerPoint(x.prob, x.char.leverage, q) })).sort((a, b) => b.ev - a.ev)[0];
    if (!gold || gold.ev < 0.8) continue;
    const took = Boolean(r.bets && r.bets[gold.c]);
    add(r, took ? 'chance' : 'missed', fill(took ? LX('Mengambil {a} ×{l} (peluang {p}%) — nilai harapannya tinggi.', 'Took {a} ×{l} ({p}% chance) — a high expected value.') : LX('{a} ×{l} bisa dicapai (peluang {p}%), tapi tidak dipilih.', '{a} ×{l} was reachable ({p}% chance) but not chosen.'),
      { a: charName(gold.c), l: gold.char.leverage, p: (gold.prob * 100).toFixed(1) }),
      took ? LX('Peluang kecil tapi hadiahnya sangat besar — dalam jangka panjang pilihan seperti ini menguntungkan.', 'A small chance but a very large prize — over many rounds choices like this pay off.')
           : LX('Mungkin terasa terlalu berisiko karena jarang muncul. Coba hitung: peluang × hadiah.', 'It may have felt too risky because it rarely lands. Try the maths: chance × prize.'));
    break;
  }
  return out.sort((a, b) => a.round - b.round).slice(0, 4);
}

// ---------- neutral observations (no labels like "bad") ----------
const OBS = {
  dqHigh: ['Sekitar {0}% pilihanmu secara hitungan lebih baik daripada tidak berinvestasi. Cara berpikirmu sudah memperhatikan peluang.', 'About {0}% of your choices were mathematically better than passing — you paid attention to the odds.'],
  bestSpot: ['Saat ada peluang bernilai tinggi, kamu mengambilnya {0}% dari kesempatan.', 'When a high-value chance appeared, you took it {0}% of the time.'],
  insSmart: ['Membeli asuransi tepat ketika krisis cukup mungkin terjadi.', 'Bought insurance exactly when a crisis was fairly likely.'],
  calmLoss: ['Tetap tenang setelah kalah — besar investasi tidak langsung dinaikkan.', 'Stayed calm after losses — stakes were not raised straight away.'],
  independent: ['Berani memilih sendiri, tidak sekadar ikut pilihan terbanyak.', 'Chose independently rather than following the majority.'],
  consistent: ['Besar investasi cukup stabil dari ronde ke ronde.', 'Stake sizes stayed fairly steady from round to round.'],
  deliberate: ['Memakai waktu untuk menimbang sebelum mengunci.', 'Took time to weigh options before locking in.'],
  calibrated: ['Perkiraan keyakinanmu ({0}%) dekat dengan peluang nyata ({1}%).', 'Your confidence ({0}%) was close to the real chance ({1}%).'],
  saver: ['Menyisihkan sebagian modal ke tabungan, jadi ada bagian yang aman dari krisis.', 'Set some capital aside in savings, keeping part of it safe from crises.'],
  dqLow: ['Sekitar {0}% pilihan secara hitungan lebih baik daripada tidak berinvestasi. Banyak pilihan terasa menarik, tapi hadiahnya belum sebanding dengan peluangnya.', 'About {0}% of choices beat passing. Many felt attractive, but the prize did not match the chance.'],
  longshot: ['{0}% poin investasi ada di pengali besar (Ruby, Gold, Diamond). Hadiahnya menggoda, tapi jarang muncul.', '{0}% of stakes went on big multipliers (Ruby, Gold, Diamond) — tempting prizes that rarely land.'],
  favourite: ['{0}% poin investasi ada di Bronze Coin. Ia paling sering muncul, tapi hadiah ×1 biasanya belum menutup kekalahan di ronde lain.', '{0}% of stakes went on Bronze Coin. It lands most often, but ×1 rarely covers the losses of other rounds.'],
  chase: ['Ada {0} ronde ketika investasi naik tepat setelah kalah. Ini sangat manusiawi — keinginan menebus kerugian memang kuat.', 'In {0} rounds the stake rose right after a loss. Very human — the wish to win it back is strong.'],
  houseMoney: ['Setelah menang, investasi cenderung membesar. Kemenangan bisa membuat kita merasa "sedang beruntung".', 'After wins, stakes tended to grow — winning can make us feel "on a roll".'],
  prospect: ['Saat modal di bawah 1.000, investasi rata-rata {0}% modal; saat di atas, {1}%. Banyak orang jadi lebih berani ketika sedang tertinggal.', 'Below 1,000 the average stake was {0}% of capital; above it, {1}%. Many people take more risk when behind.'],
  underIns: ['{0} kali krisis cukup mungkin terjadi, tapi asuransi tidak dibeli.', '{0} times a crisis was fairly likely but no insurance was bought.'],
  overIns: ['{0} kali membeli asuransi saat peluang krisisnya kecil — aman, tapi biayanya lebih besar dari manfaatnya.', '{0} times insurance was bought when the crisis chance was small — safe, but it cost more than it saved.'],
  herding: ['{0}% pilihan sama dengan pilihan terpopuler di kelas.', '{0}% of picks matched the most popular choice in the room.'],
  fast: ['Keputusan biasanya diambil kurang dari 6 detik — cepat dan intuitif.', 'Decisions usually took under 6 seconds — fast and intuitive.'],
  hesitant: ['{0} kali waktu habis sebelum sempat memutuskan.', 'Time ran out {0} times before a decision.'],
  frozen: ['Hampir tidak pernah berinvestasi — modal terjaga, tapi peluang bagus juga ikut terlewat.', 'Rarely invested — capital stayed safe, but good chances were missed too.'],
  overconf: ['Rata-rata merasa {0}% yakin, sedangkan peluang nyata investasimu {1}%.', 'You felt {0}% sure on average while the real chance was {1}%.'],
  underconf: ['Rata-rata merasa {0}% yakin, padahal peluang nyata investasimu {1}% — kamu lebih tepat dari yang kamu kira.', 'You felt {0}% sure while the real chance was {1}% — you were more right than you thought.'],
  debt: ['Masih ada utang {0} di akhir permainan. Bunga pinjaman diam-diam mengurangi kekayaan.', '{0} was still owed at the end. Loan interest quietly reduces wealth.']
};
const obsText = ([k, ...v]) => { const p = OBS[k]; if (!p) return psyText([k, ...v]); let s = p[LANG === 'en' ? 1 : 0]; v.forEach((x, i) => { s = s.split('{' + i + '}').join(x); }); return s; };

function reflectionQs(a, audience) {
  const kids = audience !== 'adult';
  const has = k => a.blind.some(b => b[0] === k);
  const Q = [];
  if (kids) {
    if (has('chase') || has('houseMoney') || has('prospect')) Q.push(LX('Bagaimana perasaanmu setelah kalah? Apakah perasaan itu mengubah pilihanmu di ronde berikutnya?', 'How did you feel after losing? Did that feeling change your next choice?'));
    if (has('favourite')) Q.push(LX('Apa bedanya "sering menang" dan "untung"? Bronze Coin sering muncul — tapi apakah membuat modalmu bertambah?', 'What is the difference between "winning often" and "making a profit"?'));
    if (has('longshot') || has('dqLow')) Q.push(LX('Sebelum memilih batu, coba hitung: peluang × hadiah. Batu mana yang paling masuk akal?', 'Before choosing, try: chance × prize. Which gem makes the most sense?'));
    if (has('underIns') || has('overIns')) Q.push(LX('Kapan menurutmu asuransi perlu dibeli? Kapan tidak perlu?', 'When do you think insurance is worth buying? When is it not?'));
    Q.push(LX('Kalau poin ini adalah uang jajanmu seminggu, apakah kamu tetap memasang sebesar itu?', 'If these points were your weekly pocket money, would you still invest that much?'));
    Q.push(a.luck < -150 ? LX('Pernahkah keputusanmu sudah bagus tapi hasilnya buruk? Apa yang tetap akan kamu lakukan sama?', 'Was there a good decision that still ended badly? What would you keep the same?')
                         : LX('Kalau main lagi, satu hal apa yang ingin kamu ubah? Kenapa?', 'If you played again, what one thing would you change? Why?'));
  } else {
    if (has('chase') || has('prospect')) Q.push(LX('Dalam pekerjaan atau investasi, kapan Anda cenderung menaikkan "investasi" setelah rugi?', 'At work or in investing, when do you tend to raise the stakes after a loss?'));
    if (has('herding')) Q.push(LX('Seberapa besar pengaruh pilihan orang lain pada keputusan finansial Anda?', 'How much do other people\'s choices influence your financial decisions?'));
    if (has('underIns') || has('overIns')) Q.push(LX('Proteksi apa yang Anda miliki di dunia nyata (asuransi, dana darurat)? Apakah takarannya sudah tepat?', 'What protection do you have in real life (insurance, emergency fund)? Is it the right size?'));
    if (has('longshot') || has('favourite') || has('dqLow')) Q.push(LX('Apakah Anda menilai peluang dan hadiah bersama-sama, atau salah satunya lebih dominan?', 'Do you weigh probability and payoff together, or does one of them dominate?'));
    Q.push(LX('Berapa batas risiko pribadi Anda (persen modal per keputusan) — dan apakah Anda menaatinya hari ini?', 'What is your personal risk limit (share of capital per decision) — and did you keep to it today?'));
    Q.push(LX('Keputusan mana yang hasilnya buruk padahal prosesnya sudah benar? Apa pelajarannya?', 'Which decision had a bad outcome even though the process was right? What is the lesson?'));
  }
  return Q.slice(0, 4);
}

function guideTips(a, audience) {
  const has = k => a.blind.some(b => b[0] === k);
  if (audience !== 'adult') {
    const T = [LX('Tanyakan prosesnya, bukan hanya hasilnya: "Kenapa kamu memilih itu?" lebih membantu daripada "Kok bisa kalah?"', 'Ask about the process, not only the result: "Why did you choose that?" helps more than "Why did you lose?"')];
    if (has('chase') || has('houseMoney')) T.push(LX('Ajak bicara tentang perasaan setelah menang/kalah, dan kebiasaan "jeda 5 detik" sebelum memutuskan.', 'Talk about feelings after winning or losing, and a "5-second pause" habit before deciding.'));
    if (has('favourite') || has('longshot') || has('dqLow')) T.push(LX('Latih berhitung sederhana: peluang × hadiah. Bisa dikaitkan dengan promo, undian, atau hadiah di game.', 'Practise simple maths: chance × prize — link it to promos, raffles or in-game rewards.'));
    T.push(LX('Kaitkan dengan uang saku: sebagian ditabung, sebagian dipakai, dan jangan semua ditanam di satu tempat.', 'Connect it to pocket money: save some, spend some, and never put it all on one thing.'));
    return T.slice(0, 3);
  }
  const T = [LX('Pisahkan kualitas keputusan dari hasil: hasil buruk tidak selalu berarti keputusan buruk.', 'Separate decision quality from outcomes: a bad result is not always a bad decision.')];
  if (has('chase') || has('prospect')) T.push(LX('Tetapkan aturan sebelum mulai (mis. maks 10% modal per keputusan) agar emosi tidak mengambil alih.', 'Set rules before you start (e.g. max 10% of capital per decision) so emotions do not take over.'));
  if (has('herding')) T.push(LX('Sebelum melihat pilihan orang lain, tulis dulu alasan Anda sendiri.', 'Write down your own reasoning before looking at what others choose.'));
  T.push(LX('Tinjau kembali porsi tabungan, utang, dan proteksi Anda di dunia nyata dengan kacamata yang sama.', 'Review your real savings, debt and protection through the same lens.'));
  return T.slice(0, 3);
}

// ---------- the full report ----------
function insightReport(rowsIn, opts = {}) {
  const rows = (rowsIn || []).filter(r => r && typeof r === 'object').sort((a, b) => a.round - b.round);
  const audience = opts.audience === 'adult' ? 'adult' : 'student';
  if (!rows.length) return `<p class="muted">${LX('Belum ada keputusan tercatat.', 'No decisions recorded yet.')}</p>`;
  const a = analyzeDeep(rows);
  const last = rows[rows.length - 1];
  const endW = last.netWorth != null ? last.netWorth : last.endCapital;
  const growth = (endW - START_CAPITAL) / START_CAPITAL * 100;
  const bankUsed = rows.some(r => r.save || r.borrow || r.savings || r.loanBal);
  const moments = keyMoments(rows);
  const pr = personalReview(rows, a, audience, opts.topic);
  const story = txt => txt ? `<div class="rp-story">${esc(txt)}</div>` : '';

  // favourite asset by points
  const by = {};
  rows.forEach(r => Object.entries(r.bets || {}).forEach(([c, v]) => { by[c] = (by[c] || 0) + v; }));
  const totalPts = Object.values(by).reduce((x, y) => x + y, 0);
  const fav = Object.entries(by).sort((x, y) => y[1] - x[1])[0];

  const luckLine = a.luck > 150 ? LX('Hasil akhirnya lebih baik daripada kualitas keputusannya — keberuntungan ikut membantu.', 'The final result was better than the decisions — luck helped.')
    : a.luck < -150 ? LX('Kualitas keputusannya sebenarnya lebih baik daripada hasil akhirnya — dadu sedang kurang berpihak.', 'The decisions were actually better than the final result — the dice were unkind.')
    : LX('Hasil akhirnya kurang lebih sesuai dengan kualitas keputusannya.', 'The final result roughly matches the quality of the decisions.');
  const summary = [
    fill(LX('Bermain {n} ronde. Kekayaan berubah dari {s} menjadi {e} ({g}).', 'Played {n} rounds. Wealth went from {s} to {e} ({g}).'), { n: rows.length, s: fmt(START_CAPITAL), e: fmt(endW), g: (growth >= 0 ? '+' : '') + growth.toFixed(0) + '%' }),
    fav ? fill(LX('Pilihan yang paling sering: {a} ({p}% dari poin investasi). Rata-rata memasang {k}% modal per ronde.', 'Most-used choice: {a} ({p}% of stakes). On average {k}% of capital was staked per round.'), { a: charName(fav[0]), p: Math.round(fav[1] / totalPts * 100), k: (a.avgStake || 0).toFixed(0) })
        : LX('Hampir tidak ada investasi yang dipasang.', 'Almost no investments were made.'),
    luckLine
  ].join(' ');

  const conformTxt = a.conformity == null ? LX('Belum cukup data', 'Not enough data') : pctTxt(a.conformity);
  const insOpp = (a.worthIns || 0) + (a.worthSkip || 0);
  const insRate = insOpp ? a.worthIns / insOpp * 100 : null;
  const lastRow = rows[rows.length - 1];

  const fin = [
    rpCard(LX('Pertumbuhan kekayaan', 'Wealth growth'), (growth >= 0 ? '+' : '') + growth.toFixed(0) + '%', Math.min(1, Math.max(0, (growth + 100) / 300)),
      LX('Perubahan dari modal awal 1.000 sampai akhir permainan.', 'Change from the starting 1,000 to the end of the game.'), growth >= 0 ? 'good' : 'warn'),
    rpCard(LX('Modal dipasang per ronde', 'Capital staked per round'), (a.avgStake || 0).toFixed(0) + '%', (a.avgStake || 0) / 40,
      LX('Rata-rata bagian modal yang diinvestasikan. Banyak investor membatasi diri di sekitar 5–10% per keputusan.', 'Average share of capital put at risk. Many investors keep each decision around 5–10%.'), (a.avgStake || 0) > 20 ? 'warn' : ''),
    bankUsed ? rpCard(LX('Tabungan / utang akhir', 'Savings / loan at the end'), `${fmt(lastRow.savings || 0)} / ${fmt(lastRow.loanBal || 0)}`, null,
      LX('Tabungan berbunga dan aman dari krisis. Pinjaman menambah modal sekarang, tapi bunganya lebih besar.', 'Savings earn interest and are safe from crises. Loans add capital now but cost more interest.')) : ''
  ].join('');
  const dec = [
    rpCard(LX('Kualitas keputusan', 'Decision quality'), pctTxt(a.dq), a.dq == null ? null : a.dq / 100,
      LX('Persen pilihan yang secara hitungan lebih baik daripada tidak berinvestasi. Ini menilai cara berpikir, bukan hasil dadu.', 'Share of choices that were mathematically better than passing. It judges the thinking, not the dice.'), a.dq == null ? '' : a.dq >= 60 ? 'good' : a.dq < 45 ? 'warn' : ''),
    rpCard(LX('Waktu berpikir', 'Thinking time'), a.speed == null ? '—' : Math.round(a.speed) + LX(' detik', ' s'), a.speed == null ? null : a.speed / 45,
      LX('Waktu tengah sebelum mengunci pilihan. Terlalu cepat bisa terburu-buru, terlalu lama bisa ragu.', 'Typical time before locking in. Very fast can be rushed; very slow can be hesitant.')),
    rpCard(LX('Ikut pilihan terbanyak', 'Follows the majority'), conformTxt, a.conformity == null ? null : a.conformity / 100,
      LX('Seberapa sering memilih aset yang paling banyak dipilih teman.', 'How often the choice matched the most popular one in the room.')),
    a.confAvg != null ? rpCard(LX('Yakin vs peluang nyata', 'Confidence vs real chance'), `${Math.round(a.confAvg)}% / ${Math.round(a.expHit)}%`, a.confAvg / 100,
      LX('Rata-rata rasa yakin dibanding peluang sebenarnya. Kalau angkanya mirip, perkiraanmu akurat.', 'Average confidence compared with the real chance. Close numbers mean accurate judgement.'), Math.abs(a.overconf) <= 10 ? 'good' : 'warn') : ''
  ].join('');
  const risk = [
    rpCard(LX('Suka hadiah besar', 'Likes big prizes'), pctTxt(a.longshot), (a.longshot || 0) / 100,
      LX('Porsi investasi di aset ×10 ke atas. Hadiahnya besar, tapi jarang muncul.', 'Share of stakes on ×10 or higher. Big prizes that rarely land.')),
    rpCard(LX('Proteksi saat bahaya', 'Protection when it mattered'), insRate == null ? LX('Tidak ada', 'None') : pctTxt(insRate), insRate == null ? null : insRate / 100,
      LX('Saat krisis cukup mungkin terjadi, berapa kali asuransi dibeli.', 'When a crisis was fairly likely, how often insurance was bought.'), insRate == null ? '' : insRate >= 60 ? 'good' : 'warn'),
    rpCard(LX('Setelah kalah', 'After a loss'), a.afterLoss == null ? '—' : (a.afterLoss > 0 ? '+' : '') + a.afterLoss.toFixed(0) + LX('% modal', '% capital'), a.afterLoss == null ? null : Math.min(1, Math.abs(a.afterLoss) / 20),
      LX('Perubahan besar investasi tepat setelah kalah. Positif berarti investasi naik.', 'How the stake changed right after a loss. Positive means it went up.'), (a.afterLoss || 0) > 5 ? 'warn' : ''),
    rpCard(LX('Hoki vs keputusan', 'Luck vs decisions'), signed(Math.round(a.luck)), Math.min(1, Math.abs(a.luck) / 1000),
      LX('Selisih hasil nyata dengan hasil yang "seharusnya" dari keputusanmu. Plus = beruntung, minus = kurang beruntung.', 'Difference between the actual result and what your decisions "should" have earned. Plus = lucky, minus = unlucky.'))
  ].join('');

  const KM = { down: '📉', up: '📈', mood: '💭', chance: '💎', missed: '👀' };
  const marks = moments.map(m => m.round);
  const kids = audience !== 'adult';
  const acc = Boolean(opts.accordion);
  // accordion (phones): each part opens on tap, with a one-line teaser so the player knows what is inside
  const sec = (icon, title, teaser, body, extra = '') => acc
    ? `<details class="acc-sec" data-k="${esc(String(icon))}"><summary><span class="acc-t">${icon} ${esc(title)}</span>${teaser ? `<span class="acc-k">${teaser}</span>` : ''}</summary><div class="acc-b">${body}</div></details>`
    : `<div class="rp-sec ${extra}"><div class="rp-h">${icon} ${esc(title)}</div>${body}</div>`;
  const wellBad = (a.strengths.length || a.blind.length) ? `<div class="rp-sec two" style="${acc ? 'margin-top:10px' : ''}">
      ${a.strengths.length ? `<div><div class="rp-h small pos">✅ ${LX('Yang berjalan baik', 'What went well')}</div><ul>${a.strengths.map(x => `<li>${esc(obsText(x))}</li>`).join('')}</ul></div>` : ''}
      ${a.blind.length ? `<div><div class="rp-h small gold">🔄 ${LX('Pola yang terlihat', 'Patterns we noticed')}</div><ul>${a.blind.map(x => `<li>${esc(obsText(x))}</li>`).join('')}</ul></div>` : ''}
    </div>` : '';
  const finBody = `<div class="rp-chart">${wealthChartSvg(rows, marks)}<div class="rp-note">${esc(LX('Garis emas = kekayaan setelah tiap ronde. Titik hijau naik, merah turun. Titik bercincin = momen penting di bawah.', 'Gold line = wealth after each round. Green dots went up, red went down. Ringed dots = key moments below.'))}</div></div>
      <div class="rp-grid">${fin}</div>${story(pr.finance)}${opts.historyHtml || ''}`;
  const kmBody = `<div class="km-list">${moments.map(m => `<div class="km ${m.kind}"><div class="km-r">${KM[m.kind]}<b>R${m.round}</b></div>
        <div><div class="km-what">${esc(m.what)}</div><div class="km-why">${LX('Kemungkinan', 'Perhaps')}: ${esc(m.why)}</div></div></div>`).join('')}</div>`;
  const reflBody = `${acc ? '' : ''}<div class="rp-topic-line"><span class="rp-topic">${topicIcon(pr.topic)} ${esc(topicLabel(pr.topic, audience))}</span></div>
      ${opts.topicPicker ? `<div class="topic-pick"><span>${esc(LX('Hubungkan refleksiku dengan:', 'Connect my reflection to:'))}</span>${TOPICS.map(k => `<button class="opt ${k === pr.topic ? 'on' : ''}" onclick="pTopic('${k}')">${topicIcon(k)} ${esc(topicLabel(k, audience))}</button>`).join('')}</div>` : ''}
      <ol class="rp-q">${pr.questions.map(q => `<li>${esc(q)}</li>`).join('')}</ol>
    <div class="rp-guide"><b>${kids ? '🌱 ' + LX('Langkah kecil untukmu (bisa dibahas dengan guru & orang tua)', 'Small steps for you (to discuss with teachers & parents)') : '🧭 ' + LX('Langkah kecil & refleksi pribadi', 'Small steps & self-reflection')}</b>
      <ul>${pr.tips.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>`;
  return `<div class="rp ${acc ? 'rp-acc' : ''}">
    ${opts.hideStyle ? '' : `<div class="rp-style"><span class="arch" style="background:${ARCH[a.key].color}22;color:${ARCH[a.key].color};border:1px solid ${ARCH[a.key].color}66">${esc(archName(a.key))}</span>
      <span>${esc(archDesc(a.key))}</span></div>`}
    <div class="rp-sum"><b>📝 ${LX('Ringkasan', 'Summary')}</b><p>${esc(summary)}</p></div>
    ${sec('💰', LX('Keuangan', 'Financial'), esc((growth >= 0 ? '+' : '') + growth.toFixed(0) + '%'), finBody)}
    ${sec('🧠', LX('Pengambilan keputusan', 'Decision making'), a.dq == null ? '' : esc(LX('kualitas ', 'quality ') + pctTxt(a.dq)), `<div class="rp-grid">${dec}</div>${story(pr.decision)}`)}
    ${sec('🛡', LX('Manajemen risiko', 'Risk management'), insRate == null ? '' : esc(LX('proteksi ', 'protection ') + pctTxt(insRate)), `<div class="rp-grid">${risk}</div>${story(pr.risk)}`)}
    ${moments.length || wellBad ? sec('🔦', LX('Momen penting', 'Key moments'), moments.length ? esc(fill(LX('{n} momen', '{n} moments'), { n: moments.length })) : '', (moments.length ? kmBody : '') + wellBad) : ''}
    ${acc ? '' : ''}${sec('💬', LX('Pertanyaan refleksi', 'Reflection questions'), esc(fill(LX('{n} pertanyaan', '{n} questions'), { n: pr.questions.length })), reflBody)}
    <div class="muted" style="font-size:11px;margin-top:8px">${LX('Catatan ini dibuat dari pilihan-pilihan selama permainan untuk bahan refleksi — bukan penilaian kepribadian, psikologis, atau nasihat keuangan.', 'This is generated from in-game choices as material for reflection — not a personality, psychological or financial assessment.')}</div>
  </div>`;
}

// ---------- simple history table (easy for junior-high students) ----------
function historyTableHtml(rowsIn) {
  const rows = (rowsIn || []).filter(r => r && typeof r === 'object').sort((a, b) => a.round - b.round);
  if (!rows.length) return '';
  const bank = rows.some(r => r.save || r.borrow || r.savings || r.loanBal);
  const icon = c => `<img src="${artSrc(c)}" alt="">`;
  const body = rows.map(r => {
    const bets = Object.entries(r.bets || {});
    const ins = Object.keys(r.insurance || {}).filter(k => r.insurance[k]);
    const pick = bets.length ? bets.map(([c]) => `<span class="ht-a">${icon(c)}${esc(charName(c))}</span>`).join('') : `<span class="muted">${LX('Lewat', 'Pass')}</span>`;
    const pts = bets.length ? bets.map(([, v]) => fmt(v)).join(' + ') : '0';
    const insTxt = ins.length ? `<div class="ht-ins">🛡 ${fmt((r.note && r.note.insCost) || 0)}</div>` : '';
    let bk = '';
    if (bank) {
      const ch = [];
      if (r.save > 0) ch.push(`${LX('Tabung', 'Save')} ${fmt(r.save)}`);
      if (r.save < 0) ch.push(`${LX('Ambil', 'Take')} ${fmt(-r.save)}`);
      if (r.borrow > 0) ch.push(`${LX('Pinjam', 'Borrow')} ${fmt(r.borrow)}`);
      if (r.borrow < 0) ch.push(`${LX('Bayar', 'Repay')} ${fmt(-r.borrow)}`);
      bk = `<td class="ht-bank">${ch.length ? `<div>${ch.join(', ')}</div>` : ''}<small>${LX('Tab', 'Sav')} ${fmt(r.savings || 0)}${r.loanBal ? ` • ${LX('Utang', 'Loan')} ${fmt(r.loanBal)}` : ''}</small></td>`;
    }
    return `<tr><td class="ht-r">${r.round}</td><td class="r">${fmt(startCash(r))}</td><td>${pick}</td><td class="r">${pts}${insTxt}</td>
      <td><span class="ht-a">${icon(r.c)}${esc(charName(r.c))}</span></td><td class="ht-d">${r.d1}+${r.d2}<b>${r.sum}</b></td>
      <td class="r ${r.net > 0 ? 'pos' : r.net < 0 ? 'neg' : 'muted'}"><b>${signed(r.net)}</b></td>${bk}</tr>`;
  }).join('');
  return `<div class="ht-wrap"><table class="ht"><thead><tr>
      <th>R</th><th class="r">${LX('Modal', 'Capital')}</th><th>${LX('Investasi (batu)', 'Investment (gem)')}</th><th class="r">${LX('Poin', 'Pts')}</th>
      <th>${LX('Hasil (batu)', 'Result (gem)')}</th><th>🎲</th><th class="r">+/−</th>${bank ? `<th>🏦 ${LX('Bank', 'Bank')}</th>` : ''}</tr></thead>
    <tbody>${body}</tbody></table></div>
    <div class="ht-legend">${esc(LX('Modal = uang di awal ronde. Investasi = batu yang dipilih dan poinnya (🛡 = harga asuransi). Hasil = batu tempat pion berhenti dan angka dadunya. +/− = untung atau rugi ronde itu.', 'Capital = money at the start of the round. Investment = the gem chosen and its points (🛡 = insurance price). Result = where the pawn stopped and the dice. +/− = gain or loss that round.'))}</div>`;
}
