// GET → { enabled } : whether QRIS payment is set up (the site hides the QRIS button until it is).
// POST { idToken, kind: 'register' | 'topup', n } → { ok, url } : a Mayar payment page for this host.
// POST { idToken, action: 'check' } → { ok, results } : asks Mayar about this host's open bills and applies any
//   that are paid (used when the host comes back from the payment page, in case the webhook is late).
// The price is worked out here from the database, never taken from the browser.
const P = require('./_lib/pay');
const { applyPayment } = require('./_lib/apply');

module.exports = async (req, res) => {
  if (req.method === 'GET') return P.send(res, 200, { enabled: P.enabled() });
  if (req.method !== 'POST') return P.send(res, 405, { ok: false, error: 'method' });
  if (!P.enabled()) return P.send(res, 503, { ok: false, error: 'not configured' });
  try {
    const d = P.readBody(req);
    const who = await P.verifyUser(d.idToken);
    if (!who) return P.send(res, 401, { ok: false, error: 'not signed in' });
    const uid = who.uid;

    if (d.action === 'check') {
      const open = (await P.dbGet('payOpen/' + encodeURIComponent(uid))) || {};
      const results = {};
      for (const kind of Object.keys(open)) if (typeof open[kind] === 'string') results[kind] = await applyPayment(open[kind]);
      return P.send(res, 200, { ok: true, results });
    }

    const rec = await P.dbGet('hosts/' + encodeURIComponent(uid));
    if (!rec) return P.send(res, 400, { ok: false, error: 'no host record' });

    let kind, base, n = 0, plan = '', title;
    if (d.kind === 'register') {
      if (rec.status !== 'pending' || !P.PLANS[rec.plan]) return P.send(res, 400, { ok: false, error: 'nothing to pay' });
      kind = 'register'; plan = rec.plan; base = P.PLANS[plan].price;
      if (rec.referral && rec.referrer && rec.referrer !== uid && rec.refTrial !== true) {
        const code = await P.dbGet('refCodes/' + encodeURIComponent(rec.referral));
        if (code && code.uid === rec.referrer && !code.trial) base -= P.REF_DISCOUNT;
      }
      title = 'CASHINO ROYALE HOST ' + P.PLANS[plan].name + ' (kuota ' + P.PLANS[plan].cap + ' pemain)';
    } else if (d.kind === 'topup') {
      n = Number(d.n);
      if (!P.TOPUPS[n]) return P.send(res, 400, { ok: false, error: 'bad top-up' });
      if (rec.status !== 'active' || P.isTrial(rec)) return P.send(res, 400, { ok: false, error: 'host not active' });
      kind = 'topup'; base = P.TOPUPS[n];
      title = 'CASHINO ROYALE tambah kuota ' + n + ' pemain';
    } else return P.send(res, 400, { ok: false, error: 'bad kind' });
    const amount = P.qrisPrice(base);

    // reuse an open bill for the same thing, so tapping Pay twice gives one bill
    const openId = await P.dbGet('payOpen/' + encodeURIComponent(uid) + '/' + kind);
    if (openId) {
      const op = await P.dbGet('payments/' + openId);
      if (op && op.status === 'pending' && op.amount === amount && (op.n || 0) === n && (op.plan || '') === plan && op.url && Date.now() - op.createdAt < 20 * 3600 * 1000) {
        return P.send(res, 200, { ok: true, url: op.url, amount, reused: true });
      }
    }

    const origin = P.SITES.includes(req.headers.origin) ? req.headers.origin : P.SITES[0];
    const ext = (kind === 'register' ? 'reg_' : 'top_') + uid + '_' + Date.now();
    const bill = {
      name: title, amount, email: who.email, description: title + ' • ' + ext,
      redirectUrl: origin + '/?bayar=ok', expiredAt: new Date(Date.now() + 24 * 3600 * 1000).toISOString(),
      extraData: { ref: ext }
    };
    let j;
    try { j = await P.mayar('POST', '/payments/create', Object.assign({ paymentMethod: 'qris' }, bill)); }
    catch (e) { if (e.status !== 400) throw e; j = await P.mayar('POST', '/payments/create', bill); }  // QRIS not switched on as the only method: Mayar's own checkout choices
    const m = j && j.data;
    if (!m || !m.id || !/^https:\/\//.test(String(m.link || ''))) throw new Error('no payment link');
    const pay = { uid, email: who.email, kind, base, amount, status: 'pending', createdAt: Date.now(), mayarId: String(m.id), url: String(m.link) };
    if (m.transactionId) pay.mayarTx = String(m.transactionId);
    if (plan) pay.plan = plan;
    if (n) pay.n = n;
    await P.dbPatch('', { ['payments/' + ext]: pay, ['payOpen/' + uid + '/' + kind]: ext });
    return P.send(res, 200, { ok: true, url: pay.url, amount });
  } catch (e) {
    console.error('[pay-create]', e && e.message);
    return P.send(res, 500, { ok: false, error: 'server' });
  }
};
