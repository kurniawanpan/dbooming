/**
 * CASHINO ROYALE — teacher email report (Google Apps Script web app)
 * The host screen POSTs the final results here; this script emails a summary table + CSV to the teacher
 * and keeps a copy of every game in a Google Sheet named "CASHINO ROYALE – Reports".
 *
 * Deploy: Deploy ▸ New deployment ▸ type "Web app" ▸ Execute as: Me ▸ Who has access: Anyone ▸ Deploy.
 * Copy the Web app URL (…/exec) into the host's lobby settings ▸ "Email report to teacher".
 */
var ALLOWED_DOMAINS = []; // optional: e.g. ['morphoo.sch.id'] to only send to school addresses

function doPost(e) {
  try {
    var d = JSON.parse(e.postData.contents);
    var to = String(d.to || '').trim();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to)) return out_({ ok: false, error: 'bad email' });
    if (ALLOWED_DOMAINS.length && ALLOWED_DOMAINS.indexOf(to.split('@')[1].toLowerCase()) < 0) return out_({ ok: false, error: 'domain not allowed' });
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
      '<p style="color:#555">Room ' + esc_(d.room) + ' • ' + when + ' • ' + d.rounds + (en ? ' rounds' : ' ronde') + ' • ' + players.length + (en ? ' players' : ' pemain') + '</p>' +
      '<table cellpadding="6" cellspacing="0" border="1" style="border-collapse:collapse;font-size:13px">' +
      '<tr style="background:#0d5537;color:#fff"><th>#</th><th>' + (en ? 'Name' : 'Nama') + '</th><th>' + (en ? 'Net worth' : 'Kekayaan') + '</th><th>' + (en ? 'Growth' : 'Tumbuh') + '</th>' +
      '<th>' + (en ? 'Decision quality' : 'Kualitas keputusan') + '</th><th>' + (en ? 'Avg risk' : 'Rata2 risiko') + '</th><th>' + (en ? 'Confidence / real chance' : 'Yakin / peluang nyata') + '</th><th>' + (en ? 'Profile' : 'Profil') + '</th></tr>' +
      rows + '</table>' +
      '<p style="color:#777;font-size:12px">' + (en ? 'Decision quality = share of decisions with better expected value than passing. Full data in the attached CSV.' : 'Kualitas keputusan = porsi keputusan dengan nilai harapan (EV) lebih baik daripada tidak bertaruh. Data lengkap ada di lampiran CSV.') + '</p>' +
      '<p style="color:#999;font-size:11px">TECHWINGS • CASHINO ROYALE — Financial, Decision & Risk Simulation</p></div>';

    var csv = Utilities.newBlob('﻿' + (d.csv || ''), 'text/csv', 'CashinoRoyale_' + d.room + '.csv');
    MailApp.sendEmail({ to: to, subject: 'CASHINO ROYALE — ' + (en ? 'report' : 'laporan') + ' ' + d.room + ' (' + when + ')', htmlBody: html, attachments: [csv], name: 'CASHINO ROYALE' });
    try { logToSheet_(d, when); } catch (ignore) {}
    return out_({ ok: true });
  } catch (err) {
    return out_({ ok: false, error: String(err) });
  }
}

function doGet() { return out_({ ok: true, app: 'CASHINO ROYALE report endpoint' }); }

// Archive every game in one spreadsheet (its id is remembered in the script properties)
function logToSheet_(d, when) {
  var props = PropertiesService.getScriptProperties();
  var id = props.getProperty('SHEET_ID'), ss = null;
  if (id) { try { ss = SpreadsheetApp.openById(id); } catch (e) { ss = null; } }
  if (!ss) { ss = SpreadsheetApp.create('CASHINO ROYALE – Reports'); props.setProperty('SHEET_ID', ss.getId()); }
  var sh = ss.getSheets()[0];
  if (sh.getLastRow() === 0) sh.appendRow(['Date', 'Room', 'Rank', 'Name', 'Team', 'Net worth', 'Growth %', 'Decision quality %', 'Avg risk %', 'Confidence %', 'Real chance %', 'Archetype']);
  (d.players || []).forEach(function (p) {
    sh.appendRow([when, d.room, p.rank, p.name, p.team, p.netWorth, p.growth, p.dq, p.avgRisk, p.confidence, p.realChance, p.archetype]);
  });
}

// Run this once from the editor to send yourself a test email
function testEmail() {
  var me = Session.getActiveUser().getEmail();
  var r = doPost({ postData: { contents: JSON.stringify({ to: me, room: 'TEST', rounds: 15, lang: 'id', date: new Date().toISOString(), players: [{ rank: 1, name: 'Contoh', team: '', netWorth: 1200, growth: 20, dq: 70, avgRisk: 8, confidence: 60, realChance: 55, archetype: 'Penyeimbang' }], csv: 'Rank,Name\n1,Contoh' }) } });
  Logger.log(r.getContent());
}
function esc_(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
function out_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
