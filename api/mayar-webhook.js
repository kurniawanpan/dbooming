// Mayar calls this when a payment comes in (web.mayar.id > Integrasi > Webhook, event payment.received).
// 1. The X-Callback-Token header must match MAYAR_WEBHOOK_TOKEN (the Webhook Token shown in Mayar).
// 2. The body only tells us which open bill to look at; each one is then read back from Mayar's API
//    (api/_lib/apply.js), so a forged body can't activate anyone.
// Any reply other than 2xx asks Mayar to try again later.
const P = require('./_lib/pay');
const { applyPayment } = require('./_lib/apply');

// every id-like string and e-mail address anywhere in the body
function hints(body) {
  const ids = new Set(), emails = new Set();
  const walk = (v, depth) => {
    if (depth > 4 || v == null) return;
    if (typeof v === 'string' || typeof v === 'number') {
      const s = String(v).trim();
      if (s.length >= 6 && s.length <= 80) { if (/^[^@\s]+@[^@\s]+$/.test(s)) emails.add(s.toLowerCase()); else ids.add(s); }
      return;
    }
    if (typeof v === 'object') for (const k of Object.keys(v).slice(0, 60)) walk(v[k], depth + 1);
  };
  walk(body, 0);
  return { ids, emails };
}

module.exports = async (req, res) => {
  if (req.method !== 'POST') return P.send(res, 405, { ok: false });
  if (!P.enabled()) return P.send(res, 503, { ok: false, error: 'not configured' });
  if (!P.safeEq(req.headers['x-callback-token'], process.env.MAYAR_WEBHOOK_TOKEN)) return P.send(res, 401, { ok: false });
  try {
    const b = P.readBody(req);
    const ev = typeof b.event === 'string' ? b.event : (b.event && typeof b.event.received === 'string' ? b.event.received : String(b['event.received'] || ''));
    if (/^(membership|shipper)/i.test(ev)) return P.send(res, 200, { ok: true, ignored: ev });
    const { ids, emails } = hints(b);
    const open = (await P.dbGet('payOpen')) || {};
    const exts = [];
    for (const uid of Object.keys(open)) for (const kind of Object.keys(open[uid] || {})) if (typeof open[uid][kind] === 'string') exts.push(open[uid][kind]);
    const byId = [], byEmail = [];
    for (const ext of exts) {
      const pay = await P.dbGet('payments/' + ext);
      if (!pay || pay.status !== 'pending') continue;
      if (ids.has(String(pay.mayarId)) || (pay.mayarTx && ids.has(String(pay.mayarTx)))) byId.push(ext);
      else if (pay.email && emails.has(String(pay.email).toLowerCase())) byEmail.push(ext);
    }
    const todo = byId.length ? byId : byEmail;
    const out = {};
    let retry = false;
    for (const ext of todo) { const r = await applyPayment(ext); out[ext] = r; if (r.retry) retry = true; }
    if (retry) return P.send(res, 409, { ok: false, retry: true });
    return P.send(res, 200, { ok: true, checked: todo.length, results: out });
  } catch (e) {
    console.error('[mayar-webhook]', e && e.message);
    return P.send(res, 500, { ok: false });
  }
};
