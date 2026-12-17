// Shared server code for QRIS payments through Mayar (Vercel serverless functions).
// Secrets live only in Vercel > Project Settings > Environment Variables, never in this repository:
//   MAYAR_API_KEY            Mayar API key (web.mayar.id > Integrasi > API Key)
//   MAYAR_WEBHOOK_TOKEN      Mayar webhook token (web.mayar.id > Integrasi > Webhook), sent as X-Callback-Token
//   FIREBASE_SERVICE_ACCOUNT the JSON of a Firebase service account key (Project settings > Service accounts)
// No npm packages: Node's own fetch and crypto do everything.
const crypto = require('crypto');

const DB_URL = (process.env.FIREBASE_DB_URL || 'https://take-risk-to-win-default-rtdb.asia-southeast1.firebasedatabase.app').replace(/\/$/, '');
const DB_NS = process.env.FIREBASE_DB_NS || '';            // emulator only
const FB_API_KEY = 'AIzaSyAJLkRL3VZ32oewcstA7GV600wc7YbhqlM'; // public web key, same as firebase-config.js
const IDTK_URL = process.env.IDTK_URL || 'https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=' + FB_API_KEY;
const MAYAR_API = (process.env.MAYAR_API_URL || 'https://api.mayar.id/hl/v2').replace(/\/$/, '');

// Keep in step with js/data.js
const PLANS = { family: { price: 150000, cap: 50, name: 'Classic' }, trainer: { price: 300000, cap: 500, name: 'Royale' } };
const DEFAULT_PLAN = 'trainer';
const TOPUPS = { 50: 50000, 100: 90000, 250: 150000 };
const REF_DISCOUNT = 55000;
const REF_BONUS = 50;
// The host pays Mayar's fees (QRIS 0.7% + Mayar 1.5%, plus 11% tax on them = 2.442%), rounded up to Rp1,000
const qrisPrice = base => Math.ceil(base / 0.97558 / 1000) * 1000;

const SITES = ['https://cashino-royale.vercel.app', 'https://dbooming.vercel.app'];

const enabled = () => Boolean(process.env.MAYAR_API_KEY && process.env.MAYAR_WEBHOOK_TOKEN && (process.env.FIREBASE_SERVICE_ACCOUNT || process.env.DB_BEARER));

// ---- Google access token for the database, from the service account (RS256 JWT) ----
let tokCache = null;
const b64u = s => Buffer.from(s).toString('base64url');
async function dbToken() {
  if (process.env.DB_BEARER) return process.env.DB_BEARER;   // tests against the emulator
  if (tokCache && tokCache.exp > Date.now() + 60000) return tokCache.v;
  const sa = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT);
  const now = Math.floor(Date.now() / 1000);
  const head = b64u(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claim = b64u(JSON.stringify({ iss: sa.client_email, scope: 'https://www.googleapis.com/auth/firebase.database https://www.googleapis.com/auth/userinfo.email', aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 }));
  const sig = crypto.createSign('RSA-SHA256').update(head + '.' + claim).sign(sa.private_key, 'base64url');
  const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'grant_type=' + encodeURIComponent('urn:ietf:params:oauth:grant-type:jwt-bearer') + '&assertion=' + head + '.' + claim + '.' + sig });
  const j = await r.json();
  if (!r.ok || !j.access_token) throw new Error('google token ' + r.status);
  tokCache = { v: j.access_token, exp: Date.now() + (j.expires_in || 3600) * 1000 };
  return tokCache.v;
}

// ---- Realtime Database REST ----
const dbUrl = p => DB_URL + '/' + String(p).replace(/^\/+/, '') + '.json' + (DB_NS ? '?ns=' + DB_NS : '');
async function dbReq(method, path, body, extra) {
  const headers = Object.assign({ Authorization: 'Bearer ' + await dbToken() }, extra || {});
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const r = await fetch(dbUrl(path), { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await r.text();
  let val = null; try { val = text ? JSON.parse(text) : null; } catch (e) { val = text; }
  return { status: r.status, val, etag: r.headers.get('etag') };
}
async function dbGet(path) { const r = await dbReq('GET', path); if (r.status !== 200) throw new Error('db get ' + r.status); return r.val; }
async function dbGetTagged(path) { const r = await dbReq('GET', path, undefined, { 'X-Firebase-ETag': 'true' }); if (r.status !== 200) throw new Error('db get ' + r.status); return r; }
async function dbPutIf(path, val, etag) { return (await dbReq('PUT', path, val, { 'if-match': etag })).status; }
async function dbPatch(path, upd) { const r = await dbReq('PATCH', path, upd); if (r.status !== 200) throw new Error('db patch ' + r.status); }

// ---- The host's Firebase sign-in, checked by Google ----
async function verifyUser(idToken) {
  if (!idToken || String(idToken).split('.').length !== 3) return null;
  const r = await fetch(IDTK_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ idToken }) });
  if (!r.ok) return null;
  const u = ((await r.json()).users || [])[0];
  if (!u || !u.localId || !u.email || u.emailVerified !== true) return null;
  return { uid: u.localId, email: u.email };
}

// ---- Mayar ----
async function mayar(method, path, body) {
  const r = await fetch(MAYAR_API + path, { method, headers: { Authorization: 'Bearer ' + process.env.MAYAR_API_KEY, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error('mayar ' + r.status + ' ' + String(j.messages || j.message || '').slice(0, 120)); e.status = r.status; throw e; }
  return j;
}
// Mayar's own record of a payment request: { id, status: 'unpaid' | 'paid' | 'closed', amount }
async function mayarPayment(id) {
  const j = await mayar('GET', '/payments/' + encodeURIComponent(id));
  const d = j && j.data;
  if (!d || String(d.id) !== String(id)) throw new Error('mayar detail: no data');
  return { id: String(d.id), status: String(d.status || '').toLowerCase(), amount: Number(d.amount) };
}

function safeEq(a, b) {
  const x = Buffer.from(String(a || '')), y = Buffer.from(String(b || ''));
  return x.length === y.length && x.length > 0 && crypto.timingSafeEqual(x, y);
}
function readBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string') { try { return JSON.parse(req.body); } catch (e) { return {}; } }
  return {};
}
function send(res, code, obj) {
  res.statusCode = code;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(obj));
}

// Same rules as the site (js/data.js, js/hostgate.js)
const planOf = h => (h && PLANS[h.plan]) ? h.plan : DEFAULT_PLAN;
const quotaOf = h => (h && typeof h.quota === 'number') ? h.quota : PLANS[planOf(h)].cap;
const isTrial = h => Boolean(h && h.plan === 'trial');
function referralEarns(h, r) {
  if (!r || isTrial(r) || r.status !== 'active' || h.refTrial) return false;
  if (r.fromTrial && typeof r.activatedAt === 'number' && typeof h.refAt === 'number' && h.refAt < r.activatedAt) return false;
  return true;
}

module.exports = { PLANS, TOPUPS, REF_DISCOUNT, REF_BONUS, SITES, qrisPrice, enabled, dbGet, dbGetTagged, dbPutIf, dbPatch, verifyUser, mayar, mayarPayment, safeEq, readBody, send, planOf, quotaOf, isTrial, referralEarns };
