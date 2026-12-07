/* D'booming v4 — data, i18n, helpers, audio */
'use strict';

const CHARACTERS = {
  TERI:        { id: 'TERI',        name: 'Teri',        nameEn: 'Anchovy',     type: 'animal', leverage: 1,  color: '#f6c445' },
  CUMI:        { id: 'CUMI',        name: 'Cumi',        nameEn: 'Squid',       type: 'animal', leverage: 2,  color: '#d6409f' },
  KEPITING:    { id: 'KEPITING',    name: 'Kepiting',    nameEn: 'Crab',        type: 'animal', leverage: 3,  color: '#ff8a2a' },
  LOBSTER:     { id: 'LOBSTER',     name: 'Lobster',     nameEn: 'Lobster',     type: 'animal', leverage: 5,  color: '#ef4444' },
  PENYU:       { id: 'PENYU',       name: 'Penyu',       nameEn: 'Turtle',      type: 'animal', leverage: 10, color: '#4ade80' },
  PAUS_KECIL:  { id: 'PAUS_KECIL',  name: 'Paus Kecil',  nameEn: 'Small Whale', type: 'animal', leverage: 20, color: '#8b5cf6' },
  PAUS_BESAR:  { id: 'PAUS_BESAR',  name: 'Paus Besar',  nameEn: 'Giant Whale', type: 'animal', leverage: 30, color: '#6d28d9' },
  BELUT_KECIL: { id: 'BELUT_KECIL', name: 'Belut Kecil', nameEn: 'Small Eel',   type: 'risk', cost: 30, insuredLoss: 0.05, uninsuredLoss: 0.30, color: '#22c55e' },
  BELUT_BESAR: { id: 'BELUT_BESAR', name: 'Belut Besar', nameEn: 'Giant Eel',   type: 'risk', cost: 50, insuredLoss: 0.10, uninsuredLoss: 0.50, color: '#16a34a' }
};
const ANIMAL_ORDER = ['TERI', 'CUMI', 'KEPITING', 'LOBSTER', 'PENYU', 'PAUS_KECIL', 'PAUS_BESAR'];
const artSrc = id => `assets/art/${id}.webp`;

// Peta 50 petak papan asli (urutan jalan pion). [karakter, x, y] relatif terhadap assets/board.webp.
// Posisi 0 = penanda START (di luar jalur). Langkah 1 = petak #1. Setelah #50 kembali ke #1.
const BOARD_TILES = [["TERI", 0.8767, 0.4866], ["LOBSTER", 0.9134, 0.5619], ["TERI", 0.8906, 0.6443], ["KEPITING", 0.8477, 0.714], ["TERI", 0.7714, 0.7505], ["PENYU", 0.6605, 0.79], ["CUMI", 0.5817, 0.7352], ["TERI", 0.533, 0.6793], ["KEPITING", 0.5274, 0.6017], ["LOBSTER", 0.5166, 0.4993], ["TERI", 0.5399, 0.4092], ["CUMI", 0.4937, 0.3276], ["TERI", 0.4006, 0.3123], ["KEPITING", 0.3216, 0.3141], ["TERI", 0.25, 0.3826], ["TERI", 0.2041, 0.4479], ["CUMI", 0.1941, 0.5269], ["PENYU", 0.225, 0.6166], ["TERI", 0.2917, 0.5982], ["LOBSTER", 0.3264, 0.5252], ["TERI", 0.4159, 0.5611], ["TERI", 0.4496, 0.6312], ["CUMI", 0.4464, 0.6834], ["BELUT_KECIL", 0.4247, 0.7682], ["TERI", 0.3498, 0.7776], ["KEPITING", 0.274, 0.8038], ["TERI", 0.2119, 0.765], ["CUMI", 0.1216, 0.7381], ["TERI", 0.1328, 0.6658], ["PAUS_KECIL", 0.0717, 0.6028], ["LOBSTER", 0.107, 0.5048], ["KEPITING", 0.0959, 0.4439], ["TERI", 0.1402, 0.3676], ["CUMI", 0.1694, 0.3028], ["TERI", 0.2146, 0.2493], ["PENYU", 0.2869, 0.1983], ["TERI", 0.3609, 0.1863], ["LOBSTER", 0.4151, 0.1297], ["TERI", 0.4968, 0.1592], ["KEPITING", 0.5982, 0.1215], ["CUMI", 0.6482, 0.1918], ["BELUT_BESAR", 0.8106, 0.1289], ["PAUS_BESAR", 0.8659, 0.2723], ["TERI", 0.7366, 0.3676], ["PENYU", 0.6508, 0.4011], ["CUMI", 0.6138, 0.494], ["TERI", 0.6359, 0.5776], ["KEPITING", 0.6996, 0.6548], ["TERI", 0.7871, 0.6228], ["CUMI", 0.8337, 0.5533]].map(([c, x, y], i) => ({ n: i + 1, c, x, y }));
const START_POINT = { x: 0.813, y: 0.461 };
const TILE_COUNT = BOARD_TILES.length;
const DICE_WAYS = { 2: 1, 3: 2, 4: 3, 5: 4, 6: 5, 7: 6, 8: 5, 9: 4, 10: 3, 11: 2, 12: 1 };
const START_CAPITAL = 1000;

function wrapTile(pos) { return ((pos - 1) % TILE_COUNT + TILE_COUNT) % TILE_COUNT + 1; }
function tileChar(pos) { return pos === 0 ? null : BOARD_TILES[wrapTile(pos) - 1].c; }

// Kandidat jangkauan 2–12 dari posisi pion, dikelompokkan per jenis karakter
function reachable(fromPos) {
  const byChar = {};
  const tiles = [];
  for (let step = 2; step <= 12; step++) {
    const tile = wrapTile(fromPos + step);
    const c = tileChar(tile);
    tiles.push({ step, tile, c, ways: DICE_WAYS[step] });
    if (!byChar[c]) byChar[c] = { c, char: CHARACTERS[c], steps: [], ways: 0, prob: 0 };
    byChar[c].steps.push(step);
    byChar[c].ways += DICE_WAYS[step];
    byChar[c].prob = byChar[c].ways / 36;
  }
  return { byChar, tiles };
}
const evPerPoint = (p, lev) => p * lev - (1 - p);

// ---------------- i18n ----------------
let LANG = (() => { try { return localStorage.getItem('dbooming_lang') || 'id'; } catch (e) { return 'id'; } })();
const T = {
  appSub: ['Simulasi Keputusan & Manajemen Risiko', 'Decision & Risk Management Simulation'],
  credit: ['Karya Philip Triatna, Julie Tane & Krishnamurti', 'By Philip Triatna, Julie Tane & Krishnamurti'],
  scanToJoin: ['Scan untuk bergabung', 'Scan to join'],
  roomCode: ['Kode room', 'Room code'],
  tapToZoom: ['ketuk untuk perbesar', 'tap to enlarge'],
  copy: ['Salin', 'Copy'], copied: ['Tersalin!', 'Copied!'],
  newRoom: ['Room baru', 'New room'],
  participants: ['Peserta', 'Players'],
  waitingPlayers: ['Menunggu peserta… Minta mereka scan QR atau buka tautan.', 'Waiting for players… Ask them to scan the QR or open the link.'],
  settings: ['Pengaturan sesi', 'Session settings'],
  context: ['Konteks', 'Context'], school: ['Sekolah', 'School'], workshop: ['Workshop + BaZi/Astro', 'Workshop + BaZi/Astro'],
  dice: ['Dadu', 'Dice'], digital: ['Digital', 'Digital'], physical: ['Dadu fisik', 'Physical dice'],
  timer: ['Waktu memilih', 'Decision timer'], seconds: ['detik', 'sec'],
  showProb: ['Tampilkan peluang di HP', 'Show odds on phones'], yes: ['Ya', 'Yes'], no: ['Tidak', 'No'],
  table: ['Aturan meja', 'Table rules'], minBet: ['Min', 'Min'], maxBet: ['Maks', 'Max'], chipStep: ['Kelipatan chip', 'Chip step'],
  slots: ['Jumlah hewan / ronde', 'Animals per round'],
  startGame: ['Mulai permainan', 'Start game'], needPlayers: ['Butuh minimal 1 peserta', 'Need at least 1 player'],
  round: ['Ronde', 'Round'],
  phBetting: ['Peserta memilih', 'Players choosing'], phClosed: ['Taruhan ditutup', 'Bets closed'],
  phReveal: ['Dadu dilempar', 'Rolling dice'], phMoving: ['Pion bergerak', 'Pawn moving'], phResult: ['Hasil ronde', 'Round result'],
  lockedCount: ['{n}/{t} sudah mengunci', '{n}/{t} locked in'],
  closeAndRoll: ['🎲 Tutup taruhan & lempar dadu', '🎲 Close bets & roll'],
  closeBets: ['🔒 Tutup taruhan', '🔒 Close bets'],
  enterDie1: ['Masukkan angka dadu pertama', 'Enter the first die'],
  enterDie2: ['Masukkan angka dadu kedua', 'Enter the second die'],
  nextRound: ['Lanjut ke ronde {n} →', 'Next: round {n} →'], seeFinal: ['🏁 Lihat hasil akhir', '🏁 See final results'],
  reachTitle: ['Jangkauan ronde ini', 'Reachable this round'], steps: ['Langkah', 'Steps'],
  rulesNext: ['Berlaku mulai ronde berikutnya.', 'Applies from the next round.'], save: ['Simpan', 'Save'], cancel: ['Batal', 'Cancel'],
  endGame: ['Akhiri', 'End'], confirmEnd: ['Akhiri permainan sekarang dan tampilkan hasil?', 'End the game now and show results?'],
  locked: ['Terkunci', 'Locked'], choosing: ['Memilih…', 'Choosing…'], broke: ['Modal habis', 'Out of capital'],
  timeUp: ['Waktu habis — taruhan ditutup.', "Time's up — bets closed."],
  landedOn: ['Pion mendarat di', 'Landed on'],
  eelHit: ['Bencana Belut! Taruhan hangus, modal dipotong.', 'Eel disaster! Bets lost, capital cut.'],
  finalTitle: ['Hasil Akhir', 'Final Results'], playAgain: ['Main lagi', 'Play again'], csv: ['Unduh CSV', 'Download CSV'],
  thName: ['Nama', 'Name'], thCap: ['Modal akhir', 'Final capital'], thGrowth: ['Tumbuh', 'Growth'], thRisk: ['Rata² risiko', 'Avg risk'],
  thIns: ['Proteksi Belut', 'Eel protection'], thArch: ['Arketipe', 'Archetype'],
  resumeQ: ['Ada permainan yang belum selesai di room {r} (ronde {n}). Lanjutkan?', 'Unfinished game in room {r} (round {n}). Resume?'],
  resume: ['Lanjutkan', 'Resume'], discard: ['Buat room baru', 'Start fresh'],
  online: ['Online', 'Online'], localMode: ['Mode lokal (1 browser)', 'Local mode (1 browser)'],
  joinTitle: ['Gabung ke meja', 'Join the table'], yourName: ['Nama panggilan', 'Your name'], namePh: ['mis. Rina 09', 'e.g. Rina 09'],
  email: ['Email (opsional)', 'Email (optional)'], birthDate: ['Tanggal lahir', 'Birth date'], birthCity: ['Kota lahir', 'Birth city'],
  joinBtn: ['Masuk 🚀', 'Join 🚀'], findRoom: ['Cari', 'Find'], roomNotFound: ['Room tidak ditemukan. Cek kode di layar guru.', 'Room not found. Check the code on the host screen.'],
  searching: ['Mencari room…', 'Looking for room…'], connFail: ['Koneksi ke server gagal. Cek internet lalu muat ulang.', 'Could not reach the server. Check internet and reload.'],
  youreIn: ['Kamu sudah masuk!', "You're in!"], waitHost: ['Tunggu guru memulai permainan. Lihat layar depan.', 'Wait for the host to start. Watch the main screen.'],
  capital: ['Modal', 'Capital'], rank: ['Peringkat', 'Rank'],
  showBoard: ['🗺 Tampilkan papan', '🗺 Show board'], hideBoard: ['🗺 Sembunyikan papan', '🗺 Hide board'],
  pickAnimal: ['1. Pilih hewan', '1. Pick an animal'], pickHint: ['Menang jika pion berhenti di petak hewan itu', 'Win if the pawn stops on that animal'],
  slotInfo: ['{n}/{m} hewan', '{n}/{m} animals'],
  betOn: ['Taruhan untuk', 'Bet on'], ifWin: ['Jika menang', 'If it wins'], clear: ['Hapus', 'Clear'],
  insurance: ['2. Asuransi Belut', '2. Eel insurance'], insHint: ['Belut ada di jangkauan. Lindungi modalmu?', 'An eel is in reach. Protect your capital?'],
  buyIns: ['Beli {c} pts', 'Buy {c} pts'], insured: ['✓ Terlindungi', '✓ Protected'],
  insInfo: ['Tanpa asuransi −{u}% • Dengan asuransi −{i}%', 'Uninsured −{u}% • Insured −{i}%'],
  total: ['Total dipasang', 'Total staked'], lockBtn: ['🔒 Kunci', '🔒 Lock in'], unlockBtn: ['✓ Terkunci · ubah', '✓ Locked · edit'],
  betsClosed: ['Taruhan ditutup', 'Bets closed'], yourChoice: ['Pilihanmu', 'Your choice'], noBet: ['Tidak bertaruh ronde ini', 'No bet this round'],
  die1Is: ['Dadu 1 = {d}', 'Die 1 = {d}'], stillPossible: ['masih mungkin', 'still possible'], impossible: ['sudah tidak mungkin', 'no longer possible'],
  waitingNext: ['Menunggu ronde berikutnya…', 'Waiting for the next round…'],
  standings: ['Klasemen', 'Standings'], history: ['Riwayat saya', 'My history'],
  gameOver: ['Permainan selesai', 'Game over'], finalRank: ['Peringkat akhir', 'Final rank'],
  notEnough: ['Modal tidak cukup', 'Not enough capital'], maxSlots: ['Maksimal {m} hewan per ronde', 'Max {m} animal(s) per round'],
  pickFirst: ['Pilih kartu hewan dulu', 'Pick an animal card first'],
  kicked: ['Kamu dikeluarkan dari room oleh guru.', 'You were removed from the room.'],
  brokeMsg: ['Modalmu tidak cukup untuk bertaruh. Kamu tetap ikut menonton.', 'Not enough capital to bet. You can keep watching.'],
  noteWin: ['Menang {c} (+{a})', 'Won {c} (+{a})'], noteMiss: ['Meleset (−{a})', 'Missed (−{a})'], notePass: ['Tidak bertaruh', 'No bet'],
  noteEel: ['{c}: −{p}% (−{a})', '{c}: −{p}% (−{a})'], noteIns: ['asuransi −{a}', 'insurance −{a}'], noteInsured: ['🛡', '🛡'],
  joinedToast: ['📱 {n} bergabung', '📱 {n} joined'],
  startCapital: ['Modal awal: {c} pts', 'Starting capital: {c} pts'],
  fullscreen: ['Layar penuh', 'Full screen'],
  lateClosed: ['Permainan sudah dimulai. Room ini dikunci untuk peserta baru — tunggu sesi berikutnya.', 'The game has already started. This room is closed to new players — wait for the next session.'],
  lateRejected: ['{n} mencoba bergabung, tetapi room sudah dikunci', '{n} tried to join, but the room is locked'],
  iosTip: ['Tips iPhone: ketuk Bagikan → "Tambahkan ke Layar Utama" agar tampil layar penuh.', 'iPhone tip: tap Share → "Add to Home Screen" for full screen.'],
  roomLocked: ['🔒 Room dikunci selama permainan', '🔒 Room locked during the game'],
  phRolling: ['Dadu dilempar', 'Dice rolling'],
  rulesChanged: ['⚡ Aturan meja berubah!', '⚡ Table rules changed!'],
  rulesNow: ['Min {min} • Maks {max} • {s} hewan/ronde', 'Min {min} • Max {max} • {s} animal(s)/round'],
  insMode: ['Biaya asuransi', 'Insurance price'], insPercent: ['% modal (3% / 5%)', '% of capital (3% / 5%)'], insFixed: ['Tetap 30 / 50 (aturan asli)', 'Fixed 30 / 50 (original)'],
  schedule: ['Jadwal aturan meja per ronde', 'Table-rule schedule by round'], fromRound: ['Mulai ronde', 'From round'],
  addStage: ['+ Tahap', '+ Stage'], preset3: ['Preset 3 babak', '3-stage preset'],
  scheduleHint: ['Aturan berganti otomatis di ronde yang ditentukan — proyektor & HP memberi pengumuman.', 'Rules switch automatically at the set rounds — projector & phones announce it.'],
  music: ['Musik', 'Music'],
  showProbFull: ['Tampilkan peluang & EV di HP', 'Show odds & EV on phones'],
  showProbHint: ['Peluang (%) dan nilai harapan (EV) per 100 poin di setiap kartu hewan.', 'Probability (%) and expected value (EV) per 100 pts on each animal card.'],
  trendTitle: ['📊 Papan Tren', '📊 Trend Board'], rounds: ['ronde', 'rounds'],
  hits: ['Hewan yang keluar', 'Animals landed'], totals: ['Total dadu', 'Dice totals'], expected: ['harapan', 'expected'],
  small: ['Kecil 2–6', 'Low 2–6'], seven: ['Tujuh', 'Seven'], bigT: ['Besar 8–12', 'High 8–12'],
  fallacy: ['Setiap lemparan dadu independen — tren masa lalu tidak mengubah peluang ronde berikutnya.', 'Every roll is independent — past trends do not change the next round\'s odds.'],
  detail: ['Analisis', 'Analysis'], printAll: ['Cetak laporan', 'Print report'], analysisTitle: ['🧠 Analisis keputusan', '🧠 Decision analysis'],
  birthTime: ['Jam lahir (opsional)', 'Birth time (optional)'], close: ['Tutup', 'Close'],
  myAnalysis: ['🧠 Analisis keputusanmu', '🧠 Your decision analysis'], myAstro: ['🧭 BaZi & Astrologi', '🧭 BaZi & Astrology']
};
function t(key, vars) {
  const e = T[key];
  let s = e ? (LANG === 'en' ? e[1] : e[0]) : key;
  if (vars) for (const k in vars) s = s.split('{' + k + '}').join(vars[k]);
  return s;
}
const charName = c => (LANG === 'en' ? CHARACTERS[c].nameEn : CHARACTERS[c].name);
function setLang(l) { LANG = l; try { localStorage.setItem('dbooming_lang', l); } catch (e) {} }

// ---------------- helpers ----------------
const $ = (sel, root = document) => root.querySelector(sel);
function esc(s) { return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function fmt(n) { return Math.round(n).toLocaleString(LANG === 'en' ? 'en-US' : 'id-ID'); }
function signed(n) { return (n > 0 ? '+' : n < 0 ? '−' : '') + fmt(Math.abs(n)); }
function clean(v) { return v === undefined ? null : JSON.parse(JSON.stringify(v)); }
const AVATAR_COLORS = ['#ffc83d', '#2ee6c5', '#4cc3ff', '#ff8fa3', '#b794f6', '#7ee081', '#ffa94d', '#63e6be'];
function avatarColor(name) { let h = 0; for (const ch of String(name)) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return AVATAR_COLORS[h % AVATAR_COLORS.length]; }
function initials(name) { return String(name || '?').trim().split(/\s+/).slice(0, 2).map(w => w[0] || '').join('').toUpperCase() || '?'; }

function toast(msg, kind = '') {
  const box = document.getElementById('toasts');
  if (!box) return;
  const el = document.createElement('div');
  el.className = 'toast ' + kind;
  el.textContent = msg;
  box.appendChild(el);
  setTimeout(() => { el.style.opacity = '0'; el.style.transform = 'translateY(8px)'; setTimeout(() => el.remove(), 300); }, 3000);
}

// Catatan hasil ronde disimpan terstruktur lalu ditulis dalam bahasa yang aktif
function noteText(n) {
  if (!n) return '';
  const parts = [];
  if (n.kind === 'win') parts.push(t('noteWin', { c: charName(n.c), a: fmt(n.gain) }));
  else if (n.kind === 'miss') parts.push(t('noteMiss', { a: fmt(n.lost) }));
  else if (n.kind === 'pass') parts.push(t('notePass'));
  else if (n.kind === 'eel') parts.push((n.insured ? '🛡 ' : '💥 ') + t('noteEel', { c: charName(n.c), p: Math.round(n.rate * 100), a: fmt(n.penalty) }));
  if (n.insCost) parts.push(t('noteIns', { a: n.insCost }));
  return parts.join(' • ');
}

// ---------------- audio (Web Audio, tanpa file) ----------------
let SOUND = (() => { try { return localStorage.getItem('dbooming_sound') !== 'off'; } catch (e) { return true; } })();
let audioCtx = null;
function tone(freq, type = 'sine', dur = 0.1, vol = 0.08, delay = 0) {
  if (!SOUND || (!audioCtx && navigator.userActivation && !navigator.userActivation.hasBeenActive)) return;
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    const t0 = audioCtx.currentTime + delay;
    const o = audioCtx.createOscillator(), g = audioCtx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t0);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g).connect(audioCtx.destination);
    o.start(t0); o.stop(t0 + dur + 0.03);
  } catch (e) {}
}
const sfx = {
  tap: () => tone(880, 'triangle', 0.06, 0.06),
  chip: () => { tone(1200, 'triangle', 0.05, 0.05); tone(1600, 'triangle', 0.05, 0.04, 0.04); },
  lock: () => { tone(523, 'sine', 0.1, 0.1); tone(784, 'sine', 0.14, 0.1, 0.08); },
  join: () => { tone(660, 'triangle', 0.1, 0.08); tone(990, 'triangle', 0.14, 0.08, 0.09); },
  suspense: () => { tone(330, 'sawtooth', 0.25, 0.05); tone(349, 'sawtooth', 0.35, 0.05, 0.15); },
  hop: i => tone(520 + i * 25, 'triangle', 0.05, 0.06),
  win: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, 'triangle', i === 3 ? 0.3 : 0.14, 0.12, i * 0.1)),
  eel: () => { tone(220, 'sawtooth', 0.25, 0.12); tone(165, 'sawtooth', 0.45, 0.12, 0.2); },
  tick: () => tone(1400, 'square', 0.03, 0.03),
  rattle: () => { for (let i = 0; i < 9; i++) noiseHit(0.035, 2600 + Math.random() * 2400, 0.05 + Math.random() * 0.05, i * 0.13 + Math.random() * 0.05); },
  clack: () => { noiseHit(0.09, 1800, 0.25); tone(180, 'sine', 0.08, 0.12); },
  diceSting: () => { [392, 523, 659].forEach((f, i) => tone(f, 'triangle', 0.25, 0.09, i * 0.05)); },
  rulesChange: () => [880, 660, 880, 1175].forEach((f, i) => tone(f, 'square', 0.1, 0.05, i * 0.09))
};
function noiseHit(dur, freq, vol, delay = 0) {
  if (!SOUND || (!audioCtx && navigator.userActivation && !navigator.userActivation.hasBeenActive)) return;
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    const t0 = audioCtx.currentTime + delay;
    const len = Math.max(1, Math.floor(audioCtx.sampleRate * dur));
    const buf = audioCtx.createBuffer(1, len, audioCtx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = audioCtx.createBufferSource(), f = audioCtx.createBiquadFilter(), g = audioCtx.createGain();
    src.buffer = buf; f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = 1.2; g.gain.value = vol;
    src.connect(f).connect(g).connect(audioCtx.destination); src.start(t0);
  } catch (e) {}
}
// ---------------- full screen ----------------
const fsSupported = () => Boolean(document.documentElement.requestFullscreen || document.documentElement.webkitRequestFullscreen);
const isFullscreen = () => Boolean(document.fullscreenElement || document.webkitFullscreenElement);
const isStandalone = () => window.matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches || window.navigator.standalone === true;
const isIOS = () => /iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1 && !fsSupported());
function enterFullscreen() {
  if (isFullscreen() || isStandalone() || !fsSupported()) return;
  const el = document.documentElement;
  const req = el.requestFullscreen || el.webkitRequestFullscreen;
  try { const p = req.call(el, { navigationUI: 'hide' }); if (p && p.catch) p.catch(() => {}); } catch (e) {}
}
function toggleFullscreen() {
  if (isFullscreen()) { (document.exitFullscreen || document.webkitExitFullscreen).call(document); }
  else enterFullscreen();
}
const fsButton = () => fsSupported() && !isStandalone() ? `<button class="icon-btn" onclick="toggleFullscreen()" title="${t('fullscreen')}">⛶</button>` : '';

function toggleSound() { SOUND = !SOUND; try { localStorage.setItem('dbooming_sound', SOUND ? 'on' : 'off'); } catch (e) {} return SOUND; }
