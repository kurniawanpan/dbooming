/* D'booming v4 — network layer: Firebase Realtime Database, or local (same-browser tabs) */
'use strict';

const NET = { mode: 'offline', ready: false, uid: null, api: null, error: null, room: null };
const R = (sub = '') => 'rooms/' + NET.room + (sub ? '/' + sub : '');

function getFirebaseConfig() {
  const w = window.DBOOMING_FIREBASE_CONFIG;
  return (w && w.apiKey && w.databaseURL) ? w : null;
}

// Local backend: localStorage + BroadcastChannel. For testing host + players as tabs in ONE browser.
function createLocalBackend() {
  const KEY = 'dbooming_local_db';
  const ch = ('BroadcastChannel' in window) ? new BroadcastChannel('dbooming_local_db') : null;
  let tree = {};
  try { tree = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) { tree = {}; }
  const listeners = new Set();
  const split = p => String(p).split('/').filter(Boolean);
  const getAt = p => {
    let n = tree;
    for (const k of split(p)) { if (n == null || typeof n !== 'object') return null; n = n[k]; }
    return n === undefined ? null : clean(n);
  };
  const setAt = (p, v) => {
    const ks = split(p);
    if (!ks.length) { tree = v || {}; return; }
    let n = tree;
    for (let i = 0; i < ks.length - 1; i++) {
      if (typeof n[ks[i]] !== 'object' || n[ks[i]] === null) n[ks[i]] = {};
      n = n[ks[i]];
    }
    const last = ks[ks.length - 1];
    if (v === null || v === undefined) delete n[last]; else n[last] = clean(v);
  };
  const related = (a, b) => {
    const A = split(a).join('/'), B = split(b).join('/');
    return A === B || A.startsWith(B + '/') || B.startsWith(A + '/');
  };
  const notify = paths => listeners.forEach(l => { if (paths.some(p => related(p, l.path))) l.cb(getAt(l.path)); });
  const commit = ops => {
    ops.forEach(([p, v]) => setAt(p, v));
    try { localStorage.setItem(KEY, JSON.stringify(tree)); } catch (e) {}
    if (ch) ch.postMessage(ops);
    notify(ops.map(o => o[0]));
    return Promise.resolve();
  };
  if (ch) ch.onmessage = e => {
    if (!Array.isArray(e.data)) return;
    e.data.forEach(([p, v]) => setAt(p, v));
    notify(e.data.map(o => o[0]));
  };
  let uid = sessionStorage.getItem('dbooming_local_uid');
  if (!uid) { uid = 'u' + Math.random().toString(36).slice(2, 10); sessionStorage.setItem('dbooming_local_uid', uid); }
  const onLeave = [];
  window.addEventListener('pagehide', () => { if (onLeave.length) commit(onLeave.map(p => [p, null])); });
  // Simulated Google account for local testing (email kept per tab)
  let localUser = null;
  try { localUser = JSON.parse(sessionStorage.getItem('dbooming_local_user') || 'null'); } catch (e) {}
  const api = {
    kind: 'local', uid,
    user: () => localUser ? { uid, email: localUser.email, name: localUser.name, anon: false, verified: true } : { uid, anon: true },
    signInGoogle: async () => {
      const email = (window.__testEmail || prompt('Email (simulasi Google)', 'host@example.com') || '').trim();
      if (!email) throw new Error('cancelled');
      localUser = { email, name: email.split('@')[0] };
      sessionStorage.setItem('dbooming_local_user', JSON.stringify(localUser));
    },
    signOut: async () => { localUser = null; sessionStorage.removeItem('dbooming_local_user'); },
    idToken: async () => 'local-test-token',
    set: (p, v) => commit([[p, v]]),
    update: (p, obj) => {
      const ks = Object.keys(obj);
      if (ks.some(a => ks.some(b => a !== b && (b + '/').startsWith(a + '/')))) return Promise.reject(new Error('overlapping update paths'));
      return commit(Object.entries(obj).map(([k, v]) => [p + '/' + k, v]));
    },
    remove: p => commit([[p, null]]),
    get: async p => getAt(p),
    on: (p, cb) => { const l = { path: p, cb }; listeners.add(l); setTimeout(() => cb(getAt(p)), 0); return () => listeners.delete(l); },
    onDisconnectRemove: p => { onLeave.push(p); },
    serverNow: () => Date.now(),
    stamp: () => Date.now()
  };
  return api;
}

// Firebase backend: Realtime Database + Anonymous Auth
async function createFirebaseBackend(cfg) {
  const F = window.DBFirebase;
  // Sign-in runs through this site's own /__/auth (proxied to Firebase by vercel.json), so the
  // redirect sign-in survives browsers that block cross-site storage (Safari, Chrome, in-app browsers).
  const OWN_AUTH_DOMAIN = false; // switch on once Google accepts https://<site>/__/auth/handler
  if (OWN_AUTH_DOMAIN && ['cashino-royale.vercel.app', 'dbooming.vercel.app'].includes(location.hostname)) cfg = Object.assign({}, cfg, { authDomain: location.hostname });
  const app = F.initializeApp(cfg);
  const auth = F.getAuth(app);
  const db = F.getDatabase(app);
  await auth.authStateReady();
  try { await F.getRedirectResult(auth); } catch (e) { console.warn('[auth] redirect', e && e.code); }
  if (!auth.currentUser) await F.signInAnonymously(auth);
  let offset = 0;
  F.onValue(F.ref(db, '.info/serverTimeOffset'), s => { offset = s.val() || 0; });
  const r = p => F.ref(db, p);
  const api = {
    kind: 'firebase',
    get uid() { return auth.currentUser ? auth.currentUser.uid : null; },
    user: () => {
      const u = auth.currentUser;
      return u ? { uid: u.uid, email: u.email || '', name: u.displayName || '', anon: u.isAnonymous, verified: Boolean(u.emailVerified) } : { uid: null, anon: true };
    },
    // Hosts sign in with Google (popup; falls back to a full-page redirect where popups are blocked)
    signInGoogle: async () => {
      const provider = new F.GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      try { await F.signInWithPopup(auth, provider); }
      catch (e) {
        if (/popup-blocked|operation-not-supported|popup-closed-by-browser/.test(e.code || '')) {
          if (!OWN_AUTH_DOMAIN) throw new Error('Popup login diblokir browser. Izinkan pop-up untuk situs ini, lalu klik "Masuk dengan Google" lagi.');
          await F.signInWithRedirect(auth, provider); return;
        }
        throw e;
      }
      NET.uid = auth.currentUser.uid;
    },
    signOut: async () => { await F.signOut(auth); await F.signInAnonymously(auth); NET.uid = auth.currentUser.uid; },
    idToken: async () => auth.currentUser ? auth.currentUser.getIdToken() : null,
    claims: async () => { try { const t = await auth.currentUser.getIdTokenResult(); return { email: t.claims.email, email_verified: t.claims.email_verified, provider: t.signInProvider }; } catch (e) { return null; } },
    set: (p, v) => F.set(r(p), clean(v)),
    update: (p, obj) => F.update(r(p), clean(obj)),
    remove: p => F.remove(r(p)),
    get: async p => (await F.get(r(p))).val(),
    on: (p, cb) => F.onValue(r(p), s => cb(s.val()), err => console.warn('[firebase] listen', p, err && err.message)),
    onDisconnectRemove: p => F.onDisconnect(r(p)).remove(),
    serverNow: () => Date.now() + offset,
    stamp: () => ({ '.sv': 'timestamp' })
  };
  return api;
}

async function initNet() {
  const cfg = getFirebaseConfig();
  try {
    if (cfg && window.DBFirebase) {
      NET.api = await Promise.race([
        createFirebaseBackend(cfg),
        new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 12000))
      ]);
      NET.mode = 'firebase';
    } else {
      NET.api = createLocalBackend();
      NET.mode = 'local';
    }
  } catch (e) {
    console.error('[net] Firebase gagal:', e);
    NET.error = e.code || e.message;
    NET.api = createLocalBackend();
    NET.mode = 'local';
  }
  NET.uid = NET.api.uid;
  NET.ready = true;
}
