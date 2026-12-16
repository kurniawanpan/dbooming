// Xendit calls this when a QRIS invoice is paid or expires (Dashboard > Settings > Webhooks > Invoices paid).
// 1. The x-callback-token header must match XENDIT_CALLBACK_TOKEN.
// 2. The invoice is read back from Xendit with the secret key, so a forged body can't activate anyone.
// 3. Each payment is applied once: payments/{external_id} is claimed with a conditional write, and the host
//    update, the referral bonus and the "paid" mark go in one atomic multi-path write.
// Any reply other than 2xx makes Xendit try again later (up to 6 times in 24 hours).
const P = require('./_lib/pay');
const SV = { '.sv': 'timestamp' };

module.exports = async (req, res) => {
  if (req.method !== 'POST') return P.send(res, 405, { ok: false });
  if (!P.enabled()) return P.send(res, 503, { ok: false, error: 'not configured' });
  if (!P.safeEq(req.headers['x-callback-token'], process.env.XENDIT_CALLBACK_TOKEN)) return P.send(res, 401, { ok: false });
  try {
    const b = P.readBody(req);
    const ext = String(b.external_id || '');
    if (!/^(reg|top)_[A-Za-z0-9]{1,40}_\d{10,14}$/.test(ext) || !b.id) return P.send(res, 200, { ok: true, ignored: 'not ours' });
    const path = 'payments/' + ext;
    let pay = await P.dbGet(path);
    if (!pay) return P.send(res, 200, { ok: true, ignored: 'unknown' });
    if (pay.status === 'paid') return P.send(res, 200, { ok: true, already: true });

    const st = String(b.status || '').toUpperCase();
    if (st === 'EXPIRED') {
      if (pay.status === 'pending') await P.dbPatch('', { [path + '/status']: 'expired', ['payOpen/' + pay.uid + '/' + pay.kind]: null });
      return P.send(res, 200, { ok: true, expired: true });
    }
    if (st !== 'PAID' && st !== 'SETTLED') return P.send(res, 200, { ok: true, ignored: st });

    // trust Xendit's own record, not the body
    const inv = await P.xendit('GET', '/v2/invoices/' + encodeURIComponent(b.id));
    const istat = String(inv.status || '').toUpperCase();
    if (inv.external_id !== ext || inv.id !== pay.invoiceId || (istat !== 'PAID' && istat !== 'SETTLED') || Number(inv.amount) !== pay.amount) {
      await P.dbPatch('', { [path + '/status']: 'check', [path + '/note']: 'invoice does not match: ' + istat + ' ' + inv.amount });
      return P.send(res, 200, { ok: true, flagged: true });
    }

    // claim it (a second call at the same moment gets 412 and is told to retry)
    const tagged = await P.dbGetTagged(path);
    pay = tagged.val;
    if (!pay || pay.status === 'paid') return P.send(res, 200, { ok: true, already: true });
    if (pay.status === 'applying' && Date.now() - (pay.claimedAt || 0) < 120000) return P.send(res, 409, { ok: false, retry: true });
    const claimed = await P.dbPutIf(path, Object.assign({}, pay, { status: 'applying', claimedAt: Date.now() }), tagged.etag);
    if (claimed !== 200) return P.send(res, 409, { ok: false, retry: true });

    const uid = pay.uid, upd = {}, H = 'hosts/' + uid + '/';
    const rec = await P.dbGet('hosts/' + encodeURIComponent(uid));
    let note = '';
    const paidInfo = () => { upd[H + 'paidVia'] = 'qris'; upd[H + 'paidAmount'] = pay.amount; upd[H + 'xenditId'] = inv.id; };
    if (pay.kind === 'register') {
      if (rec && rec.status === 'pending' && P.PLANS[rec.plan]) {
        const cap = P.PLANS[rec.plan].cap;
        upd[H + 'status'] = 'active';
        upd[H + 'quota'] = (Number(rec.used) || 0) + cap;
        upd[H + 'activatedAt'] = SV;
        upd[H + 'activatedBy'] = 'QRIS (Xendit)';
        if (rec.plan !== pay.plan) note = 'package changed after the bill: paid for ' + pay.plan + ', record says ' + rec.plan;
        paidInfo();
        if (rec.fromTrial && rec.invite) upd['refCodes/' + rec.invite + '/trial'] = null;
        if (rec.referrer && !rec.refCredited && rec.referrer !== uid) {
          const isAdmin = await P.dbGet('admins/' + encodeURIComponent(rec.referrer));
          const r = isAdmin === true ? null : await P.dbGet('hosts/' + encodeURIComponent(rec.referrer));
          if (r && P.referralEarns(rec, r)) {
            upd['hosts/' + rec.referrer + '/quota'] = P.quotaOf(r) + P.REF_BONUS;
            upd['hosts/' + rec.referrer + '/refBonus'] = (Number(r.refBonus) || 0) + P.REF_BONUS;
            upd[H + 'refCredited'] = true;
          }
        }
      } else note = 'no pending registration when paid (status ' + (rec ? rec.status : 'none') + '); check by hand';
    } else if (pay.kind === 'topup') {
      if (rec && rec.status === 'active' && !P.isTrial(rec)) {
        upd[H + 'quota'] = P.quotaOf(rec) + pay.n;
        upd[H + 'toppedUp'] = (Number(rec.toppedUp) || 0) + pay.n;
      } else note = 'host not active when the top-up was paid; check by hand';
    }
    upd[path + '/status'] = 'paid';
    upd[path + '/paidAt'] = SV;
    upd[path + '/method'] = String(inv.payment_method || inv.payment_channel || 'QRIS').slice(0, 30);
    if (note) upd[path + '/note'] = note;
    upd['payOpen/' + uid + '/' + pay.kind] = null;
    await P.dbPatch('', upd);
    return P.send(res, 200, { ok: true, applied: !note });
  } catch (e) {
    console.error('[xendit-webhook]', e && e.message);
    return P.send(res, 500, { ok: false });
  }
};
