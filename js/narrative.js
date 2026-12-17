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
    history: rows.map(r => {
      const staked = betTotal(r.bets || {});
      return {
        round: r.round,
        outcome: !staked ? (r.net > 0 ? 'passed (no investment), points still went up' : r.net < 0 ? 'passed (no investment), points still went down' : 'passed (no investment)') : r.net > 0 ? 'won' : r.net < 0 ? 'lost' : 'even',
        bets: Object.fromEntries(Object.entries(r.bets || {}).filter(([, v]) => v > 0).map(([c, v]) => [charName(c) + ' (pays x' + CHARACTERS[c].leverage + ')', v])),
        protectedAgainstCrisis: Object.entries(r.insurance || {}).filter(([, v]) => v).map(([c]) => charName(c)),
        landedOn: charName(r.c), pointsChange: r.net, pointsBefore: r.capBefore, totalPointsAfter: worth(r),
        secondsToDecide: r.decideSec != null ? Math.round(r.decideSec) : null, confidencePct: r.conf != null ? r.conf : null,
        classFavourite: r.popular ? charName(r.popular) : null, saved: r.save || 0, borrowed: r.borrow || 0,
        averageResultOfThisChoice: r.expNet != null ? Math.round(r.expNet) : null, averageResultIfPassed: r.expPass != null ? Math.round(r.expPass) : null
      };
    }),
    facts: (() => {
      const bet = rows.filter(r => betTotal(r.bets || {}) > 0);
      const won = bet.filter(r => r.net > 0), lost = bet.filter(r => r.net < 0);
      const best = [...rows].sort((x, y) => y.net - x.net)[0], worst = [...rows].sort((x, y) => x.net - y.net)[0];
      return {
        roundsPlayed: rows.length, roundsInvested: bet.length, roundsPassed: rows.length - bet.length,
        roundsWon: won.length, roundsLost: lost.length, roundsWonList: won.map(r => r.round), roundsLostList: lost.map(r => r.round),
        biggestGain: best && best.net > 0 ? { round: best.round, points: best.net } : null,
        biggestDrop: worst && worst.net < 0 ? { round: worst.round, points: worst.net } : null,
        roundsWithCrisisProtection: rows.filter(r => Object.values(r.insurance || {}).some(Boolean)).map(r => r.round),
        roundsSaved: rows.filter(r => r.save > 0).map(r => r.round), roundsBorrowed: rows.filter(r => r.borrow > 0).map(r => r.round),
        highest: f.peak ? (f.peak.v > START_CAPITAL ? { round: f.peak.r, totalPoints: f.peak.v } : { round: 'start', totalPoints: START_CAPITAL, note: 'never went above the starting points' }) : null,
        lowest: f.low ? (f.low.v < START_CAPITAL ? { round: f.low.r, totalPoints: f.low.v } : { round: 'start', totalPoints: START_CAPITAL, note: 'never went below the starting points' }) : null
      };
    })(),
    measures: {
      decisionQualityPct: a.dq != null ? Math.round(a.dq) : null, avgStakePctOfPoints: a.avgStake != null ? Math.round(a.avgStake) : null,
      passRatePct: a.passRate != null ? Math.round(a.passRate) : null, bigMultiplierSharePct: a.longshot != null ? Math.round(a.longshot) : null,
      stakeChangeAfterLossPct: a.afterLoss != null ? +a.afterLoss.toFixed(1) : null, roundsRaisedStakeAfterLoss: a.chase || 0,
      followedClassFavouritePct: a.conformity != null ? Math.round(a.conformity) : null, medianSecondsToDecide: a.speed != null ? Math.round(a.speed) : null,
      protectedWhenCrisisLikely: a.worthIns || 0, unprotectedWhenCrisisLikely: a.worthSkip || 0, protectedWhenCrisisUnlikely: a.cheapIns || 0,
      avgConfidencePct: a.confAvg != null ? Math.round(a.confAvg) : null, avgRealChanceOfPicksPct: a.expHit != null ? Math.round(a.expHit) : null
    },
    meaning: {
      decisionQualityPct: 'share of investing rounds where the choice had a better average result than passing',
      avgStakePctOfPoints: 'average share of current points put at stake per round',
      averageResultOfThisChoice: 'long-run average points of that choice (not what happened)',
      protectedAgainstCrisis: 'crisis events (e.g. Audit Lock, Vault Breach) the player bought protection against in that round; protection is not an investment',
      avgConfidencePct_vs_avgRealChanceOfPicksPct: 'how sure the player felt vs. the real chance that the picked option lands',
      followedClassFavouritePct: 'share of rounds (that had a class favourite) where the player picked the same option'
    },
    keyRounds: {
      biggestStake: f.maxStake ? { round: f.maxStake.r, pctOfPoints: f.maxStake.pct, pointsChange: f.maxStake.net } : null,
      raisedStakeAfterLoss: f.chase ? { lossRound: f.chase.pr, nextRound: f.chase.r, lostPoints: f.chase.loss, stakePctFrom: f.chase.from, stakePctTo: f.chase.to } : null,
      crisis: f.crisis ? { round: f.crisis.r, event: charName(f.crisis.c), wasProtected: f.crisis.insured, lostPoints: f.crisis.loss } : null
    }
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

// What the host sees under the AI setting: AI stories are part of the kuota, no separate quota
function aiPlanText() {
  if (NET.isAdmin) return LX('AI aktif: tanpa batas (MAIN HOST).', 'AI on: no limit (MAIN HOST).');
  return LX('Cerita AI sudah termasuk dalam kuota pemain, tanpa biaya tambahan.', 'AI stories are included in your player quota at no extra cost.');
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
    show(aiPlanText());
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
    const audience = audOf(H.settings.mode);
    const payload = narrativePayload(p, p.ledger, astroMode(H.settings.mode) ? p : null, audience, p.topic);
    const res = await aiCall({ type: 'narrative', idToken: window.__aiMock ? 'mock' : await NET.api.idToken(), room: NET.room, game: String(H.gameId || ''), payload });
    if (res && res.ok && res.text) {
      const n = { text: String(res.text).slice(0, 8000), at: Date.now(), model: res.model || 'claude-haiku-5-5' };
      (H.narr = H.narr || {})[p.uid] = n;
      await NET.api.set(R('narrative/' + p.uid), n);
      if (res.used != null) H.aiQuota = { used: res.used, limit: res.limit };
    } else if (res && res.error === 'quota') {
      toast(LX('Cerita AI tidak bisa dibuat: kuota pemain belum tercatat untuk game ini. Analisa biasa tetap tersedia.', 'AI stories could not be written: player quota is not recorded for this game. The standard analysis is still available.'), 'bad');
      H.aiBlocked = true;
    } else if (res && res.error) console.warn('AI', res.error);
  } catch (e) { console.warn('AI', e); }
  finally { AI_BUSY.delete(p.uid); }
}

async function requestAllNarratives() {
  if (!H.settings.ai) return;
  const todo = Object.values(H.players).filter(p => p.aiOk);
  for (let i = 0; i < todo.length; i += 10) { // 10 at a time keeps a 500-player game within a few minutes
    if (H.aiBlocked) break;
    await Promise.all(todo.slice(i, i + 10).map(p => requestNarrative(p)));
  }
}
