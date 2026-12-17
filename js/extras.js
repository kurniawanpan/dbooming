/* CASHINO ROYALE — wisdom cards & the "next round" step strip */
'use strict';

// Wisdom cards shown every 3 rounds. Famous lines keep their usual attribution; the rest are TECHWINGS teaching notes.
const QUOTES = [
  { q: ['Aturan No. 1: jangan pernah kehilangan uang. Aturan No. 2: jangan lupakan aturan No. 1.', 'Rule No. 1: never lose money. Rule No. 2: never forget rule No. 1.'], by: 'Warren Buffett' },
  { q: ['Risiko datang dari tidak tahu apa yang sedang kamu lakukan.', 'Risk comes from not knowing what you are doing.'], by: 'Warren Buffett' },
  { q: ['Harga adalah apa yang kamu bayar. Nilai adalah apa yang kamu dapat.', 'Price is what you pay. Value is what you get.'], by: 'Warren Buffett' },
  { q: ['Investasi pada ilmu pengetahuan memberi bunga terbaik.', 'An investment in knowledge pays the best interest.'], by: 'Benjamin Franklin' },
  { q: ['Jangan menaruh semua telur dalam satu keranjang.', "Don't put all your eggs in one basket."], by: ['Pepatah', 'Proverb'] },
  { q: ['Hemat pangkal kaya.', 'Thrift is the root of wealth.'], by: ['Pepatah Indonesia', 'Indonesian proverb'] },
  { q: ['Peluang besar terasa menggoda — tanyakan dulu: seberapa sering ia benar-benar muncul?', 'Big multipliers are tempting — first ask: how often do they actually come up?'], by: 'TECHWINGS' },
  { q: ['Keputusan yang baik bisa berakhir buruk karena sial. Nilailah prosesnya, bukan hanya hasilnya.', 'A good decision can end badly through bad luck. Judge the process, not only the outcome.'], by: 'TECHWINGS' },
  { q: ['Setelah kalah, otak ingin "balas dendam". Tarik napas sebelum menaikkan investasi.', 'After a loss your brain wants to "win it back". Breathe before raising your stake.'], by: 'TECHWINGS' },
  { q: ['Asuransi bukan untuk untung — ia membeli ketenangan saat bencana benar-benar dekat.', 'Insurance is not for profit — it buys calm when disaster is truly close.'], by: 'TECHWINGS' },
  { q: ['Yang paling sering muncul belum tentu yang paling menguntungkan. Hitung EV-nya.', 'What comes up most often is not always the most profitable. Work out the EV.'], by: 'TECHWINGS' },
  { q: ['Dadu tidak punya ingatan. Tren masa lalu tidak mengubah peluang lemparan berikutnya.', 'Dice have no memory. Past trends do not change the next roll.'], by: 'TECHWINGS' },
  { q: ['Ikut keramaian terasa aman, tapi pasar tidak membayar karena kamu populer.', "Following the crowd feels safe, but markets don't pay you for being popular."], by: 'TECHWINGS' },
  { q: ['Utang mempercepat langkah — ke depan maupun ke jurang. Pahami bunganya.', 'Debt speeds you up — forward or off a cliff. Understand the interest.'], by: 'TECHWINGS' },
  { q: ['Menabung adalah membayar dirimu di masa depan terlebih dahulu.', 'Saving is paying your future self first.'], by: 'TECHWINGS' },
  { q: ['Tidak berinvestasi juga sebuah keputusan — kadang itu yang paling cerdas.', 'Not investing is also a decision — sometimes the smartest one.'], by: 'TECHWINGS' },
  { q: ['Kenali batas rugimu sebelum bermain, bukan saat sedang panik.', 'Know your loss limit before you play, not while you panic.'], by: 'TECHWINGS' },
  { q: ['Percaya diri itu baik; terlalu percaya diri itu mahal.', 'Confidence is good; overconfidence is expensive.'], by: 'TECHWINGS' }
];
const quoteText = i => QUOTES[i % QUOTES.length].q[LANG === 'en' ? 1 : 0];
const quoteBy = i => { const b = QUOTES[i % QUOTES.length].by; return Array.isArray(b) ? b[LANG === 'en' ? 1 : 0] : b; };

function quoteCardHtml(i, compact = false) {
  return `<div class="wisdom ${compact ? 'compact' : ''}">
    <div class="wisdom-in">
      <div class="wisdom-k">💡 ${esc(t('wisdom'))}</div>
      <div class="wisdom-q">“${esc(quoteText(i))}”</div>
      <div class="wisdom-by">— ${esc(quoteBy(i))}</div>
    </div></div>`;
}

// Steps 1..12 from the pawn's current tile, each with the tile's icon — lets students count the next round themselves
function nextStripHtml(pos, compact = false) {
  const cells = [];
  for (let s = 1; s <= 12; s++) {
    const tile = wrapTile(pos + s), c = tileChar(tile), ch = CHARACTERS[c];
    const cls = ch.type === 'risk' ? 'risk' : ch.type === 'safe' ? 'safe' : '';
    cells.push(`<div class="ns-cell ${cls} ${s === 1 ? 'off' : ''}"><b>${s}</b><img src="${artSrc(c)}" alt=""><small>#${tile}</small></div>`);
  }
  return `<div class="next-strip ${compact ? 'compact' : ''}">
    <div class="ns-head">⏭ ${esc(t('nextStrip'))} <span>${esc(t('fromTile', { n: pos || 'START' }))}</span></div>
    <div class="ns-row">${cells.join('')}</div></div>`;
}
