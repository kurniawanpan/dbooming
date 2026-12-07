/* D'booming v6 — Workshop mode: BaZi (Four Pillars) + Western astrology (Sun, Moon, Mercury, Mars, Jupiter)
   Calculations use astronomy-engine (tropical, true ecliptic of date). Presented as a REFLECTION LENS, not a prediction. */
'use strict';

const STEMS = [
  { zh: '甲', py: 'Jiǎ', el: 'wood', yang: true }, { zh: '乙', py: 'Yǐ', el: 'wood', yang: false },
  { zh: '丙', py: 'Bǐng', el: 'fire', yang: true }, { zh: '丁', py: 'Dīng', el: 'fire', yang: false },
  { zh: '戊', py: 'Wù', el: 'earth', yang: true }, { zh: '己', py: 'Jǐ', el: 'earth', yang: false },
  { zh: '庚', py: 'Gēng', el: 'metal', yang: true }, { zh: '辛', py: 'Xīn', el: 'metal', yang: false },
  { zh: '壬', py: 'Rén', el: 'water', yang: true }, { zh: '癸', py: 'Guǐ', el: 'water', yang: false }
];
const BRANCHES = [
  { zh: '子', py: 'Zǐ', el: 'water', an: ['Tikus', 'Rat'] }, { zh: '丑', py: 'Chǒu', el: 'earth', an: ['Kerbau', 'Ox'] },
  { zh: '寅', py: 'Yín', el: 'wood', an: ['Macan', 'Tiger'] }, { zh: '卯', py: 'Mǎo', el: 'wood', an: ['Kelinci', 'Rabbit'] },
  { zh: '辰', py: 'Chén', el: 'earth', an: ['Naga', 'Dragon'] }, { zh: '巳', py: 'Sì', el: 'fire', an: ['Ular', 'Snake'] },
  { zh: '午', py: 'Wǔ', el: 'fire', an: ['Kuda', 'Horse'] }, { zh: '未', py: 'Wèi', el: 'earth', an: ['Kambing', 'Goat'] },
  { zh: '申', py: 'Shēn', el: 'metal', an: ['Monyet', 'Monkey'] }, { zh: '酉', py: 'Yǒu', el: 'metal', an: ['Ayam', 'Rooster'] },
  { zh: '戌', py: 'Xū', el: 'earth', an: ['Anjing', 'Dog'] }, { zh: '亥', py: 'Hài', el: 'water', an: ['Babi', 'Pig'] }
];
const EL_NAME = { wood: ['Kayu', 'Wood'], fire: ['Api', 'Fire'], earth: ['Tanah', 'Earth'], metal: ['Logam', 'Metal'], water: ['Air', 'Water'] };
const elName = e => EL_NAME[e][LANG === 'en' ? 1 : 0];

// Indonesian (and nearby) cities -> UTC offset. Unknown cities default to WIB (+7).
const CITY_TZ = {
  8: ['denpasar', 'bali', 'badung', 'gianyar', 'tabanan', 'singaraja', 'buleleng', 'klungkung', 'karangasem', 'jembrana', 'bangli', 'kuta', 'ubud',
      'mataram', 'lombok', 'bima', 'sumbawa', 'kupang', 'ende', 'maumere', 'labuan bajo', 'makassar', 'ujung pandang', 'parepare', 'palopo', 'bone',
      'manado', 'bitung', 'tomohon', 'palu', 'kendari', 'baubau', 'gorontalo', 'mamuju', 'balikpapan', 'samarinda', 'bontang', 'tarakan', 'banjarmasin',
      'banjarbaru', 'tanjung selor', 'singapore', 'singapura', 'kuala lumpur', 'penang', 'kota kinabalu', 'kuching', 'manila', 'hong kong', 'taipei',
      'beijing', 'shanghai', 'perth'],
  9: ['jayapura', 'ambon', 'sorong', 'manokwari', 'merauke', 'timika', 'ternate', 'tual', 'biak', 'nabire', 'wamena', 'fakfak', 'tokyo', 'seoul'],
  7: ['jakarta', 'bandung', 'surabaya', 'semarang', 'yogyakarta', 'jogja', 'medan', 'palembang', 'pekanbaru', 'padang', 'bangkok', 'pontianak', 'malang', 'solo']
};
function cityOffset(city) {
  const c = String(city || '').toLowerCase();
  for (const off of [8, 9, 7]) if (CITY_TZ[off].some(k => c.includes(k))) return { off, known: true };
  return { off: 7, known: false };
}
const tzLabel = off => ({ 7: 'WIB (UTC+7)', 8: 'WITA (UTC+8)', 9: 'WIT (UTC+9)' }[off] || `UTC+${off}`);

// birthCity may carry the optional birth time as "Kota|HH:MM" (keeps old Firebase rules valid)
function splitCityTime(s) {
  const [city, time] = String(s || '').split('|');
  return { city: (city || '').trim(), time: /^\d{1,2}:\d{2}$/.test((time || '').trim()) ? time.trim() : '' };
}

function pillar(stemIdx, branchIdx) {
  const s = STEMS[((stemIdx % 10) + 10) % 10], b = BRANCHES[((branchIdx % 12) + 12) % 12];
  return { stem: s, branch: b, zh: s.zh + b.zh };
}

function computeBazi(dateStr, timeStr, offset) {
  if (typeof Astronomy === 'undefined') return null;
  const [y, m, d] = dateStr.split('-').map(Number);
  const hasTime = Boolean(timeStr);
  const [hh, mm] = hasTime ? timeStr.split(':').map(Number) : [12, 0];
  const utc = new Date(Date.UTC(y, m - 1, d, hh - offset, mm));
  const sunLon = Astronomy.SunPosition(utc).elon;
  // Year changes at Li Chun (sun longitude 315°), around 4 February
  const lichun = Astronomy.SearchSunLongitude(315, new Date(Date.UTC(y, 0, 20)), 40);
  const by = (lichun && utc < lichun.date) ? y - 1 : y;
  const yearStem = (by - 4) % 10, yearBranch = (by - 4) % 12;
  // Month by solar term: 寅 month starts at 315°, each month +30°
  const mIdx = Math.floor((((sunLon - 315) % 360) + 360) % 360 / 30); // 0 = 寅
  const firstMonthStem = [2, 4, 6, 8, 0][yearStem % 5]; // 五虎遁: 甲己→丙, 乙庚→戊, 丙辛→庚, 丁壬→壬, 戊癸→甲
  const month = pillar(firstMonthStem + mIdx, 2 + mIdx);
  // Day pillar: 1949-10-01 is 甲子 (index 0). Local civil date (hour ≥ 23 counts as next day in classic BaZi).
  let localDay = Date.UTC(y, m - 1, d);
  if (hasTime && hh >= 23) localDay += 86400000;
  const dayIdx = ((Math.round((localDay - Date.UTC(1949, 9, 1)) / 86400000) % 60) + 60) % 60;
  const day = pillar(dayIdx % 10, dayIdx % 12);
  let hour = null;
  if (hasTime) {
    const hb = Math.floor(((hh + 1) % 24) / 2);
    const firstHourStem = [0, 2, 4, 6, 8][(dayIdx % 10) % 5]; // 五鼠遁: 甲己→甲, 乙庚→丙, 丙辛→戊, 丁壬→庚, 戊癸→壬
    hour = pillar(firstHourStem + hb, hb);
  }
  const year = pillar(yearStem, yearBranch);
  const pillars = [year, month, day].concat(hour ? [hour] : []);
  const count = { wood: 0, fire: 0, earth: 0, metal: 0, water: 0 };
  pillars.forEach(p => { count[p.stem.el]++; count[p.branch.el]++; });
  return { year, month, day, hour, dayMaster: day.stem, count, zodiac: year.branch };
}

const SIGNS = [
  ['Aries', 'fire', 'cardinal'], ['Taurus', 'earth', 'fixed'], ['Gemini', 'air', 'mutable'], ['Cancer', 'water', 'cardinal'],
  ['Leo', 'fire', 'fixed'], ['Virgo', 'earth', 'mutable'], ['Libra', 'air', 'cardinal'], ['Scorpio', 'water', 'fixed'],
  ['Sagittarius', 'fire', 'mutable'], ['Capricorn', 'earth', 'cardinal'], ['Aquarius', 'air', 'fixed'], ['Pisces', 'water', 'mutable']
];
const signOf = lon => { const i = Math.floor((((lon % 360) + 360) % 360) / 30); return { name: SIGNS[i][0], el: SIGNS[i][1], mode: SIGNS[i][2], deg: Math.floor(((lon % 30) + 30) % 30) }; };

function computeWestern(dateStr, timeStr, offset) {
  if (typeof Astronomy === 'undefined') return null;
  const [y, m, d] = dateStr.split('-').map(Number);
  const [hh, mm] = timeStr ? timeStr.split(':').map(Number) : [12, 0];
  const t = new Date(Date.UTC(y, m - 1, d, hh - offset, mm));
  const ecl = body => Astronomy.Ecliptic(Astronomy.GeoVector(body, t, true)).elon;
  const moonLon = Astronomy.EclipticGeoMoon(t).lon;
  // Moon moves ~13°/day: without a birth time, flag if it could be in a neighbouring sign
  const moonUncertain = !timeStr && (() => {
    const a = signOf(Astronomy.EclipticGeoMoon(new Date(t.getTime() - 12 * 3600e3)).lon).name;
    const b = signOf(Astronomy.EclipticGeoMoon(new Date(t.getTime() + 12 * 3600e3)).lon).name;
    return a !== b;
  })();
  return {
    sun: signOf(Astronomy.SunPosition(t).elon),
    moon: { ...signOf(moonLon), uncertain: moonUncertain },
    mercury: signOf(ecl(Astronomy.Body.Mercury)),
    mars: signOf(ecl(Astronomy.Body.Mars)),
    jupiter: signOf(ecl(Astronomy.Body.Jupiter))
  };
}

function astroProfile(p) {
  if (!p.birthDate || !/^\d{4}-\d{2}-\d{2}$/.test(p.birthDate)) return null;
  const { city, time } = splitCityTime(p.birthCity);
  const tz = cityOffset(city);
  try {
    return { city, time, tz: tz.off, tzKnown: tz.known, bazi: computeBazi(p.birthDate, time, tz.off), west: computeWestern(p.birthDate, time, tz.off) };
  } catch (e) { console.warn('astro', e); return null; }
}

// ---------------- interpretation texts (ID / EN) ----------------
const DM_TEXT = {
  '甲': ['Pohon besar: berprinsip, suka tumbuh lurus ke atas; berani mengambil langkah besar bila arahnya jelas.', 'Great tree: principled, grows straight up; takes big steps when the direction is clear.'],
  '乙': ['Tanaman merambat: lentur dan cerdik mencari celah; lebih suka peluang aman yang bisa "dirambati".', 'Vine: flexible and resourceful; prefers safe openings it can climb.'],
  '丙': ['Matahari: hangat, optimis, spontan; cenderung berani dan suka tampil.', 'Sun: warm, optimistic, spontaneous; tends to be bold and visible.'],
  '丁': ['Lilin: fokus, teliti, intuitif; memilih momen dengan cermat.', 'Candle: focused, meticulous, intuitive; picks moments carefully.'],
  '戊': ['Gunung: stabil, sabar, protektif; tidak mudah tergoda risiko sesaat.', 'Mountain: stable, patient, protective; hard to tempt with momentary risk.'],
  '己': ['Tanah kebun: praktis dan merawat; membangun hasil sedikit demi sedikit.', 'Garden soil: practical and nurturing; builds results step by step.'],
  '庚': ['Pedang/baja: tegas, kompetitif, cepat memutuskan; nyaman dengan konfrontasi risiko.', 'Steel: decisive, competitive, quick; comfortable confronting risk.'],
  '辛': ['Permata: perfeksionis dan selektif; menghargai kualitas keputusan.', 'Jewel: perfectionist and selective; values decision quality.'],
  '壬': ['Samudra: luas, bebas, petualang; mudah terbawa arus peluang besar.', 'Ocean: expansive, free, adventurous; easily carried by big opportunities.'],
  '癸': ['Embun/hujan: halus, peka, adaptif; membaca suasana sebelum bergerak.', 'Rain/dew: subtle, sensitive, adaptive; reads the room before moving.']
};
// Expected "risk lean" from the day master: +1 bold, 0 balanced, −1 cautious (used only for the reflection comparison)
const DM_LEAN = { '甲': 1, '乙': -1, '丙': 1, '丁': 0, '戊': -1, '己': -1, '庚': 1, '辛': 0, '壬': 1, '癸': 0 };

const PLANET_ROLE = {
  sun: ['Matahari — jati diri', 'Sun — core self'], moon: ['Bulan — emosi & rasa aman', 'Moon — emotions & security'],
  mercury: ['Merkurius — cara berpikir', 'Mercury — thinking style'], mars: ['Mars — cara bertindak & mengambil risiko', 'Mars — action & risk-taking'],
  jupiter: ['Jupiter — keberuntungan & ekspansi', 'Jupiter — luck & expansion']
};
const PLANET_EL = {
  sun:     { fire: ['ingin menonjol dan menang', 'wants to stand out and win'], earth: ['mengutamakan hasil nyata & aman', 'values tangible, safe results'], air: ['menikmati strategi dan ide', 'enjoys strategy and ideas'], water: ['digerakkan perasaan & intuisi', 'driven by feeling & intuition'] },
  moon:    { fire: ['cepat bangkit setelah kalah', 'bounces back quickly after a loss'], earth: ['tenang bila modal terjaga', 'calm when capital is safe'], air: ['menenangkan diri lewat analisis', 'self-soothes through analysis'], water: ['kalah/menang terasa dalam; rawan keputusan emosional', 'wins/losses hit deep; prone to emotional decisions'] },
  mercury: { fire: ['berpikir cepat, memutuskan spontan', 'thinks fast, decides spontaneously'], earth: ['menghitung dengan teliti', 'calculates carefully'], air: ['membandingkan banyak opsi', 'compares many options'], water: ['mengandalkan firasat', 'relies on gut feeling'] },
  mars:    { fire: ['berani all-in dan menyerang', 'bold, attacking, all-in'], earth: ['bertindak terukur dan sabar', 'acts measured and patient'], air: ['bertindak setelah ada rencana', 'acts once there is a plan'], water: ['bertindak sesuai mood; bisa defensif', 'acts by mood; can be defensive'] },
  jupiter: { fire: ['beruntung saat berani', 'lucky when daring'], earth: ['berkembang lewat konsistensi', 'grows through consistency'], air: ['berkembang lewat belajar & jaringan', 'grows through learning & networks'], water: ['berkembang lewat empati & intuisi', 'grows through empathy & intuition'] }
};
const MODE_TEXT = { cardinal: ['pemrakarsa', 'initiator'], fixed: ['teguh', 'steadfast'], mutable: ['mudah beradaptasi', 'adaptable'] };
const SIGN_ID = { Aries: 'Aries', Taurus: 'Taurus', Gemini: 'Gemini', Cancer: 'Cancer', Leo: 'Leo', Virgo: 'Virgo', Libra: 'Libra', Scorpio: 'Scorpio', Sagittarius: 'Sagitarius', Capricorn: 'Kaprikornus', Aquarius: 'Akuarius', Pisces: 'Pisces' };
const signName = s => LANG === 'en' ? s : (SIGN_ID[s] || s);
const L2 = pair => pair[LANG === 'en' ? 1 : 0];

function westLean(w) {
  if (!w) return 0;
  const score = e => ({ fire: 1, air: 0.4, earth: -1, water: -0.4 }[e]);
  return score(w.mars.el) * 0.5 + score(w.sun.el) * 0.3 + score(w.jupiter.el) * 0.2;
}

function astroHtml(a, behaviourLean) {
  if (!a) return '';
  const b = a.bazi, w = a.west;
  const en = LANG === 'en';
  let html = `<div class="astro">`;
  html += `<div class="muted" style="font-size:12px;font-weight:700;margin-bottom:8px">${esc(a.city || '—')} • ${esc(tzLabel(a.tz))}${a.tzKnown ? '' : (en ? ' (assumed)' : ' (asumsi)')} • ${a.time ? esc(a.time) : (en ? 'birth time unknown' : 'jam lahir tidak diisi')}</div>`;
  if (b) {
    const cols = [['Tahun', 'Year', b.year], ['Bulan', 'Month', b.month], ['Hari', 'Day', b.day]].concat(b.hour ? [['Jam', 'Hour', b.hour]] : []);
    html += `<div class="ast-title">🀄 BaZi ${en ? '(Four Pillars)' : '(Empat Pilar)'}</div>
      <div class="pillars">${cols.map(([id, e, p]) => `<div class="pil ${p === b.day ? 'dm' : ''}"><div class="pl">${en ? e : id}</div><div class="zh">${p.stem.zh}<br>${p.branch.zh}</div>
        <div class="py">${p.stem.py} ${p.branch.py}</div><div class="pe">${esc(elName(p.stem.el))} / ${esc(elName(p.branch.el))}</div></div>`).join('')}</div>
      <p><b>Day Master: ${b.dayMaster.zh} ${b.dayMaster.py} — ${b.dayMaster.yang ? 'Yang' : 'Yin'} ${esc(elName(b.dayMaster.el))}.</b> ${esc(L2(DM_TEXT[b.dayMaster.zh]))}</p>
      <div class="elbars">${Object.entries(b.count).map(([e, n]) => `<div class="elb"><span>${esc(elName(e))}</span><i style="width:${n * 12.5}%" class="el-${e}"></i><b>${n}</b></div>`).join('')}</div>
      <p class="muted" style="font-size:12px">${en ? 'Year animal' : 'Shio'}: ${esc(L2(b.zodiac.an))}</p>`;
  }
  if (w) {
    html += `<div class="ast-title">✨ ${en ? 'Western astrology' : 'Astrologi Barat'}</div><div class="planets">${['sun', 'moon', 'mercury', 'mars', 'jupiter'].map(k => {
      const s = w[k];
      return `<div class="pln"><b>${esc(L2(PLANET_ROLE[k]))}:</b> ${esc(signName(s.name))} ${s.deg}° ${k === 'moon' && s.uncertain ? (en ? '(± birth time)' : '(± jam lahir)') : ''}<br><span class="muted">${esc(L2(PLANET_EL[k][s.el]))} • ${esc(L2(MODE_TEXT[s.mode]))}</span></div>`;
    }).join('')}</div>`;
  }
  // Reflection: chart lean vs actual behaviour in the game
  const chartLean = (b ? DM_LEAN[b.dayMaster.zh] : 0) * 0.5 + westLean(w) * 0.5;
  const tag = v => v > 0.25 ? (en ? 'bold' : 'berani') : v < -0.25 ? (en ? 'cautious' : 'hati-hati') : (en ? 'balanced' : 'seimbang');
  const same = tag(chartLean) === tag(behaviourLean);
  html += `<div class="sync ${same ? 'same' : 'diff'}"><b>${en ? 'Reflection' : 'Refleksi'}:</b> ${en
    ? `The chart leans <b>${tag(chartLean)}</b>; in the game you played <b>${tag(behaviourLean)}</b>. ${same ? 'Your choices matched this "natural" tendency — was that a conscious strategy?' : 'Your choices differed from this tendency — what made you decide differently today?'}`
    : `Peta lahir condong <b>${tag(chartLean)}</b>; di permainan kamu bermain <b>${tag(behaviourLean)}</b>. ${same ? 'Pilihanmu selaras dengan kecenderungan "alami" ini — apakah itu strategi yang disadari?' : 'Pilihanmu berbeda dari kecenderungan ini — apa yang membuatmu memutuskan berbeda hari ini?'}`}</div>
    <div class="muted" style="font-size:11px;margin-top:6px">${en ? 'BaZi & astrology are shown as a reflection lens, not as a scientific prediction.' : 'BaZi & astrologi ditampilkan sebagai lensa refleksi, bukan prediksi ilmiah.'}</div></div>`;
  return html;
}
