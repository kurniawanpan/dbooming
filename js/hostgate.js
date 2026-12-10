/* CASHINO ROYALE — paid HOST access: Google sign-in → registration & bank transfer → activation by the MAIN HOST */
'use strict';

const rupiah = n => 'Rp' + Number(n).toLocaleString('id-ID');
const emailKey = e => String(e || '').toLowerCase().replace(/\./g, ',');
const ROLE_NAME = { coach: ['Coach', 'Coach'], partner: ['Partner', 'Partner'] };
const roleName = r => (ROLE_NAME[r] || [r, r])[LANG === 'en' ? 1 : 0];
const hostRef = uid => 'CR-' + String(uid || '').replace(/[^A-Za-z0-9]/g, '').slice(0, 6).toUpperCase();
// A host's referral code is the same short code as their transfer note
const refCodeOf = hostRef;
const cleanRef = c => String(c || '').toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 12);
const priceOf = rec => (rec && rec.price) || LEGACY_PRICE;   // records from before the price field = old price
const pendingRef = () => { try { return cleanRef(localStorage.getItem('cr_ref')); } catch (e) { return ''; } };
const shareLink = code => location.origin + location.pathname + '?ref=' + encodeURIComponent(code);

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

function payBoxHtml(uid, price = HOST_PRICE, refCode = '') {
  const disc = price < HOST_PRICE;
  return `<div class="paybox">
    <div class="pb-k">${LX('Biaya akses HOST', 'HOST access fee')}</div>
    <div class="pb-price"><span id="pb-amt">${rupiah(price)}</span> <s id="pb-old" class="pb-old" ${disc ? '' : 'hidden'}>${rupiah(HOST_PRICE)}</s>
      <small>${LX('sekali bayar • berlaku seterusnya', 'one-time • lifetime access')}</small>
      <small id="pb-refnote" class="pb-refnote" ${disc ? '' : 'hidden'}>🎟 ${LX('Potongan referal', 'Referral discount')} −${rupiah(REF_DISCOUNT)}${refCode ? ' • ' + esc(refCode) : ''}</small></div>
    <div class="pb-row"><span>${LX('Bank', 'Bank')}</span><b>${HOST_BANK.bank}</b></div>
    <div class="pb-row"><span>${LX('No. rekening', 'Account no.')}</span><b class="mono">${HOST_BANK.number}</b><button class="btn btn-ghost pb-copy" onclick="navigator.clipboard && navigator.clipboard.writeText('${HOST_BANK.number}'); toast('${LX('Disalin', 'Copied')}', 'ok')">⧉</button></div>
    <div class="pb-row"><span>${LX('Atas nama', 'Account name')}</span><b>${esc(HOST_BANK.name)}</b></div>
    <div class="pb-row"><span>${LX('Berita transfer', 'Transfer note')}</span><b class="mono">${hostRef(uid)}</b></div>
  </div>`;
}

// ---------- screens ----------
function screenSignIn() {
  return new Promise(resolve => {
    const reg = window.splashChoice === 'register';
    const draw = () => gateShell(`
      <div class="gate-card">
        <div class="gate-ico">👑</div>
        <h2>${reg ? LX('Daftar sebagai HOST', 'Register as HOST') : LX('Masuk sebagai HOST', 'Sign in as HOST')}</h2>
        ${reg ? `<p class="muted" style="font-weight:800">${LX('Langkah 1 dari 3: masuk dengan akun Google yang akan menerima laporan analisa pemain.', 'Step 1 of 3: sign in with the Google account that will receive the players\' analysis reports.')}</p>` : ''}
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
    // referral state survives language re-renders; prefilled from ?ref= links
    let ref = v.referral && v.referrer ? { code: v.referral, uid: v.referrer, name: '' } : null;
    let refInput = v.referral || pendingRef();
    const price = () => ref ? HOST_PRICE - REF_DISCOUNT : HOST_PRICE;
    const draw = () => gateShell(`
      <div class="gate-grid">
        <div class="gate-card left">
          <h2>${LX('Daftar sebagai HOST', 'Register as HOST')}</h2>
          <p class="muted">${LX('Isi data di bawah, transfer biaya akses, lalu kirim permintaan aktivasi. Akunmu aktif setelah pembayaran dicek.', 'Fill in your details, transfer the access fee, then send the activation request. Your account goes live once the payment is checked.')}</p>
          <div class="field"><label>${LX('Nama lengkap', 'Full name')} *</label><input id="r-name" maxlength="60" value="${esc(v.name || u.name || '')}"></div>
          <div class="field"><label>${LX('Sekolah / organisasi', 'School / organisation')} *</label><input id="r-org" maxlength="80" value="${esc(v.org || '')}"></div>
          <div class="field"><label>${LX('No. WhatsApp', 'WhatsApp no.')}</label><input id="r-wa" maxlength="20" inputmode="tel" value="${esc(v.wa || '')}" placeholder="08…"></div>
          <div class="field"><label>${LX('Email laporan (akun Google)', 'Report email (Google account)')}</label><input value="${esc(u.email)}" disabled></div>
          <div class="field"><label>🎟 ${LX('Kode referal (opsional)', 'Referral code (optional)')}</label>
            <div class="ref-row"><input id="r-ref" maxlength="12" value="${esc(refInput)}" placeholder="CR-XXXXXX" autocapitalize="characters">
              <button class="btn btn-ghost" id="r-ref-apply" type="button">${LX('Pakai', 'Apply')}</button></div>
            <div class="ref-msg ${ref ? 'ok' : ''}" id="r-ref-msg">${ref ? '✅ ' + LX('Kode dipakai — potongan ', 'Code applied — discount ') + rupiah(REF_DISCOUNT) : LX('Punya kode dari host lain? Hemat ', 'Got a code from another host? Save ') + rupiah(REF_DISCOUNT) + '.'}</div></div>
          <div class="field"><label>${LX('Nama pengirim di rekening', 'Name on the sending account')} *</label><input id="r-payer" maxlength="60" value="${esc(v.payer || '')}"></div>
          <div class="field"><label>${LX('Tanggal transfer', 'Transfer date')} *</label><input id="r-date" type="date" value="${esc(v.paidOn || new Date().toISOString().slice(0, 10))}"></div>
          <label class="team-check"><input type="checkbox" id="r-ok"> ${LX('Saya sudah mentransfer', 'I have transferred')} <b class="r-amt">${rupiah(price())}</b> ${LX('ke rekening di samping.', 'to the account shown.')}</label>
          <button class="btn btn-primary btn-xl" id="r-send" style="width:100%;margin-top:12px">${LX('Kirim & lanjut konfirmasi pembayaran', 'Send & continue to payment confirmation')}</button>
        </div>
        <div class="gate-card right">${payBoxHtml(u.uid, price(), ref ? ref.code : '')}
          <ol class="gate-steps">
            <li>${LX('Transfer', 'Transfer')} <b class="r-amt">${rupiah(price())}</b> ${LX('ke rekening di atas. Tulis berita transfer', 'to the account above with the note')} <b>${hostRef(u.uid)}</b>.</li>
            <li>${LX('Isi formulir dan kirim.', 'Fill in the form and send it.')}</li>
            <li>${LX('Kirim <b>bukti transfer</b> lewat tombol WhatsApp di halaman berikutnya.', 'Send the <b>transfer proof</b> with the WhatsApp button on the next page.')}</li>
            <li>${LX('Setelah pembayaran dicek, akses HOST aktif. Halaman ini otomatis lanjut.', 'Once the payment is checked your HOST access goes live — this page continues by itself.')}</li>
          </ol>
        </div>
      </div>`);
    const showPrice = () => {
      const p = price();
      document.querySelectorAll('.r-amt').forEach(el => { el.textContent = rupiah(p); });
      const amt = document.getElementById('pb-amt'); if (amt) amt.textContent = rupiah(p);
      const old = document.getElementById('pb-old'); if (old) old.hidden = !ref;
      const note = document.getElementById('pb-refnote');
      if (note) { note.hidden = !ref; note.textContent = '🎟 ' + LX('Potongan referal', 'Referral discount') + ' −' + rupiah(REF_DISCOUNT) + (ref ? ' • ' + ref.code : ''); }
    };
    const setMsg = (html, cls) => { const m = document.getElementById('r-ref-msg'); m.className = 'ref-msg ' + (cls || ''); m.innerHTML = html; };
    const applyRef = async (quiet) => {
      const code = cleanRef(document.getElementById('r-ref').value);
      document.getElementById('r-ref').value = code; refInput = code;
      if (!code) { ref = null; setMsg(LX('Punya kode dari host lain? Hemat ', 'Got a code from another host? Save ') + rupiah(REF_DISCOUNT) + '.'); showPrice(); return true; }
      if (code === refCodeOf(u.uid)) { ref = null; setMsg('⚠️ ' + LX('Tidak bisa memakai kode milik sendiri.', 'You can\'t use your own code.'), 'bad'); showPrice(); return false; }
      let r = null;
      try { r = await NET.api.get('refCodes/' + code); } catch (e) { r = null; }
      if (!r || !r.uid || r.uid === u.uid) { ref = null; setMsg('⚠️ ' + LX('Kode referal tidak ditemukan.', 'Referral code not found.'), 'bad'); showPrice(); return false; }
      ref = { code, uid: r.uid, name: r.name || '' };
      setMsg('✅ ' + LX('Kode dari ', 'Code from ') + '<b>' + esc(ref.name || code) + '</b> — ' + LX('potongan ', 'discount ') + rupiah(REF_DISCOUNT), 'ok');
      if (!quiet) sfx.lock();
      showPrice();
      return true;
    };
    const bind = () => {
      document.getElementById('r-ref-apply').onclick = () => applyRef(false);
      document.getElementById('r-ref').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); applyRef(false); } };
      if (refInput && !ref) applyRef(true);
      document.getElementById('r-send').onclick = async () => {
        const val = id => (document.getElementById(id).value || '').trim();
        if (cleanRef(val('r-ref')) !== (ref ? ref.code : '') && !(await applyRef(true)) && cleanRef(val('r-ref'))) { toast(LX('Periksa kode referal atau kosongkan.', 'Check the referral code or leave it empty.'), 'bad'); return; }
        const name = val('r-name'), org = val('r-org'), payer = val('r-payer'), paidOn = val('r-date');
        if (!name || !org || !payer || !paidOn) { toast(LX('Lengkapi data bertanda *', 'Please fill in the fields marked *'), 'bad'); return; }
        if (!document.getElementById('r-ok').checked) { toast(LX('Centang konfirmasi transfer dulu', 'Please tick the transfer confirmation'), 'bad'); return; }
        const data = { email: u.email, name, org, wa: val('r-wa'), payer, paidOn, ref: hostRef(u.uid), price: price(), status: 'pending', requestedAt: NET.api.serverNow() };
        if (ref) { data.referral = ref.code; data.referrer = ref.uid; }
        try {
          await NET.api.set('hosts/' + u.uid, data);
          if (ref) { try { await NET.api.set('refCodes/' + ref.code + '/uses/' + u.uid, true); } catch (e) {} }
          try { localStorage.removeItem('cr_ref'); } catch (e) {}
          notifyOwner();
          resolve();
        } catch (e) { toast(LX('Gagal mengirim: ', 'Could not send: ') + (e.code || e.message), 'bad'); }
      };
    };
    gateRerender = () => { draw(); bind(); };
    draw(); bind();
  });
}

function waProofLink(u, rec) {
  const msg = LX(
    'Halo Admin CASHINO ROYALE, saya *' + rec.name + '*' + (rec.org ? ' (' + rec.org + ')' : '') + ' sudah mendaftar sebagai HOST.\n' +
    '• Email: ' + u.email + '\n' +
    '• Jumlah transfer: ' + rupiah(priceOf(rec)) + (rec.referral ? ' (kode referal ' + rec.referral + ')' : '') + '\n' +
    '• Pengirim: ' + rec.payer + ', tanggal ' + rec.paidOn + '\n' +
    '• Berita transfer: ' + rec.ref + '\n' +
    'Berikut saya lampirkan bukti transfernya. Mohon diaktifkan, terima kasih 🙏',
    'Hello CASHINO ROYALE Admin, I am *' + rec.name + '*' + (rec.org ? ' (' + rec.org + ')' : '') + ' and I have registered as a HOST.\n' +
    '• Email: ' + u.email + '\n' +
    '• Amount transferred: ' + rupiah(priceOf(rec)) + (rec.referral ? ' (referral code ' + rec.referral + ')' : '') + '\n' +
    '• Sender: ' + rec.payer + ', date ' + rec.paidOn + '\n' +
    '• Transfer note: ' + rec.ref + '\n' +
    'Attached is my transfer proof. Please activate my account, thank you 🙏');
  return 'https://wa.me/' + OWNER_WA + '?text=' + encodeURIComponent(msg);
}

function screenPending(u, rec) {
  return new Promise(resolve => {
    let unsub = null;
    const draw = () => gateShell(`
      <div class="gate-card confirm-card">
        <div class="gate-ico">🧾</div>
        <h2>${LX('Konfirmasi pembayaran', 'Payment confirmation')}</h2>
        <p class="muted">${LX('Terima kasih, ' + esc(rec.name) + '! Satu langkah lagi: kirim <b>bukti transfer</b> lewat WhatsApp supaya akses HOST-mu bisa segera diaktifkan.', 'Thank you, ' + esc(rec.name) + '! One more step: send your <b>transfer proof</b> on WhatsApp so your HOST access can be activated.')}</p>
        <ol class="confirm-steps">
          <li class="done"><b>✓</b><span>${LX('Data pendaftaran terkirim', 'Registration details sent')}</span></li>
          <li class="now"><b>2</b><span>${LX('Kirim bukti transfer ' + rupiah(priceOf(rec)) + ' via WhatsApp', 'Send the ' + rupiah(priceOf(rec)) + ' transfer proof on WhatsApp')}</span></li>
          <li><b>3</b><span>${LX('Akses HOST diaktifkan — halaman ini otomatis lanjut', 'HOST access is activated — this page continues by itself')}</span></li>
        </ol>
        <a class="btn btn-xl wa-btn" href="${waProofLink(u, rec)}" target="_blank" rel="noopener"><span class="wa-ico">✆</span> ${LX('Kirim bukti transfer via WhatsApp', 'Send transfer proof on WhatsApp')}</a>
        <p class="muted" style="font-size:12px">${LX('Pesan sudah terisi otomatis — tinggal lampirkan foto/screenshot bukti transfer, lalu kirim.', 'The message is pre-filled — just attach a photo/screenshot of the transfer, then send.')}</p>
        <div class="pend-info"><span>${LX('Pengirim', 'Sender')}: <b>${esc(rec.payer)}</b></span><span>${LX('Tanggal', 'Date')}: <b>${esc(rec.paidOn)}</b></span><span>Ref: <b class="mono">${esc(rec.ref)}</b></span>${rec.referral ? `<span>🎟 <b class="mono">${esc(rec.referral)}</b></span>` : ''}</div>
        ${payBoxHtml(u.uid, priceOf(rec), rec.referral || '')}
        <div class="wait-line"><span class="gate-ico spin" style="font-size:20px">⏳</span> ${LX('Menunggu aktivasi…', 'Waiting for activation…')}</div>
        <button class="btn btn-ghost" id="p-edit">✏️ ${LX('Ubah data', 'Edit details')}</button>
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
    if (NET.isAdmin) { ensureRefCode(u, null); return { admin: true }; }
    let rec = null;
    try { rec = await NET.api.get('hosts/' + u.uid); } catch (e) { rec = null; }
    if (rec && rec.status === 'active') { ensureRefCode(u, rec); return { admin: false }; }
    // Free access granted by the MAIN HOST to this Google email (coach / partner): activate straight away
    if (!rec || rec.status === 'pending') {
      let fp = null;
      try { fp = await NET.api.get('freePass/' + emailKey(u.email)); } catch (e) { fp = null; }
      if (fp && fp.role) {
        const data = { email: u.email, name: (rec && rec.name) || fp.name || u.name || u.email, status: 'active', role: fp.role, free: true, requestedAt: NET.api.serverNow() };
        if (fp.org || (rec && rec.org)) data.org = String((rec && rec.org) || fp.org).slice(0, 80);
        try {
          await NET.api.set('hosts/' + u.uid, data);
          toast(LX('Selamat datang, ' + data.name + '! Akses HOST gratis sudah aktif.', 'Welcome, ' + data.name + '! Your free HOST access is live.'), 'ok');
          ensureRefCode(u, data);
          return { admin: false };
        } catch (e) { console.warn('free pass', e); }
      }
    }
    if (rec && rec.status === 'pending') {
      const r = await screenPending(u, rec);
      if (r === 'active') { ensureRefCode(u, rec); return { admin: false }; }
      await screenRegister(u, rec);
      continue;
    }
    await screenRegister(u, rec);
  }
}

// Every active host gets a public referral code entry (refCodes/{code} → uid, name)
async function ensureRefCode(u, rec) {
  if (NET.mode !== 'firebase' || !u || u.anon) return;
  const code = refCodeOf(u.uid);
  try {
    const cur = await NET.api.get('refCodes/' + code);
    if (!cur) await NET.api.set('refCodes/' + code, { uid: u.uid, name: String((rec && rec.name) || u.name || 'Host').slice(0, 60) });
  } catch (e) { console.warn('refCode', e); }
}

// ---------- "Invite a host" (referral) ----------
async function openReferral() {
  const u = NET.api.user(); if (!u || u.anon) return;
  const code = refCodeOf(u.uid), link = shareLink(code);
  let uses = 0, bonus = 0;
  try { const r = await NET.api.get('refCodes/' + code + '/uses'); uses = r ? Object.keys(r).length : 0; } catch (e) {}
  try { bonus = Number(await NET.api.get('hosts/' + u.uid + '/aiBonus')) || 0; } catch (e) {}
  const msg = LX(
    'Halo! Saya memakai *CASHINO ROYALE* — simulasi keuangan, pengambilan keputusan & risiko untuk kelas dan workshop. Setiap pemain dapat laporan analisa pribadi di akhir permainan.\n\n' +
    'Daftar jadi HOST dengan kode referal saya *' + code + '* dan dapat potongan ' + rupiah(REF_DISCOUNT) + ' (' + rupiah(HOST_PRICE) + ' → ' + rupiah(HOST_PRICE - REF_DISCOUNT) + ', sekali bayar, berlaku seterusnya).\n\n👉 ' + link,
    'Hi! I use *CASHINO ROYALE* — a finance, decision & risk simulation for classes and workshops. Every player gets a personal analysis report at the end.\n\n' +
    'Register as a HOST with my referral code *' + code + '* and save ' + rupiah(REF_DISCOUNT) + ' (' + rupiah(HOST_PRICE) + ' → ' + rupiah(HOST_PRICE - REF_DISCOUNT) + ', one-time, lifetime access).\n\n👉 ' + link);
  const copy = (txt) => `navigator.clipboard && navigator.clipboard.writeText(${JSON.stringify(txt).replace(/"/g, '&quot;')}); toast('${LX('Disalin', 'Copied')}', 'ok')`;
  const m = document.createElement('div');
  m.className = 'modal';
  m.innerHTML = `<div class="modal-card ref-card" onclick="event.stopPropagation()">
    <div class="card-title">🤝 ${LX('Ajak host lain', 'Invite another host')}</div>
    <p class="card-sub">${LX('Host baru yang mendaftar dengan kodemu mendapat potongan ' + rupiah(REF_DISCOUNT) + '. Kamu mendapat bonus <b>+' + REF_BONUS + ' kuota pemain AI</b> setiap kali host tersebut diaktifkan.', 'New hosts who register with your code save ' + rupiah(REF_DISCOUNT) + '. You get <b>+' + REF_BONUS + ' AI player quota</b> every time one of them is activated.')}</p>
    <div class="ref-code"><span>${LX('Kode referalmu', 'Your referral code')}</span><b class="mono">${code}</b><button class="btn btn-ghost" onclick="${copy(code)}">⧉ ${LX('Salin', 'Copy')}</button></div>
    <div class="ref-code link"><span>Link</span><b class="mono">${esc(link)}</b><button class="btn btn-ghost" onclick="${copy(link)}">⧉ ${LX('Salin', 'Copy')}</button></div>
    <div class="ref-stats"><div><b>${uses}</b><span>${LX('Pendaftar memakai kodemu', 'Sign-ups with your code')}</span></div><div><b>${Math.round(bonus / REF_BONUS)}</b><span>${LX('Sudah aktif', 'Activated')}</span></div><div><b>+${bonus}</b><span>${LX('Bonus kuota AI', 'AI quota bonus')}</span></div></div>
    <div style="display:flex;gap:10px;justify-content:flex-end;margin-top:16px;flex-wrap:wrap">
      <button class="btn btn-ghost" onclick="this.closest('.modal').remove()">${LX('Tutup', 'Close')}</button>
      <a class="btn wa-btn" href="https://wa.me/?text=${encodeURIComponent(msg)}" target="_blank" rel="noopener"><span class="wa-ico">✆</span> ${LX('Bagikan via WhatsApp', 'Share on WhatsApp')}</a>
    </div></div>`;
  m.onclick = () => m.remove();
  document.body.appendChild(m);
}

// ---------- MAIN HOST: activate new hosts with one click ----------
let ADM = { tab: 'pending', hosts: {}, passes: {}, unsub: null, unsubP: null };
function adminOpen() {
  const prev = document.getElementById('admin-view'); if (prev) prev.remove();
  const el = document.createElement('div');
  el.id = 'admin-view'; el.className = 'admin-view';
  document.body.appendChild(el);
  if (ADM.unsub) ADM.unsub();
  ADM.unsub = NET.api.on('hosts', v => { ADM.hosts = v || {}; adminRender(); });
  if (ADM.unsubP) ADM.unsubP();
  ADM.unsubP = NET.api.on('freePass', v => { ADM.passes = v || {}; adminRender(); });
  adminRender();
}
function adminClose() { if (ADM.unsubP) { ADM.unsubP(); ADM.unsubP = null; } if (ADM.unsub) { ADM.unsub(); ADM.unsub = null; } const el = document.getElementById('admin-view'); if (el) el.remove(); }
function adminTab(tab) { ADM.tab = tab; adminRender(); }
async function adminSet(uid, status) {
  const h = ADM.hosts[uid]; if (!h) return;
  if (status !== 'active' && !confirm(LX('Nonaktifkan akses HOST untuk ' + h.email + '?', 'Deactivate HOST access for ' + h.email + '?'))) return;
  const me = NET.api.user();
  try {
    await NET.api.update('hosts/' + uid, status === 'active'
      ? { status: 'active', activatedAt: NET.api.serverNow(), activatedBy: me.email }
      : { status: 'disabled', disabledAt: NET.api.serverNow() });
    // first activation of a referred host → +REF_BONUS AI players for the referrer (only once per new host)
    let credited = '';
    if (status === 'active' && h.referrer && !h.refCredited) {
      try {
        const cur = Number(await NET.api.get('hosts/' + h.referrer + '/aiBonus')) || 0;
        const refHost = await NET.api.get('hosts/' + h.referrer);
        if (refHost) await NET.api.update('hosts/' + h.referrer, { aiBonus: cur + REF_BONUS });
        await NET.api.update('hosts/' + uid, { refCredited: true });
        if (refHost) credited = ' • ' + LX('bonus +' + REF_BONUS + ' untuk ', '+' + REF_BONUS + ' bonus to ') + (refHost.name || refHost.email);
      } catch (e) { console.warn('ref bonus', e); }
    }
    sfx.lock(); toast((status === 'active' ? LX('Diaktifkan: ', 'Activated: ') + h.email : LX('Dinonaktifkan: ', 'Deactivated: ') + h.email) + credited, 'ok');
  } catch (e) { toast(e.code || e.message, 'bad'); }
}
async function adminAddPass() {
  const v = id => (document.getElementById(id).value || '').trim();
  const email = v('fp-email').toLowerCase(), name = v('fp-name'), role = v('fp-role') || 'coach';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !name) { toast(LX('Isi email Google dan nama', 'Enter a Google email and a name'), 'bad'); return; }
  try {
    await NET.api.set('freePass/' + emailKey(email), { email, name: name.slice(0, 60), role, addedAt: NET.api.serverNow(), addedBy: (NET.api.user() || {}).email || '' });
    sfx.lock(); toast(LX('Akses gratis diberikan ke ', 'Free access granted to ') + email, 'ok');
  } catch (e) { toast(e.code || e.message, 'bad'); }
}
async function adminRemovePass(key) {
  const p = ADM.passes[key]; if (!p) return;
  if (!confirm(LX('Cabut undangan akses gratis untuk ' + p.email + '? (Host yang sudah aktif tetap aktif — nonaktifkan di tab Aktif bila perlu.)', 'Withdraw the free-access invite for ' + p.email + '? (An already active host stays active — deactivate it in the Active tab if needed.)'))) return;
  try { await NET.api.remove('freePass/' + key); toast(LX('Undangan dicabut', 'Invite withdrawn'), 'ok'); } catch (e) { toast(e.code || e.message, 'bad'); }
}
function adminRender() {
  const el = document.getElementById('admin-view'); if (!el) return;
  const all = Object.entries(ADM.hosts).map(([uid, h]) => ({ uid, ...h })).sort((a, b) => (b.requestedAt || 0) - (a.requestedAt || 0));
  const pend = all.filter(h => h.status === 'pending'), act = all.filter(h => h.status === 'active'), off = all.filter(h => h.status !== 'pending' && h.status !== 'active');
  const paid = act.filter(h => !h.free), passes = Object.entries(ADM.passes || {}).map(([key, p]) => ({ key, ...p }));
  const usedBy = em => all.find(h => String(h.email || '').toLowerCase() === em);
  const nameOf = id => { const r = ADM.hosts[id]; return r ? (r.name || r.email) : id; };
  const invited = id => all.filter(x => x.referrer === id);
  const list = { pending: pend, active: act, other: off, free: [] }[ADM.tab] || [];
  const d = ms => ms ? new Date(ms).toLocaleString(LANG === 'en' ? 'en-GB' : 'id-ID', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—';
  const hostsList = `<div class="admin-list">${list.length ? list.map(h => `
      <div class="adm-row ${h.status}">
        <div class="adm-main">
          <div class="adm-name">${esc(h.name || '—')}${h.role ? ` <span class="role-badge">${esc(roleName(h.role))}</span>` : ''}${h.free ? ` <span class="role-badge free">${LX('Gratis', 'Free')}</span>` : ''} <span class="muted">${h.org ? '• ' + esc(h.org) : ''}</span></div>
          <div class="adm-sub">📧 ${esc(h.email || '')}${h.wa ? ` • 📱 <a href="https://wa.me/${esc(String(h.wa).replace(/\D/g, '').replace(/^0/, '62'))}" target="_blank" rel="noopener">${esc(h.wa)}</a>` : ''}</div>
          ${h.free ? '' : `<div class="adm-sub">💸 <b class="adm-amt">${rupiah(priceOf(h))}</b> • ${LX('Pengirim', 'Sender')}: <b>${esc(h.payer || '—')}</b> • ${esc(h.paidOn || '')} • Ref <b class="mono">${esc(h.ref || '')}</b></div>`}
          ${h.referral ? `<div class="adm-sub">🎟 ${LX('Referal', 'Referral')} <b class="mono">${esc(h.referral)}</b> ${LX('dari', 'from')} <b>${esc(nameOf(h.referrer))}</b> • ${h.refCredited ? '✅ ' + LX('bonus +' + REF_BONUS + ' sudah diberikan', '+' + REF_BONUS + ' bonus credited') : '⏳ ' + LX('bonus +' + REF_BONUS + ' diberikan saat diaktifkan', '+' + REF_BONUS + ' bonus on activation')}</div>` : ''}
          ${invited(h.uid).length || h.aiBonus ? `<div class="adm-sub">🤝 ${LX('Mengajak', 'Invited')} <b>${invited(h.uid).length}</b> ${LX('host', 'host(s)')} (${invited(h.uid).filter(x => x.status === 'active').length} ${LX('aktif', 'active')}) • ${LX('bonus kuota AI', 'AI quota bonus')} <b>+${h.aiBonus || 0}</b></div>` : ''}
          <div class="adm-sub muted">${LX('Diminta', 'Requested')} ${d(h.requestedAt)}${h.activatedAt ? ' • ' + LX('Aktif sejak', 'Active since') + ' ' + d(h.activatedAt) : ''}</div>
        </div>
        <div class="adm-act">${h.status === 'active'
          ? `<button class="btn btn-ghost" onclick="adminSet('${esc(h.uid)}', 'disabled')">⛔ ${LX('Nonaktifkan', 'Deactivate')}</button>`
          : `<button class="btn btn-primary" onclick="adminSet('${esc(h.uid)}', 'active')">✅ ${LX('Aktifkan', 'Activate')}</button>`}</div>
      </div>`).join('') : `<div class="empty-state"><div style="font-size:34px">🗂</div><div style="font-weight:800;margin-top:6px">${LX('Belum ada data', 'Nothing here yet')}</div></div>`}</div>`;
  el.innerHTML = `<div class="admin-in">
    <div class="admin-head">
      <div><div class="card-title" style="font-size:26px">👑 MAIN HOST</div><div class="muted" style="font-weight:700">${LX('Aktivasi host berbayar', 'Paid host activation')} • ${esc((NET.api.user() || {}).email || '')}</div></div>
      <button class="btn btn-ghost" onclick="adminClose()">✕ ${LX('Tutup', 'Close')}</button>
    </div>
    <div class="admin-stats">
      <div><b>${pend.length}</b><span>${LX('Menunggu', 'Pending')}</span></div>
      <div><b>${act.length}</b><span>${LX('Host aktif', 'Active hosts')}</span></div>
      <div><b>${rupiah(paid.reduce((s, h) => s + priceOf(h), 0))}</b><span>${LX('Total diterima', 'Total received')}${act.length > paid.length ? ' (' + (act.length - paid.length) + ' ' + LX('gratis', 'free') + ')' : ''}</span></div>
    </div>
    <div class="seg admin-tabs">
      <button class="${ADM.tab === 'pending' ? 'on' : ''}" onclick="adminTab('pending')">${LX('Menunggu', 'Pending')} (${pend.length})</button>
      <button class="${ADM.tab === 'active' ? 'on' : ''}" onclick="adminTab('active')">${LX('Aktif', 'Active')} (${act.length})</button>
      <button class="${ADM.tab === 'other' ? 'on' : ''}" onclick="adminTab('other')">${LX('Nonaktif', 'Disabled')} (${off.length})</button>
      <button class="${ADM.tab === 'free' ? 'on' : ''}" onclick="adminTab('free')">🎟 ${LX('Akses gratis', 'Free access')} (${passes.length})</button>
    </div>
    ${ADM.tab === 'free' ? `<div class="gate-card left" style="max-width:none;margin-bottom:12px">
      <div class="card-title" style="font-size:18px">🎟 ${LX('Beri akses HOST gratis', 'Give free HOST access')}</div>
      <p class="muted" style="margin:4px 0 10px">${LX('Untuk coach atau partner. Begitu orang ini masuk dengan akun Google di bawah, akses HOST-nya langsung aktif tanpa bayar. Kuota AI sama seperti host biasa.', 'For coaches or partners. As soon as this person signs in with the Google account below, their HOST access goes live without payment. AI quota is the same as a regular host.')}</p>
      <div style="display:grid;grid-template-columns:2fr 1.4fr 1fr auto;gap:10px;align-items:end">
        <div class="field"><label>${LX('Email Google', 'Google email')}</label><input id="fp-email" type="email" maxlength="80" placeholder="nama@gmail.com"></div>
        <div class="field"><label>${LX('Nama', 'Name')}</label><input id="fp-name" maxlength="60" placeholder="Coach …"></div>
        <div class="field"><label>${LX('Peran', 'Role')}</label><select id="fp-role"><option value="coach">Coach</option><option value="partner">Partner</option></select></div>
        <button class="btn btn-primary" onclick="adminAddPass()">${LX('Beri akses', 'Grant')}</button>
      </div></div>
      <div class="admin-list">${passes.length ? passes.map(p => { const h = usedBy(String(p.email || '').toLowerCase()); return `
        <div class="adm-row ${h && h.status === 'active' ? 'active' : ''}">
          <div class="adm-main"><div class="adm-name">${esc(p.name)} <span class="role-badge">${esc(roleName(p.role))}</span></div>
            <div class="adm-sub">📧 ${esc(p.email || '')}</div>
            <div class="adm-sub muted">${h ? (h.status === 'active' ? '✅ ' + LX('Sudah masuk & aktif', 'Signed in & active') : '⏸ ' + LX('Status host: ', 'Host status: ') + esc(h.status)) : '⏳ ' + LX('Belum pernah masuk', 'Not signed in yet')} • ${LX('Diberikan', 'Granted')} ${d(p.addedAt)}</div></div>
          <div class="adm-act"><button class="btn btn-ghost" onclick="adminRemovePass('${esc(p.key)}')">✕ ${LX('Cabut undangan', 'Withdraw invite')}</button></div>
        </div>`; }).join('') : `<div class="empty-state"><div style="font-size:34px">🎟</div><div style="font-weight:800;margin-top:6px">${LX('Belum ada akses gratis', 'No free access yet')}</div></div>`}</div>` : ''}
    ${ADM.tab === 'free' ? '' : hostsList}
    <div class="muted" style="font-size:12px;margin-top:10px">${LX('Cocokkan jumlah, nama pengirim, tanggal, dan berita transfer dengan bukti di WhatsApp & mutasi BCA sebelum menekan Aktifkan. Host dengan kode referal membayar ' + rupiah(HOST_PRICE - REF_DISCOUNT) + '.', 'Match the amount, sender name, date and transfer note against the WhatsApp proof & your BCA statement before pressing Activate. Hosts with a referral code pay ' + rupiah(HOST_PRICE - REF_DISCOUNT) + '.')}</div>
  </div>`;
}
