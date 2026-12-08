/* CASHINO ROYALE — paid HOST access: Google sign-in → registration & bank transfer → activation by the MAIN HOST */
'use strict';

const rupiah = n => 'Rp' + Number(n).toLocaleString('id-ID');
const hostRef = uid => 'CR-' + String(uid || '').replace(/[^A-Za-z0-9]/g, '').slice(0, 6).toUpperCase();

function gateShell(inner) {
  const root = document.getElementById('host-app');
  const u = NET.api.user();
  root.innerHTML = `
    <div class="topbar">
      <div class="brand"><img class="brand-logo" src="assets/emblem.webp" alt="">
        <div style="min-width:0"><div class="brand-title">CASHINO ROYALE <span>— HOST</span></div>
        <div class="brand-sub">${esc(t('appSub'))}</div></div></div>
      <div class="top-actions">
        ${u && !u.anon ? `<span class="pill sky">${esc(u.email)}</span><button class="icon-btn" onclick="gateSignOut()">${LX('Keluar', 'Sign out')}</button>` : ''}
        <div class="seg"><button class="${LANG === 'id' ? 'on' : ''}" onclick="setLang('id'); gateRerender()">ID</button><button class="${LANG === 'en' ? 'on' : ''}" onclick="setLang('en'); gateRerender()">EN</button></div>
      </div>
    </div>
    <div class="gate-wrap">${inner}</div>`;
}
let gateRerender = () => {};
async function gateSignOut() { try { await NET.api.signOut(); } catch (e) {} location.href = location.pathname + '?host=1'; }

function payBoxHtml(uid) {
  return `<div class="paybox">
    <div class="pb-k">${LX('Biaya akses HOST', 'HOST access fee')}</div>
    <div class="pb-price">${rupiah(HOST_PRICE)} <small>${LX('sekali bayar • berlaku seterusnya', 'one-time • lifetime access')}</small></div>
    <div class="pb-row"><span>${LX('Bank', 'Bank')}</span><b>${HOST_BANK.bank}</b></div>
    <div class="pb-row"><span>${LX('No. rekening', 'Account no.')}</span><b class="mono">${HOST_BANK.number}</b><button class="btn btn-ghost pb-copy" onclick="navigator.clipboard && navigator.clipboard.writeText('${HOST_BANK.number}'); toast('${LX('Disalin', 'Copied')}', 'ok')">⧉</button></div>
    <div class="pb-row"><span>${LX('Atas nama', 'Account name')}</span><b>${esc(HOST_BANK.name)}</b></div>
    <div class="pb-row"><span>${LX('Berita transfer', 'Transfer note')}</span><b class="mono">${hostRef(uid)}</b></div>
  </div>`;
}

// ---------- screens ----------
function screenSignIn() {
  return new Promise(resolve => {
    const draw = () => gateShell(`
      <div class="gate-card">
        <div class="gate-ico">👑</div>
        <h2>${LX('Masuk sebagai HOST', 'Sign in as HOST')}</h2>
        <p class="muted">${LX('HOST memandu permainan di proyektor dan menerima laporan analisa setiap pemain lewat email. Akses HOST berbayar sekali (' + rupiah(HOST_PRICE) + ') dan berlaku seterusnya.', 'The HOST runs the game on the projector and receives every player\'s report by email. HOST access is a one-time fee (' + rupiah(HOST_PRICE) + ') with lifetime access.')}</p>
        <button class="btn btn-primary btn-xl g-btn" id="g-signin"><span class="g-logo">G</span> ${LX('Masuk dengan Google', 'Sign in with Google')}</button>
        <p class="muted" style="font-size:12px">${LX('Sudah terdaftar? Masuk dengan akun Google yang sama.', 'Already registered? Sign in with the same Google account.')}</p>
        <a class="gate-link" href="${location.pathname}?join=1">📱 ${LX('Saya pemain — gabung ke permainan', 'I am a player — join a game')}</a>
      </div>`);
    gateRerender = () => { draw(); bind(); };
    const bind = () => {
      document.getElementById('g-signin').onclick = async () => {
        try { await NET.api.signInGoogle(); NET.uid = NET.api.uid; resolve(); }
        catch (e) { toast((e && (e.code || e.message)) || 'Sign-in error', 'bad'); }
      };
    };
    draw(); bind();
  });
}

function screenRegister(u, rec) {
  return new Promise(resolve => {
    const v = rec || {};
    const draw = () => gateShell(`
      <div class="gate-grid">
        <div class="gate-card left">
          <h2>${LX('Daftar sebagai HOST', 'Register as HOST')}</h2>
          <p class="muted">${LX('Isi data di bawah, transfer biaya akses, lalu kirim permintaan aktivasi. Akunmu aktif setelah pembayaran dicek.', 'Fill in your details, transfer the access fee, then send the activation request. Your account goes live once the payment is checked.')}</p>
          <div class="field"><label>${LX('Nama lengkap', 'Full name')} *</label><input id="r-name" maxlength="60" value="${esc(v.name || u.name || '')}"></div>
          <div class="field"><label>${LX('Sekolah / organisasi', 'School / organisation')} *</label><input id="r-org" maxlength="80" value="${esc(v.org || '')}"></div>
          <div class="field"><label>${LX('No. WhatsApp', 'WhatsApp no.')}</label><input id="r-wa" maxlength="20" inputmode="tel" value="${esc(v.wa || '')}" placeholder="08…"></div>
          <div class="field"><label>${LX('Email laporan (akun Google)', 'Report email (Google account)')}</label><input value="${esc(u.email)}" disabled></div>
          <div class="field"><label>${LX('Nama pengirim di rekening', 'Name on the sending account')} *</label><input id="r-payer" maxlength="60" value="${esc(v.payer || '')}"></div>
          <div class="field"><label>${LX('Tanggal transfer', 'Transfer date')} *</label><input id="r-date" type="date" value="${esc(v.paidOn || new Date().toISOString().slice(0, 10))}"></div>
          <label class="team-check"><input type="checkbox" id="r-ok"> ${LX('Saya sudah mentransfer ' + rupiah(HOST_PRICE) + ' ke rekening di samping.', 'I have transferred ' + rupiah(HOST_PRICE) + ' to the account shown.')}</label>
          <button class="btn btn-primary btn-xl" id="r-send" style="width:100%;margin-top:12px">${LX('Kirim permintaan aktivasi', 'Send activation request')}</button>
        </div>
        <div class="gate-card right">${payBoxHtml(u.uid)}
          <ol class="gate-steps">
            <li>${LX('Transfer ' + rupiah(HOST_PRICE) + ' ke rekening di atas. Tulis berita transfer <b>' + hostRef(u.uid) + '</b>.', 'Transfer ' + rupiah(HOST_PRICE) + ' to the account above with the note <b>' + hostRef(u.uid) + '</b>.')}</li>
            <li>${LX('Isi formulir dan kirim permintaan aktivasi.', 'Fill in the form and send the activation request.')}</li>
            <li>${LX('Setelah pembayaran dicek, akses HOST aktif. Halaman ini otomatis lanjut.', 'Once the payment is checked your HOST access goes live — this page continues by itself.')}</li>
          </ol>
        </div>
      </div>`);
    const bind = () => {
      document.getElementById('r-send').onclick = async () => {
        const val = id => (document.getElementById(id).value || '').trim();
        const name = val('r-name'), org = val('r-org'), payer = val('r-payer'), paidOn = val('r-date');
        if (!name || !org || !payer || !paidOn) { toast(LX('Lengkapi data bertanda *', 'Please fill in the fields marked *'), 'bad'); return; }
        if (!document.getElementById('r-ok').checked) { toast(LX('Centang konfirmasi transfer dulu', 'Please tick the transfer confirmation'), 'bad'); return; }
        const data = { email: u.email, name, org, wa: val('r-wa'), payer, paidOn, ref: hostRef(u.uid), status: 'pending', requestedAt: NET.api.serverNow() };
        try {
          await NET.api.set('hosts/' + u.uid, data);
          notifyOwner();
          resolve();
        } catch (e) { toast(LX('Gagal mengirim: ', 'Could not send: ') + (e.code || e.message), 'bad'); }
      };
    };
    gateRerender = () => { draw(); bind(); };
    draw(); bind();
  });
}

function screenPending(u, rec) {
  return new Promise(resolve => {
    let unsub = null;
    const draw = () => gateShell(`
      <div class="gate-card">
        <div class="gate-ico spin">⏳</div>
        <h2>${LX('Menunggu aktivasi', 'Waiting for activation')}</h2>
        <p class="muted">${LX('Terima kasih, ' + esc(rec.name) + '! Permintaanmu sudah diterima. Halaman ini otomatis lanjut begitu akses HOST diaktifkan.', 'Thank you, ' + esc(rec.name) + '! Your request was received. This page continues automatically once HOST access is activated.')}</p>
        <div class="pend-info"><span>${LX('Pengirim', 'Sender')}: <b>${esc(rec.payer)}</b></span><span>${LX('Tanggal', 'Date')}: <b>${esc(rec.paidOn)}</b></span><span>Ref: <b class="mono">${esc(rec.ref)}</b></span></div>
        ${payBoxHtml(u.uid)}
        <button class="btn btn-ghost" id="p-edit" style="margin-top:12px">✏️ ${LX('Ubah data', 'Edit details')}</button>
      </div>`);
    const bind = () => { document.getElementById('p-edit').onclick = () => { if (unsub) unsub(); resolve('edit'); }; };
    gateRerender = () => { draw(); bind(); };
    draw(); bind();
    unsub = NET.api.on('hosts/' + u.uid + '/status', st => {
      if (st === 'active') { if (unsub) unsub(); sfx.win(); toast(LX('Akses HOST aktif! 🎉', 'HOST access is live! 🎉'), 'ok'); setTimeout(() => resolve('active'), 900); }
    });
  });
}

// Lets the owner know a new host is waiting (through the same Apps Script; the script verifies the sign-in)
async function notifyOwner() {
  if (NET.mode !== 'firebase' || typeof REPORT_URL === 'undefined') return;
  try {
    const idToken = await NET.api.idToken();
    fetch(REPORT_URL, { method: 'POST', mode: 'no-cors', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ type: 'register', idToken, adminUrl: location.origin + location.pathname + '?admin=1' }) });
  } catch (e) {}
}

// Returns { admin } once this device may host
async function hostGate() {
  for (;;) {
    const u = NET.api.user();
    if (!u || u.anon) { await screenSignIn(); continue; }
    try { NET.isAdmin = (await NET.api.get('admins/' + u.uid)) === true; } catch (e) { NET.isAdmin = false; }
    if (NET.isAdmin) return { admin: true };
    let rec = null;
    try { rec = await NET.api.get('hosts/' + u.uid); } catch (e) { rec = null; }
    if (rec && rec.status === 'active') return { admin: false };
    if (rec && rec.status === 'pending') {
      const r = await screenPending(u, rec);
      if (r === 'active') return { admin: false };
      await screenRegister(u, rec);
      continue;
    }
    await screenRegister(u, rec);
  }
}

// ---------- MAIN HOST: activate new hosts with one click ----------
let ADM = { tab: 'pending', hosts: {}, unsub: null };
function adminOpen() {
  const prev = document.getElementById('admin-view'); if (prev) prev.remove();
  const el = document.createElement('div');
  el.id = 'admin-view'; el.className = 'admin-view';
  document.body.appendChild(el);
  if (ADM.unsub) ADM.unsub();
  ADM.unsub = NET.api.on('hosts', v => { ADM.hosts = v || {}; adminRender(); });
  adminRender();
}
function adminClose() { if (ADM.unsub) { ADM.unsub(); ADM.unsub = null; } const el = document.getElementById('admin-view'); if (el) el.remove(); }
function adminTab(tab) { ADM.tab = tab; adminRender(); }
async function adminSet(uid, status) {
  const h = ADM.hosts[uid]; if (!h) return;
  if (status !== 'active' && !confirm(LX('Nonaktifkan akses HOST untuk ' + h.email + '?', 'Deactivate HOST access for ' + h.email + '?'))) return;
  const me = NET.api.user();
  try {
    await NET.api.update('hosts/' + uid, status === 'active'
      ? { status: 'active', activatedAt: NET.api.serverNow(), activatedBy: me.email }
      : { status: 'disabled', disabledAt: NET.api.serverNow() });
    sfx.lock(); toast(status === 'active' ? LX('Diaktifkan: ', 'Activated: ') + h.email : LX('Dinonaktifkan: ', 'Deactivated: ') + h.email, 'ok');
  } catch (e) { toast(e.code || e.message, 'bad'); }
}
function adminRender() {
  const el = document.getElementById('admin-view'); if (!el) return;
  const all = Object.entries(ADM.hosts).map(([uid, h]) => ({ uid, ...h })).sort((a, b) => (b.requestedAt || 0) - (a.requestedAt || 0));
  const pend = all.filter(h => h.status === 'pending'), act = all.filter(h => h.status === 'active'), off = all.filter(h => h.status !== 'pending' && h.status !== 'active');
  const list = { pending: pend, active: act, other: off }[ADM.tab];
  const d = ms => ms ? new Date(ms).toLocaleString(LANG === 'en' ? 'en-GB' : 'id-ID', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—';
  el.innerHTML = `<div class="admin-in">
    <div class="admin-head">
      <div><div class="card-title" style="font-size:26px">👑 MAIN HOST</div><div class="muted" style="font-weight:700">${LX('Aktivasi host berbayar', 'Paid host activation')} • ${esc((NET.api.user() || {}).email || '')}</div></div>
      <button class="btn btn-ghost" onclick="adminClose()">✕ ${LX('Tutup', 'Close')}</button>
    </div>
    <div class="admin-stats">
      <div><b>${pend.length}</b><span>${LX('Menunggu', 'Pending')}</span></div>
      <div><b>${act.length}</b><span>${LX('Host aktif', 'Active hosts')}</span></div>
      <div><b>${rupiah(act.length * HOST_PRICE)}</b><span>${LX('Total diterima', 'Total received')}</span></div>
    </div>
    <div class="seg admin-tabs">
      <button class="${ADM.tab === 'pending' ? 'on' : ''}" onclick="adminTab('pending')">${LX('Menunggu', 'Pending')} (${pend.length})</button>
      <button class="${ADM.tab === 'active' ? 'on' : ''}" onclick="adminTab('active')">${LX('Aktif', 'Active')} (${act.length})</button>
      <button class="${ADM.tab === 'other' ? 'on' : ''}" onclick="adminTab('other')">${LX('Nonaktif', 'Disabled')} (${off.length})</button>
    </div>
    <div class="admin-list">${list.length ? list.map(h => `
      <div class="adm-row ${h.status}">
        <div class="adm-main">
          <div class="adm-name">${esc(h.name || '—')} <span class="muted">• ${esc(h.org || '')}</span></div>
          <div class="adm-sub">📧 ${esc(h.email || '')}${h.wa ? ` • 📱 <a href="https://wa.me/${esc(String(h.wa).replace(/\D/g, '').replace(/^0/, '62'))}" target="_blank" rel="noopener">${esc(h.wa)}</a>` : ''}</div>
          <div class="adm-sub">💸 ${LX('Pengirim', 'Sender')}: <b>${esc(h.payer || '—')}</b> • ${esc(h.paidOn || '')} • Ref <b class="mono">${esc(h.ref || '')}</b></div>
          <div class="adm-sub muted">${LX('Diminta', 'Requested')} ${d(h.requestedAt)}${h.activatedAt ? ' • ' + LX('Aktif sejak', 'Active since') + ' ' + d(h.activatedAt) : ''}</div>
        </div>
        <div class="adm-act">${h.status === 'active'
          ? `<button class="btn btn-ghost" onclick="adminSet('${esc(h.uid)}', 'disabled')">⛔ ${LX('Nonaktifkan', 'Deactivate')}</button>`
          : `<button class="btn btn-primary" onclick="adminSet('${esc(h.uid)}', 'active')">✅ ${LX('Aktifkan', 'Activate')}</button>`}</div>
      </div>`).join('') : `<div class="empty-state"><div style="font-size:34px">🗂</div><div style="font-weight:800;margin-top:6px">${LX('Belum ada data', 'Nothing here yet')}</div></div>`}</div>
    <div class="muted" style="font-size:12px;margin-top:10px">${LX('Cocokkan nama pengirim, tanggal, dan berita transfer dengan mutasi BCA sebelum menekan Aktifkan.', 'Match the sender name, date and transfer note against your BCA statement before pressing Activate.')}</div>
  </div>`;
}
