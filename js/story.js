/* CASHINO ROYALE — personal review.
   Turns one player's 15 rounds into short, personal paragraphs on Decision making, Financial and Risk management,
   each tied to a real round of theirs and bridged to everyday life (the topic the player picked on the phone).
   Language rules: neutral, hedged ("perhaps"), never labels a person, never assumes gender, religion, family form or money. */
'use strict';

const TOPICS = ['friends', 'family', 'work', 'money', 'free'];
const topicLabel = (k, aud) => ({
  friends: LX('Pertemanan', 'Friendship'),
  family: aud === 'adult' ? LX('Pasangan & keluarga', 'Partner & family') : LX('Keluarga', 'Family'),
  work: aud === 'adult' ? LX('Pekerjaan', 'Work') : LX('Sekolah', 'School'),
  money: LX('Uang pribadi', 'Personal money'),
  free: LX('Hidup sehari-hari', 'Everyday life')
}[k] || k);
const topicIcon = k => ({ friends: '🤝', family: '🏠', work: '🎒', money: '👛', free: '🌱' }[k] || '🌱');

// Placeholders: {k} kamu/Anda • {mu} possessive • {K} capitalised • {fam} family words • {cash} money words • {work} school/work
function voice(s, aud) {
  const adult = aud === 'adult', en = LANG === 'en';
  const map = en
    ? { k: 'you', K: 'You', mu: 'your', fam: adult ? 'your partner or family' : 'your parents or siblings', cash: adult ? 'your money' : 'your pocket money', work: adult ? 'work' : 'school' }
    : { k: adult ? 'Anda' : 'kamu', K: adult ? 'Anda' : 'Kamu', mu: adult ? ' Anda' : 'mu', fam: adult ? 'pasangan atau keluarga' : 'orang tua atau saudara', cash: adult ? 'uang' : 'uang jajan', work: adult ? 'pekerjaan' : 'sekolah' };
  return s.replace(/\{(k|K|mu|fam|cash|work)\}/g, (_, x) => map[x]);
}
// pick by topic, then by audience ('S' student / 'A' adult) when the entry has both
function pickT(entry, topic, aud) {
  let e = entry[topic] || entry.free;
  if (e && !Array.isArray(e)) e = e[aud === 'adult' ? 'A' : 'S'];
  return voice(e[LANG === 'en' ? 1 : 0], aud);
}

// ---------------------------------------------------------------------------------
// Concrete moments from the player's own rows
// ---------------------------------------------------------------------------------
function storyFacts(rows) {
  const f = {};
  const st = r => (r.capBefore > 0 ? r.invested / r.capBefore * 100 : 0);
  const worth = r => (r.netWorth != null ? r.netWorth : r.endCapital);
  for (let i = 1; i < rows.length && !f.chase; i++) {
    const p = rows[i - 1], r = rows[i];
    if (p.net < 0 && p.invested > 0 && st(r) > st(p) * 1.25 && st(r) > 8) f.chase = { pr: p.round, r: r.round, loss: -p.net, from: Math.round(st(p)), to: Math.round(st(r)) };
  }
  const herd = rows.filter(r => r.popular && r.bets && r.bets[r.popular]);
  if (herd.length) f.herd = { r: herd[0].round, c: herd[0].popular, n: herd.length };
  const timed = rows.filter(r => r.decideSec != null && betTotal(r.bets) > 0);
  if (timed.length) { const q = [...timed].sort((a, b) => a.decideSec - b.decideSec)[0]; f.fastest = { r: q.round, s: q.decideSec, net: q.net }; }
  const big = rows.filter(r => betTotal(r.bets) > 0 && Object.keys(r.bets).some(c => CHARACTERS[c].leverage >= 10));
  if (big.length) { const b = [...big].sort((a, x) => betTotal(x.bets) - betTotal(a.bets))[0]; f.longshot = { r: b.round, c: Object.keys(b.bets).find(c => CHARACTERS[c].leverage >= 10), amt: betTotal(b.bets), won: b.net > 0 }; }
  const maxS = [...rows].sort((a, b) => st(b) - st(a))[0];
  if (maxS && st(maxS) > 0) f.maxStake = { r: maxS.round, pct: Math.round(st(maxS)), net: maxS.net };
  const ws = rows.map(worth);
  const peakI = ws.indexOf(Math.max(...ws)), lowI = ws.indexOf(Math.min(...ws));
  f.peak = { r: rows[peakI].round, v: ws[peakI] }; f.low = { r: rows[lowI].round, v: ws[lowI] };
  f.end = ws[ws.length - 1];
  const crises = rows.filter(r => r.note && r.note.kind === 'eel');
  if (crises.length) { const c = crises[0]; f.crisis = { r: c.round, c: c.c, insured: c.note.insured, loss: -c.net, pct: Math.round(c.capBefore ? -c.net / c.capBefore * 100 : 0) }; }
  // skipped insurance when the crisis chance was meaningful
  for (const r of rows) {
    const { byChar } = reachable(r.startPos ?? 0);
    const e = ['BELUT_BESAR', 'BELUT_KECIL'].map(id => byChar[id]).filter(Boolean).sort((a, b) => b.prob - a.prob)[0];
    if (e && e.prob >= 0.11 && !(r.insurance && r.insurance[e.c])) { f.skipIns = { r: r.round, c: e.c, p: Math.round(e.prob * 100), hit: r.c === e.c }; break; }
  }
  const saveR = rows.find(r => r.save > 0), loanR = rows.find(r => r.borrow > 0);
  if (saveR) f.save = { r: saveR.round, amt: saveR.save, total: rows.reduce((x, r) => x + (r.intS || 0), 0) };
  if (loanR) f.loan = { r: loanR.round, amt: loanR.borrow, interest: rows.reduce((x, r) => x + (r.intL || 0), 0), end: rows[rows.length - 1].loanBal || 0 };
  let run = 0, best = 0, bestEnd = 0;
  rows.forEach(r => { if (!(r.invested > 0)) { run++; if (run > best) { best = run; bestEnd = r.round; } } else run = 0; });
  if (best >= 3) f.passRun = { n: best, to: bestEnd };
  return f;
}

// ---------------------------------------------------------------------------------
// Life bridges — one sentence per pattern × topic (S = student, A = adult)
// ---------------------------------------------------------------------------------
const BR = {
  chase: {
    friends: ['Mungkin ini mirip saat berselisih dengan sahabat: makin merasa kalah, makin ingin "menang balik" — padahal jeda sebentar sering justru menyelamatkan pertemanan.', 'Perhaps it is like a disagreement with a close friend: the more we feel we are losing, the more we want to "win it back" — and a short pause often saves the friendship.'],
    family: ['Mungkin mirip saat ada ketegangan dengan {fam}: setelah satu hal tidak berjalan baik, reaksi berikutnya cenderung lebih keras. Memberi jeda sebelum menjawab sering membuat percakapan lebih hangat.', 'Perhaps it is like tension with {fam}: after one thing goes wrong, the next reaction tends to be stronger. A pause before answering often keeps the conversation warm.'],
    work: { S: ['Mungkin mirip setelah nilai ulangan kurang baik: muncul dorongan untuk "membalas" dengan belajar semalaman sekaligus, padahal sedikit tapi rutin biasanya lebih berhasil.', 'Perhaps it is like after a disappointing test score: the urge to "make up for it" with one all-nighter, while a little every day usually works better.'],
            A: ['Mungkin mirip di pekerjaan: setelah satu target meleset, ada dorongan mengambil langkah yang lebih besar untuk membuktikan diri.', 'Perhaps it is like work: after one missed target there is an urge to take a bigger step to prove ourselves.'] },
    money: ['Dalam keseharian, pola ini bisa muncul saat membeli sesuatu setelah kecewa, atau menambah "investasi" untuk menutup kerugian — dorongannya datang dari perasaan, bukan dari rencana.', 'In daily life this can show up as buying something after a disappointment, or adding to an "investment" to cover a loss — the push comes from feelings, not from a plan.'],
    free: ['Pola ini sangat manusiawi: setelah kecewa, kita ingin cepat-cepat memperbaikinya. Menyadarinya saja sudah langkah besar.', 'This is very human: after a disappointment we want to fix it fast. Simply noticing it is already a big step.']
  },
  herd: {
    friends: ['Memilih hal yang sama dengan teman memang terasa nyaman. Pertanyaannya mungkin: kapan {k} ikut karena yakin, dan kapan karena tidak ingin berbeda?', 'Choosing what friends choose feels comfortable. Perhaps the question is: when do you follow because you agree, and when because you do not want to stand out?'],
    family: ['Di rumah pun kita sering mengikuti kebiasaan bersama {fam}. Kadang itu bijak; kadang pendapat{mu} sendiri juga layak disampaikan.', 'At home we often follow shared habits with {fam}. Sometimes that is wise; sometimes your own view deserves to be heard too.'],
    work: { S: ['Di sekolah, ini mirip memilih ekskul atau jurusan karena teman dekat memilihnya — bisa menyenangkan, asal tetap sesuai minat{mu}.', 'At school it is like choosing a club or a subject because close friends did — fine, as long as it still fits your interests.'],
            A: ['Di pekerjaan, ini mirip mengikuti suara mayoritas di rapat walau sebenarnya punya pandangan lain.', 'At work it is like going with the majority in a meeting while holding a different view.'] },
    money: ['Dalam uang, ini mirip membeli barang atau ikut tren investasi karena sedang ramai dibicarakan.', 'With money it is like buying an item or joining an investment trend because everyone is talking about it.'],
    free: ['Mengikuti orang lain menghemat energi berpikir, tapi sesekali perlu dicek: apakah ini pilihanku sendiri?', 'Following others saves thinking energy, but now and then it is worth checking: is this my own choice?']
  },
  fast: {
    friends: ['Keputusan cepat bisa membuat {k} spontan dan menyenangkan sebagai teman — untuk janji atau pinjam-meminjam, berpikir beberapa detik lebih lama sering membantu.', 'Quick decisions can make you a spontaneous, fun friend — for promises or lending, a few more seconds of thought often helps.'],
    family: ['Untuk keputusan bersama {fam}, memberi waktu sejenak sebelum menjawab membuat semua orang merasa didengar.', 'For decisions shared with {fam}, taking a moment before answering helps everyone feel heard.'],
    work: { S: ['Saat ujian, menjawab cepat menghemat waktu, tapi membaca soal sekali lagi sering mencegah kesalahan kecil.', 'In exams, answering fast saves time, but reading the question once more often prevents small mistakes.'],
            A: ['Dalam pekerjaan, kecepatan adalah aset; keputusan besar tetap layak diberi jeda — misalnya "tidur semalam dulu".', 'At work speed is an asset; big decisions still deserve a pause — "sleep on it" first.'] },
    money: ['Belanja spontan dan checkout cepat terasa menyenangkan; aturan "tunggu 24 jam" untuk barang yang tidak direncanakan sering menyelamatkan {cash}.', 'Spontaneous shopping and quick checkouts feel good; a "wait 24 hours" rule for unplanned items often protects {cash}.'],
    free: ['Intuisi itu berguna, apalagi bila terlatih. Untuk keputusan besar, beri ruang sejenak untuk berhitung.', 'Intuition is useful, especially when trained. For big decisions, leave a moment to do the maths.']
  },
  deliberate: {
    friends: ['Kebiasaan menimbang ini membuat teman bisa memercayai kata-kata{mu}.', 'This habit of weighing things helps friends trust your word.'],
    family: ['Menimbang dengan tenang adalah bekal baik untuk keputusan bersama {fam}.', 'Calm weighing is a good foundation for decisions with {fam}.'],
    work: { S: ['Kebiasaan menimbang ini berguna saat mengerjakan proyek atau memilih jurusan nanti.', 'This weighing habit will help with projects and future subject choices.'],
            A: ['Kebiasaan menimbang ini berguna untuk keputusan kerja yang berdampak panjang.', 'This weighing habit serves long-term work decisions well.'] },
    money: ['Dalam uang, berhenti sejenak sebelum membeli adalah kebiasaan yang sangat berharga.', 'With money, pausing before buying is a very valuable habit.'],
    free: ['Ini sebuah kekuatan — tinggal dijaga agar tidak berubah menjadi ragu berkepanjangan.', 'This is a strength — just keep it from turning into endless hesitation.']
  },
  hesitant: {
    friends: ['Kadang ragu terlalu lama membuat kesempatan lewat — misalnya ingin mengajak teman bicara tapi terus menunggu "waktu yang tepat".', 'Sometimes hesitating too long lets a chance pass — like wanting to talk to a friend but always waiting for "the right time".'],
    family: ['Hal yang ingin dibicarakan dengan {fam} kadang tertunda karena ragu; menunda juga sebuah keputusan.', 'Things we want to discuss with {fam} sometimes wait because of doubt; postponing is a decision too.'],
    work: { S: ['Di sekolah, ragu terlalu lama bisa membuat tugas menumpuk; memulai dengan langkah kecil sering membantu.', 'At school, too much hesitation lets tasks pile up; starting with a small step often helps.'],
            A: ['Di pekerjaan, menunda keputusan juga punya biaya — kadang lebih besar dari salah langkah kecil.', 'At work, postponing also has a cost — sometimes larger than a small misstep.'] },
    money: ['Dalam uang, menunda menabung atau terus membandingkan harga juga punya biaya tersembunyi.', 'With money, delaying saving or endlessly comparing prices has hidden costs too.'],
    free: ['Menunda juga sebuah keputusan — dan kadang biayanya lebih besar daripada salah pilih.', 'Not deciding is also a decision — and sometimes it costs more than a wrong pick.']
  },
  overconf: {
    friends: ['Rasa yakin membuat kita berani; menebak perasaan atau maksud teman tetap perlu dicek dengan bertanya.', 'Confidence makes us brave; guessing a friend\'s feelings or intentions still deserves a check — just ask.'],
    family: ['Kadang kita merasa "pasti tahu" maksud {fam}; bertanya sekali lagi sering mencegah salah paham.', 'Sometimes we feel we "just know" what {fam} mean; asking once more often prevents misunderstandings.'],
    work: { S: ['Merasa "sudah pasti bisa" sebelum ujian kadang membuat persiapan kurang; soal latihan membantu mengecek.', 'Feeling "surely ready" before a test can cut preparation short; practice questions help check.'],
            A: ['Di pekerjaan, keyakinan perlu diimbangi data — pendapat kedua sebelum keputusan besar sering membantu.', 'At work confidence needs data — a second opinion before big decisions often helps.'] },
    money: ['Dalam uang, terlalu yakin pada satu pilihan ("pasti naik", "pasti untung") adalah awal banyak kerugian.', 'With money, being too sure of one option ("it will surely rise") is where many losses begin.'],
    free: ['Rasa yakin itu baik; mengeceknya dengan fakta membuatnya lebih kuat.', 'Confidence is good; checking it against facts makes it stronger.']
  },
  underconf: {
    friends: ['{K} ternyata lebih tepat dari yang {k} kira — mungkin di pertemanan pun pendapat{mu} layak disampaikan.', 'You were more right than you thought — perhaps among friends, too, your view deserves to be voiced.'],
    family: ['{K} ternyata lebih tepat dari yang {k} kira — pendapat{mu} layak didengar {fam}.', 'You were more right than you thought — your view deserves to be heard by {fam}.'],
    work: ['{K} ternyata lebih tepat dari yang {k} kira — di {work} pun pendapat{mu} layak disampaikan.', 'You were more right than you thought — at {work}, too, your view is worth sharing.'],
    money: ['{K} ternyata lebih tepat dari yang {k} kira — dalam mengatur {cash}, {k} bisa lebih percaya pada perhitungan sendiri.', 'You were more right than you thought — when managing {cash} you can trust your own maths more.'],
    free: ['{K} ternyata lebih tepat dari yang {k} kira. Itu kabar baik.', 'You were more right than you thought. That is good news.']
  },
  longshot: {
    friends: ['Tertarik hadiah besar itu wajar — mirip ajakan yang menjanjikan "pasti seru banget" tanpa memikirkan risikonya bersama teman.', 'Being drawn to big prizes is natural — like a plan with friends that promises "so much fun" without thinking about the risks.'],
    family: ['Di rumah, ini mirip rencana besar yang menggoda; membicarakan peluang dan risikonya bersama {fam} membuat keputusan lebih matang.', 'At home it is like a tempting big plan; talking through the chances and risks with {fam} makes the decision sounder.'],
    work: { S: ['Di sekolah, ini mirip berharap nilai bagus dari belajar semalam sebelum ujian: bisa berhasil, tapi peluangnya kecil.', 'At school it is like hoping for a top grade from one night of study: it can work, but the odds are low.'],
            A: ['Di pekerjaan, ini mirip mengejar satu proyek besar yang jarang berhasil sambil mengabaikan yang kecil tapi pasti.', 'At work it is like chasing one big project that rarely succeeds while ignoring small, steady ones.'] },
    money: ['Dalam uang, ini mirip tertarik undian, tawaran "cepat kaya", atau item langka di game: hadiahnya menggoda, peluangnya kecil.', 'With money it is like raffles, "get rich quick" offers or rare in-game items: tempting prizes, small chances.'],
    free: ['Mimpi besar itu penting — asal kita tahu peluangnya dan berapa yang siap kita tanggung.', 'Big dreams matter — as long as we know the odds and how much we are ready to carry.']
  },
  favourite: {
    friends: ['Memilih yang "aman dan sering" mirip selalu ikut kegiatan yang sudah biasa — nyaman, tapi kadang pengalaman baru yang bernilai terlewat.', 'Choosing what is "safe and frequent" is like always doing the usual activities — comfortable, but valuable new experiences can slip by.'],
    family: ['Kebiasaan yang terasa aman di rumah tidak selalu yang paling baik untuk semua; sesekali, bicarakan alternatifnya bersama {fam}.', 'Habits that feel safe at home are not always best for everyone; now and then, talk through alternatives with {fam}.'],
    work: { S: ['Di sekolah, ini mirip hanya mengerjakan soal yang mudah: sering benar, tapi nilainya kecil.', 'At school it is like only doing the easy questions: often right, but worth few marks.'],
            A: ['Di pekerjaan, ini mirip hanya mengambil tugas yang pasti berhasil — aman, tapi pertumbuhannya lambat.', 'At work it is like taking only tasks that surely succeed — safe, but growth is slow.'] },
    money: ['Dalam uang, ini mirip menyimpan semua di tempat yang terasa aman, padahal nilainya pelan-pelan tergerus waktu.', 'With money it is like keeping everything somewhere that feels safe while time slowly eats its value.'],
    free: ['Sering menang belum tentu untung — yang dihitung adalah hasil totalnya.', 'Winning often is not the same as gaining — what counts is the total.']
  },
  calibrated: {
    free: ['Kemampuan ini berguna di mana saja: tahu kapan boleh yakin dan kapan perlu ragu.', 'This skill helps everywhere: knowing when to be sure and when to doubt.']
  },
  balanced: {
    friends: ['Cara{mu} memutuskan cukup seimbang — kualitas yang biasanya membuat {k} jadi teman yang bisa diajak berdiskusi.', 'Your decision-making was fairly balanced — a quality that usually makes you a good friend to think things through with.'],
    family: ['Keseimbangan ini bekal yang baik untuk keputusan bersama {fam}.', 'That balance is a good base for decisions with {fam}.'],
    work: ['Keseimbangan ini akan berguna di {work}: tidak terburu-buru, tidak juga terlalu lama.', 'That balance will be useful at {work}: not rushed, not stalled.'],
    money: ['Dalam mengatur {cash}, keseimbangan seperti ini adalah dasar yang baik.', 'When managing {cash}, this kind of balance is a good foundation.'],
    free: ['Keseimbangan seperti ini adalah dasar yang baik untuk banyak keputusan hidup.', 'This kind of balance is a good foundation for many life decisions.']
  },
  heavy: {
    friends: ['Memakai porsi besar sekaligus mirip meminjamkan sebagian besar {cash} kepada satu orang — kalau tidak kembali, terasa berat bagi kedua pihak.', 'Using a big share at once is like lending most of {cash} to one person — if it does not come back, it weighs on both of you.'],
    family: ['Dalam keluarga, keputusan yang memakai porsi besar dari simpanan bersama sebaiknya dibicarakan dulu dengan {fam}.', 'In a family, decisions that use a big share of shared savings are best discussed with {fam} first.'],
    work: { S: ['Mirip mencurahkan seluruh waktu belajar untuk satu pelajaran dan melupakan yang lain.', 'It is like spending all study time on one subject and forgetting the rest.'],
            A: ['Mirip menaruh seluruh waktu dan energi pada satu klien atau satu proyek.', 'It is like putting all your time and energy into one client or project.'] },
    money: ['Banyak perencana keuangan menyarankan satu keputusan berisiko hanya memakai sebagian kecil dari {cash}.', 'Many financial planners suggest one risky decision should use only a small part of {cash}.'],
    free: ['Satu keputusan sebaiknya tidak menentukan segalanya — sisakan ruang untuk bangkit.', 'One decision should not decide everything — leave room to recover.']
  },
  cautious: {
    friends: ['Kehati-hatian ini membuat {k} mudah dipercaya, asal tidak membuat {k} menutup diri dari kesempatan baru.', 'This caution makes you trustworthy, as long as it does not close you off from new chances.'],
    family: ['Kehati-hatian ini berharga bagi keluarga; sesekali, diskusikan bersama {fam} peluang kecil yang layak dicoba.', 'This caution is valuable for a family; now and then, discuss small chances worth trying with {fam}.'],
    work: { S: ['Berhati-hati itu baik; mencoba hal baru dengan risiko kecil (lomba, klub, tugas pilihan) juga bagian dari belajar.', 'Being careful is good; trying new things with small risks (contests, clubs, optional tasks) is part of learning too.'],
            A: ['Di pekerjaan, kehati-hatian menjaga stabilitas; peluang dengan risiko terukur tetap layak dipertimbangkan.', 'At work, caution keeps things stable; opportunities with measured risk still deserve a look.'] },
    money: ['Hati-hati melindungi dari kerugian besar — tapi uang yang terlalu diam juga tidak bertumbuh.', 'Caution protects from big losses — but money that never moves does not grow either.'],
    free: ['Menjaga modal itu bijak; tantangannya adalah mengenali peluang yang memang layak.', 'Protecting capital is wise; the challenge is spotting the chances that are truly worth it.']
  },
  saver: {
    friends: ['Menyisihkan sebagian untuk nanti menunjukkan {k} memikirkan hari esok — sikap yang juga terlihat saat menepati janji pada teman.', 'Setting some aside shows you think about tomorrow — the same attitude that shows when keeping promises to friends.'],
    family: ['Simpanan bersama memberi rasa aman bagi {fam} saat ada kejadian tak terduga.', 'Shared savings give {fam} a sense of safety when the unexpected happens.'],
    work: { S: ['Seperti mencicil tugas sejak awal: hasilnya pelan, tapi membuat tenang menjelang tenggat.', 'Like working on assignments early: slow results, but calm before deadlines.'],
            A: ['Seperti dana darurat: hasilnya tidak terlihat hari ini, tapi menyelamatkan saat krisis.', 'Like an emergency fund: invisible today, life-saving in a crisis.'] },
    money: ['Menabung sedikit tapi rutin — bahkan dari {cash} — adalah dasar dari hampir semua rencana keuangan.', 'Saving a little but regularly — even from {cash} — is the base of almost every financial plan.'],
    free: ['Menyisihkan sebagian untuk nanti adalah bentuk menjaga diri sendiri.', 'Putting some aside for later is a way of looking after yourself.']
  },
  debt: {
    friends: ['Meminjam memperbesar kesempatan sekarang; seperti meminjam dari teman, ada "bunga" berupa rasa tidak enak bila tidak kembali tepat waktu.', 'Borrowing enlarges today\'s chances; like borrowing from a friend, there is an "interest" of awkwardness if it is not returned on time.'],
    family: ['Utang dalam keluarga paling ringan bila dibicarakan terbuka dengan {fam} — keterbukaan membuat semua bisa ikut merencanakan.', 'Debt in a family is lightest when talked about openly with {fam} — openness lets everyone help plan.'],
    work: { S: ['Mirip menunda tugas lalu "meminjam" jam tidur untuk mengejarnya — terasa membantu, tapi ada harganya esok hari.', 'Like postponing homework and "borrowing" sleep to catch up — it helps now, but costs you the next day.'],
            A: ['Mirip mengambil komitmen di luar kapasitas — membantu sekarang, berat kemudian.', 'Like taking on commitments beyond capacity — helpful now, heavy later.'] },
    money: ['Pinjaman, paylater, atau cicilan terasa ringan di awal; bunganya berjalan diam-diam setiap bulan.', 'Loans, pay-later or instalments feel light at first; the interest runs quietly every month.'],
    free: ['Utang bukan hal buruk bila terencana — yang penting tahu berapa biayanya dan kapan melunasinya.', 'Debt is not bad when planned — what matters is knowing its cost and when it will be repaid.']
  },
  steady: {
    free: ['Pergerakan yang terkendali seperti ini memberi ruang untuk berpikir jernih di setiap keputusan berikutnya.', 'Controlled movement like this leaves room to think clearly at every next decision.']
  },
  underIns: {
    friends: ['Dalam pertemanan, "proteksi" bisa berupa kesepakatan yang jelas sebelum patungan atau meminjamkan barang — terasa kaku, tapi menjaga hubungan saat ada masalah.', 'Among friends, "protection" can be a clear agreement before sharing costs or lending things — it feels stiff but protects the friendship when trouble comes.'],
    family: ['Dalam keluarga, proteksi seperti asuransi kesehatan atau dana darurat terasa mahal saat semua baik-baik saja; nilainya terasa saat krisis datang. Ini layak dibicarakan bersama {fam}.', 'In a family, protection like health cover or an emergency fund feels expensive while all is well; its value shows when a crisis comes. Worth discussing with {fam}.'],
    work: { S: ['Di sekolah, proteksi bisa sesederhana menyimpan cadangan file tugas — tidak terasa perlu sampai laptop bermasalah.', 'At school, protection can be as simple as backing up assignment files — never needed until the laptop fails.'],
            A: ['Di pekerjaan, proteksi bisa berupa rencana cadangan, kesepakatan tertulis, atau keterampilan kedua.', 'At work, protection can be a backup plan, a written agreement or a second skill.'] },
    money: ['Dalam uang, asuransi dan dana darurat terasa "rugi" saat tidak terpakai — persis seperti di permainan ini.', 'With money, insurance and emergency funds feel "wasted" when unused — just like in this game.'],
    free: ['Optimisme itu baik; proteksi membuat optimisme tetap aman.', 'Optimism is good; protection keeps optimism safe.']
  },
  overIns: {
    friends: ['Kehati-hatian berlebih kadang membuat kita sulit memercayai orang lain; keseimbangan itu penting.', 'Too much caution can make it hard to trust others; balance matters.'],
    family: ['Keinginan melindungi {fam} itu tulus; menimbang risiko mana yang paling mungkin membuat perlindungannya lebih tepat.', 'Wanting to protect {fam} is sincere; weighing which risks are most likely makes that protection more precise.'],
    work: { S: ['Persiapan berlebihan untuk hal kecil kadang menyita waktu dari hal yang lebih penting.', 'Over-preparing for small things can take time from what matters more.'],
            A: ['Mengamankan semua kemungkinan bisa memakan biaya dan energi lebih besar dari risikonya.', 'Guarding against every possibility can cost more money and energy than the risk itself.'] },
    money: ['Dalam uang, proteksi yang tumpang tindih bisa lebih mahal daripada manfaatnya.', 'With money, overlapping protection can cost more than it gives back.'],
    free: ['Proteksi paling berguna saat diarahkan ke risiko yang paling mungkin terjadi.', 'Protection works best when aimed at the most likely risks.']
  },
  insSmart: {
    free: ['Membaca kapan proteksi benar-benar perlu adalah keterampilan yang berguna seumur hidup — di uang, kesehatan, maupun hubungan.', 'Knowing when protection is really needed is a lifelong skill — for money, health and relationships alike.']
  },
  calmRisk: {
    free: ['Risiko besar jarang berada di jalur{mu} kali ini — di kehidupan nyata pun, mengenali kapan risiko sedang rendah sama pentingnya dengan bersiap saat tinggi.', 'Big risks were rarely on your path this time — in real life, too, noticing when risk is low matters as much as preparing when it is high.']
  }
};
const bridge = (k, topic, aud) => (BR[k] ? pickT(BR[k], topic, aud) : '');

// ---------------------------------------------------------------------------------
// The three personal paragraphs
// ---------------------------------------------------------------------------------
function decisionStory(a, f, topic, aud) {
  const S = [];
  const V = s => voice(s, aud);
  if (a.dq != null) S.push(fill(V(LX('Dari keputusan yang {k} ambil, sekitar {d}% secara hitungan lebih baik daripada tidak berinvestasi{t}.', 'Of the decisions you made, about {d}% were mathematically better than passing{t}.')),
    { d: Math.round(a.dq), t: a.speed != null ? fill(V(LX(', dan biasanya {k} mengunci dalam ±{s} detik', ', and you usually locked in within ±{s} seconds')), { s: Math.round(a.speed) }) : '' }));
  let key = 'balanced';
  if (a.chase >= 1 && f.chase) {
    key = 'chase';
    S.push(fill(V(LX('Di ronde {r}, setelah turun {l} poin di ronde {pr}, investasi{mu} naik dari {a}% ke {b}% modal. Mungkin ada dorongan untuk segera menebusnya.', 'In round {r}, after dropping {l} points in round {pr}, your stake rose from {a}% to {b}% of capital. Perhaps there was an urge to win it back quickly.')),
      { r: f.chase.r, l: fmt(f.chase.loss), pr: f.chase.pr, a: f.chase.from, b: f.chase.to }));
  } else if (a.conformity != null && a.conformity >= 55 && f.herd) {
    key = 'herd';
    S.push(fill(V(LX('Sekitar {c}% pilihan{mu} sama dengan pilihan terbanyak di kelas — misalnya {a} di ronde {r}. Mungkin terasa lebih tenang memilih bersama-sama.', 'About {c}% of your picks matched the room\'s favourite — for example {a} in round {r}. Perhaps choosing together felt calmer.')),
      { c: Math.round(a.conformity), a: charName(f.herd.c), r: f.herd.r }));
  } else if (a.speed != null && a.speed < 6 && f.fastest) {
    key = 'fast';
    S.push(fill(V(LX('Keputusan tercepat{mu} ada di ronde {r} ({s} detik), hasilnya {n}. Mungkin {k} lebih mengandalkan rasa daripada hitungan saat itu.', 'Your fastest decision was in round {r} ({s} s), with a result of {n}. Perhaps you relied on feel more than on maths there.')),
      { r: f.fastest.r, s: Math.round(f.fastest.s), n: signed(f.fastest.net) }));
  } else if (a.timeouts >= 3) {
    key = 'hesitant';
    S.push(fill(V(LX('Ada {n} ronde ketika waktu habis sebelum {k} memutuskan. Mungkin pilihannya terasa sama-sama sulit.', 'Time ran out {n} times before you decided. Perhaps the options felt equally hard.')), { n: a.timeouts }));
  } else if (a.speed != null && a.speed >= 12) {
    key = 'deliberate';
    S.push(V(LX('{K} memberi waktu untuk menimbang sebelum mengunci — jarang terburu-buru.', 'You took time to weigh things before locking in — rarely rushed.')));
  }
  if (a.overconf != null) {
    if (a.overconf > 15) { S.push(fill(V(LX('Rata-rata {k} merasa {c}% yakin, sedangkan peluang nyata investasi{mu} {p}%. Mungkin harapan ikut mewarnai perkiraan.', 'On average you felt {c}% sure while the real chance of your investments was {p}%. Perhaps hope coloured the estimate.')), { c: Math.round(a.confAvg), p: Math.round(a.expHit) })); if (key === 'balanced') key = 'overconf'; }
    else if (a.overconf < -15) { S.push(fill(V(LX('Rata-rata {k} merasa {c}% yakin, padahal peluang nyatanya {p}%.', 'On average you felt {c}% sure, while the real chance was {p}%.')), { c: Math.round(a.confAvg), p: Math.round(a.expHit) })); if (key === 'balanced') key = 'underconf'; }
    else if (key === 'balanced') { S.push(fill(V(LX('Rasa yakin{mu} ({c}%) dekat sekali dengan peluang nyata ({p}%).', 'Your confidence ({c}%) was very close to the real chance ({p}%).')), { c: Math.round(a.confAvg), p: Math.round(a.expHit) })); key = 'calibrated'; }
  }
  S.push(bridge(key, topic, aud));
  return { text: S.filter(Boolean).join(' '), key };
}

function financeStory(a, f, rows, topic, aud) {
  const S = [];
  const V = s => voice(s, aud);
  S.push(fill(V(LX('Kekayaan{mu} dimulai dari 1.000, mencapai titik tertinggi {p} di ronde {pr}, terendah {l} di ronde {lr}, dan berakhir di {e}.', 'Your wealth started at 1,000, peaked at {p} in round {pr}, bottomed at {l} in round {lr}, and ended at {e}.')),
    { p: fmt(f.peak.v), pr: f.peak.r, l: fmt(f.low.v), lr: f.low.r, e: fmt(f.end) }));
  let key = 'steady';
  if ((a.avgStake || 0) > 20 || (f.maxStake && f.maxStake.pct >= 40)) {
    key = 'heavy';
    if (f.maxStake) S.push(fill(V(LX('Porsi terbesar ada di ronde {r}: {p}% modal dalam satu keputusan (hasil {n}). Mungkin saat itu peluangnya terasa sangat menjanjikan.', 'The biggest share was in round {r}: {p}% of capital in one decision (result {n}). Perhaps the chance felt very promising then.')), { r: f.maxStake.r, p: f.maxStake.pct, n: signed(f.maxStake.net) }));
  } else if ((a.avgStake || 0) < 6 || a.passRate > 50) {
    key = 'cautious';
    S.push(fill(V(LX('Rata-rata {k} hanya memasang {s}% modal per ronde{x}.', 'On average you staked only {s}% of capital per round{x}.')), { s: (a.avgStake || 0).toFixed(0), x: f.passRun ? fill(LX(', dan sempat {n} ronde berturut-turut tidak berinvestasi (sampai ronde {r})', ', including {n} rounds in a row without investing (to round {r})'), { n: f.passRun.n, r: f.passRun.to }) : '' }));
  } else {
    S.push(fill(V(LX('Rata-rata {k} memasang {s}% modal per ronde — cukup terukur.', 'On average you staked {s}% of capital per round — fairly measured.')), { s: (a.avgStake || 0).toFixed(0) }));
  }
  if (f.loan) {
    S.push(fill(V(LX('Di ronde {r} {k} mulai meminjam {a}; total bunga yang dibayar {i}{e}.', 'In round {r} you started borrowing {a}; total interest paid was {i}{e}.')),
      { r: f.loan.r, a: fmt(f.loan.amt), i: fmt(f.loan.interest), e: f.loan.end ? fill(LX(', dan masih ada utang {d} di akhir', ', with {d} still owed at the end'), { d: fmt(f.loan.end) }) : LX(', dan utangnya lunas', ', and the loan was repaid') }));
    key = 'debt';
  } else if (f.save) {
    S.push(fill(V(LX('Di ronde {r} {k} mulai menabung {a}; bunganya menambah {i} poin yang aman dari krisis.', 'In round {r} you started saving {a}; the interest added {i} points, safe from any crisis.')), { r: f.save.r, a: fmt(f.save.amt), i: fmt(f.save.total) }));
    key = 'saver';
  }
  S.push(bridge(key, topic, aud));
  return { text: S.filter(Boolean).join(' '), key };
}

function riskStory(a, f, topic, aud) {
  const S = [];
  const V = s => voice(s, aud);
  let key = 'calmRisk';
  if (f.crisis) {
    S.push(fill(V(LX('Krisis {c} terjadi di ronde {r}: {k} kehilangan {p}% modal {i}.', 'The {c} crisis hit in round {r}: you lost {p}% of capital {i}.')),
      { c: charName(f.crisis.c), r: f.crisis.r, p: f.crisis.pct, i: f.crisis.insured ? LX('— berkat asuransi, potongannya kecil', '— insurance kept the cut small') : LX('tanpa asuransi', 'without insurance') }));
  }
  if ((a.worthSkip || 0) >= 2 && f.skipIns) {
    key = 'underIns';
    S.push(fill(V(LX('Di ronde {r}, peluang {c} sekitar {p}% tapi asuransi tidak dibeli{h}. Mungkin terasa "tidak akan kena".', 'In round {r} the chance of {c} was about {p}% but no insurance was bought{h}. Perhaps it felt like "it won\'t happen to me".')),
      { r: f.skipIns.r, c: charName(f.skipIns.c), p: f.skipIns.p, h: f.skipIns.hit ? LX(' — dan krisisnya benar terjadi', ' — and it did happen') : '' }));
  } else if ((a.cheapIns || 0) >= 3) {
    key = 'overIns';
    S.push(fill(V(LX('{n} kali {k} membeli asuransi saat peluang krisisnya kecil. Mungkin rasa aman lebih penting daripada biayanya.', '{n} times you bought insurance when the crisis chance was small. Perhaps feeling safe mattered more than the cost.')), { n: a.cheapIns }));
  } else if ((a.worthIns || 0) >= 2) {
    key = 'insSmart';
    S.push(fill(V(LX('{n} kali {k} membeli asuransi tepat ketika krisis cukup mungkin terjadi.', '{n} times you insured exactly when a crisis was fairly likely.')), { n: a.worthIns }));
  }
  if ((a.longshot || 0) >= 45 && f.longshot) {
    if (key === 'calmRisk') key = 'longshot';
    S.push(fill(V(LX('{p}% poin{mu} ada di pengali besar; yang terbesar {a} poin di {c} pada ronde {r} ({w}).', '{p}% of your points went on big multipliers; the largest was {a} pts on {c} in round {r} ({w}).')),
      { p: Math.round(a.longshot), a: fmt(f.longshot.amt), c: charName(f.longshot.c), r: f.longshot.r, w: f.longshot.won ? LX('berhasil', 'it paid off') : LX('belum berhasil', 'it did not land') }));
  } else if ((a.favourite || 0) >= 55) {
    if (key === 'calmRisk') key = 'favourite';
    S.push(fill(V(LX('{p}% poin{mu} ada di Bronze Coin — sering muncul, tapi hadiah ×1 jarang menutup kekalahan di ronde lain.', '{p}% of your points were on Bronze Coin — it lands often, but ×1 rarely covers losses elsewhere.')), { p: Math.round(a.favourite) }));
  }
  if (!S.length) S.push(V(LX('Risiko besar jarang benar-benar mengancam{mu} di permainan ini.', 'Big risks rarely threatened you in this game.')));
  S.push(bridge(key, topic, aud));
  return { text: S.filter(Boolean).join(' '), key };
}

// ---------------------------------------------------------------------------------
// Reflection: a question about a real moment, then one about life (chosen topic)
// ---------------------------------------------------------------------------------
const QL = {
  chase: { friends: ['Pernahkah {k} makin ngotot dalam perdebatan dengan teman justru saat merasa kalah? Apa yang membantu {k} tenang?', 'Have you ever dug in harder in an argument with a friend exactly when you felt you were losing? What helps you calm down?'],
           family: ['Saat ada ketegangan dengan {fam}, apa tanda bahwa {k} perlu jeda sebelum menjawab?', 'When there is tension with {fam}, what tells you that you need a pause before answering?'],
           work: ['Setelah sesuatu di {work} tidak berjalan baik, apa yang biasanya {k} lakukan berikutnya — dan apakah itu membantu?', 'After something at {work} goes wrong, what do you usually do next — and does it help?'],
           money: ['Pernahkah {k} membeli sesuatu untuk memperbaiki suasana hati? Bagaimana rasanya sehari setelahnya?', 'Have you ever bought something to lift your mood? How did it feel a day later?'],
           free: ['Apa yang biasanya {k} rasakan setelah kecewa, dan bagaimana perasaan itu memengaruhi keputusan berikutnya?', 'What do you usually feel after a disappointment, and how does it shape your next decision?'] },
  herd: { friends: ['Kapan terakhir kali {k} memilih sesuatu berbeda dari teman-teman? Bagaimana rasanya?', 'When did you last choose something different from your friends? How did it feel?'],
          family: ['Kebiasaan apa di rumah yang {k} ikuti tanpa pernah bertanya "kenapa"? Apakah masih cocok untuk{mu}?', 'Which home habit do you follow without ever asking "why"? Does it still fit you?'],
          work: ['Di {work}, kapan mengikuti pendapat mayoritas itu bijak, dan kapan {k} perlu bersuara?', 'At {work}, when is following the majority wise, and when do you need to speak up?'],
          money: ['Barang atau tren apa yang pernah {k} beli karena "semua orang punya"? Apakah masih terpakai?', 'What item or trend did you buy because "everyone has it"? Do you still use it?'],
          free: ['Bagaimana {k} membedakan "aku setuju" dengan "aku tidak ingin berbeda"?', 'How do you tell "I agree" apart from "I don\'t want to stand out"?'] },
  fast: { friends: ['Janji atau keputusan apa dengan teman yang pernah {k} ambil terlalu cepat? Apa yang akan {k} lakukan berbeda?', 'Which promise or decision with a friend did you make too quickly? What would you do differently?'],
          family: ['Keputusan apa di rumah yang sebaiknya diambil pelan-pelan bersama {fam}?', 'Which decisions at home are best taken slowly together with {fam}?'],
          work: ['Di {work}, kapan kecepatan membantu{mu}, dan kapan justru membuat {k} salah langkah?', 'At {work}, when does speed help you, and when does it trip you up?'],
          money: ['Apa satu aturan sederhana yang bisa {k} pakai sebelum membeli sesuatu secara spontan?', 'What one simple rule could you use before an impulse purchase?'],
          free: ['Apa satu pertanyaan yang bisa {k} tanyakan pada diri sendiri dalam 5 detik sebelum memutuskan?', 'What one question could you ask yourself in the 5 seconds before deciding?'] },
  deliberate: { free: ['Kebiasaan menimbang{mu} kuat — di bagian hidup mana kebiasaan ini paling membantu, dan di mana kadang membuat {k} lambat?', 'Your weighing habit is strong — where in life does it help most, and where does it sometimes slow you down?'] },
  hesitant: { friends: ['Hal apa yang sebenarnya ingin {k} katakan atau lakukan untuk seorang teman, tapi terus tertunda?', 'What have you been meaning to say or do for a friend, but keep postponing?'],
              family: ['Percakapan apa dengan {fam} yang terus tertunda? Apa langkah kecil untuk memulainya?', 'Which conversation with {fam} keeps getting postponed? What small step could start it?'],
              work: ['Di {work}, tugas apa yang paling sering {k} tunda? Apa langkah terkecil untuk memulainya hari ini?', 'At {work}, which task do you postpone most? What is the smallest step to start it today?'],
              money: ['Keputusan uang apa yang terus {k} tunda (menabung, membandingkan, membayar)? Apa biayanya jika terus ditunda?', 'Which money decision do you keep postponing (saving, comparing, paying)? What does the delay cost?'],
              free: ['Keputusan apa yang sedang {k} tunda saat ini? Apa yang terjadi jika diputuskan minggu ini?', 'Which decision are you postponing right now? What would happen if you decided this week?'] },
  overconf: { free: ['Kapan terakhir kali {k} sangat yakin pada sesuatu lalu ternyata keliru? Apa yang membantu {k} mengecek lain kali?', 'When were you last very sure about something and turned out wrong? What would help you check next time?'] },
  underconf: { free: ['Di bagian hidup mana {k} sering meragukan diri padahal sebenarnya mampu?', 'Where in life do you often doubt yourself even though you are capable?'] },
  calibrated: { free: ['Bagaimana {k} tahu kapan boleh yakin dan kapan perlu bertanya dulu?', 'How do you know when to trust yourself and when to ask first?'] },
  balanced: { free: ['Keputusan mana hari ini yang paling {k} banggakan, terlepas dari hasilnya? Di mana lagi cara berpikir itu bisa {k} pakai?', 'Which decision today are you proudest of, regardless of the result? Where else could you use that thinking?'] },
  heavy: { friends: ['Pernahkah {k} memberikan terlalu banyak sekaligus (waktu, uang, tenaga) untuk satu hal atau satu orang? Bagaimana menjaga keseimbangannya?', 'Have you ever given too much at once (time, money, energy) to one thing or one person? How could you keep a balance?'],
           family: ['Keputusan besar apa di rumah yang sebaiknya dibagi menjadi langkah-langkah kecil bersama {fam}?', 'Which big decision at home could be split into smaller steps together with {fam}?'],
           work: ['Di {work}, apakah {k} cenderung "all-in" pada satu hal? Apa yang terjadi pada hal lainnya?', 'At {work}, do you tend to go "all in" on one thing? What happens to everything else?'],
           money: ['Berapa batas pribadi{mu} untuk satu keputusan berisiko — misalnya persen dari {cash}? Apakah hari ini batas itu terjaga?', 'What is your personal limit for one risky decision — say, a share of {cash}? Did you keep it today?'],
           free: ['Apa batas pribadi{mu} agar satu keputusan tidak menentukan segalanya?', 'What personal limit keeps one decision from deciding everything?'] },
  cautious: { free: ['Peluang kecil apa yang sebenarnya layak {k} coba dalam beberapa minggu ke depan?', 'Which small chance is actually worth trying in the next few weeks?'] },
  saver: { free: ['Apa yang membuat {k} menyisihkan sebagian untuk nanti? Bagaimana kebiasaan itu bisa {k} pakai di luar permainan?', 'What made you set something aside for later? How could you use that habit outside the game?'] },
  debt: { friends: ['Bagaimana {k} ingin pinjam-meminjam dengan teman diatur supaya tetap nyaman bagi kedua pihak?', 'How would you like lending between friends to work so it stays comfortable for both sides?'],
          family: ['Bagaimana {k} ingin keputusan tentang utang dibicarakan bersama {fam}?', 'How would you like debt decisions to be discussed with {fam}?'],
          work: ['Di {work}, "pinjaman" apa yang sering {k} ambil (waktu tidur, tenggat, bantuan orang lain)? Apa "bunganya"?', 'At {work}, what do you often "borrow" (sleep, deadlines, other people\'s help)? What is the "interest"?'],
          money: ['Sebelum memakai paylater atau cicilan, pertanyaan apa yang ingin {k} jawab dulu?', 'Before using pay-later or instalments, what question would you like to answer first?'],
          free: ['Kapan meminjam itu bijak, dan kapan sebaiknya menunggu?', 'When is borrowing wise, and when is it better to wait?'] },
  steady: { free: ['Apa yang membantu{mu} tetap terkendali sepanjang permainan? Di mana lagi itu berguna?', 'What helped you stay in control through the game? Where else would that help?'] },
  underIns: { friends: ['Kesepakatan apa yang sebaiknya dibuat jelas sebelum patungan atau meminjamkan barang ke teman?', 'Which agreements are worth making clear before sharing costs or lending things to a friend?'],
              family: ['"Payung" apa yang dimiliki keluarga{mu} untuk hari hujan — dan apakah sudah cukup?', 'What "umbrella" does your family have for rainy days — and is it enough?'],
              work: ['Di {work}, apa rencana cadangan{mu} kalau sesuatu yang penting tiba-tiba gagal?', 'At {work}, what is your backup plan if something important suddenly fails?'],
              money: ['Kalau ada kebutuhan mendadak besok, dari mana {k} akan menutupnya?', 'If an urgent need came up tomorrow, how would you cover it?'],
              free: ['Risiko apa dalam hidup{mu} yang selama ini {k} anggap "tidak akan terjadi"?', 'Which risk in your life have you assumed "won\'t happen"?'] },
  overIns: { free: ['Dari semua hal yang {k} jaga, mana yang paling penting dilindungi — dan mana yang boleh lebih santai?', 'Of everything you guard, what most needs protecting — and what can be more relaxed?'] },
  insSmart: { free: ['Bagaimana {k} memutuskan kapan perlu bersiap ekstra? Bisakah cara itu dipakai untuk hal lain dalam hidup?', 'How do you decide when to prepare extra? Could that method help elsewhere in life?'] },
  longshot: { friends: ['Ajakan "pasti seru" apa yang pernah {k} ikuti tanpa menimbang risikonya? Apa yang {k} pelajari?', 'Which "it will be amazing" plan did you join without weighing the risk? What did you learn?'],
              family: ['Rencana besar apa yang menggoda bagi{mu} atau keluarga? Bagaimana menimbang peluang dan risikonya bersama?', 'Which big plan tempts you or your family? How could you weigh its chances and risks together?'],
              work: ['Di {work}, kapan mengejar hasil besar itu layak, dan kapan lebih baik menumpuk hasil kecil yang pasti?', 'At {work}, when is chasing a big result worth it, and when is stacking small sure wins better?'],
              money: ['Tawaran "cepat untung" seperti apa yang paling menggoda bagi{mu}? Bagaimana {k} akan mengeceknya?', 'What kind of "quick win" offer tempts you most? How would you check it?'],
              free: ['Apa mimpi besar{mu}, dan berapa risiko yang siap {k} ambil untuk itu?', 'What is your big dream, and how much are you ready to risk for it?'] },
  favourite: { free: ['Pilihan "aman" apa yang selalu {k} ambil? Apakah benar-benar menguntungkan dalam jangka panjang?', 'Which "safe" option do you always take? Does it truly pay off over time?'] },
  calmRisk: { free: ['Bagaimana {k} tahu kapan risiko sedang tinggi dalam hidup sehari-hari?', 'How do you notice when risk is high in everyday life?'] }
};
const lifeQ = (k, topic, aud) => (QL[k] ? pickT(QL[k], topic, aud) : '');

const PROCESS_Q = {
  friends: ['Pernahkah {k} sudah bersikap baik pada teman tapi tetap disalahpahami? Apa yang tetap akan {k} lakukan sama?', 'Have you treated a friend well and still been misunderstood? What would you keep doing the same?'],
  family: ['Pernahkah {k} sudah berusaha membantu {fam}, tapi hasilnya belum seperti harapan? Apa yang tetap bernilai dari usaha itu?', 'Have you tried hard to help {fam} and the result still fell short? What was still valuable about the effort?'],
  work: { S: ['Pernahkah {k} belajar sungguh-sungguh tapi nilainya belum memuaskan? Apa yang tetap akan {k} pertahankan?', 'Have you studied hard and still got a disappointing grade? What would you keep doing?'],
          A: ['Pernahkah prosesnya sudah benar tapi hasil proyeknya kurang? Bagaimana {k} menilainya?', 'Have you followed the right process and still got a weak result? How do you judge it?'] },
  money: ['Pernahkah {k} sudah membandingkan dengan teliti, tapi pilihannya tetap mengecewakan? Apakah itu berarti keputusannya buruk?', 'Have you compared carefully and still been disappointed? Does that mean the decision was bad?'],
  free: ['Kapan hasil yang buruk tidak berarti keputusan yang buruk? Ceritakan satu contoh dari hidup{mu}.', 'When does a bad result not mean a bad decision? Share one example from your life.']
};

function personalQuestions(a, f, keys, topic, aud) {
  const V = s => voice(s, aud);
  const Q = [];
  const momentQ = {
    chase: f.chase && fill(V(LX('Di ronde {r} investasi{mu} naik setelah rugi. Apa yang {k} rasakan saat itu?', 'In round {r} your stake rose after a loss. What were you feeling at that moment?')), { r: f.chase.r }),
    herd: f.herd && fill(V(LX('Di ronde {r} {k} memilih {a} seperti kebanyakan teman. Apa alasan{mu} sendiri?', 'In round {r} you chose {a} like most of the room. What was your own reason?')), { r: f.herd.r, a: charName(f.herd.c) }),
    fast: f.fastest && fill(V(LX('Di ronde {r} {k} memutuskan dalam {s} detik. Apa yang membuat{mu} begitu yakin?', 'In round {r} you decided in {s} seconds. What made you so sure?')), { r: f.fastest.r, s: Math.round(f.fastest.s) }),
    heavy: f.maxStake && fill(V(LX('Di ronde {r} {k} memasang {p}% modal. Kalau diulang, berapa yang akan {k} pasang?', 'In round {r} you staked {p}% of capital. If you replayed it, how much would you stake?')), { r: f.maxStake.r, p: f.maxStake.pct }),
    debt: f.loan && fill(V(LX('Di ronde {r} {k} mulai meminjam. Apa rencana{mu} untuk melunasinya saat itu?', 'In round {r} you started borrowing. What was your plan to repay it?')), { r: f.loan.r }),
    saver: f.save && fill(V(LX('Di ronde {r} {k} mulai menabung. Apa yang mendorong keputusan itu?', 'In round {r} you started saving. What prompted that?')), { r: f.save.r }),
    underIns: f.skipIns && fill(V(LX('Di ronde {r} {k} tidak membeli asuransi walau peluang krisisnya {p}%. Apa yang {k} pikirkan?', 'In round {r} you skipped insurance although the crisis chance was {p}%. What were you thinking?')), { r: f.skipIns.r, p: f.skipIns.p }),
    longshot: f.longshot && fill(V(LX('Di ronde {r} {k} memasang {a} poin di {c}. Apa yang membuat hadiah itu begitu menarik?', 'In round {r} you put {a} pts on {c}. What made that prize so attractive?')), { r: f.longshot.r, a: fmt(f.longshot.amt), c: charName(f.longshot.c) })
  };
  for (const k of keys) {
    const life = lifeQ(k, topic, aud);
    if (!life) continue;
    const m = momentQ[k];
    Q.push(m ? V(m) + ' ' + life : life);
    if (Q.length >= 3) break;
  }
  Q.push(a.luck < -150 ? V(LX('Keputusan{mu} sebenarnya lebih baik daripada hasil akhirnya. ', 'Your decisions were actually better than the final result. ')) + pickT(PROCESS_Q, topic, aud)
    : a.luck > 150 ? V(LX('Hasil{mu} lebih baik daripada kualitas keputusannya — ada keberuntungan di sana. ', 'Your result beat the quality of your decisions — luck helped. ')) + pickT(PROCESS_Q, topic, aud)
    : pickT(PROCESS_Q, topic, aud));
  return Q.slice(0, 4);
}

// Practical, kind suggestions for the player (or the facilitator) — tied to the patterns found
const TIP = {
  chase: ['Coba aturan "jeda 10 napas" sebelum memutuskan saat sedang kesal — berlaku di game, di chat dengan teman, maupun sebelum checkout.', 'Try a "10-breath pause" before deciding while upset — in games, in chats with friends, or before checkout.'],
  herd: ['Sebelum melihat pilihan orang lain, tulis dulu pilihan dan alasan{mu} sendiri — satu kalimat cukup.', 'Before looking at others\' choices, write down your own choice and reason — one sentence is enough.'],
  fast: ['Untuk keputusan yang menyangkut uang atau janji, beri diri waktu minimal satu malam.', 'For decisions involving money or promises, give yourself at least one night.'],
  hesitant: ['Pecah keputusan besar jadi langkah kecil dan tentukan batas waktunya.', 'Break big decisions into small steps and set a deadline.'],
  overconf: ['Biasakan bertanya "apa buktinya?" sebelum merasa pasti — pada diri sendiri, bukan hanya pada orang lain.', 'Make a habit of asking "what is the evidence?" before feeling certain — of yourself, not only of others.'],
  underconf: ['Catat keputusan yang ternyata tepat; daftar itu membantu{mu} lebih percaya diri.', 'Keep a list of decisions that turned out right; it builds confidence.'],
  heavy: ['Tetapkan batas pribadi sebelum mulai — misalnya maksimal 10% dari {cash} untuk satu keputusan berisiko.', 'Set a personal limit before you start — e.g. at most 10% of {cash} on one risky decision.'],
  cautious: ['Sisihkan porsi kecil khusus untuk "mencoba hal baru" — kalau gagal, tidak terasa berat.', 'Set aside a small share just for "trying new things" — if it fails, it will not hurt much.'],
  saver: ['Lanjutkan kebiasaan menyisihkan di awal, bukan dari sisa — "bayar diri sendiri dulu".', 'Keep setting aside at the start, not from leftovers — "pay yourself first".'],
  debt: ['Sebelum meminjam, hitung total yang harus dikembalikan dan kapan — lalu bicarakan secara terbuka.', 'Before borrowing, work out the total to repay and when — then talk about it openly.'],
  underIns: ['Pikirkan satu "payung" sederhana: dana cadangan kecil, kesepakatan tertulis, atau cadangan file.', 'Think of one simple "umbrella": a small reserve, a written agreement or a file backup.'],
  overIns: ['Daftar risiko{mu}, lalu lindungi yang paling mungkin dan paling berat dulu.', 'List your risks, then protect the most likely and most serious first.'],
  longshot: ['Sebelum tergoda hadiah besar, kalikan: peluang × hadiah. Kalau hasilnya kecil, hadiahnya mungkin hanya terlihat besar.', 'Before a big prize tempts you, multiply: chance × prize. If the result is small, the prize may only look big.'],
  favourite: ['Ingat: "sering menang" berbeda dengan "untung". Hitung hasil totalnya, bukan jumlah menangnya.', 'Remember: "winning often" differs from "gaining". Count the total, not the number of wins.'],
  base: ['Pisahkan kualitas keputusan dari hasil: hasil buruk tidak selalu berarti keputusan buruk — begitu juga sebaliknya.', 'Separate decision quality from outcome: a bad result is not always a bad decision — and the reverse is true too.']
};
function personalTips(keys, aud) {
  const out = [];
  keys.forEach(k => { if (TIP[k] && !out.includes(k)) out.push(k); });
  out.push('base');
  return out.slice(0, 3).map(k => voice(TIP[k][LANG === 'en' ? 1 : 0], aud));
}

function personalReview(rows, a, audience, topic) {
  const f = storyFacts(rows);
  const tp = TOPICS.includes(topic) ? topic : 'free';
  const d = decisionStory(a, f, tp, audience), fi = financeStory(a, f, rows, tp, audience), r = riskStory(a, f, tp, audience);
  const keys = [d.key, fi.key, r.key].filter((k, i, arr) => arr.indexOf(k) === i);
  return { decision: d.text, finance: fi.text, risk: r.text, questions: personalQuestions(a, f, keys, tp, audience), tips: personalTips(keys, audience), topic: tp };
}
