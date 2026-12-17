// Applies one paid Mayar bill to the host's record, once.
// Used by the webhook (api/mayar-webhook.js) and by the "check my payment" call (api/pay-create.js).
// 1. Mayar's own record is read with the API key, so a forged webhook can't activate anyone.
// 2. payments/{ext} is claimed with a conditional write, and the host update, the referral bonus
//    and the "paid" mark go in one atomic multi-path write.
const P = require('./pay');
const SV = { '.sv': 'timestamp' };

async function clearOpen(upd, pay, ext) {
  const open = await P.dbGet('payOpen/' + encodeURIComponent(pay.uid) + '/' + pay.kind);
  if (open === ext) upd['payOpen/' + pay.uid + '/' + pay.kind] = null;
}

// → { already } | { pending } | { expired } | { flagged } | { retry } | { applied, note }
async function applyPayment(ext) {
  if (!/^(reg|top)_[A-Za-z0-9]{1,40}_\d{10,14}$/.test(ext)) return { ignored: true };
  const path = 'payments/' + ext;
  let pay = await P.dbGet(path);
  if (!pay || !pay.mayarId) return { ignored: true };
  if (pay.status === 'paid') return { already: true };

  // trust Mayar's own record, not the webhook body
  const m = await P.mayarPayment(pay.mayarId);
  if (m.status === 'closed') {
    if (pay.status === 'pending') { const upd = { [path + '/status']: 'expired' }; await clearOpen(upd, pay, ext); await P.dbPatch('', upd); }
    return { expired: true };
  }
  if (m.status !== 'paid') return { pending: true };
  if (m.amount !== pay.amount) {
    await P.dbPatch('', { [path + '/status']: 'check', [path + '/note']: 'Mayar says paid ' + m.amount + ', bill was ' + pay.amount });
    return { flagged: true };
  }

  // claim it (a second call at the same moment is told to retry)
  const tagged = await P.dbGetTagged(path);
  pay = tagged.val;
  if (!pay || pay.status === 'paid') return { already: true };
  if (pay.status === 'applying' && Date.now() - (pay.claimedAt || 0) < 120000) return { retry: true };
  const claimed = await P.dbPutIf(path, Object.assign({}, pay, { status: 'applying', claimedAt: Date.now() }), tagged.etag);
  if (claimed !== 200) return { retry: true };

  const uid = pay.uid, upd = {}, H = 'hosts/' + uid + '/';
  const rec = await P.dbGet('hosts/' + encodeURIComponent(uid));
  let note = '';
  const paidInfo = () => { upd[H + 'paidVia'] = 'qris'; upd[H + 'paidAmount'] = pay.amount; upd[H + 'mayarId'] = pay.mayarId; };
  if (pay.kind === 'register') {
    if (rec && rec.status === 'pending' && P.PLANS[rec.plan]) {
      const cap = P.PLANS[rec.plan].cap;
      upd[H + 'status'] = 'active';
      upd[H + 'quota'] = (Number(rec.used) || 0) + cap;
      upd[H + 'activatedAt'] = SV;
      upd[H + 'activatedBy'] = 'QRIS (Mayar)';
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
    } else note = 'host not active when the extra quota was paid; check by hand';
  }
  upd[path + '/status'] = 'paid';
  upd[path + '/paidAt'] = SV;
  if (note) upd[path + '/note'] = note;
  await clearOpen(upd, pay, ext);
  await P.dbPatch('', upd);
  return { applied: !note, note };
}

module.exports = { applyPayment };
