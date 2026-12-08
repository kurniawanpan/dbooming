/**
 * CASHINO ROYALE — email service (Google Apps Script web app, runs as the MAIN HOST's account)
 *
 *  type 'report'   : end-of-game report → emailed to the signed-in HOST's own verified address
 *  type 'register' : a new HOST asked for activation → notice to the MAIN HOST (the script owner)
 *
 * Every request carries the host's Firebase ID token. The script reads hosts/{uid} from the Realtime
 * Database WITH that token, so Firebase itself verifies it; recipients never come from the request body.
 *
 * Deploy: Deploy ▸ New deployment ▸ Web app ▸ Execute as: Me ▸ Who has access: Anyone.
 */
var DB_URL = 'https://take-risk-to-win-default-rtdb.asia-southeast1.firebasedatabase.app';

function doPost(e) {
  try {
    var d = JSON.parse(e.postData.contents);
    var who = verify_(d.idToken);
    if (!who) return out_({ ok: false, error: 'not authorised' });
    if (d.type === 'register') return register_(who, d);
    if (!who.active) return out_({ ok: false, error: 'host not active' });
    return report_(who, d);
  } catch (err) {
    return out_({ ok: false, error: String(err) });
  }
}

function doGet() { return out_({ ok: true, app: 'CASHINO ROYALE report endpoint' }); }

// ---- token check: Firebase answers 200 only for a genuine, unexpired token of that uid ----
function verify_(idToken) {
  if (!idToken || String(idToken).split('.').length !== 3) return null;
  var claims = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(pad_(idToken.split('.')[1]))).getDataAsString());
  var uid = claims.user_id || claims.sub;
  if (!uid || !claims.email || claims.email_verified !== true) return null;
  var q = '.json?auth=' + encodeURIComponent(idToken);
  var h = UrlFetchApp.fetch(DB_URL + '/hosts/' + encodeURIComponent(uid) + q, { muteHttpExceptions: true });
  if (h.getResponseCode() !== 200) return null;
  var rec = JSON.parse(h.getContentText());
  var a = UrlFetchApp.fetch(DB_URL + '/admins/' + encodeURIComponent(uid) + q, { muteHttpExceptions: true });
  var admin = a.getResponseCode() === 200 && JSON.parse(a.getContentText()) === true;
  return { uid: uid, email: claims.email, name: (rec && rec.name) || claims.name || '', rec: rec, admin: admin, active: admin || (rec && rec.status === 'active') };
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
    '<p style="color:#777;font-size:12px">' + (en ? 'Decision quality = share of decisions with better expected value than passing. Full data in the attached CSV.' : 'Kualitas keputusan = porsi keputusan dengan nilai harapan (EV) lebih baik daripada tidak bertaruh. Data lengkap ada di lampiran CSV.') + '</p>' +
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
    '<p>💸 Pengirim: <b>' + esc_(r.payer) + '</b> • ' + esc_(r.paidOn) + ' • Berita: <b>' + esc_(r.ref) + '</b></p>' +
    (link ? '<p><a href="' + esc_(link) + '" style="background:#d6ae54;color:#241500;padding:10px 16px;border-radius:8px;text-decoration:none;font-weight:bold">Buka halaman MAIN HOST</a></p>' : '') +
    '<p style="color:#777;font-size:12px">Cocokkan dengan mutasi rekening sebelum menekan Aktifkan.</p></div>';
  MailApp.sendEmail({ to: owner, subject: 'CASHINO ROYALE — host baru: ' + r.name, htmlBody: html, name: 'CASHINO ROYALE' });
  return out_({ ok: true });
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
function authorize() { UrlFetchApp.fetch(DB_URL + '/.json?shallow=true', { muteHttpExceptions: true }); Logger.log('ok'); }

function esc_(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
function out_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
