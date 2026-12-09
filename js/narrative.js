/* CASHINO ROYALE — optional AI narrative (Claude Haiku via the host's Apps Script).
   Only for players who ticked consent on their phone. What is sent: game choices + computed analysis +
   computed birth-chart summary (no name, no birth date, no city). Quota is counted on the server. */
'use strict';

const AI_TOPIC_TXT = { friends: 'pertemanan', family: 'keluarga & pasangan', work: 'sekolah / pekerjaan', money: 'uang pribadi', free: 'hidup sehari-hari' };

// Compact, anonymous summary of one player's game for the AI
function narrativePayload(p, rows, profile, audience, topic) {
  const a = analyzeDeep(rows), f = rows.length ? storyFacts(rows) : {};
  const worth = r => (r.netWorth != null ? r.netWorth : r.endCapital);
  const out = {
    lang: LANG, audience, topic: topic || 'free', rounds: rows.length, start: START_CAPITAL, end: rows.length ? worth(rows[rows.length - 1]) : START_CAPITAL,
    history: rows.map(r => ({
      round: r.round,
      bets: Object.fromEntries(Object.entries(r.bets || {}).filter(([, v]) => v > 0).map(([c, v]) => [charName(c) + ' x' + CHARACTERS[c].leverage, v])),
      insured: Object.entries(r.insurance || {}).filter(([, v]) => v).map(([c]) => charName(c)),
      landed: charName(r.c), result: r.net, capitalBefore: r.capBefore, netWorthAfter: worth(r),
      secondsToDecide: r.decideSec != null ? Math.round(r.decideSec) : null, confidence: r.conf != null ? r.conf : null,
      classFavourite: r.popular ? charName(r.popular) : null, saved: r.save || 0, borrowed: r.borrow || 0,
      expectedValueOfChoice: r.expNet != null ? Math.round(r.expNet) : null, expectedValueIfPassed: r.expPass != null ? Math.round(r.expPass) : null
    })),
    measures: {
      decisionQualityPct: a.dq != null ? Math.round(a.dq) : null, avgStakePctOfCapital: a.avgStake != null ? Math.round(a.avgStake) : null,
      passRatePct: a.passRate != null ? Math.round(a.passRate) : null, bigMultiplierSharePct: a.longshot != null ? Math.round(a.longshot) : null,
      stakeChangeAfterLossPct: a.afterLoss != null ? +a.afterLoss.toFixed(1) : null, roundsRaisedAfterLoss: a.chase || 0,
      followedClassFavouritePct: a.conformity != null ? Math.round(a.conformity) : null, medianSecondsToDecide: a.speed != null ? Math.round(a.speed) : null,
      insuredWhenLikely: a.worthIns || 0, skippedWhenLikely: a.worthSkip || 0, insuredWhenUnlikely: a.cheapIns || 0,
      avgConfidencePct: a.confAvg != null ? Math.round(a.confAvg) : null, realChancePct: a.expHit != null ? Math.round(a.expHit) : null,
      luckVsDecisions: a.luck != null ? Math.round(a.luck) : null
    },
    keyRounds: { biggestStake: f.maxStake || null, raisedAfterLoss: f.chase || null, crisis: f.crisis || null, peak: f.peak || null, low: f.low || null }
  };
  const astro = profile && profile.birthDate ? astroProfile(profile) : null;
  if (astro) {
    const b = astro.bazi, d = astro.deep, w = astro.west;
    out.birthChart = {
      note: 'Computed by the app. Use only as a mirror for reflection, never as fact or prediction.',
      bazi: b && d ? {
        dayMaster: `${b.dayMaster.zh} (${DM_TEXT[b.dayMaster.zh][1]}, ${b.dayMaster.yang ? 'Yang' : 'Yin'} ${EL_NAME[b.dayMaster.el][1]})`,
        support: d.strength, strongestElement: EL_NAME[d.topEl][1], weakestElement: EL_NAME[d.lowEl][1],
        strongestRole: ROLE[d.topRole].n[1], strongestPiece: d.topGod ? TG_SIMPLE[d.topGod][1] : null
      } : null,
      western: w ? Object.fromEntries(['sun', 'moon', 'mercury', 'venus', 'mars', 'jupiter', 'saturn', 'asc'].filter(k => w[k]).map(k => [k, w[k].name])) : null,
      mirror: rows.length ? mirrorRows(astro, rows, a).map(x => ({ side: x.title, chart: x.chart, game: x.game, match: x.verdict })) : []
    };
  }
  return out;
}

// Turn the AI text ("## heading", "- bullet", paragraphs) into safe HTML
function narrativeHtml(text) {
  const lines = String(text || '').split('\n');
  let html = '', list = false;
  for (const raw of lines) {
    const l = raw.trim();
    if (!l) { if (list) { html += '</ul>'; list = false; } continue; }
    if (l.startsWith('## ')) { if (list) { html += '</ul>'; list = false; } html += `<div class="nar-h">${esc(l.slice(3))}</div>`; continue; }
    if (/^[-•]\s|^\d+[.)]\s/.test(l)) { if (!list) { html += '<ul>'; list = true; } html += `<li>${esc(l.replace(/^[-•]\s|^\d+[.)]\s/, ''))}</li>`; continue; }
    if (list) { html += '</ul>'; list = false; }
    html += `<p>${esc(l.replace(/\*\*/g, ''))}</p>`;
  }
  if (list) html += '</ul>';
  return html;
}

function narrativeCard(n, opts = {}) {
  if (!n || !n.text) return '';
  return `<div class="card card-pad nar-card"><div class="card-title" style="font-size:18px">🤖 ${esc(LX('Cerita analisamu', 'Your analysis story'))}</div>
    <div class="nar-body">${narrativeHtml(n.text)}</div>
    <div class="muted" style="font-size:11px;margin-top:8px">${esc(LX('Ditulis oleh AI (Claude, Anthropic) dari pilihanmu di permainan. Bisa saja keliru — gunakan sebagai bahan refleksi, bukan penilaian.', 'Written by AI (Claude, Anthropic) from your choices in the game. It can be wrong — use it for reflection, not as a verdict.'))}</div></div>`;
}

// ---------------------------------------------------------------- host side
async function aiCall(body) {
  if (window.__aiMock) return window.__aiMock(body);
  const r = await fetch(REPORT_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body) });
  return r.json();
}

async function aiQuotaCheck() {
  const u = NET.api.user ? NET.api.user() : null;
  const show = t => { const el = document.getElementById('ai-quota'); if (el) el.textContent = t; };
  if ((NET.mode !== 'firebase' || !u || u.anon) && !window.__aiMock) return null;
  let res = null;
  try {
    res = await Promise.race([
      aiCall({ type: 'narrative', check: true, idToken: await NET.api.idToken() }),
      new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 25000))
    ]);
  } catch (e) {
    console.warn('AI quota', e);
    show(LX('Tidak bisa menghubungi server AI (' + (e && e.message || e) + '). Coba muat ulang halaman.', 'Could not reach the AI server (' + (e && e.message || e) + '). Try reloading.'));
    return null;
  }
  if (res && res.ok) {
    H.aiQuota = { used: res.used, limit: res.limit };
    show(res.admin ? fill(LX('Kuota AI: tanpa batas (MAIN HOST) · {u} cerita dibuat', 'AI quota: unlimited (MAIN HOST) · {u} stories made'), { u: res.used })
                   : fill(LX('Kuota AI: {u} / {l} pemain terpakai', 'AI quota: {u} / {l} players used'), { u: res.used, l: res.limit }));
  } else if (res && res.error === 'no api key') show(LX('Kunci API belum dipasang di Apps Script.', 'API key not set in Apps Script yet.'));
  else { console.warn('AI quota', res); show(LX('Cek kuota gagal: ', 'Quota check failed: ') + ((res && res.error) || '?')); }
  return res;
}

const AI_BUSY = new Set();
async function requestNarrative(p) {
  if (!H.settings.ai || !p || !p.aiOk || AI_BUSY.has(p.uid) || (H.narr && H.narr[p.uid])) return;
  if (!p.ledger || !p.ledger.length) return;
  AI_BUSY.add(p.uid);
  try {
    const audience = H.settings.mode === 'workshop' ? 'adult' : 'student';
    const payload = narrativePayload(p, p.ledger, H.settings.mode === 'workshop' ? p : null, audience, p.topic);
    const res = await aiCall({ type: 'narrative', idToken: window.__aiMock ? 'mock' : await NET.api.idToken(), room: NET.room, payload });
    if (res && res.ok && res.text) {
      const n = { text: String(res.text).slice(0, 8000), at: Date.now(), model: res.model || 'claude-haiku-5-5' };
      (H.narr = H.narr || {})[p.uid] = n;
      await NET.api.set(R('narrative/' + p.uid), n);
      if (res.used != null) H.aiQuota = { used: res.used, limit: res.limit };
    } else if (res && res.error === 'quota') {
      toast(fill(LX('Kuota analisa AI habis ({u}/{l}). Analisa biasa tetap tersedia.', 'AI analysis quota used up ({u}/{l}). The standard analysis is still available.'), { u: res.used, l: res.limit }), 'bad');
      H.settings.aiBlocked = true;
    } else if (res && res.error) console.warn('AI', res.error);
  } catch (e) { console.warn('AI', e); }
  finally { AI_BUSY.delete(p.uid); }
}

async function requestAllNarratives() {
  if (!H.settings.ai) return;
  for (const p of Object.values(H.players)) {
    if (H.settings.aiBlocked) break;
    if (p.aiOk) { await requestNarrative(p); await new Promise(r => setTimeout(r, 400)); }
  }
}
