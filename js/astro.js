/* CASHINO ROYALE — Workshop mode: BaZi (pillars, hidden stems, Day Master strength, five roles) + Western astrology (7 bodies + ascendant)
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
  7: ['jakarta', 'bandung', 'surabaya', 'semarang', 'yogyakarta', 'jogja', 'medan', 'palembang', 'pekanbaru', 'padang', 'bangkok', 'pontianak', 'malang', 'solo', 'kediri', 'madiun', 'blitar', 'jember', 'banyuwangi', 'probolinggo', 'pasuruan', 'sidoarjo', 'mojokerto', 'gresik', 'tulungagung', 'cirebon', 'tegal', 'purwokerto', 'magelang', 'bogor', 'bekasi', 'tangerang', 'depok', 'serang', 'lampung', 'jambi', 'bengkulu', 'aceh', 'batam']
};
// A few cities outside Indonesia (standard offset + daylight-saving rule)
const CITY_TZ_INTL = [
  ['los angeles', -8, 'us'], ['san francisco', -8, 'us'], ['san diego', -8, 'us'], ['san jose', -8, 'us'], ['seattle', -8, 'us'], ['las vegas', -8, 'us'], ['california', -8, 'us'],
  ['denver', -7, 'us'], ['chicago', -6, 'us'], ['houston', -6, 'us'], ['dallas', -6, 'us'], ['new york', -5, 'us'], ['boston', -5, 'us'], ['washington', -5, 'us'], ['miami', -5, 'us'],
  ['vancouver', -8, 'us'], ['toronto', -5, 'us'], ['london', 0, 'eu'], ['amsterdam', 1, 'eu'], ['paris', 1, 'eu'], ['berlin', 1, 'eu'], ['frankfurt', 1, 'eu'], ['zurich', 1, 'eu'],
  ['sydney', 10, 'au'], ['melbourne', 10, 'au'], ['brisbane', 10, ''], ['auckland', 12, 'nz'], ['dubai', 4, ''], ['kuala lumpur', 8, ''], ['hong kong', 8, ''], ['taipei', 8, ''],
  ['beijing', 8, ''], ['shanghai', 8, ''], ['manila', 8, ''], ['perth', 8, ''], ['bangkok', 7, ''], ['ho chi minh', 7, ''], ['hanoi', 7, '']
];
function nthSunday(y, m, n) { // n-th Sunday of month m (0-based); n = -1 → last
  if (n > 0) { const d = new Date(Date.UTC(y, m, 1)); return 1 + ((7 - d.getUTCDay()) % 7) + 7 * (n - 1); }
  const d = new Date(Date.UTC(y, m + 1, 0)); return d.getUTCDate() - d.getUTCDay();
}
function dstOn(rule, dateStr) {
  if (!rule || !dateStr) return false;
  const [y, m, d] = dateStr.split('-').map(Number), md = (m - 1) * 100 + d;
  const at = (mo, n) => mo * 100 + nthSunday(y, mo, n);
  if (rule === 'us') return y >= 2007 ? md >= at(2, 2) && md < at(10, 1) : md >= at(3, 1) && md < at(9, -1);
  if (rule === 'eu') return md >= at(2, -1) && md < at(9, -1);
  if (rule === 'au') return md >= at(9, 1) || md < at(3, 1);
  if (rule === 'nz') return md >= at(8, -1) || md < at(3, 1);
  return false;
}
function cityOffset(city, dateStr) {
  const c = String(city || '').toLowerCase();
  const intl = CITY_TZ_INTL.find(([k]) => c.includes(k));
  if (intl && !/indonesia/.test(c)) return { off: intl[1] + (dstOn(intl[2], dateStr) ? 1 : 0), known: true };
  for (const off of [8, 9, 7]) if (CITY_TZ[off].some(k => c.includes(k))) return { off, known: true };
  return { off: 7, known: false };
}
const tzLabel = off => ({ 7: 'WIB (UTC+7)', 8: 'WITA (UTC+8)', 9: 'WIT (UTC+9)' }[off] || `UTC${off < 0 ? '−' + (-off) : '+' + off}`);

// birthCity may carry the optional birth time as "Kota|HH:MM" (keeps old Firebase rules valid)
// and optionally the gender as a third part ("Kota|HH:MM|m", "Kota||f"), used only for the 10-year luck pillars
function splitCityTime(s) {
  const [city, time, gd] = String(s || '').split('|');
  return { city: (city || '').trim(), time: /^\d{1,2}:\d{2}$/.test((time || '').trim()) ? time.trim() : '', gender: /^[mf]$/.test((gd || '').trim()) ? gd.trim() : '' };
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

// =====================================================================
// BaZi — deeper: hidden stems, Day Master strength, the five "roles" (Ten Gods)
// =====================================================================
const STEM_IDX = Object.fromEntries(STEMS.map((s, i) => [s.zh, i]));
// 藏干: hidden stems in each branch, main stem first
const HIDDEN = {
  '子': ['癸'], '丑': ['己', '癸', '辛'], '寅': ['甲', '丙', '戊'], '卯': ['乙'], '辰': ['戊', '乙', '癸'], '巳': ['丙', '庚', '戊'],
  '午': ['丁', '己'], '未': ['己', '丁', '乙'], '申': ['庚', '壬', '戊'], '酉': ['辛'], '戌': ['戊', '辛', '丁'], '亥': ['壬', '甲']
};
const HID_W = [1, 0.5, 0.3];
const GEN = { wood: 'fire', fire: 'earth', earth: 'metal', metal: 'water', water: 'wood' };   // produces
const CTL = { wood: 'earth', earth: 'water', water: 'fire', fire: 'metal', metal: 'wood' };   // controls
const parentOf = e => Object.keys(GEN).find(k => GEN[k] === e);
const controllerOf = e => Object.keys(CTL).find(k => CTL[k] === e);

// Ten Gods grouped into five simple "roles"
function tenGod(dm, st) {
  const same = dm.yang === st.yang;
  if (st.el === dm.el) return same ? ['peer', '比肩'] : ['peer', '劫财'];
  if (GEN[dm.el] === st.el) return same ? ['output', '食神'] : ['output', '伤官'];
  if (CTL[dm.el] === st.el) return same ? ['wealth', '偏财'] : ['wealth', '正财'];
  if (CTL[st.el] === dm.el) return same ? ['power', '七杀'] : ['power', '正官'];
  return same ? ['resource', '偏印'] : ['resource', '正印'];
}
const ROLE = {
  peer:     { icon: '🤝', n: ['Teman & saingan', 'Peers & rivals'], d: ['semangat bersaing, mandiri, ingin setara dengan orang lain', 'competitive spirit, independence, wanting to keep up with others'] },
  output:   { icon: '🎨', n: ['Ekspresi & ide', 'Expression & ideas'], d: ['spontan, kreatif, suka mencoba cara sendiri', 'spontaneous, creative, likes trying their own way'] },
  wealth:   { icon: '💰', n: ['Uang & peluang', 'Money & opportunity'], d: ['peka pada peluang, suka hasil yang nyata', 'alert to opportunities, likes tangible results'] },
  power:    { icon: '⚖️', n: ['Aturan & tekanan', 'Rules & pressure'], d: ['disiplin, tahan tekanan, menghargai aturan', 'disciplined, handles pressure, respects rules'] },
  resource: { icon: '🛡', n: ['Dukungan & belajar', 'Support & learning'], d: ['suka rasa aman, belajar dulu sebelum bertindak', 'likes safety, learns before acting'] }
};
const TG_SIMPLE = {
  '比肩': ['Teman setara', 'Equal friend'], '劫财': ['Saingan', 'Rival'], '食神': ['Penikmat', 'Enjoyer'], '伤官': ['Pendobrak', 'Rule-breaker'],
  '偏财': ['Peluang tak terduga', 'Windfall'], '正财': ['Penghasilan tetap', 'Steady income'], '七杀': ['Tantangan', 'Challenge'], '正官': ['Disiplin', 'Discipline'],
  '偏印': ['Intuisi', 'Intuition'], '正印': ['Pelindung', 'Protector']
};

function baziDeep(b) {
  if (!b) return null;
  const dm = b.dayMaster;
  const pillars = [['year', b.year], ['month', b.month], ['day', b.day]].concat(b.hour ? [['hour', b.hour]] : []);
  const el = { wood: 0, fire: 0, earth: 0, metal: 0, water: 0 };
  const roles = { peer: 0, output: 0, wealth: 0, power: 0, resource: 0 };
  const gods = {};
  for (const [k, p] of pillars) {
    // visible stem (the Day Master itself is not counted as a role)
    el[p.stem.el] += 1;
    if (k !== 'day') { const [r, g] = tenGod(dm, p.stem); roles[r] += 1; gods[g] = (gods[g] || 0) + 1; }
    // hidden stems; the month branch counts extra (it is the season)
    const mult = k === 'month' ? 1.6 : 1;
    HIDDEN[p.branch.zh].forEach((zh, i) => {
      const st = STEMS[STEM_IDX[zh]], w = HID_W[i] * mult;
      el[st.el] += w;
      const [r, g] = tenGod(dm, st); roles[r] += w; gods[g] = (gods[g] || 0) + w;
    });
  }
  const total = Object.values(el).reduce((a, x) => a + x, 0);
  const support = el[dm.el] + el[parentOf(dm.el)];
  const ratio = support / total;
  const seasonMain = STEMS[STEM_IDX[HIDDEN[b.month.branch.zh][0]]].el;
  const inSeason = seasonMain === dm.el || seasonMain === parentOf(dm.el);
  const score = ratio + (inSeason ? 0.06 : -0.06);
  const strength = score >= 0.52 ? 'strong' : score <= 0.38 ? 'weak' : 'balanced';
  const sortedEl = Object.entries(el).sort((a, x) => x[1] - a[1]);
  const sortedRole = Object.entries(roles).sort((a, x) => x[1] - a[1]);
  const topGod = Object.entries(gods).sort((a, x) => x[1] - a[1])[0];
  // 用神 (simplified): a strong self is balanced by output/wealth; a weak self by resource/peers
  const helpful = strength === 'strong' ? [GEN[dm.el], CTL[dm.el]] : strength === 'weak' ? [parentOf(dm.el), dm.el] : [sortedEl[sortedEl.length - 1][0]];
  return { el, total, roles, gods, ratio, inSeason, strength, topEl: sortedEl[0][0], lowEl: sortedEl[sortedEl.length - 1][0], lowVal: sortedEl[sortedEl.length - 1][1], topRole: sortedRole[0][0], secondRole: sortedRole[1][0], topGod: topGod && topGod[0], helpful };
}

// =====================================================================
// Western — add Venus, Saturn and (with birth time + known city) the Ascendant
// =====================================================================
const CITY_LL = {
  denpasar: [-8.65, 115.22], bali: [-8.65, 115.22], badung: [-8.58, 115.18], gianyar: [-8.54, 115.33], tabanan: [-8.54, 115.12], singaraja: [-8.11, 115.09], kuta: [-8.72, 115.17], ubud: [-8.51, 115.26],
  mataram: [-8.58, 116.12], kupang: [-10.17, 123.61], makassar: [-5.15, 119.43], manado: [1.47, 124.84], palu: [-0.9, 119.87], kendari: [-3.97, 122.51], gorontalo: [0.54, 123.06],
  balikpapan: [-1.24, 116.85], samarinda: [-0.5, 117.15], banjarmasin: [-3.32, 114.59], jakarta: [-6.2, 106.82], bandung: [-6.91, 107.61], surabaya: [-7.25, 112.75], semarang: [-6.97, 110.42],
  yogyakarta: [-7.8, 110.36], jogja: [-7.8, 110.36], malang: [-7.98, 112.63], solo: [-7.57, 110.82], kediri: [-7.82, 112.01], madiun: [-7.63, 111.52], blitar: [-8.1, 112.17], jember: [-8.17, 113.7], sidoarjo: [-7.45, 112.72], bogor: [-6.6, 106.8], bekasi: [-6.24, 106.99], tangerang: [-6.18, 106.63], depok: [-6.4, 106.82], batam: [1.05, 104.03], medan: [3.6, 98.67], palembang: [-2.98, 104.75], pekanbaru: [0.51, 101.45], padang: [-0.95, 100.35],
  pontianak: [-0.03, 109.33], jayapura: [-2.53, 140.72], ambon: [-3.7, 128.18], sorong: [-0.88, 131.25], ternate: [0.79, 127.38], singapore: [1.35, 103.82], singapura: [1.35, 103.82],
  'kuala lumpur': [3.14, 101.69], bangkok: [13.76, 100.5], manila: [14.6, 120.98], 'hong kong': [22.32, 114.17], taipei: [25.03, 121.57], beijing: [39.9, 116.4], shanghai: [31.23, 121.47], tokyo: [35.68, 139.69], seoul: [37.57, 126.98], perth: [-31.95, 115.86],
  'los angeles': [34.05, -118.24], 'san francisco': [37.77, -122.42], 'san diego': [32.72, -117.16], 'new york': [40.71, -74.01], chicago: [41.88, -87.63], seattle: [47.61, -122.33],
  vancouver: [49.28, -123.12], toronto: [43.65, -79.38], london: [51.51, -0.13], amsterdam: [52.37, 4.9], paris: [48.86, 2.35], berlin: [52.52, 13.4], sydney: [-33.87, 151.21],
  melbourne: [-37.81, 144.96], brisbane: [-27.47, 153.03], auckland: [-36.85, 174.76], dubai: [25.2, 55.27]
};
function cityLatLon(city) {
  const c = String(city || '').toLowerCase();
  const k = Object.keys(CITY_LL).find(x => c.includes(x));
  return k ? CITY_LL[k] : null;
}
function ascendantLon(t, lat, lon) {
  const gst = Astronomy.SiderealTime(t);                  // hours
  const ramc = ((gst + lon / 15) * 15) * Math.PI / 180;    // local sidereal time in radians
  const eps = 23.4393 * Math.PI / 180, phi = lat * Math.PI / 180;
  const asc = Math.atan2(Math.cos(ramc), -(Math.sin(ramc) * Math.cos(eps) + Math.tan(phi) * Math.sin(eps)));
  return ((asc * 180 / Math.PI) % 360 + 360) % 360;
}
function westDeep(dateStr, timeStr, offset, city) {
  if (typeof Astronomy === 'undefined') return null;
  const [y, m, d] = dateStr.split('-').map(Number);
  const [hh, mm] = timeStr ? timeStr.split(':').map(Number) : [12, 0];
  const t = new Date(Date.UTC(y, m - 1, d, hh - offset, mm));
  const ecl = body => Astronomy.Ecliptic(Astronomy.GeoVector(body, t, true)).elon;
  const out = { venus: signOf(ecl(Astronomy.Body.Venus)), saturn: signOf(ecl(Astronomy.Body.Saturn)) };
  const ll = cityLatLon(city);
  if (timeStr && ll) out.asc = signOf(ascendantLon(Astronomy.MakeTime(t), ll[0], ll[1]));
  return out;
}

function astroProfile(p) {
  if (!p.birthDate || !/^\d{4}-\d{2}-\d{2}$/.test(p.birthDate)) return null;
  const { city, time, gender } = splitCityTime(p.birthCity);
  const tz = cityOffset(city, p.birthDate);
  try {
    const bazi = computeBazi(p.birthDate, time, tz.off);
    const west = computeWestern(p.birthDate, time, tz.off);
    if (west) Object.assign(west, westDeep(p.birthDate, time, tz.off, city));
    let luck = null;
    if (gender && bazi) { try { luck = computeLuck(p.birthDate, time, tz.off, bazi, gender); } catch (e) { console.warn('luck', e); } }
    return { city, time, gender, tz: tz.off, tzKnown: tz.known, bazi, deep: baziDeep(bazi), west, luck };
  } catch (e) { console.warn('astro', e); return null; }
}

// =====================================================================
// Plain-language texts
// =====================================================================
const L2 = pair => pair[LANG === 'en' ? 1 : 0];
const DM_TEXT = {
  '甲': ['Pohon besar', 'Great tree', 'berprinsip dan suka tumbuh lurus; berani melangkah besar bila arahnya jelas', 'principled, grows straight; takes big steps when the direction is clear'],
  '乙': ['Tanaman merambat', 'Climbing vine', 'lentur dan cerdik mencari celah; suka peluang yang aman', 'flexible and resourceful; prefers safe openings'],
  '丙': ['Matahari', 'Sun', 'hangat, optimis, spontan; suka tampil dan berani', 'warm, optimistic, spontaneous; bold and visible'],
  '丁': ['Lilin', 'Candle', 'fokus dan teliti; memilih saat yang tepat dengan hati-hati', 'focused and careful; picks the right moment'],
  '戊': ['Gunung', 'Mountain', 'stabil, sabar, melindungi; tidak mudah tergoda risiko sesaat', 'stable, patient, protective; not easily tempted'],
  '己': ['Tanah kebun', 'Garden soil', 'praktis dan merawat; membangun hasil sedikit demi sedikit', 'practical and nurturing; builds results step by step'],
  '庚': ['Baja', 'Steel', 'tegas, kompetitif, cepat memutuskan', 'decisive, competitive, quick to decide'],
  '辛': ['Permata', 'Jewel', 'teliti dan selektif; menghargai kualitas', 'meticulous and selective; values quality'],
  '壬': ['Samudra', 'Ocean', 'luas, bebas, suka petualangan dan peluang besar', 'expansive, free, drawn to adventure and big chances'],
  '癸': ['Embun', 'Dew', 'halus dan peka; membaca suasana sebelum bergerak', 'subtle and sensitive; reads the room before moving']
};
const EL_MEAN = {
  wood: ['tumbuh, merencanakan, punya arah', 'growth, planning, direction'],
  fire: ['semangat, berani, ingin terlihat', 'energy, courage, wanting to be seen'],
  earth: ['stabil, menjaga, sabar', 'stability, protecting, patience'],
  metal: ['tegas, rapi, berpegang pada aturan', 'firmness, order, sticking to rules'],
  water: ['fleksibel, intuitif, mudah menyesuaikan', 'flexibility, intuition, adapting']
};
const STRENGTH_TXT = {
  strong: ['Kuat', 'Strong', 'Elemen diri{mu} mendapat banyak dukungan. Biasanya percaya diri dan mandiri — tantangannya: mau mendengar dan berbagi.', 'Your element has lots of support. Usually confident and independent — the challenge is listening and sharing.'],
  balanced: ['Seimbang', 'Balanced', 'Dukungan dan tantangan cukup seimbang. Biasanya bisa menyesuaikan diri dengan situasi.', 'Support and challenge are fairly even. Usually able to adapt to the situation.'],
  weak: ['Perlu dukungan', 'Needs support', 'Elemen diri{mu} tidak banyak didukung. Biasanya lebih nyaman bila ada rencana, teman, atau perlindungan — dan itu bukan kelemahan.', 'Your element has little support. Usually more comfortable with a plan, allies or protection — and that is not a weakness.']
};
const W_EL = { fire: ['Api', 'Fire'], earth: ['Tanah', 'Earth'], air: ['Udara', 'Air'], water: ['Air', 'Water'] };
const PLANET_ROLE = {
  sun: ['Matahari — siapa aku', 'Sun — who I am'], moon: ['Bulan — perasaan & rasa aman', 'Moon — feelings & safety'],
  mercury: ['Merkurius — cara berpikir', 'Mercury — how I think'], venus: ['Venus — apa yang kuhargai (termasuk uang)', 'Venus — what I value (money too)'],
  mars: ['Mars — cara bertindak & berani', 'Mars — action & courage'], jupiter: ['Jupiter — tumbuh & peluang', 'Jupiter — growth & chances'],
  saturn: ['Saturnus — batas & disiplin', 'Saturn — limits & discipline'], asc: ['Ascendant — kesan pertama', 'Ascendant — first impression']
};
const PLANET_EL = {
  sun:     { fire: ['ingin menonjol dan menang', 'wants to stand out and win'], earth: ['suka hasil nyata & aman', 'likes real, safe results'], air: ['senang strategi dan ide', 'enjoys strategy and ideas'], water: ['digerakkan perasaan', 'moved by feelings'] },
  moon:    { fire: ['cepat bangkit setelah kalah', 'bounces back fast after a loss'], earth: ['tenang bila modal aman', 'calm when savings are safe'], air: ['menenangkan diri dengan berpikir', 'calms down by thinking'], water: ['menang/kalah terasa dalam', 'wins and losses are felt deeply'] },
  mercury: { fire: ['berpikir cepat', 'thinks fast'], earth: ['menghitung dengan teliti', 'calculates carefully'], air: ['membandingkan banyak pilihan', 'compares many options'], water: ['mengikuti firasat', 'follows gut feeling'] },
  venus:   { fire: ['suka kesenangan & hadiah besar', 'likes fun and big prizes'], earth: ['menghargai uang yang pasti', 'values sure money'], air: ['menghargai pilihan & kebebasan', 'values choice and freedom'], water: ['menghargai rasa aman & kedekatan', 'values safety and closeness'] },
  mars:    { fire: ['berani all-in', 'bold, all-in'], earth: ['bertindak terukur', 'acts in measured steps'], air: ['bertindak setelah ada rencana', 'acts once there is a plan'], water: ['bertindak sesuai suasana hati', 'acts by mood'] },
  jupiter: { fire: ['tumbuh saat berani', 'grows by daring'], earth: ['tumbuh lewat konsisten', 'grows through consistency'], air: ['tumbuh lewat belajar', 'grows through learning'], water: ['tumbuh lewat empati', 'grows through empathy'] },
  saturn:  { fire: ['belajar sabar', 'learning patience'], earth: ['disiplin & hemat', 'disciplined and thrifty'], air: ['disiplin dalam berpikir', 'disciplined thinking'], water: ['belajar menjaga perasaan', 'learning to hold feelings'] },
  asc:     { fire: ['tampak berani & bersemangat', 'comes across bold and lively'], earth: ['tampak tenang & bisa diandalkan', 'comes across calm and reliable'], air: ['tampak ramah & ingin tahu', 'comes across friendly and curious'], water: ['tampak lembut & peka', 'comes across gentle and sensitive'] }
};
const SIGN_ID = { Aries: 'Aries', Taurus: 'Taurus', Gemini: 'Gemini', Cancer: 'Cancer', Leo: 'Leo', Virgo: 'Virgo', Libra: 'Libra', Scorpio: 'Scorpio', Sagittarius: 'Sagitarius', Capricorn: 'Kaprikornus', Aquarius: 'Akuarius', Pisces: 'Pisces' };
const signName = s => LANG === 'en' ? s : (SIGN_ID[s] || s);

// =====================================================================
// The mirror: what the chart suggests vs how they actually played
// Every score is −1 (careful/slow/steady) … +1 (bold/fast/reactive)
// =====================================================================
const clamp1 = v => Math.max(-1, Math.min(1, v));
const wScore = e => ({ fire: 1, air: 0.4, earth: -1, water: -0.3 }[e] || 0);
function chartLeans(a) {
  const d = a.deep, w = a.west, r = d ? d.roles : null, tot = r ? Object.values(r).reduce((x, y) => x + y, 0) || 1 : 1;
  const share = k => (r ? r[k] / tot : 0.2);
  const elS = k => (d ? d.el[k] / d.total : 0.2);
  return {
    risk: clamp1((w ? wScore(w.mars.el) * 0.35 + wScore(w.sun.el) * 0.15 : 0) + (elS('fire') - 0.2) * 1.5 + (share('wealth') + share('power') * 0.5 - share('resource') - 0.2) * 1.2 + (d && d.strength === 'strong' ? 0.15 : d && d.strength === 'weak' ? -0.15 : 0)),
    emotion: clamp1((w ? ({ water: 0.6, fire: 0.4, air: -0.5, earth: -0.6 }[w.moon.el]) * 0.6 : 0) + (r ? ((d.gods['劫财'] || 0) + (d.gods['伤官'] || 0)) / tot * 1.6 - 0.25 : 0)),
    speed: clamp1((w ? ({ fire: 0.8, air: 0.2, water: 0.1, earth: -0.8 }[w.mercury.el]) * 0.6 : 0) + (share('output') - share('resource')) * 1.5),
    protect: clamp1((share('resource') - 0.2) * 2 + (elS('earth') - 0.2) * 1.5 + (w ? ({ earth: 0.5, water: 0.3, air: 0, fire: -0.5 }[w.saturn.el]) * 0.4 : 0)),
    follow: clamp1((r ? ((d.gods['比肩'] || 0) - (d.gods['劫财'] || 0) * 0.5) / tot * 2 : 0) + (w ? ({ air: 0.4, water: 0.3, earth: 0, fire: -0.4 }[w.sun.el]) * 0.5 : 0) - (share('output') - 0.2))
  };
}
function gameLeans(rows, ga) {
  return {
    risk: clamp1(((ga.avgStake || 0) - 10) / 10 * 0.6 + ((ga.longshot || 0) - 35) / 50 * 0.6),
    emotion: ga.afterLoss != null ? clamp1(ga.afterLoss / 8 + (ga.chase || 0) * 0.25) : null,
    speed: ga.speed != null ? clamp1((12 - ga.speed) / 8) : null,
    protect: clamp1(((ga.worthIns || 0) - (ga.worthSkip || 0)) * 0.35 + (ga.saved ? 0.4 : 0) - (ga.borrowed ? 0.3 : 0) - ((ga.passRate || 0) > 50 ? -0.2 : 0)),
    follow: ga.conformity != null && rows.filter(r => r.popular && betTotal(r.bets) > 0).length >= 4 ? clamp1((ga.conformity - 45) / 35) : null
  };
}
const leanWord = (k, v) => {
  const W = {
    risk: [['hati-hati', 'careful'], ['seimbang', 'balanced'], ['berani', 'bold']],
    emotion: [['tenang', 'calm'], ['cukup tenang', 'fairly calm'], ['reaktif', 'reactive']],
    speed: [['teliti & pelan', 'careful & slow'], ['sedang', 'moderate'], ['cepat', 'fast']],
    protect: [['jarang berlindung', 'rarely protects'], ['secukupnya', 'when needed'], ['suka berlindung', 'likes protection']],
    follow: [['mandiri', 'independent'], ['kadang ikut', 'sometimes follows'], ['ikut kelompok', 'goes with the group']]
  }[k];
  return L2(v > 0.25 ? W[2] : v < -0.25 ? W[0] : W[1]);
};

function mirrorRows(astro, rows, ga) {
  const ch = chartLeans(astro), gm = gameLeans(rows, ga), f = rows.length ? storyFacts(rows) : {};
  const d = astro.deep, w = astro.west;
  const R = [];
  const add = (key, icon, title, chartWhy, gameWhy, q) => {
    const band = v => v > 0.25 ? 1 : v < -0.25 ? -1 : 0;
    const gap = gm[key] == null ? null : Math.abs(band(ch[key]) - band(gm[key]));
    const verdict = gap == null ? 'none' : gap === 0 ? 'same' : gap === 1 ? 'part' : 'diff';
    R.push({ key, icon, title, chart: chartWhy, game: gameWhy, verdict, q, c: ch[key], g: gm[key] });
  };
  // 1. courage with risk
  add('risk', '🔥', LX('Keberanian mengambil risiko', 'Courage with risk'),
    fill(LX('Peta lahir: {l}. {why}', 'Chart: {l}. {why}'), { l: leanWord('risk', ch.risk), why: [w ? fill(LX('Mars di {s} ({e})', 'Mars in {s} ({e})'), { s: signName(w.mars.name), e: L2(PLANET_EL.mars[w.mars.el]) }) : '', d ? fill(LX('peran terkuat {r}', 'strongest role {r}'), { r: L2(ROLE[d.topRole].n) }) : ''].filter(Boolean).join(' • ') }),
    fill(LX('Di game: {l} — rata-rata {s}% modal per ronde{x}.', 'In the game: {l} — on average {s}% of capital per round{x}.'), { l: leanWord('risk', gm.risk), s: Math.round(ga.avgStake || 0), x: f.maxStake ? fill(LX(', terbesar {p}% di ronde {r}', ', biggest {p}% in round {r}'), { p: f.maxStake.pct, r: f.maxStake.r }) : '' }),
    LX('Apakah keberanian (atau kehati-hatian) hari ini memang diri{mu}, atau karena suasana permainan?', 'Was today\'s courage (or caution) really you, or the mood of the game?'));
  // 2. reaction after a loss (feelings)
  add('emotion', '🌊', LX('Reaksi setelah kalah', 'Reaction after a loss'),
    fill(LX('Peta lahir: {l}. {why}', 'Chart: {l}. {why}'), { l: leanWord('emotion', ch.emotion), why: w ? fill(LX('Bulan di {s} — {e}', 'Moon in {s} — {e}'), { s: signName(w.moon.name), e: L2(PLANET_EL.moon[w.moon.el]) }) : '' }),
    ga.afterLoss != null ? fill(LX('Di game: {l} — setelah kalah, investasi rata-rata berubah {v}{x}.', 'In the game: {l} — after a loss your stake changed by {v} on average{x}.'), { l: leanWord('emotion', gm.emotion), v: (ga.afterLoss > 0 ? '+' : '') + ga.afterLoss.toFixed(1) + LX('% modal', '% of capital'), x: f.chase ? fill(LX(' (contoh: ronde {r})', ' (e.g. round {r})'), { r: f.chase.r }) : '' }) : LX('Di game: belum cukup kekalahan untuk dibaca.', 'In the game: not enough losses to read.'),
    LX('Saat kecewa, apa yang biasanya {k} lakukan di 5 menit pertama?', 'When disappointed, what do you usually do in the first 5 minutes?'));
  // 3. thinking speed
  add('speed', '🧠', LX('Cara berpikir', 'Way of thinking'),
    fill(LX('Peta lahir: {l}. {why}', 'Chart: {l}. {why}'), { l: leanWord('speed', ch.speed), why: [w ? fill(LX('Merkurius di {s} ({e})', 'Mercury in {s} ({e})'), { s: signName(w.mercury.name), e: L2(PLANET_EL.mercury[w.mercury.el]) }) : '', d ? (d.roles.output >= d.roles.resource
      ? fill(LX('peran "{a}" lebih kuat dari "{b}" — cenderung langsung bertindak', 'the "{a}" role outweighs "{b}" — tends to act straight away'), { a: L2(ROLE.output.n), b: L2(ROLE.resource.n) })
      : fill(LX('peran "{a}" lebih kuat dari "{b}" — cenderung menimbang dulu', 'the "{a}" role outweighs "{b}" — tends to weigh things first'), { a: L2(ROLE.resource.n), b: L2(ROLE.output.n) })) : ''].filter(Boolean).join(' • ') }),
    ga.speed != null ? fill(LX('Di game: {l} — rata-rata mengunci dalam {s} detik{x}.', 'In the game: {l} — usually locked in within {s} seconds{x}.'), { l: leanWord('speed', gm.speed), s: Math.round(ga.speed), x: ga.timeouts ? fill(LX(', {n} kali waktu habis', ', time ran out {n} times'), { n: ga.timeouts }) : '' }) : LX('Di game: waktu berpikir tidak tercatat.', 'In the game: thinking time not recorded.'),
    LX('Keputusan mana yang paling baik {k} ambil dengan cepat, dan mana yang sebaiknya pelan?', 'Which decisions do you make best quickly, and which slowly?'));
  // 4. protection
  add('protect', '🛡', LX('Sikap pada perlindungan', 'Attitude to protection'),
    fill(LX('Peta lahir: {l}. {why}', 'Chart: {l}. {why}'), { l: leanWord('protect', ch.protect), why: [d ? fill(LX('peran "{r}" {v}', 'the "{r}" role is {v}'), { r: L2(ROLE.resource.n), v: d.roles.resource / (Object.values(d.roles).reduce((x, y) => x + y, 0) || 1) > 0.25 ? LX('menonjol', 'strong') : LX('tidak menonjol', 'modest') }) : '', w ? fill(LX('Saturnus di {s}', 'Saturn in {s}'), { s: signName(w.saturn.name) }) : ''].filter(Boolean).join(' • ') }),
    fill(LX('Di game: {l} — membeli asuransi {n}× ({a}× saat krisis cukup mungkin, {c}× saat peluangnya kecil), melewatkannya {b}× saat krisis cukup mungkin{x}.', 'In the game: {l} — bought insurance {n}× ({a}× when a crisis was fairly likely, {c}× when the chance was small), skipped it {b}× when a crisis was fairly likely{x}.'),
      { l: leanWord('protect', gm.protect), n: rows.filter(r => Object.values(r.insurance || {}).some(Boolean)).length, a: ga.worthIns || 0, c: ga.cheapIns || 0, b: ga.worthSkip || 0, x: ga.saved && ga.borrowed ? LX(', menabung, dan meminjam', ', saved and borrowed') : ga.saved ? LX(', dan menabung', ', and saved') : ga.borrowed ? LX(', dan meminjam', ', and borrowed') : '' }),
    LX('Apa "payung" yang {k} punya untuk hari hujan — di uang, kesehatan, atau hubungan?', 'What "umbrella" do you have for rainy days — in money, health or relationships?'));
  // 5. own way vs the group
  add('follow', '👥', LX('Ikut kelompok atau jalan sendiri', 'Group or own way'),
    fill(LX('Peta lahir: {l}. {why}', 'Chart: {l}. {why}'), { l: leanWord('follow', ch.follow), why: [w ? fill(LX('Matahari di {s} ({e})', 'Sun in {s} ({e})'), { s: signName(w.sun.name), e: L2(PLANET_EL.sun[w.sun.el]) }) : '', d ? fill(LX('unsur "Teman setara" {a}, "Saingan" {b}', '"Equal friend" {a}, "Rival" {b}'), { a: (d.gods['比肩'] || 0) >= 1 ? LX('ada', 'present') : LX('sedikit', 'little'), b: (d.gods['劫财'] || 0) >= 1 ? LX('ada', 'present') : LX('sedikit', 'little') }) : ''].filter(Boolean).join(' • ') }),
    ga.conformity != null ? fill(LX('Di game: {l} — {c}% pilihan sama dengan pilihan terbanyak, dihitung dari {n} ronde yang punya pilihan terbanyak{x}.', 'In the game: {l} — {c}% of picks matched the most popular one, based on {n} rounds that had a clear favourite{x}.'), { l: leanWord('follow', gm.follow), c: Math.round(ga.conformity), n: rows.filter(r => r.popular && betTotal(r.bets) > 0).length, x: f.herd ? fill(LX('; contoh ronde {r}', '; e.g. round {r}'), { r: f.herd.r }) : '' }) : LX('Di game: belum cukup data.', 'In the game: not enough data.'),
    LX('Kapan {k} senang ikut teman, dan kapan {k} ingin memilih sendiri?', 'When do you enjoy going with friends, and when do you want to choose alone?'));
  return R;
}

// =====================================================================
// Render
// =====================================================================
// Plain-language explainer: what BaZi, the Day Master and the five elements are
function baziExplainHtml(dm, V) {
  const en = LANG === 'en';
  const els = ['wood', 'fire', 'earth', 'metal', 'water'];
  const icon = { wood: '🌳', fire: '🔥', earth: '⛰️', metal: '⚙️', water: '💧' };
  const pts = en ? [
    '<b>BaZi</b> ("eight characters") turns your birth date and time into 4 pillars: year, month, day and hour. Each pillar has 2 Chinese characters, so 8 in total.',
    `<b>Day Master</b> is the top character of the <b>Day</b> pillar (the one with the gold frame). BaZi treats it as "you": your basic way of acting. Yours is <b>${esc(elName(dm.el))}</b>.`,
    '<b>Element</b>: BaZi sorts everything into 5 elements. Each has its own style:',
    '<b>Yang</b> means more open and active, <b>Yin</b> means softer and more inward. Neither is better.',
    '<b>How supported</b> tells whether the rest of your chart has many elements that feed your element (strong) or few (weak). Strong is not "better": it only shows which side may need balance.'
  ] : [
    '<b>BaZi</b> ("delapan karakter") mengubah tanggal dan jam lahir menjadi 4 pilar: tahun, bulan, hari, dan jam. Tiap pilar punya 2 huruf Tionghoa, jadi semuanya ada 8.',
    `<b>Day Master</b> adalah huruf atas di pilar <b>Hari</b> (yang diberi bingkai emas). Dalam BaZi, inilah "diri{mu}": cara dasar {k} bertindak. Punya{mu}: <b>${esc(elName(dm.el))}</b>.`,
    '<b>Elemen</b>: BaZi membagi segala hal menjadi 5 elemen. Masing-masing punya gaya sendiri:',
    '<b>Yang</b> berarti lebih terbuka dan aktif, <b>Yin</b> lebih halus dan ke dalam. Tidak ada yang lebih baik.',
    '<b>Seberapa didukung</b> menunjukkan apakah elemen lain di peta lahir{mu} banyak "memberi makan" elemen diri{mu} (kuat) atau sedikit (lemah). Kuat bukan berarti lebih baik, hanya menunjukkan sisi mana yang perlu diseimbangkan.'
  ];
  const elList = `<div class="el-explain">${els.map(e => `<div class="${e === dm.el ? 'me' : ''}"><span>${icon[e]} <b>${esc(elName(e))}</b></span><small>${esc(EL_MEAN[e][en ? 1 : 0])}</small></div>`).join('')}</div>
    <div class="muted" style="font-size:12px">${en ? 'They feed each other in a circle: Wood → Fire → Earth → Metal → Water → Wood.' : 'Mereka saling menumbuhkan dalam lingkaran: Kayu → Api → Tanah → Logam → Air → Kayu.'}</div>`;
  return `<details class="how-box ast-explain" open><summary>💡 ${en ? 'What are the Day Master and the elements?' : 'Apa itu Day Master dan Elemen?'}</summary>
    <ul><li>${V(pts[0])}</li><li>${V(pts[1])}</li><li>${V(pts[2])}${elList}</li><li>${V(pts[3])}</li><li>${V(pts[4])}</li></ul></details>`;
}

function astroHtml(a, rows = [], ga = null, audience = 'adult') {
  if (!a) return '';
  const b = a.bazi, d = a.deep, w = a.west, en = LANG === 'en';
  ga = ga || analyzeDeep(rows);
  const V = s => (typeof voice === 'function' ? voice(s, audience) : s);
  let html = `<div class="astro">`;
  html += `<div class="muted" style="font-size:12px;font-weight:700;margin-bottom:8px">${esc(a.city || '—')} • ${esc(tzLabel(a.tz))}${a.tzKnown ? '' : (en ? ' (assumed)' : ' (asumsi)')} • ${a.time ? esc(a.time) : (en ? 'birth time unknown — hour pillar & ascendant skipped' : 'jam lahir tidak diisi — pilar jam & ascendant dilewati')}</div>`;
  if (b && d) {
    const dm = b.dayMaster, T = DM_TEXT[dm.zh];
    const cols = [['Tahun', 'Year', b.year], ['Bulan', 'Month', b.month], ['Hari', 'Day', b.day]].concat(b.hour ? [['Jam', 'Hour', b.hour]] : []);
    html += `<div class="ast-block bazi"><div class="ast-bh"><span class="ast-tag">BaZi</span>🀄 ${en ? 'Part 1 — BaZi (Chinese calendar)' : 'Bagian 1 — BaZi (kalender Tionghoa)'}</div>
      <div class="ast-src">${esc(V(en ? 'Everything in this part comes from BaZi: your birth date (and time) read with the Chinese calendar.' : 'Semua di bagian ini berasal dari BaZi: tanggal (dan jam) lahir{mu} dibaca dengan kalender Tionghoa.'))}</div>
      <div class="ast-title">${en ? 'Four Pillars' : 'Empat Pilar'}</div>${baziExplainHtml(dm, V)}
      <div class="pillars">${cols.map(([id, e, p]) => `<div class="pil ${p === b.day ? 'dm' : ''}"><div class="pl">${en ? e : id}</div><div class="zh">${p.stem.zh}<br>${p.branch.zh}</div>
        <div class="py">${p.stem.py} ${p.branch.py}</div><div class="pe">${esc(elName(p.stem.el))} / ${esc(elName(p.branch.el))}</div>
        <div class="hid" title="${en ? 'hidden stems' : 'unsur tersembunyi'}">${HIDDEN[p.branch.zh].join(' ')}</div></div>`).join('')}</div>
      <div class="ast-card"><div class="ast-k">${en ? 'Your element (Day Master)' : V('Elemen diri{mu} (Day Master)')}</div>
        <div class="ast-big">${dm.zh} ${esc(T[en ? 1 : 0])} — ${dm.yang ? 'Yang' : 'Yin'} ${esc(elName(dm.el))}</div>
        <div>${esc(V(T[en ? 3 : 2]))}.</div></div>
      <div class="ast-card"><div class="ast-k">${en ? 'How supported is your element?' : V('Seberapa didukung elemen diri{mu}?')}</div>
        <div class="meter3"><span class="${d.strength === 'weak' ? 'on' : ''}">${esc(L2([STRENGTH_TXT.weak[0], STRENGTH_TXT.weak[1]]))}</span><span class="${d.strength === 'balanced' ? 'on' : ''}">${esc(L2([STRENGTH_TXT.balanced[0], STRENGTH_TXT.balanced[1]]))}</span><span class="${d.strength === 'strong' ? 'on' : ''}">${esc(L2([STRENGTH_TXT.strong[0], STRENGTH_TXT.strong[1]]))}</span></div>
        <div>${esc(V(L2([STRENGTH_TXT[d.strength][2], STRENGTH_TXT[d.strength][3]])))} <span class="muted">${d.inSeason ? (en ? '(born in a supportive season)' : '(lahir di musim yang mendukung)') : (en ? '(born outside its season)' : '(lahir di luar musimnya)')}</span></div></div>
      <div class="ast-card"><div class="ast-k">${en ? 'Five elements (incl. hidden ones)' : 'Lima elemen (termasuk yang tersembunyi)'}</div>
        <div class="elbars">${Object.entries(d.el).map(([e, n]) => `<div class="elb"><span>${esc(elName(e))}</span><i style="width:${Math.min(100, n / d.total * 100 * 2.2)}%" class="el-${e}"></i><b>${n.toFixed(1)}</b></div>`).join('')}</div>
        <div>${fill(LX('Paling kuat: <b>{a}</b> — {am}. Paling sedikit: <b>{b}</b> — {bm}{x}.', 'Strongest: <b>{a}</b> — {am}. Weakest: <b>{b}</b> — {bm}{x}.'), { a: esc(elName(d.topEl)), am: esc(L2(EL_MEAN[d.topEl])), b: esc(elName(d.lowEl)), bm: esc(L2(EL_MEAN[d.lowEl])), x: d.lowVal < 0.6 ? LX(' (mungkin sisi yang perlu dilatih)', ' (perhaps a side worth practising)') : '' })}</div></div>
      <div class="ast-card"><div class="ast-k">${en ? 'Five roles in your chart' : V('Lima "peran" dalam peta lahir{mu}')}</div>
        <div class="roles">${Object.entries(d.roles).sort((x, y) => y[1] - x[1]).map(([k, v]) => `<div class="role ${k === d.topRole ? 'top' : ''}"><span>${ROLE[k].icon} ${esc(L2(ROLE[k].n))}</span><i style="width:${Math.min(100, v / (Object.values(d.roles).reduce((x, y) => x + y, 0) || 1) * 100 * 1.8)}%"></i></div>`).join('')}</div>
        <div>${fill(LX('Peran paling menonjol: <b>{r}</b> — {d}. Unsur terkuat: {g} ({s}).', 'Most visible role: <b>{r}</b> — {d}. Strongest piece: {g} ({s}).'), { r: esc(L2(ROLE[d.topRole].n)), d: esc(L2(ROLE[d.topRole].d)), g: d.topGod || '', s: esc(d.topGod ? L2(TG_SIMPLE[d.topGod]) : '') })}</div>
        <div class="muted" style="font-size:12px;margin-top:4px">${fill(LX('Menurut BaZi, keseimbangan datang dari elemen {h}.', 'In BaZi, balance comes from {h}.'), { h: d.helpful.map(e => elName(e)).join(LX(' dan ', ' and ')) })}</div></div>
      <p class="muted" style="font-size:12px">${en ? 'Year animal' : 'Shio'}: ${esc(L2(b.zodiac.an))}</p>${astroMoreHtml(a, rows, ga, V, 'bazi')}</div>`;
  }
  if (w) {
    const keys = ['sun', 'moon', 'mercury', 'venus', 'mars', 'jupiter', 'saturn'].concat(w.asc ? ['asc'] : []);
    const bal = { fire: 0, earth: 0, air: 0, water: 0 };
    keys.forEach(k => { if (w[k]) bal[w[k].el] += (k === 'sun' || k === 'moon' || k === 'asc') ? 2 : 1; });
    const topW = Object.entries(bal).sort((x, y) => y[1] - x[1])[0][0];
    html += `<div class="ast-block west"><div class="ast-bh"><span class="ast-tag">Astro</span>✨ ${en ? 'Part 2 — Western astrology (planet positions)' : 'Bagian 2 — Astrologi Barat (posisi planet)'}</div>
    <div class="ast-src">${esc(V(en ? 'Everything in this part comes from Western astrology: where the Sun, Moon and planets were when you were born. It uses 4 elements (fire, earth, air, water), not the 5 of BaZi.' : 'Semua di bagian ini berasal dari astrologi Barat: posisi Matahari, Bulan, dan planet saat {k} lahir. Elemennya ada 4 (api, tanah, udara, air), berbeda dari 5 elemen BaZi.'))}</div>
    <div class="ast-title">${en ? 'Your planets' : esc(V('Planet-planet{mu}'))}</div><div class="planets">${keys.filter(k => w[k]).map(k => {
      const s = w[k];
      return `<div class="pln"><b>${esc(L2(PLANET_ROLE[k]))}:</b> ${esc(signName(s.name))} ${s.deg}° ${k === 'moon' && s.uncertain ? (en ? '(± birth time)' : '(± jam lahir)') : ''}<br><span class="muted">${esc(L2(PLANET_EL[k][s.el]))}</span></div>`;
    }).join('')}</div>
    <div class="ast-card"><div class="ast-k">${en ? 'Element balance' : 'Keseimbangan elemen'}</div>
      <div class="elbars">${Object.entries(bal).map(([e, n]) => `<div class="elb"><span>${esc(L2(W_EL[e]))}</span><i style="width:${n * 9}%" class="el-${{ fire: 'fire', earth: 'earth', air: 'metal', water: 'water' }[e]}"></i><b>${n}</b></div>`).join('')}</div>
      <div>${fill(LX('Paling banyak: <b>{e}</b> — {m}.', 'Most present: <b>{e}</b> — {m}.'), { e: esc(L2(W_EL[topW])), m: esc(L2({ fire: ['semangat dan keberanian', 'energy and courage'], earth: ['kestabilan dan hal yang nyata', 'stability and tangible things'], air: ['ide, percakapan, dan strategi', 'ideas, conversation and strategy'], water: ['perasaan dan intuisi', 'feelings and intuition'] }[topW])) })}</div></div>${astroMoreHtml(a, rows, ga, V, 'astro')}</div>`;
  }
  html += `<details class="how-box"><summary>ℹ️ ${en ? 'How this analysis works' : 'Cara kerja analisa ini'}</summary><ul>${(en ? [
      'Birth chart: planet positions are calculated astronomically (Astronomy Engine); the BaZi pillars follow the traditional calendar rules (Li Chun, 24 solar terms, hidden stems, Ten Gods).',
      'Meanings: short summaries of traditional associations (e.g. Mercury = thinking, Moon = feelings, Mars = action). They are not based on scientific research — studies have not found that charts predict personality or decisions.',
      'Game behaviour: measured from real choices — stake size, reaction after a loss, decision time, insurance versus the real crisis chance, following the crowd. These measures come from decision science and behavioural finance.',
      'Mirror: the app turns the chart and the game into five scores (careful … bold) with fixed formulas and compares them: same band = matches, one band apart = partly, opposite = different.',
      'This BaZi/astro section is calculated without AI: the same data always gives the same result. Only if the host turns on the optional AI story (and you consent) is a summary sent to the AI — without your name, birth date, time or city.',
      'Use it as a question, not a verdict: "Which one describes you better — the chart or how you played today?"'
    ] : [
      'Peta lahir: posisi planet dihitung secara astronomi (Astronomy Engine); pilar BaZi mengikuti aturan kalender tradisional (Li Chun, 24 titik musim, unsur tersembunyi, Ten Gods).',
      'Arti: ringkasan asosiasi tradisional (mis. Merkurius = cara berpikir, Bulan = perasaan, Mars = bertindak). Bukan hasil penelitian ilmiah — penelitian tidak menemukan bahwa peta lahir meramalkan kepribadian atau keputusan.',
      'Perilaku di game: diukur dari pilihan nyata — besar investasi, reaksi setelah kalah, waktu berpikir, asuransi dibanding peluang krisis, ikut pilihan terbanyak. Ukuran ini berasal dari ilmu keputusan dan keuangan perilaku.',
      'Cermin: aplikasi mengubah peta lahir dan perilaku game menjadi lima skor (hati-hati … berani) dengan rumus tetap, lalu membandingkannya: kategori sama = selaras, beda satu = sebagian, berlawanan = berbeda.',
      'Bagian BaZi/Astro ini dihitung tanpa AI: data yang sama selalu menghasilkan analisa yang sama. Hanya jika host menyalakan cerita AI (dan peserta setuju), ringkasannya dikirim ke AI — tanpa nama, tanggal, jam, atau kota lahir.',
      'Gunakan sebagai pertanyaan, bukan vonis: "Mana yang lebih menggambarkan dirimu — peta lahir atau caramu bermain hari ini?"'
    ]).map(x => `<li>${esc(V(x.replace('dirimu', 'diri{mu}').replace('caramu', 'cara{mu}')))}</li>`).join('')}</ul></details>`;
  html += `<div class="muted" style="font-size:11px;margin-top:8px">${en
    ? 'BaZi & astrology are shown as a mirror for reflection, not as a scientific prediction. Your choices matter more than your chart.'
    : V('BaZi & astrologi ditampilkan sebagai cermin untuk refleksi, bukan prediksi ilmiah. Pilihan{mu} lebih menentukan daripada peta lahir{mu}.')}</div></div>`;
  return html;
}

// =====================================================================
// Deeper reading (plain language): the years ahead, balancing elements,
// money style in BaZi and in Western astrology. Works without a birth time.
// =====================================================================
const EL_ICON = { wood: '🌳', fire: '🔥', earth: '⛰️', metal: '⚙️', water: '💧' };
const CLASH = { '子': '午', '午': '子', '丑': '未', '未': '丑', '寅': '申', '申': '寅', '卯': '酉', '酉': '卯', '辰': '戌', '戌': '辰', '巳': '亥', '亥': '巳' };
const COMBINE = { '子': '丑', '丑': '子', '寅': '亥', '亥': '寅', '卯': '戌', '戌': '卯', '辰': '酉', '酉': '辰', '巳': '申', '申': '巳', '午': '未', '未': '午' };
const YEAR_ROLE = {
  peer: ['Tahun teman dan saingan. Banyak orang di sekitar{mu} mengejar hal yang sama. Bagus untuk kerja sama, tapi hati-hati ikut-ikutan saat memakai {cash}.', 'A year of peers and rivals. Many people around you chase the same things. Good for teamwork, but careful not to copy others when spending {cash}.'],
  output: ['Tahun ide dan ekspresi. Cocok untuk mencoba hal baru dan menunjukkan karya{mu}. Hati-hati belanja hanya karena ingin senang.', 'A year of ideas and expression. Good for trying new things and showing your work. Careful with spending just to feel good.'],
  wealth: ['Tahun uang dan peluang. Peluang lebih mudah terlihat. Pilih yang benar-benar {k} pahami, tidak perlu semua diambil.', 'A year of money and opportunity. Chances are easier to spot. Pick the ones you truly understand; you don\'t need to take them all.'],
  power: ['Tahun aturan dan tanggung jawab. Tugas di {work} bisa bertambah. Jadwal dan disiplin akan sangat membantu.', 'A year of rules and responsibility. Tasks at {work} may grow. A schedule and discipline will help a lot.'],
  resource: ['Tahun belajar dan dukungan. Waktu yang baik untuk belajar, menabung, dan minta nasihat, bukan untuk nekat.', 'A year of learning and support. A good time to learn, save and ask for advice, not to take big risks.']
};
const HABITS = {
  wood: [['Buat rencana kecil tiap minggu, misalnya target tabungan.', 'Make a small weekly plan, such as a savings target.'], ['Pelajari satu hal baru setiap minggu.', 'Learn one new thing every week.'], ['Jalan-jalan di taman atau rawat tanaman.', 'Walk in a park or look after a plant.']],
  fire: [['Ceritakan rencana{mu} ke teman sebelum memutuskan.', 'Talk your plan through with a friend before deciding.'], ['Olahraga pagi dan kena sinar matahari.', 'Exercise in the morning and get some sunlight.'], ['Rayakan kemajuan kecil, bukan hanya hasil besar.', 'Celebrate small progress, not only big wins.']],
  earth: [['Sisihkan tabungan dulu, baru belanja.', 'Put savings aside first, then spend.'], ['Jaga jam tidur dan makan yang teratur.', 'Keep regular sleep and meal times.'], ['Catat pengeluaran setiap hari.', 'Write down what you spend each day.']],
  metal: [['Buat aturan sendiri, misalnya paling banyak 10% untuk coba-coba.', 'Set your own rule, such as at most 10% for trying things out.'], ['Rapikan meja, tas, atau dompet.', 'Tidy your desk, bag or wallet.'], ['Selesaikan satu tugas sebelum mulai yang lain.', 'Finish one task before starting the next.']],
  water: [['Beri jeda satu malam sebelum keputusan besar.', 'Sleep on big decisions for one night.'], ['Minum air yang cukup dan istirahat.', 'Drink enough water and rest.'], ['Dengarkan dulu sebelum bicara.', 'Listen first before speaking.']]
};
const VENUS_MONEY = { fire: ['suka memakai uang untuk pengalaman seru dan hadiah', 'likes spending on fun experiences and gifts'], earth: ['suka barang nyata yang awet, dan senang melihat tabungan bertambah', 'likes real, lasting things and enjoys watching savings grow'], air: ['suka memakai uang untuk bertemu orang dan belajar', 'likes spending on meeting people and learning'], water: ['memakai uang untuk orang tersayang dan rasa aman', 'spends on loved ones and on feeling safe'] };
const JUP_MONEY = { fire: ['lewat keberanian mencoba hal baru', 'by daring to try new things'], earth: ['lewat sabar dan konsisten, sedikit demi sedikit', 'through patience and consistency, bit by bit'], air: ['lewat belajar dan punya banyak teman', 'through learning and a wide circle of friends'], water: ['lewat membantu dan memahami orang lain', 'by helping and understanding others'] };
const SAT_MONEY = { fire: ['belajar menunggu sebelum membeli', 'learning to wait before buying'], earth: ['sudah cenderung hemat, jangan sampai terlalu takut memakai uang', 'already thrifty; careful not to be too afraid to spend'], air: ['butuh aturan uang yang jelas dan tertulis', 'needs clear, written money rules'], water: ['jangan belanja karena perasaan sedang naik turun', 'avoid spending when your mood swings'] };
const HOUSE2_MONEY = { fire: ['menghasilkan uang lewat inisiatif dan keberanian', 'earns through initiative and courage'], earth: ['menghasilkan uang lewat kerja yang tekun dan menyimpannya dengan baik', 'earns through steady work and keeps it well'], air: ['menghasilkan uang lewat ide, bicara, dan jaringan', 'earns through ideas, talking and networks'], water: ['menghasilkan uang lewat kepedulian dan intuisi', 'earns through care and intuition'] };

// 大运: 10-year luck pillars. Direction: yang year + male or yin year + female → forward, else backward.
// Start age = days to the next (or from the previous) month boundary ÷ 3.
function computeLuck(dateStr, timeStr, offset, b, gender) {
  if (typeof Astronomy === 'undefined') return null;
  const [y, m, d] = dateStr.split('-').map(Number);
  const [hh, mm] = timeStr ? timeStr.split(':').map(Number) : [12, 0];
  const t = new Date(Date.UTC(y, m - 1, d, hh - offset, mm));
  const sunLon = Astronomy.SunPosition(t).elon;
  const fwd = (b.year.stem.yang ? 1 : 0) === (gender === 'm' ? 1 : 0);
  // month boundaries sit at 15°, 45°, 75° … (315° = Li Chun)
  const k = Math.floor((((sunLon - 15) % 360) + 360) % 360 / 30);
  let days;
  if (fwd) {
    const target = (15 + (k + 1) * 30) % 360;
    const hit = Astronomy.SearchSunLongitude(target, t, 40);
    days = hit ? (hit.date - t) / 864e5 : 15;
  } else {
    const target = (15 + k * 30) % 360;
    const hit = Astronomy.SearchSunLongitude(target, new Date(t.getTime() - 35 * 864e5), 40);
    days = hit ? (t - hit.date) / 864e5 : 15;
  }
  const startAge = Math.max(1, Math.round(days / 3));
  const si = STEMS.findIndex(s => s.zh === b.month.stem.zh), bi = BRANCHES.findIndex(x => x.zh === b.month.branch.zh);
  const list = [];
  for (let i = 1; i <= 8; i++) {
    const step = fwd ? i : -i;
    list.push({ p: pillar(si + step, bi + step), age: startAge + (i - 1) * 10, year: y + startAge + (i - 1) * 10 });
  }
  return { fwd, startAge, list };
}

function baziYearNow() {
  const now = new Date(), y = now.getFullYear();
  // the BaZi year starts around 4 February (Li Chun)
  return (now.getMonth() === 0 || (now.getMonth() === 1 && now.getDate() < 4)) ? y - 1 : y;
}

function astroMoreHtml(a, rows, ga, V, part) {
  const b = a.bazi, d = a.deep, w = a.west, en = LANG === 'en';
  const T = (id, e) => V(en ? e : id);
  const sec = (icon, title, sub, body) => `<details class="acc-sub ast-more"><summary>${icon} ${esc(title)}<span class="acc-k">${esc(sub)}</span></summary><div class="acc-b">${body}</div></details>`;
  let out = '';
  if (b && d && part !== 'astro') {
    const dm = b.dayMaster;
    // 1. The years ahead
    const y0 = baziYearNow();
    const years = [y0, y0 + 1, y0 + 2].map(y => {
      const p = pillar((y - 4) % 10, (y - 4) % 12);
      const [role] = tenGod(dm, p.stem);
      const els = [p.stem.el, p.branch.el];
      const helps = els.some(e => d.helpful.includes(e));
      const clash = CLASH[b.day.branch.zh] === p.branch.zh, comb = COMBINE[b.day.branch.zh] === p.branch.zh;
      const notes = [];
      notes.push(helps
        ? T('Elemen tahun ini membantu peta lahir{mu} lebih seimbang.', 'This year\'s elements help balance your chart.')
        : T('Elemen tahun ini tidak banyak menyeimbangkan, jadi jaga ritme dan jangan memaksakan diri.', 'This year\'s elements don\'t balance much, so keep a steady pace and don\'t push too hard.'));
      if (clash) notes.push(T('Tahun ini "bertabrakan" dengan pilar Hari{mu}: biasanya tanda banyak perubahan. Siapkan rencana cadangan.', 'This year "clashes" with your Day pillar: often a sign of change. Keep a backup plan.'));
      if (comb) notes.push(T('Tahun ini "bergandengan" dengan pilar Hari{mu}: biasanya mudah mendapat teman dan kerja sama.', 'This year "pairs up" with your Day pillar: often easier to find friends and partners.'));
      return `<div class="yr ${y === y0 ? 'now' : ''}"><div class="yr-h"><b>${y}</b> ${p.stem.zh}${p.branch.zh} <span class="muted">${EL_ICON[p.stem.el]} ${esc(elName(p.stem.el))} • ${EL_ICON[p.branch.el]} ${esc(elName(p.branch.el))} • ${esc(L2(p.branch.an))}</span>${y === y0 ? ` <span class="yr-tag">${en ? 'this year' : 'tahun ini'}</span>` : ''}</div>
        <div>${ROLE[role].icon} ${esc(V(L2(YEAR_ROLE[role])))}</div><div class="muted">${esc(notes.join(' '))}</div></div>`;
    }).join('');
    out += sec('📅', en ? 'Your years ahead' : 'Tahun-tahun ke depan', en ? 'this year and the next 2' : 'tahun ini dan 2 tahun berikutnya',
      `<p class="muted">${esc(T('Setiap tahun punya elemennya sendiri. BaZi membaca bagaimana elemen tahun itu bertemu dengan elemen diri{mu} (Day Master).', 'Every year has its own elements. BaZi reads how that year\'s elements meet your own element (Day Master).'))}</p>${years}
       ${a.luck ? '' : `<p class="muted" style="font-size:12px">${esc(T('Pilar keberuntungan 10 tahunan tampil bila jenis kelamin diisi saat bergabung, karena arah hitungannya bergantung pada itu.', 'The 10-year luck pillars show when gender is filled in on joining, because their direction depends on it.'))}</p>`}`);
    // 1b. 10-year luck pillars (only when gender was given)
    if (a.luck) {
      const by = a.luck.list[0].year - a.luck.list[0].age;
      const nowAge = new Date().getFullYear() - by;
      const cur = a.luck.list.findIndex((x, i) => nowAge >= x.age && (i === a.luck.list.length - 1 || nowAge < a.luck.list[i + 1].age));
      const rows = a.luck.list.map((x, i) => {
        const [role] = tenGod(dm, x.p.stem);
        const helps = [x.p.stem.el, x.p.branch.el].some(e => d.helpful.includes(e));
        return `<div class="lk ${i === cur ? 'now' : ''}"><div class="lk-age">${x.age}–${x.age + 9}<small>${x.year}–${x.year + 9}</small></div>
          <div class="lk-zh">${x.p.stem.zh}${x.p.branch.zh}</div>
          <div class="lk-t">${ROLE[role].icon} ${esc(L2(ROLE[role].n))}${helps ? ' <span class="lk-ok">' + (en ? 'balancing' : 'menyeimbangkan') + '</span>' : ''}${i === cur ? ` <span class="yr-tag">${en ? 'now' : 'sekarang'}</span>` : ''}</div></div>`;
      }).join('');
      const c = cur >= 0 ? a.luck.list[cur] : null;
      const curTxt = c ? (() => {
        const [role] = tenGod(dm, c.p.stem);
        const helps = [c.p.stem.el, c.p.branch.el].some(e => d.helpful.includes(e));
        return `<div class="ast-card"><div class="ast-k">${esc(T('Masa 10 tahun{mu} sekarang', 'Your current 10-year period'))} (${c.year}–${c.year + 9})</div>
          ${ROLE[role].icon} ${esc(fill(T('Masa "{n}": {d}.', 'A "{n}" period: {d}.'), { n: L2(ROLE[role].n), d: L2(ROLE[role].d) }))}
          ${esc(helps ? T('Elemennya membantu peta lahir{mu} lebih seimbang, jadi ini masa yang cukup mendukung.', 'Its elements help balance your chart, so this is a fairly supportive period.') : T('Elemennya tidak banyak menyeimbangkan, jadi kebiasaan dari elemen penyeimbang akan sangat membantu.', 'Its elements don\'t balance much, so habits from your balancing elements help a lot.'))}</div>`;
      })() : '';
      out += sec('🗓️', en ? '10-year luck pillars' : 'Pilar keberuntungan 10 tahunan', fill(en ? 'starting at age {a}' : 'mulai usia {a}', { a: a.luck.startAge }),
        `<p class="muted">${esc(T('Dalam BaZi, hidup dibagi menjadi masa-masa 10 tahun. Tiap masa punya "musim" sendiri yang mewarnai suasana hidup{mu}. Ini bukan ramalan pasti, hanya gambaran suasana.', 'In BaZi, life is split into 10-year periods. Each has its own "season" that colours your life. It isn\'t a fixed prediction, just a picture of the mood.'))}</p>
         ${curTxt}<div class="lk-list">${rows}</div>
         <p class="muted" style="font-size:12px">${esc(a.time ? T('Usia mulai dihitung dari jarak hari lahir ke pergantian musim terdekat.', 'The starting age comes from the days between birth and the nearest change of season.') : T('Jam lahir tidak diisi, jadi usia mulai bisa bergeser sekitar setengah tahun.', 'No birth time was given, so the starting age may shift by about half a year.'))}</p>`);
    }

    // 2. Balancing elements and habits
    const hel = d.helpful.slice(0, 2);
    out += sec('🌿', en ? 'Elements that balance you' : 'Elemen penyeimbang', hel.map(e => elName(e)).join(' + '),
      `<p>${esc(T('Elemen penyeimbang adalah elemen yang membuat peta lahir{mu} lebih seimbang. Ini bukan jimat. Anggap saja sebagai kebiasaan kecil yang bisa dicoba.', 'Balancing elements are the ones that make your chart more even. They are not a charm; think of them as small habits worth trying.'))}</p>
       <p class="muted">${esc(d.strength === 'strong' ? T('Elemen diri{mu} sudah kuat, jadi yang menyeimbangkan adalah elemen yang menyalurkan tenaga itu.', 'Your element is already strong, so balance comes from elements that channel that energy.')
         : d.strength === 'weak' ? T('Elemen diri{mu} kurang didukung, jadi yang menyeimbangkan adalah elemen yang menguatkan dan menemani.', 'Your element lacks support, so balance comes from elements that strengthen and accompany it.')
         : T('Peta lahir{mu} cukup seimbang, jadi yang paling membantu adalah elemen yang paling sedikit.', 'Your chart is fairly balanced, so the scarcest element helps most.'))}</p>
       ${hel.map(e => `<div class="hab"><b>${EL_ICON[e]} ${esc(elName(e))}</b> <span class="muted">(${esc(L2(EL_MEAN[e]))})</span><ul>${HABITS[e].map(h => `<li>${esc(V(L2(h)))}</li>`).join('')}</ul></div>`).join('')}`);

    // 3. Money style in BaZi vs the game
    const tot = Object.values(d.roles).reduce((x, y) => x + y, 0) || 1;
    const wShare = d.roles.wealth / tot, steady = d.gods['正财'] || 0, windfall = d.gods['偏财'] || 0, rob = d.gods['劫财'] || 0;
    const pts = [];
    pts.push(wShare > 0.25 ? T('Peran "Uang & peluang" menonjol: {k} cepat melihat peluang.', 'The "Money & opportunity" role stands out: you spot chances quickly.')
      : wShare < 0.12 ? T('Peran "Uang & peluang" kecil: uang bukan pendorong utama{mu}, ada hal lain yang lebih menggerakkan.', 'The "Money & opportunity" role is small: money isn\'t your main driver; other things move you more.')
      : T('Peran "Uang & peluang" sedang: uang penting, tapi bukan segalanya.', 'The "Money & opportunity" role is moderate: money matters, but it isn\'t everything.'));
    if (steady + windfall > 0) pts.push(steady >= windfall
      ? T('Lebih condong ke "Penghasilan tetap": cocok dengan menabung rutin dan hasil yang pasti.', 'Leans to "Steady income": suits regular saving and sure results.')
      : T('Lebih condong ke "Peluang tak terduga": tertarik pada hasil besar sekaligus. Bagus untuk berani, tapi perlu batas.', 'Leans to "Windfall": drawn to big results at once. Good for courage, but it needs limits.'));
    if (rob >= 1) pts.push(T('Unsur "Saingan" cukup ada: keputusan uang bisa terpengaruh teman, misalnya ikut membeli atau ikut berinvestasi.', 'The "Rival" piece is present: money decisions can be swayed by friends, such as buying or investing along.'));
    if (wShare > 0.2) pts.push(d.strength === 'weak'
      ? T('Peluang banyak, tapi tenaga{mu} terbatas: pilih sedikit peluang dan jaga modal.', 'Plenty of chances but limited energy: pick a few and protect your capital.')
      : d.strength === 'strong' ? T('Elemen diri{mu} kuat, jadi biasanya sanggup memegang peluang besar.', 'Your element is strong, so you can usually handle big chances.') : '');
    let game = '';
    if (rows && rows.length && ga) {
      const gm = gameLeans(rows, ga), ch = chartLeans(a);
      const band = v => v > 0.25 ? 1 : v < -0.25 ? -1 : 0;
      const same = band(gm.risk) === band(ch.risk);
      const habit = [ga.saved ? T('menabung', 'saved') : '', ga.borrowed ? T('meminjam', 'borrowed') : ''].filter(Boolean).join(T(' dan ', ' and '));
      game = `<div class="ast-card"><div class="ast-k">${esc(T('Dibandingkan dengan cara{mu} bermain', 'Compared with how you played'))}</div>
        ${esc(fill(T('Di game {k} bermain {l}, rata-rata {s}% modal per ronde{h}. ', 'In the game you played {l}, on average {s}% of capital per round{h}. '), { l: leanWord('risk', gm.risk), s: Math.round(ga.avgStake || 0), h: habit ? fill(T(', dan sempat {x}', ', and you {x}'), { x: habit }) : '' }))}
        ${esc(same ? T('Ini selaras dengan gaya uang di peta lahir{mu}.', 'This matches the money style in your chart.') : T('Ini berbeda dari gaya uang di peta lahir{mu}. Menarik untuk direnungkan: mana yang lebih menggambarkan diri{mu}?', 'This differs from the money style in your chart. Worth reflecting on: which one describes you better?'))}</div>`;
    }
    out += sec('💰', en ? 'Money style in BaZi' : 'Gaya uang menurut BaZi', game ? (en ? 'compared with your game' : 'dibandingkan dengan game') : (en ? 'income and spending' : 'penghasilan dan belanja'),
      `<ul>${pts.filter(Boolean).map(x => `<li>${esc(x)}</li>`).join('')}</ul>${game}`);
  }
  // 4. Money style in Western astrology (works without birth time)
  if (part !== 'bazi' && w && w.venus && w.jupiter && w.saturn) {
    const li = [
      fill(T('<b>Venus di {s}</b>: {x}.', '<b>Venus in {s}</b>: {x}.'), { s: esc(signName(w.venus.name)), x: esc(L2(VENUS_MONEY[w.venus.el])) }),
      fill(T('<b>Jupiter di {s}</b>: uang{mu} paling mudah bertumbuh {x}.', '<b>Jupiter in {s}</b>: your money grows best {x}.'), { s: esc(signName(w.jupiter.name)), x: esc(L2(JUP_MONEY[w.jupiter.el])) }),
      fill(T('<b>Saturnus di {s}</b>: pelajaran uang{mu}, {x}.', '<b>Saturn in {s}</b>: your money lesson, {x}.'), { s: esc(signName(w.saturn.name)), x: esc(L2(SAT_MONEY[w.saturn.el])) })
    ];
    let h2 = '';
    if (w.asc) {
      const i = SIGNS.findIndex(s => s[0] === w.asc.name), s2 = SIGNS[(i + 1) % 12];
      li.push(fill(T('<b>Rumah ke-2 di {s}</b> (rumah uang): {x}.', '<b>2nd house in {s}</b> (the money house): {x}.'), { s: esc(signName(s2[0])), x: esc(L2(HOUSE2_MONEY[s2[1]])) }));
    } else {
      h2 = `<p class="muted" style="font-size:12px">${esc(T('Jam lahir tidak diisi, jadi "rumah uang" (rumah ke-2) dilewati. Venus, Jupiter, dan Saturnus bergerak lambat, jadi tetap bisa dibaca dari tanggal lahir saja.', 'No birth time was given, so the "money house" (2nd house) is skipped. Venus, Jupiter and Saturn move slowly, so they can still be read from the birth date alone.'))}</p>`;
    }
    out += sec('🪐', en ? 'Money style in astrology' : 'Gaya uang menurut astrologi', 'Venus • Jupiter • Saturnus'.replace('Saturnus', en ? 'Saturn' : 'Saturnus'),
      `<p class="muted">${esc(T('Dalam astrologi, Venus menunjukkan apa yang {k} hargai, Jupiter cara bertumbuh, dan Saturnus pelajaran tentang batas.', 'In astrology, Venus shows what you value, Jupiter how you grow, and Saturn your lessons about limits.'))}</p>
       <ul>${li.map(x => `<li>${x}</li>`).join('')}</ul>${h2}`);
  }
  if (!out) return '';
  return `<div class="ast-title">🔭 ${part === 'bazi' ? (en ? 'A deeper look (BaZi)' : 'Lebih dalam (BaZi)') : (en ? 'A deeper look (astrology)' : 'Lebih dalam (astrologi)')}</div><div class="muted" style="font-size:12px;margin-bottom:6px">${esc(T('Ketuk tiap bagian untuk membuka.', 'Tap each part to open it.'))}</div>${out}`;
}

// The Mirror stands on its own: it compares the birth chart (BaZi + astrology) with the choices made in the game
function mirrorTitle(audience = 'adult') {
  const V = s => (typeof voice === 'function' ? voice(s, audience) : s);
  return LANG === 'en' ? '🪞 Mirror: your birth chart vs how you played' : '🪞 ' + V('Cermin: peta lahir vs cara{mu} bermain');
}
function mirrorHtml(a, rows = [], ga = null, audience = 'adult') {
  if (!a || !rows.length) return '';
  const en = LANG === 'en';
  ga = ga || analyzeDeep(rows);
  const V = s => (typeof voice === 'function' ? voice(s, audience) : s);
  const M = rows.length ? mirrorRows(a, rows, ga) : [];
  if (M.length) {
    const same = M.filter(x => x.verdict === 'same').length, nOk = M.filter(x => x.verdict !== 'none').length;
    const chip = v => v === 'none' ? `<span class="mv part">${en ? 'not enough data' : 'data belum cukup'}</span>` : v === 'same' ? `<span class="mv same">${en ? 'matches' : 'selaras'}</span>` : v === 'part' ? `<span class="mv part">${en ? 'partly' : 'sebagian'}</span>` : `<span class="mv diff">${en ? 'different' : 'berbeda'}</span>`;
    return `<div class="astro"><div class="ast-block mirror-b"><div class="ast-bh"><span class="ast-tag">BaZi + Astro</span>${en ? 'Compared with your game' : V('Dibandingkan dengan permainan{mu}')}</div>
      <div class="ast-src">${esc(V(en ? 'This part combines BaZi and astrology, then compares them with your choices in the game.' : 'Bagian ini menggabungkan BaZi dan astrologi, lalu membandingkannya dengan pilihan{mu} di game.'))}</div>
      <div class="mirror">${M.map(x => `<div class="mrow"><div class="mh">${x.icon} <b>${esc(x.title)}</b> ${chip(x.verdict)}</div>
        <div class="mbar"><span class="lbl">${en ? 'chart' : 'peta'}</span><div class="track"><i style="left:${(x.c + 1) * 50}%" class="c"></i></div></div>
        ${x.g == null ? '' : `<div class="mbar"><span class="lbl">game</span><div class="track"><i style="left:${(x.g + 1) * 50}%" class="g"></i></div></div>`}
        <div class="mtxt">${esc(x.chart)}</div><div class="mtxt">${esc(x.game)}</div>
        <div class="mq">💬 ${esc(V(x.q))}</div></div>`).join('')}</div>
      <div class="sync ${same * 2 > nOk ? 'same' : 'diff'}"><b>${en ? 'Summary' : 'Ringkasan'}:</b> ${fill(LX('{n} dari {t} sisi selaras dengan peta lahir. ', '{n} of {t} sides match the chart. '), { n: same, t: nOk })}${esc(V(same * 2 > nOk
        ? LX('Mungkin {k} bermain sesuai "bawaan"{mu}. Pertanyaannya: apakah itu pilihan sadar, atau kebiasaan?', 'Perhaps you played true to your "nature". The question: was that a conscious choice, or habit?')
        : LX('Mungkin hari ini {k} bermain berbeda dari "bawaan"{mu} — karena situasi, teman, atau keputusan sadar. Mana yang paling benar?', 'Perhaps today you played differently from your "nature" — because of the situation, friends, or a conscious choice. Which is most true?')))}</div></div></div>`;
  }
  return '';
}
