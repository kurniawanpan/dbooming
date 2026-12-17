/**
 * CASHINO ROYALE — email service (Google Apps Script web app, runs as the MAIN HOST's account)
 *
 *  type 'report'   : end-of-game report → emailed to the signed-in HOST's own verified address
 *  type 'register' : a new HOST asked for activation → notice to the MAIN HOST (the script owner)
 *  type 'narrative': AI analysis story for one consenting player (Claude Haiku) — included in the host's pulsa
 *
 * AI setup (once): Project Settings ▸ Script properties ▸ add ANTHROPIC_KEY = your Anthropic API key.
 * Limit: no separate AI quota. A host can get at most as many stories as player credits they have used
 * (hosts/{uid}/used, taken when a game starts) plus AI_SLACK. The MAIN HOST has no limit.
 *
 * Cleanup (once): run setupCleanup() from the editor. Every night it deletes rooms whose last game
 * ended more than ROOM_DAYS days ago (the host already has the report and CSV by email).
 *
 * Every request carries the host's Firebase ID token. Google's Identity Toolkit verifies it, then the
 * script reads hosts/{uid} as the project owner; recipients never come from the request body.
 *
 * Deploy: Deploy ▸ New deployment ▸ Web app ▸ Execute as: Me ▸ Who has access: Anyone.
 */
var DB_URL = 'https://take-risk-to-win-default-rtdb.asia-southeast1.firebasedatabase.app';
var AI_MODEL = 'claude-haiku-5-5';
var AI_SLACK = 20;    // extra stories allowed above the credits used (late consent, retries)
var ROOM_DAYS = 30;   // rooms are deleted this many days after their last activity

function doPost(e) {
  try {
    var d = JSON.parse(e.postData.contents);
    var who = verify_(d.idToken);
    if (!who) return out_({ ok: false, error: 'not authorised' });
    if (d.type === 'register') return register_(who, d);
    if (!who.active) return out_({ ok: false, error: 'host not active' });
    // Free trial hosts get no AI story and no email report until they upgrade
    if (!who.admin && who.rec && who.rec.plan === 'trial') return out_({ ok: false, error: 'trial' });
    if (d.type === 'narrative') return narrative_(who, d);
    return report_(who, d);
  } catch (err) {
    return out_({ ok: false, error: String(err) });
  }
}

function doGet() { return out_({ ok: true, app: 'CASHINO ROYALE report endpoint' }); }

// ---- token check ----
// 1) Google's Identity Toolkit checks the host's Firebase ID token (sent in the POST body — an ID token
//    is too long for a URL in UrlFetchApp) and tells us the real uid + verified email.
// 2) The script then reads hosts/{uid} and admins/{uid} with the script owner's own Google access
//    (the MAIN HOST owns the Firebase project). Needs the firebase.database scope in appsscript.json.
var FB_API_KEY = 'AIzaSyAJLkRL3VZ32oewcstA7GV600wc7YbhqlM'; // public web key from firebase-config.js
function verify_(idToken) {
  if (!idToken || String(idToken).split('.').length !== 3) return null;
  var lk = UrlFetchApp.fetch('https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=' + FB_API_KEY, {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true, payload: JSON.stringify({ idToken: idToken })
  });
  if (lk.getResponseCode() !== 200) return null;
  var u = (JSON.parse(lk.getContentText()).users || [])[0];
  if (!u || !u.localId || !u.email || u.emailVerified !== true) return null;
  var uid = u.localId;
  var rec = db_('/hosts/' + encodeURIComponent(uid));
  var admin = db_('/admins/' + encodeURIComponent(uid)) === true;
  if (!rec && !admin) return null;
  return { uid: uid, email: u.email, name: (rec && rec.name) || u.displayName || '', rec: rec, admin: admin, active: admin || (rec && rec.status === 'active') };
}
function db_(path, query) {
  var r = UrlFetchApp.fetch(DB_URL + path + '.json' + (query ? '?' + query : ''), { muteHttpExceptions: true, headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() } });
  if (r.getResponseCode() !== 200) throw new Error('db ' + r.getResponseCode() + ' — run authorize() once in the editor');
  return JSON.parse(r.getContentText());
}
function pad_(s) { while (s.length % 4) s += '='; return s; }

function report_(who, d) {
  var players = d.players || [];
  var en = d.lang === 'en';
  var when = Utilities.formatDate(new Date(d.date || Date.now()), Session.getScriptTimeZone(), 'yyyy-MM-dd HH:mm');
  var rows = players.map(function (p) {
    return '<tr><td>' + p.rank + '</td><td><b>' + esc_(p.name) + '</b>' + (p.team ? '<br><small>' + esc_(p.team) + '</small>' : '') + '</td>' +
      '<td align="right">' + p.netWorth + '</td><td align="right">' + p.growth + '%</td><td align="right">' + (p.dq === '' ? '—' : p.dq + '%') + '</td>' +
      '<td align="right">' + p.avgRisk + '%</td><td align="right">' + (p.confidence === '' ? '—' : p.confidence + '% / ' + p.realChance + '%') + '</td><td>' + esc_(p.archetype) + '</td></tr>';
  }).join('');
  var html =
    '<div style="font-family:Arial,sans-serif">' +
    '<h2 style="margin:0">CASHINO ROYALE — ' + (en ? 'Game report' : 'Laporan permainan') + '</h2>' +
    '<p style="color:#555">' + esc_(who.name) + ' • Room ' + esc_(d.room) + ' • ' + when + ' • ' + d.rounds + (en ? ' rounds' : ' ronde') + ' • ' + players.length + (en ? ' players' : ' pemain') + '</p>' +
    '<table cellpadding="6" cellspacing="0" border="1" style="border-collapse:collapse;font-size:13px">' +
    '<tr style="background:#0d5537;color:#fff"><th>#</th><th>' + (en ? 'Name' : 'Nama') + '</th><th>' + (en ? 'Net worth' : 'Kekayaan') + '</th><th>' + (en ? 'Growth' : 'Tumbuh') + '</th>' +
    '<th>' + (en ? 'Decision quality' : 'Kualitas keputusan') + '</th><th>' + (en ? 'Avg risk' : 'Rata2 risiko') + '</th><th>' + (en ? 'Confidence / real chance' : 'Yakin / peluang nyata') + '</th><th>' + (en ? 'Profile' : 'Profil') + '</th></tr>' +
    rows + '</table>' +
    '<p style="color:#777;font-size:12px">' + (en ? 'Decision quality = share of decisions with better expected value than passing. Full data in the attached CSV.' : 'Kualitas keputusan = porsi keputusan dengan nilai harapan (EV) lebih baik daripada tidak berinvestasi. Data lengkap ada di lampiran CSV.') + '</p>' +
    '<p style="color:#999;font-size:11px">TECHWINGS • CASHINO ROYALE — Financial, Decision & Risk Simulation</p></div>';
  var csv = Utilities.newBlob('﻿' + (d.csv || ''), 'text/csv', 'CashinoRoyale_' + d.room + '.csv');
  MailApp.sendEmail({ to: who.email, subject: 'CASHINO ROYALE — ' + (en ? 'report' : 'laporan') + ' ' + d.room + ' (' + when + ')', htmlBody: html, attachments: [csv], name: 'CASHINO ROYALE' });
  try { logToSheet_(d, when, who.email); } catch (ignore) {}
  return out_({ ok: true });
}

// A new host is waiting: tell the MAIN HOST (the account this script runs as)
function register_(who, d) {
  var r = who.rec;
  if (!r || r.status !== 'pending') return out_({ ok: false, error: 'no pending request' });
  var owner = Session.getEffectiveUser().getEmail();
  var link = String(d.adminUrl || '').indexOf('https://') === 0 ? d.adminUrl : '';
  var html = '<div style="font-family:Arial,sans-serif"><h3>CASHINO ROYALE — host baru menunggu aktivasi</h3>' +
    '<p><b>' + esc_(r.name) + '</b> (' + esc_(r.org || '') + ')<br>📧 ' + esc_(who.email) + (r.wa ? '<br>📱 ' + esc_(r.wa) : '') + '</p>' +
    '<p>📦 Paket: <b>' + esc_(r.plan === 'family' ? 'Teacher & Family (50 pulsa pemain)' : 'Trainer (500 pulsa pemain)') + '</b><br>💸 Jumlah: <b>Rp' + Number(r.price || 100000).toLocaleString('id-ID') + '</b> • Pengirim: <b>' + esc_(r.payer) + '</b> • ' + esc_(r.paidOn) + ' • Berita: <b>' + esc_(r.ref) + '</b>' + (r.referral ? '<br>🎟 Kode referal: <b>' + esc_(r.referral) + '</b>' : '') + '</p>' +
    (link ? '<p><a href="' + esc_(link) + '" style="background:#d6ae54;color:#241500;padding:10px 16px;border-radius:8px;text-decoration:none;font-weight:bold">Buka halaman MAIN HOST</a></p>' : '') +
    '<p style="color:#777;font-size:12px">Cocokkan dengan mutasi rekening sebelum menekan Aktifkan.</p></div>';
  MailApp.sendEmail({ to: owner, subject: 'CASHINO ROYALE — host baru: ' + r.name, htmlBody: html, name: 'CASHINO ROYALE' });
  return out_({ ok: true });
}

// ---- AI narrative: one call per consenting player, covered by the player credit the host used ----
function narrative_(who, d) {
  var props = PropertiesService.getScriptProperties();
  var key = props.getProperty('ANTHROPIC_KEY');
  var countK = 'AI_N_' + who.uid;      // stories written since the pulsa model started
  var totalK = 'AI_USED_' + who.uid;   // lifetime total, for the owner's information only
  var credits = Number(who.rec && who.rec.used) || 0;
  var limit = credits + AI_SLACK;
  var used = Number(props.getProperty(countK) || 0);
  if (d.check) return out_({ ok: Boolean(key), error: key ? null : 'no api key', used: used, limit: limit, admin: who.admin, total: Number(props.getProperty(totalK) || 0) });
  if (!key) return out_({ ok: false, error: 'no api key' });
  if (!who.admin && used >= limit) return out_({ ok: false, error: 'quota', used: used, limit: limit });
  var data = JSON.stringify(d.payload || {});
  if (data.length > 40000) return out_({ ok: false, error: 'payload too large' });
  var lang = d.payload && d.payload.lang === 'en' ? 'en' : 'id';
  var adult = d.payload && d.payload.audience === 'adult';
  var call = function (body) {
    return UrlFetchApp.fetch('https://api.anthropic.com/v1/messages', {
      method: 'post', contentType: 'application/json', muteHttpExceptions: true,
      headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01' }, payload: JSON.stringify(body)
    });
  };
  var body = { model: AI_MODEL, max_tokens: 3000, temperature: 0.3, thinking: { type: 'disabled' }, system: aiSystem_(lang, adult), messages: [{ role: 'user', content: 'DATA (JSON):\n' + data }] };
  var res = call(body);
  for (var tries = 0; tries < 2 && res.getResponseCode() === 400; tries++) { // drop an option this model does not accept, then retry
    var msg = res.getContentText();
    if (/temperature/i.test(msg) && body.temperature != null) delete body.temperature;
    else if (/thinking/i.test(msg) && body.thinking) { delete body.thinking; body.max_tokens = 8000; }
    else break;
    res = call(body);
  }
  if (res.getResponseCode() !== 200) return out_({ ok: false, error: 'ai ' + res.getResponseCode() + ': ' + res.getContentText().slice(0, 200) });
  var j = JSON.parse(res.getContentText());
  var text = (j.content || []).filter(function (c) { return c.type === 'text'; }).map(function (c) { return c.text; }).join('\n').trim();
  if (!text) return out_({ ok: false, error: 'empty answer (' + j.stop_reason + ')' });
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  used = Number(props.getProperty(countK) || 0) + 1;
  props.setProperty(countK, String(used));
  props.setProperty(totalK, String(Number(props.getProperty(totalK) || 0) + 1));
  lock.releaseLock();
  return out_({ ok: true, text: text, used: used, limit: limit, model: AI_MODEL });
}

// ---- nightly cleanup of old rooms (keeps the database small; reports are already in the host's email) ----
function cleanupRooms() {
  var cut = Date.now() - ROOM_DAYS * 864e5, gone = 0;
  var keys = Object.keys(db_('/rooms', 'shallow=true') || {});
  keys.slice(0, 400).forEach(function (room) {
    var m = db_('/rooms/' + encodeURIComponent(room) + '/meta') || {};
    var last = Math.max(Number(m.createdAt) || 0, Number(m.startedAt) || 0, Number(m.endedAt) || 0);
    if (last < cut) { dbDelete_('/rooms/' + encodeURIComponent(room)); gone++; }
  });
  Logger.log('rooms checked ' + keys.length + ', deleted ' + gone);
  return gone;
}
function dbDelete_(path) {
  var r = UrlFetchApp.fetch(DB_URL + path + '.json', { method: 'delete', muteHttpExceptions: true, headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() } });
  if (r.getResponseCode() !== 200) throw new Error('db delete ' + r.getResponseCode());
}
// Run once from the editor: schedules cleanupRooms() every night around 02:00 and runs it now
function setupCleanup() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'cleanupRooms') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('cleanupRooms').timeBased().everyDays(1).atHour(2).create();
  Logger.log('cleanup scheduled; deleted now: ' + cleanupRooms());
}

function aiSystem_(lang, adult) {
  if (lang === 'en') return [
    'You write a short personal "analysis story" for one participant of CASHINO ROYALE, a ' + (adult ? 'workshop' : 'classroom') + ' simulation about financial decisions and risk (points, not real money).',
    adult ? 'The reader is an adult. Life examples may touch work, partners and family.' : 'The reader is a secondary-school student (about 12–17). Short sentences, simple words. Life examples only from school, friends, family (parents/siblings), pocket money and hobbies. Never mention jobs, careers, partners or dating.',
    'ACCURACY RULES (most important):',
    '- Use ONLY the JSON data. Copy numbers exactly as they appear. Do not add, subtract, average or create new percentages.',
    '- For counts of won/lost/passed rounds, the best and worst round, highest and lowest points, use "facts". Check every claim against "history" before writing it.',
    '- A round with outcome "passed" had no investment. Items in "protectedAgainstCrisis" are protection, not investments.',
    '- Never write two statements that contradict each other. If unsure about a number, leave it out.',
    '- Call the player\'s choices "investments" (to invest). Never use the words bet, betting, gamble or gambling.',
    '- Explain measures in plain words using "meaning"; do not show unexplained technical numbers.',
    '- Mention at least three specific rounds with their numbers.',
    'Plain, warm, neutral English; address the reader as "you". Use "perhaps" when guessing reasons. No labels for the person, no stereotypes (gender, religion, ethnicity, wealth, family form), no investment advice, no predictions.',
    'If "birthChart" exists, treat it only as a mirror for reflection: "your chart suggests…; in the game you…". It is not science or fact.',
    'Structure with short headings that start with "## ": 1) In short (2 sentences) 2) How you decided 3) How you handled money 4) How you faced risk 5) Mirror: birth chart vs game (only if birthChart exists) 6) Three reflection questions linked to the chosen life topic in "topic" (friends, family, work = ' + (adult ? 'work' : 'school') + ', money, free = everyday life), as "- " bullets.',
    '250–400 words. No other markdown.'
  ].join('\n');
  var k = adult ? 'Anda' : 'kamu';
  return [
    'Kamu menulis "cerita analisa" pribadi yang singkat untuk satu peserta CASHINO ROYALE, simulasi keputusan keuangan & risiko untuk ' + (adult ? 'workshop' : 'kelas') + ' (memakai poin, bukan uang sungguhan).',
    adult ? 'Pembaca orang dewasa. Contoh hidup boleh tentang pekerjaan, pasangan, keluarga.' : 'Pembaca pelajar SMP/SMA (sekitar 12–17 tahun). Kalimat pendek, kata sederhana, gaya santai tapi sopan. Contoh hidup HANYA dari sekolah, teman, keluarga (orang tua/saudara), uang jajan, dan hobi. Jangan pernah menyebut pekerjaan, karier, kantor, pasangan, atau pacaran.',
    'ATURAN KETEPATAN (paling penting):',
    '- Gunakan HANYA data JSON. Salin angka persis seperti di data. Jangan menjumlah, mengurangi, merata-rata, atau membuat persentase baru.',
    '- Untuk jumlah ronde menang/kalah/pass, ronde terbaik/terburuk, poin tertinggi/terendah, pakai "facts". Cek setiap kalimat dengan "history" sebelum menulisnya.',
    '- Ronde dengan outcome "passed" berarti tidak berinvestasi. Isi "protectedAgainstCrisis" adalah perlindungan (asuransi), bukan investasi.',
    '- Jangan menulis dua pernyataan yang saling bertentangan. Kalau ragu soal satu angka, jangan ditulis.',
    '- Sebut pilihan pemain sebagai "investasi" (berinvestasi). Jangan pernah memakai kata taruhan, bertaruh, atau judi.',
    '- Jelaskan ukuran dengan kata sederhana memakai "meaning"; jangan menampilkan angka teknis tanpa penjelasan.',
    '- Sebut minimal tiga ronde spesifik beserta angkanya.',
    'Bahasa Indonesia sederhana, hangat, netral. Sapa pembaca dengan "' + k + '". Pakai "mungkin" saat menebak alasan. Jangan memberi label pada orangnya, jangan stereotip (gender, agama, suku, ekonomi, bentuk keluarga), jangan memberi nasihat investasi, jangan meramal.',
    'Jika ada "birthChart", perlakukan hanya sebagai cermin refleksi: "peta lahir menggambarkan…; di permainan ' + k + '…". Bukan sains atau fakta.',
    'Struktur dengan judul pendek yang diawali "## ": 1) Singkatnya (2 kalimat) 2) Cara ' + k + ' memutuskan 3) Cara mengelola uang 4) Cara menghadapi risiko 5) Cermin: peta lahir vs permainan (hanya jika ada birthChart) 6) Tiga pertanyaan refleksi yang terhubung dengan topik hidup pilihan peserta di "topic" (friends=pertemanan, family=' + (adult ? 'keluarga/pasangan' : 'keluarga (orang tua/saudara)') + ', work=' + (adult ? 'pekerjaan' : 'sekolah') + ', money=' + (adult ? 'uang pribadi' : 'uang jajan') + ', free=hidup sehari-hari), sebagai butir "- ".',
    '250–400 kata. Tanpa markdown lain.'
  ].join('\n');
}

// Archive every game in one spreadsheet (its id is remembered in the script properties)
function logToSheet_(d, when, hostEmail) {
  var props = PropertiesService.getScriptProperties();
  var id = props.getProperty('SHEET_ID'), ss = null;
  if (id) { try { ss = SpreadsheetApp.openById(id); } catch (e) { ss = null; } }
  if (!ss) { ss = SpreadsheetApp.create('CASHINO ROYALE – Reports'); props.setProperty('SHEET_ID', ss.getId()); }
  var sh = ss.getSheets()[0];
  if (sh.getLastRow() === 0) sh.appendRow(['Date', 'Host', 'Room', 'Rank', 'Name', 'Team', 'Net worth', 'Growth %', 'Decision quality %', 'Avg risk %', 'Confidence %', 'Real chance %', 'Archetype']);
  (d.players || []).forEach(function (p) {
    sh.appendRow([when, hostEmail, d.room, p.rank, p.name, p.team, p.netWorth, p.growth, p.dq, p.avgRisk, p.confidence, p.realChance, p.archetype]);
  });
}

// Run once from the editor to grant the new permission (calls to the database)
function authorize() { Logger.log(JSON.stringify(db_('/admins'))); MailApp.getRemainingDailyQuota(); Logger.log('ok'); }

function esc_(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
function out_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
