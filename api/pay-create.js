// POST { idToken, kind: 'register' | 'topup', n } → { ok, url } : a Xendit QRIS invoice for this host.
// GET → { enabled } : whether QRIS payment is set up (the site hides the QRIS button until it is).
// The price is worked out here from the database, never taken from the browser.
const P = require('./_lib/pay');

module.exports = async (req, res) => {
  if (req.method === 'GET') return P.send(res, 200, { enabled: P.enabled() });
  if (req.method !== 'POST') return P.send(res, 405, { ok: false, error: 'method' });
  if (!P.enabled()) return P.send(res, 503, { ok: false, error: 'not configured' });
  try {
    const d = P.readBody(req);
    const who = await P.verifyUser(d.idToken);
    if (!who) return P.send(res, 401, { ok: false, error: 'not signed in' });
    const uid = who.uid;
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
      title = 'CASHINO ROYALE HOST ' + P.PLANS[plan].name + ' (' + P.PLANS[plan].cap + ' pulsa pemain)';
    } else if (d.kind === 'topup') {
      n = Number(d.n);
      if (!P.TOPUPS[n]) return P.send(res, 400, { ok: false, error: 'bad top-up' });
      if (rec.status !== 'active' || P.isTrial(rec)) return P.send(res, 400, { ok: false, error: 'host not active' });
      kind = 'topup'; base = P.TOPUPS[n];
      title = 'CASHINO ROYALE isi pulsa +' + n + ' pemain';
    } else return P.send(res, 400, { ok: false, error: 'bad kind' });
    const amount = P.qrisPrice(base);

    // reuse an open invoice for the same thing, so tapping Pay twice gives one bill
    const openId = await P.dbGet('payOpen/' + encodeURIComponent(uid) + '/' + kind);
    if (openId) {
      const op = await P.dbGet('payments/' + openId);
      if (op && op.status === 'pending' && op.amount === amount && (op.n || 0) === n && (op.plan || '') === plan && op.url && Date.now() - op.createdAt < 20 * 3600 * 1000) {
        return P.send(res, 200, { ok: true, url: op.url, amount, reused: true });
      }
    }

    const origin = P.SITES.includes(req.headers.origin) ? req.headers.origin : P.SITES[0];
    const ext = (kind === 'register' ? 'reg_' : 'top_') + uid + '_' + Date.now();
    const inv = await P.xendit('POST', '/v2/invoices', {
      external_id: ext, amount, currency: 'IDR', description: title, payer_email: who.email,
      payment_methods: ['QRIS'], invoice_duration: 86400,
      success_redirect_url: origin + '/?bayar=ok', failure_redirect_url: origin + '/?bayar=batal',
      items: [{ name: title, quantity: 1, price: amount }]
    });
    if (!inv || !inv.id || !inv.invoice_url) throw new Error('no invoice url');
    const pay = { uid, email: who.email, kind, base, amount, status: 'pending', createdAt: Date.now(), invoiceId: inv.id, url: inv.invoice_url };
    if (plan) pay.plan = plan;
    if (n) pay.n = n;
    await P.dbPatch('', { ['payments/' + ext]: pay, ['payOpen/' + uid + '/' + kind]: ext });
    return P.send(res, 200, { ok: true, url: inv.invoice_url, amount });
  } catch (e) {
    console.error('[pay-create]', e && e.message);
    return P.send(res, 500, { ok: false, error: 'server' });
  }
};
