/* CASHINO ROYALE — data, i18n, helpers, audio */
'use strict';

const CHARACTERS = {
  TERI:        { id: 'TERI',        name: 'Bronze Coin',   nameEn: 'Bronze Coin',   type: 'animal', leverage: 1,  color: '#c8834a', desc: ['Arus kas harian — paling sering muncul, terasa aman.', 'Daily cash flow — appears most often, feels safe.'] },
  CUMI:        { id: 'CUMI',        name: 'Silver Ingot',  nameEn: 'Silver Ingot',  type: 'animal', leverage: 2,  color: '#cfd8e6', desc: ['Simpanan nilai menengah pertama.', 'The first mid-level store of value.'] },
  KEPITING:    { id: 'KEPITING',    name: 'Emerald',       nameEn: 'Emerald',       type: 'animal', leverage: 3,  color: '#22c55e', desc: ['Aset bertumbuh dengan nilai stabil.', 'A growing asset with steady value.'] },
  LOBSTER:     { id: 'LOBSTER',     name: 'Sapphire',      nameEn: 'Sapphire',      type: 'animal', leverage: 5,  color: '#3b82f6', desc: ['Peluang langka bernilai tinggi.', 'A rare, high-value opportunity.'] },
  PENYU:       { id: 'PENYU',       name: 'Ruby',          nameEn: 'Ruby',          type: 'animal', leverage: 10, color: '#ef4444', desc: ['Permata premium yang butuh kesabaran.', 'A premium gem that rewards patience.'] },
  PAUS_KECIL:  { id: 'PAUS_KECIL',  name: 'Gold Bullion',  nameEn: 'Gold Bullion',  type: 'animal', leverage: 20, color: '#facc15', desc: ['Harta utama brankas (high conviction).', 'The vault\'s core treasure (high conviction).'] },
  PAUS_BESAR:  { id: 'PAUS_BESAR',  name: 'Royal Diamond', nameEn: 'Royal Diamond', type: 'animal', leverage: 30, color: '#7dd3fc', desc: ['Hadiah tertinggi di pusat brankas.', 'The top prize at the heart of the vault.'] },
  BELUT_KECIL: { id: 'BELUT_KECIL', name: 'Audit Lock',    nameEn: 'Audit Lock',    type: 'risk', cost: 30, insuredLoss: 0.05, uninsuredLoss: 0.30, color: '#f59e0b', desc: ['Market Dip / Pajak Audit — koreksi pasar; bisa diproteksi dengan hedging/asuransi.', 'Market Dip / Tax Audit — a correction you can hedge or insure.'] },
  BELUT_BESAR: { id: 'BELUT_BESAR', name: 'Vault Breach',  nameEn: 'Vault Breach',  type: 'risk', cost: 50, insuredLoss: 0.10, uninsuredLoss: 0.50, color: '#ef4444', desc: ['Black Swan — krisis mendadak yang memangkas separuh modal tanpa proteksi.', 'Black Swan — a sudden crisis that halves unprotected capital.'] },
  SAFE:        { id: 'SAFE',        name: 'Safe Haven',    nameEn: 'Safe Haven',    type: 'safe', color: '#2ee6c5', desc: ['Brankas aman — semua investasi dikembalikan, tanpa krisis.', 'Safe vault — all investments refunded, no crisis.'] }
};
const ANIMAL_ORDER = ['TERI', 'CUMI', 'KEPITING', 'LOBSTER', 'PENYU', 'PAUS_KECIL', 'PAUS_BESAR'];
const artSrc = id => `assets/art/${id}.webp`;

// CASHINO ROYALE: meja persegi 52 petak (13 per sisi, searah jarum jam dari START di pojok kanan atas).
// Urutan = 50 petak papan asli D'booming + 2 petak Safe Haven (#26 dan #52) yang mengembalikan semua investasi.
// Posisi 0 = START (penanda di pojok, di luar jalur). Langkah 1 = petak #1. Setelah #52 kembali ke #1.
const BOARD_TILES = [["TERI", 0.8945, 0.1845, 0.1074, 0.0525], ["LOBSTER", 0.8945, 0.237, 0.1074, 0.0525], ["TERI", 0.8945, 0.2895, 0.1074, 0.0525], ["KEPITING", 0.8945, 0.342, 0.1074, 0.0525], ["TERI", 0.8945, 0.3945, 0.1074, 0.0525], ["PENYU", 0.8945, 0.447, 0.1074, 0.0525], ["CUMI", 0.8945, 0.4995, 0.1074, 0.0525], ["TERI", 0.8945, 0.552, 0.1074, 0.0525], ["KEPITING", 0.8945, 0.6045, 0.1074, 0.0525], ["LOBSTER", 0.8945, 0.657, 0.1074, 0.0525], ["TERI", 0.8945, 0.7095, 0.1074, 0.0525], ["CUMI", 0.8945, 0.7621, 0.1074, 0.0525], ["TERI", 0.8945, 0.8146, 0.1074, 0.0525], ["KEPITING", 0.8146, 0.8945, 0.0525, 0.1074], ["TERI", 0.7621, 0.8945, 0.0525, 0.1074], ["TERI", 0.7095, 0.8945, 0.0525, 0.1074], ["CUMI", 0.657, 0.8945, 0.0525, 0.1074], ["PENYU", 0.6045, 0.8945, 0.0525, 0.1074], ["TERI", 0.552, 0.8945, 0.0525, 0.1074], ["LOBSTER", 0.4995, 0.8945, 0.0525, 0.1074], ["TERI", 0.447, 0.8945, 0.0525, 0.1074], ["TERI", 0.3945, 0.8945, 0.0525, 0.1074], ["CUMI", 0.342, 0.8945, 0.0525, 0.1074], ["BELUT_KECIL", 0.2895, 0.8945, 0.0525, 0.1074], ["TERI", 0.237, 0.8945, 0.0525, 0.1074], ["SAFE", 0.1845, 0.8945, 0.0525, 0.1074], ["KEPITING", 0.1045, 0.8146, 0.1074, 0.0525], ["TERI", 0.1045, 0.7621, 0.1074, 0.0525], ["CUMI", 0.1045, 0.7095, 0.1074, 0.0525], ["TERI", 0.1045, 0.657, 0.1074, 0.0525], ["PAUS_KECIL", 0.1045, 0.6045, 0.1074, 0.0525], ["LOBSTER", 0.1045, 0.552, 0.1074, 0.0525], ["KEPITING", 0.1045, 0.4995, 0.1074, 0.0525], ["TERI", 0.1045, 0.447, 0.1074, 0.0525], ["CUMI", 0.1045, 0.3945, 0.1074, 0.0525], ["TERI", 0.1045, 0.342, 0.1074, 0.0525], ["PENYU", 0.1045, 0.2895, 0.1074, 0.0525], ["TERI", 0.1045, 0.237, 0.1074, 0.0525], ["LOBSTER", 0.1045, 0.1845, 0.1074, 0.0525], ["TERI", 0.1845, 0.1045, 0.0525, 0.1074], ["KEPITING", 0.237, 0.1045, 0.0525, 0.1074], ["CUMI", 0.2895, 0.1045, 0.0525, 0.1074], ["BELUT_BESAR", 0.342, 0.1045, 0.0525, 0.1074], ["PAUS_BESAR", 0.3945, 0.1045, 0.0525, 0.1074], ["TERI", 0.447, 0.1045, 0.0525, 0.1074], ["PENYU", 0.4995, 0.1045, 0.0525, 0.1074], ["CUMI", 0.552, 0.1045, 0.0525, 0.1074], ["TERI", 0.6045, 0.1045, 0.0525, 0.1074], ["KEPITING", 0.657, 0.1045, 0.0525, 0.1074], ["TERI", 0.7095, 0.1045, 0.0525, 0.1074], ["CUMI", 0.7621, 0.1045, 0.0525, 0.1074], ["SAFE", 0.8146, 0.1045, 0.0525, 0.1074]].map(([c, x, y, w, h], i) => ({ n: i + 1, c, x, y, w, h }));
const START_POINT = { x: 0.8945, y: 0.128 };
const TILE_COUNT = BOARD_TILES.length;
const DICE_WAYS = { 2: 1, 3: 2, 4: 3, 5: 4, 6: 5, 7: 6, 8: 5, 9: 4, 10: 3, 11: 2, 12: 1 };
const START_CAPITAL = 1000;
// Paid HOST access. The MAIN HOST is whoever is listed under admins/{uid} in the database (set once in the
// Firebase console) — no address is hard-coded here. NET.isAdmin is filled in by hostGate().
// HOST packages (Dec 2026): a one-time fee; the package sets how many players can join ONE game.
// The AI story is included in both — no separate AI quota.
const HOST_PLANS = {
  family:  { price: 150000, cap: 50,  name: ['Classic', 'Classic'], who: ['Untuk guru di kelas, keluarga, kelompok kecil', 'For teachers in class, families, small groups'] },
  trainer: { price: 300000, cap: 500, name: ['Royale', 'Royale'], who: ['Untuk trainer, workshop, seminar, acara besar', 'For trainers, workshops, seminars, big events'] }
};
const DEFAULT_PLAN = 'trainer';   // hosts registered before the packages (and free coach/partner access) count as Trainer
const planOf = rec => (rec && HOST_PLANS[rec.plan]) ? rec.plan : DEFAULT_PLAN;
const planName = k => HOST_PLANS[k].name[LANG === 'en' ? 1 : 0];
// Player credit ("pulsa"): 1 = one player in one game, taken when a game starts. Never expires.
const REF_BONUS = 50;           // players added to a host each time someone they referred is activated
const TOPUPS = [{ n: 50, price: 50000 }, { n: 100, price: 90000 }, { n: 250, price: 150000 }];
const quotaOf = rec => (rec && typeof rec.quota === 'number') ? rec.quota : HOST_PLANS[planOf(rec)].cap;
const usedOf = rec => (rec && typeof rec.used === 'number') ? rec.used : 0;
const leftOf = rec => Math.max(0, quotaOf(rec) - usedOf(rec));
// QRIS through Mayar: the host pays the fees (QRIS 0.7% + Mayar 1.5%, plus 11% tax on them), rounded up to Rp1,000.
// Keep in step with api/_lib/pay.js, which sets the real bill.
const qrisPrice = base => Math.ceil(base / 0.97558 / 1000) * 1000;
const REF_DISCOUNT = 55000;     // discount when a new host registers with another host's referral code
const LEGACY_PRICE = 100000;    // what hosts paid before the Dec 2026 price change (records without a price)
const OWNER_WA = '6287858779713'; // MAIN HOST WhatsApp — new hosts send their transfer proof here
const HOST_BANK = { bank: 'BCA', number: '6710073706', name: 'Kurniawan Prayitno' };
const isMainHost = () => Boolean(NET.isAdmin);
// Free trial HOST (Dec 2026): signs up alone, gets TRIAL_CREDITS player credits once, max that many players.
// No AI story, no email report, no Workshop/astro modes, no referral code until they upgrade to a paid package.
const TRIAL_CREDITS = 5;
const isTrialRec = rec => Boolean(rec && rec.plan === 'trial');
const isTrialHost = () => !NET.isAdmin && isTrialRec(NET.hostRec);
const planLabel = rec => isTrialRec(rec) ? LX('Trial gratis', 'Free trial') : planName(planOf(rec));
const cleanTeam = c => String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
const normWa = w => { let d = String(w || '').replace(/\D/g, ''); if (d.startsWith('0')) d = '62' + d.slice(1); else if (d.startsWith('8')) d = '62' + d; return d; };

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
// Expected value per point staked. q = chance of a Safe Haven refund (stake comes back, no loss)
const evPerPoint = (p, lev, q = 0) => p * lev - (1 - p - q);

// ---------------- i18n ----------------
let LANG = (() => { try { return localStorage.getItem('dbooming_lang') || 'id'; } catch (e) { return 'id'; } })();
const T = {
  appSub: ['Financial, Decision & Risk Simulation', 'Financial, Decision & Risk Simulation'],
  scanToJoin: ['Scan untuk bergabung', 'Scan to join'],
  roomCode: ['Kode room', 'Room code'],
  tapToZoom: ['ketuk untuk perbesar', 'tap to enlarge'],
  copy: ['Salin', 'Copy'], copied: ['Tersalin!', 'Copied!'],
  newRoom: ['Room baru', 'New room'],
  participants: ['Peserta', 'Players'],
  waitingPlayers: ['Menunggu peserta… Minta mereka scan QR atau buka tautan.', 'Waiting for players… Ask them to scan the QR or open the link.'],
  settings: ['Pengaturan sesi', 'Session settings'],
  context: ['Konteks', 'Context'], school: ['Sekolah', 'School'], schoolAstro: ['Sekolah + BaZi/Astro', 'School + BaZi/Astro'], workshop: ['Workshop dewasa + BaZi/Astro', 'Adult workshop + BaZi/Astro'],
  dice: ['Dadu', 'Dice'], digital: ['Digital', 'Digital'], physical: ['Dadu fisik', 'Physical dice'],
  timer: ['Waktu memilih', 'Decision timer'], seconds: ['detik', 'sec'],
  showProb: ['Tampilkan peluang di HP', 'Show odds on phones'], yes: ['Ya', 'Yes'], no: ['Tidak', 'No'],
  table: ['Aturan meja', 'Table rules'], minBet: ['Min', 'Min'], maxBet: ['Maks', 'Max'], chipStep: ['Kelipatan chip', 'Chip step'],
  slots: ['Jumlah aset / ronde', 'Assets per round'],
  startGame: ['Mulai permainan', 'Start game'], needPlayers: ['Butuh minimal 1 peserta', 'Need at least 1 player'],
  round: ['Ronde', 'Round'],
  phBetting: ['Peserta memilih', 'Players choosing'], phClosed: ['Investasi ditutup', 'Investing closed'],
  phReveal: ['Dadu dilempar', 'Rolling dice'], phMoving: ['Pion bergerak', 'Pawn moving'], phResult: ['Hasil ronde', 'Round result'],
  lockedCount: ['{n}/{t} sudah mengunci', '{n}/{t} locked in'],
  closeAndRoll: ['🎲 Tutup investasi & lempar dadu', '🎲 Close investing & roll'],
  closeBets: ['🔒 Tutup investasi', '🔒 Close investing'],
  enterDie1: ['Masukkan angka dadu pertama', 'Enter the first die'],
  enterDie2: ['Masukkan angka dadu kedua', 'Enter the second die'],
  nextRound: ['Lanjut ke ronde {n} →', 'Next: round {n} →'], seeFinal: ['🏁 Lihat hasil akhir', '🏁 See final results'],
  reachTitle: ['Jangkauan ronde ini', 'Reachable this round'], steps: ['Langkah', 'Steps'],
  rulesNext: ['Berlaku mulai ronde berikutnya.', 'Applies from the next round.'], save: ['Simpan', 'Save'], cancel: ['Batal', 'Cancel'],
  endGame: ['Akhiri', 'End'], confirmEnd: ['Akhiri permainan sekarang dan tampilkan hasil?', 'End the game now and show results?'],
  locked: ['Terkunci', 'Locked'], choosing: ['Memilih…', 'Choosing…'], broke: ['Modal habis', 'Out of capital'],
  timeUp: ['Waktu habis — investasi ditutup.', "Time's up — investing closed."],
  landedOn: ['Pion mendarat di', 'Landed on'],
  eelHit: ['Krisis! Investasi hangus, modal semua pemain dipotong.', 'Crisis! Investments lost, everyone\'s capital cut.'],
  safeHit: ['Safe Haven! Semua investasi dikembalikan.', 'Safe Haven! All investments refunded.'],
  noteSafe: ['Safe Haven: investasi kembali', 'Safe Haven: investments refunded'],
  safeReach: ['🛡 Safe Haven di langkah {s}: jika pion berhenti di sana, semua investasi kembali utuh.', '🛡 Safe Haven at step {s}: if the pawn stops there, all investments are refunded.'],
  finalTitle: ['Hasil Akhir', 'Final Results'], playAgain: ['Main lagi', 'Play again'], csv: ['Unduh CSV', 'Download CSV'],
  thName: ['Nama', 'Name'], thCap: ['Modal akhir', 'Final capital'], thGrowth: ['Tumbuh', 'Growth'], thRisk: ['Rata² risiko', 'Avg risk'],
  thIns: ['Proteksi risiko', 'Risk protection'], thArch: ['Arketipe', 'Archetype'],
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
  pickAnimal: ['1. Pilih aset', '1. Pick an asset'], pickHint: ['Menang jika pion berhenti di petak aset itu', 'Win if the pawn stops on that asset'],
  slotInfo: ['{n}/{m} aset', '{n}/{m} assets'],
  betOn: ['Investasi untuk', 'Invest in'], ifWin: ['Jika menang', 'If it wins'], clear: ['Hapus', 'Clear'],
  insurance: ['2. Asuransi / hedging', '2. Insurance / hedging'], insHint: ['Ada petak krisis di jangkauan. Lindungi modalmu?', 'A crisis tile is in reach. Protect your capital?'],
  buyIns: ['Beli {c} pts', 'Buy {c} pts'], insured: ['✓ Terlindungi', '✓ Protected'],
  insInfo: ['Tanpa asuransi −{u}% • Dengan asuransi −{i}%', 'Uninsured −{u}% • Insured −{i}%'],
  total: ['Total dipasang', 'Total staked'], lockBtn: ['🔒 Kunci', '🔒 Lock in'], unlockBtn: ['✓ Terkunci · ubah', '✓ Locked · edit'],
  betsClosed: ['Investasi ditutup', 'Investing closed'], yourChoice: ['Pilihanmu', 'Your choice'], noBet: ['Tidak berinvestasi ronde ini', 'No investment this round'],
  die1Is: ['Dadu 1 = {d}', 'Die 1 = {d}'], stillPossible: ['masih mungkin', 'still possible'], impossible: ['sudah tidak mungkin', 'no longer possible'],
  waitingNext: ['Menunggu ronde berikutnya…', 'Waiting for the next round…'],
  standings: ['Klasemen', 'Standings'], history: ['Riwayat saya', 'My history'],
  gameOver: ['Permainan selesai', 'Game over'], finalRank: ['Peringkat akhir', 'Final rank'],
  notEnough: ['Modal tidak cukup', 'Not enough capital'], maxSlots: ['Maksimal {m} aset per ronde', 'Max {m} asset(s) per round'],
  pickFirst: ['Pilih kartu aset dulu', 'Pick an asset card first'],
  kicked: ['Kamu dikeluarkan dari room oleh guru.', 'You were removed from the room.'],
  brokeMsg: ['Modalmu tidak cukup untuk berinvestasi. Kamu tetap ikut menonton.', 'Not enough capital to invest. You can keep watching.'],
  noteWin: ['Menang {c} (+{a})', 'Won {c} (+{a})'], noteMiss: ['Meleset (−{a})', 'Missed (−{a})'], notePass: ['Tidak berinvestasi', 'No investment'],
  noteEel: ['{c}: −{p}% (−{a})', '{c}: −{p}% (−{a})'], noteIns: ['asuransi −{a}', 'insurance −{a}'], noteInsured: ['🛡', '🛡'],
  joinedToast: ['📱 {n} bergabung', '📱 {n} joined'],
  startCapital: ['Modal awal: {c} pts', 'Starting capital: {c} pts'],
  fullscreen: ['Layar penuh', 'Full screen'],
  roomFull: ['Room ini sudah penuh. Tanya HOST kapan sesi berikutnya.', 'This room is full. Ask the HOST about the next session.'],
  lateClosed: ['Permainan sudah dimulai. Room ini dikunci untuk peserta baru — tunggu sesi berikutnya.', 'The game has already started. This room is closed to new players — wait for the next session.'],
  lateRejected: ['{n} mencoba bergabung, tetapi room sudah dikunci', '{n} tried to join, but the room is locked'],
  iosTip: ['Tips iPhone: ketuk Bagikan → "Tambahkan ke Layar Utama" agar tampil layar penuh.', 'iPhone tip: tap Share → "Add to Home Screen" for full screen.'],
  roomLocked: ['🔒 Room dikunci selama permainan', '🔒 Room locked during the game'],
  phRolling: ['Dadu dilempar', 'Dice rolling'],
  rulesChanged: ['⚡ Aturan meja berubah!', '⚡ Table rules changed!'],
  rulesNow: ['Min {min} • Maks {max} • {s} aset/ronde', 'Min {min} • Max {max} • {s} asset(s)/round'],
  insMode: ['Biaya asuransi', 'Insurance price'], insPercent: ['% modal (3% / 5%)', '% of capital (3% / 5%)'], insFixed: ['Tetap 30 / 50 (aturan asli)', 'Fixed 30 / 50 (original)'],
  schedule: ['Jadwal aturan meja per ronde', 'Table-rule schedule by round'], fromRound: ['Mulai ronde', 'From round'],
  addStage: ['+ Tahap', '+ Stage'], preset3: ['Preset 3 babak', '3-stage preset'],
  scheduleHint: ['Aturan berganti otomatis di ronde yang ditentukan — proyektor & HP memberi pengumuman.', 'Rules switch automatically at the set rounds — projector & phones announce it.'],
  music: ['Musik', 'Music'],
  showProbFull: ['Tampilkan peluang & EV di HP', 'Show odds & EV on phones'],
  showProbHint: ['Peluang (%) dan nilai harapan (EV) per 100 poin di setiap kartu aset.', 'Probability (%) and expected value (EV) per 100 pts on each asset card.'],
  trendTitle: ['📊 Papan Tren', '📊 Trend Board'], rounds: ['ronde', 'rounds'],
  hits: ['Aset yang keluar', 'Assets landed'],
  revealSteps: ['Tampilkan langkah dadu', 'Show dice steps'],
  revealStepsHint: ['Angka langkah (2–12) di papan & kartu. Matikan agar siswa menghitung sendiri.', 'Step numbers (2–12) on the board & cards. Turn off so students count for themselves.'],
  events: ['Kartu berita pasar', 'Market news cards'], evOff: ['Mati', 'Off'], evSome: ['Kadang', 'Sometimes'], evOften: ['Sering', 'Often'],
  bankOpt: ['Tabungan & pinjaman', 'Savings & loans'],
  bankHint: ['Tabungan +{s}%/ronde (aman dari krisis). Pinjaman +{l}%/ronde, maks {m}.', 'Savings +{s}%/round (safe from crises). Loans +{l}%/round, max {m}.'],
  confOpt: ['Slider keyakinan', 'Confidence slider'],
  quotesOpt: ['Kartu bijak tiap 3 ronde', 'Wisdom card every 3 rounds'],
  on: ['Aktif', 'On'], off: ['Mati', 'Off'],
  teamPlay: ['Main sebagai tim (2–4 orang, 1 HP)', 'Play as a team (2–4 people, 1 phone)'],
  teamName: ['Nama tim', 'Team name'], members: ['Anggota (pisahkan dengan koma)', 'Members (comma separated)'],
  nextStrip: ['Ronde berikutnya', 'Next round'], fromTile: ['langkah dari petak #{n}', 'steps from tile #{n}'],
  dqShort: ['Kualitas', 'Quality'],
  howSure: ['Seberapa yakin investasimu menang?', 'How sure are you that your investment wins?'],
  bankTitle: ['🏦 Bank', '🏦 Bank'], savings: ['Tabungan', 'Savings'], loan: ['Utang', 'Loan'],
  deposit: ['Tabung', 'Save'], withdraw: ['Ambil', 'Withdraw'], borrow: ['Pinjam', 'Borrow'], repay: ['Bayar', 'Repay'],
  cash: ['Kas', 'Cash'], netWorth: ['Kekayaan bersih', 'Net worth'], thisRound: ['ronde ini', 'this round'],
  wisdom: ['Kartu Bijak', 'Wisdom Card'], tapClose: ['Ketuk untuk menutup', 'Tap to close'], breaking: ['BERITA PASAR', 'MARKET NEWS'],
  reportEmail: ['Laporan otomatis ke email HOST', 'Auto email report to the HOST'], reportUrl: ['URL Web App (Apps Script)', 'Web App URL (Apps Script)'],
  teacherEmail: ['Email guru', 'Teacher email'], sendReport: ['Kirim ke email', 'Email report'],
  reportSent: ['Laporan dikirim ke {e}', 'Report sent to {e}'], reportNeedUrl: ['Laporan email butuh HOST yang login Google (mode online)', 'Email reports need a Google-signed-in HOST (online mode)'],
  reportHint: ['Otomatis terkirim saat permainan selesai. Cara membuat URL: lihat apps-script/README.', 'Sent automatically when the game ends. How to get the URL: see apps-script/README.'], totals: ['Total dadu', 'Dice totals'], expected: ['harapan', 'expected'],
  small: ['Kecil 2–6', 'Low 2–6'], seven: ['Tujuh', 'Seven'], bigT: ['Besar 8–12', 'High 8–12'],
  fallacy: ['Setiap lemparan dadu independen — tren masa lalu tidak mengubah peluang ronde berikutnya.', 'Every roll is independent — past trends do not change the next round\'s odds.'],
  detail: ['Analisis', 'Analysis'], printAll: ['Cetak laporan', 'Print report'], analysisTitle: ['🧠 Analisis keputusan', '🧠 Decision analysis'],
  birthTime: ['Jam lahir (opsional)', 'Birth time (optional)'], gender: ['Jenis kelamin (opsional)', 'Gender (optional)'], close: ['Tutup', 'Close'],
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

function toast(msg, kind = '', ms = 3000) {
  const box = document.getElementById('toasts');
  if (!box) return;
  const el = document.createElement('div');
  el.className = 'toast ' + kind;
  el.textContent = msg;
  box.appendChild(el);
  setTimeout(() => { el.style.opacity = '0'; el.style.transform = 'translateY(8px)'; setTimeout(() => el.remove(), 300); }, ms);
}

// Catatan hasil ronde disimpan terstruktur lalu ditulis dalam bahasa yang aktif
function noteText(n) {
  if (!n) return '';
  const parts = [];
  if (n.kind === 'win') parts.push(t('noteWin', { c: charName(n.c), a: fmt(n.gain) }));
  else if (n.kind === 'miss') parts.push(t('noteMiss', { a: fmt(n.lost) }));
  else if (n.kind === 'pass') parts.push(t('notePass'));
  else if (n.kind === 'safe') parts.push('🛡 ' + t('noteSafe'));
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
  safe: () => { tone(523, 'sine', 0.18, 0.09); tone(659, 'sine', 0.18, 0.09, 0.12); tone(784, 'triangle', 0.35, 0.09, 0.24); },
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

// Context modes: school (students, no birth data) • schoolAstro (students + birth chart) • workshop (adults + birth chart)
const astroMode = m => m === 'workshop' || m === 'schoolAstro';
const audOf = m => (m === 'workshop' ? 'adult' : 'student');

// What changed in the table rules, in plain words (shown on the big screen and on phones)
function rulesDiffText(prev, now) {
  if (!now) return '';
  const en = LANG === 'en', nowMax = now.baseMax || now.maxBet, parts = [];
  if (!prev) return en ? `Min ${now.minBet} • Max ${nowMax} • ${now.maxBetsPerRound} asset(s)/round` : `Min ${now.minBet} • Maks ${nowMax} • ${now.maxBetsPerRound} aset/ronde`;
  if (prev.maxBet !== nowMax) parts.push(en ? `Max investment ${prev.maxBet} → ${nowMax}` : `Maks investasi ${prev.maxBet} → ${nowMax}`);
  if (prev.minBet !== now.minBet) parts.push(en ? `Min investment ${prev.minBet} → ${now.minBet}` : `Min investasi ${prev.minBet} → ${now.minBet}`);
  if (prev.maxBetsPerRound !== now.maxBetsPerRound) parts.push(en ? `You may pick ${now.maxBetsPerRound} asset${now.maxBetsPerRound > 1 ? 's' : ''} (was ${prev.maxBetsPerRound})` : `Boleh pilih ${now.maxBetsPerRound} aset (sebelumnya ${prev.maxBetsPerRound})`);
  if (prev.chipStep !== now.chipStep) parts.push(en ? `Chip step ${prev.chipStep} → ${now.chipStep}` : `Kelipatan chip ${prev.chipStep} → ${now.chipStep}`);
  return parts.join(' • ');
}
