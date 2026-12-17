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
// Invite links: one per host, built from the host's name (?ajak=BUDI). Old ?ref=CR-XXXXXX links still work.
const inviteLink = code => location.origin + location.pathname + '?ajak=' + encodeURIComponent(code);
const inviteBase = name => {
  const w = String(name || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().split(/\s+/).map(x => x.replace(/[^A-Z0-9]/g, '')).filter(Boolean);
  let b = w[0] || '';
  if (b.length < 3 && w[1]) b += w[1];
  b = b.slice(0, 8);
  return b.length >= 3 ? b : (b + 'HOST').slice(0, 8);
};
const teamLink = code => location.origin + location.pathname + '?tim=' + encodeURIComponent(code);
const ssGet = k => { try { return sessionStorage.getItem(k) || ''; } catch (e) { return ''; } };
const ssDel = k => { try { sessionStorage.removeItem(k); } catch (e) {} };
const pendingTeam = () => { try { return cleanTeam(localStorage.getItem('cr_team')); } catch (e) { return ''; } };
// A random id kept on this browser, so the MAIN HOST can see when several trial accounts come from one device
const deviceId = () => { try { let d = localStorage.getItem('cr_dev'); if (!d) { d = 'd' + Math.random().toString(36).slice(2, 12) + Date.now().toString(36); localStorage.setItem('cr_dev', d); } return d.slice(0, 40); } catch (e) { return ''; } };
const wantsTrial = () => ssGet('cr_trial') === '1' || window.splashChoice === 'trial';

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

function payBoxHtml(uid, price, refCode = '', plan = DEFAULT_PLAN) {
  const full = HOST_PLANS[plan].price, disc = price < full;
  return `<div class="paybox">
    <div class="pb-k">${LX('Biaya akses HOST', 'HOST access fee')} • <span id="pb-plan">${esc(planName(plan))}</span></div>
    <div class="pb-price"><span id="pb-amt">${rupiah(price)}</span> <s id="pb-old" class="pb-old" ${disc ? '' : 'hidden'}>${rupiah(full)}</s>
      <small>${LX('sekali bayar • kuota pemain tidak hangus', 'one-time • player quota never expires')}</small>
      <small id="pb-refnote" class="pb-refnote" ${disc ? '' : 'hidden'}>🎟 ${LX('Potongan referal', 'Referral discount')} −${rupiah(REF_DISCOUNT)}${refCode ? ' • ' + esc(refCode) : ''}</small></div>
    <div class="pb-row"><span>${LX('Bank', 'Bank')}</span><b>${HOST_BANK.bank}</b></div>
    <div class="pb-row"><span>${LX('No. rekening', 'Account no.')}</span><b class="mono">${HOST_BANK.number}</b><button class="btn btn-ghost pb-copy" onclick="navigator.clipboard && navigator.clipboard.writeText('${HOST_BANK.number}'); toast('${LX('Disalin', 'Copied')}', 'ok')">⧉</button></div>
    <div class="pb-row"><span>${LX('Atas nama', 'Account name')}</span><b>${esc(HOST_BANK.name)}</b></div>
    <div class="pb-row"><span>${LX('Berita transfer', 'Transfer note')}</span><b class="mono">${hostRef(uid)}</b></div>
  </div>`;
}

// ---------- QRIS through Mayar (server: api/pay-create.js, api/mayar-webhook.js) ----------
// Hidden until the Mayar and Firebase keys are set in Vercel; bank transfer stays as the other way.
let QRIS_ON = null;
async function qrisOn() {
  if (QRIS_ON !== null) return QRIS_ON;
  if (NET.mode !== 'firebase' && !window.QRIS_TEST) return (QRIS_ON = false);
  try { const r = await fetch('/api/pay-create', { cache: 'no-store' }); QRIS_ON = r.ok && (await r.json()).enabled === true; } catch (e) { QRIS_ON = false; }
  return QRIS_ON;
}
// Opens Mayar's payment page. Returns false (and says why) if the bill could not be made.
async function startQris(kind, n, btn) {
  if (btn) btn.disabled = true;
  try {
    const idToken = await NET.api.idToken();
    const r = await fetch('/api/pay-create', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ idToken, kind, n: n || 0 }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.url || !/^https:\/\/([a-z0-9-]+\.)*(myr\.id|mayar\.id|mayar\.link|mayar\.io)\//.test(j.url)) throw new Error(j.error || ('HTTP ' + r.status));
    location.href = j.url;
    return true;
  } catch (e) {
    toast(LX('Gagal membuka pembayaran QRIS: ', 'Could not open the QRIS payment: ') + (e.message || e), 'bad', 8000);
    if (btn) btn.disabled = false;
    return false;
  }
}
// Asks the server to check this host's open QRIS bills with Mayar; the host record updates live if one is paid
async function checkQris() {
  try {
    if (!(await qrisOn())) return;
    const idToken = await NET.api.idToken();
    await fetch('/api/pay-create', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ idToken, action: 'check' }) });
  } catch (e) {}
}
const qrisStepsHtml = () => `<ol class="gate-steps">
            <li>${LX('Isi data di samping, lalu tekan <b>Lanjut bayar QRIS</b>.', 'Fill in your details, then press <b>Continue to QRIS payment</b>.')}</li>
            <li>${LX('Scan kode QR dengan m-banking atau e-wallet apa saja.', 'Scan the QR code with any banking or e-wallet app.')}</li>
            <li>${LX('Akses HOST langsung aktif begitu pembayaran masuk, tanpa kirim bukti.', 'HOST access goes live as soon as the payment lands, no proof needed.')}</li>
          </ol>`;

// ---------- screens ----------
function screenSignIn() {
  return new Promise(resolve => {
    const reg = window.splashChoice === 'register', trial = wantsTrial();
    const draw = () => gateShell(`
      <div class="gate-card">
        <div class="gate-ico">${trial ? '🎁' : '👑'}</div>
        <h2>${trial ? LX('Coba gratis sebagai HOST', 'Try HOST for free') : reg ? LX('Daftar sebagai HOST', 'Register as HOST') : LX('Masuk sebagai HOST', 'Sign in as HOST')}</h2>
        ${trial ? `<p class="muted" style="font-weight:800">${LX('Langkah 1 dari 2: masuk dengan akun Google. Gratis ' + TRIAL_CREDITS + ' kuota pemain, tanpa transfer.', 'Step 1 of 2: sign in with your Google account. ' + TRIAL_CREDITS + '-player free quota, no transfer.')}</p>` : ''}
        ${reg && !trial ? `<p class="muted" style="font-weight:800">${LX('Langkah 1 dari 3: masuk dengan akun Google yang akan menerima laporan analisa pemain.', 'Step 1 of 3: sign in with the Google account that will receive the players\' analysis reports.')}</p>` : ''}
        <p class="muted">${LX('HOST memandu permainan di proyektor dan menerima laporan analisa setiap pemain lewat email. Masuk atau daftar dengan akun Google untuk mulai memandu permainan.', 'The HOST runs the game on the projector and receives every player\'s report by email. Sign in or sign up with Google to start hosting games.')}</p>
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

async function screenRegister(u, rec) { await qrisOn(); return screenRegisterForm(u, rec); }
function screenRegisterForm(u, rec) {
  return new Promise(resolve => {
    const v = rec || {};
    let method = QRIS_ON ? 'qris' : 'bank';   // QRIS (activates by itself) or BCA transfer (checked by hand)
    // referral state survives language re-renders; prefilled from ?ref= links
    let ref = v.referral && v.referrer ? { code: v.referral, uid: v.referrer, name: '', trial: !!v.refTrial } : null;
    let refInput = v.referral || pendingRef();
    // a trial host who came through someone's link keeps that link: it can't be swapped at upgrade
    const refLocked = !!(v.referral && (v.plan === 'trial' || v.fromTrial));
    const refOff = () => !!(ref && ref.trial);   // link of a host who was on a trial: no discount, no bonus
    let plan = v.plan && HOST_PLANS[v.plan] ? v.plan : '';
    const full = () => HOST_PLANS[plan || DEFAULT_PLAN].price;
    const price = () => ref && !refOff() ? full() - REF_DISCOUNT : full();
    const planCard = k => { const P = HOST_PLANS[k]; return `<button type="button" class="plan-card ${plan === k ? 'on' : ''}" data-plan="${k}">
            <span class="plan-name">${esc(planName(k))}</span>
            <span class="plan-price">${rupiah(P.price)}</span>
            <span class="plan-who">${esc(P.who[LANG === 'en' ? 1 : 0])}</span>
            <span class="plan-cap">🎫 ${LX(P.cap + ' kuota pemain', P.cap + '-player quota')}</span>
            <span class="plan-feat">✓ ${LX('Tanpa batas waktu, kuota tidak hangus', 'No time limit, quota never expires')}</span>
            <span class="plan-feat">✓ ${LX('Main berapa kali pun, kapan saja', 'Run as many games as you like, any time')}</span>
            <span class="plan-feat">✓ ${LX('Laporan analisa tiap pemain ke email, plus profil BaZi & astrologi bila pemain isi tanggal lahir', 'Analysis report for every player by email, plus a BaZi & astrology profile when the player gives a birth date')}</span>
            <span class="plan-feat">✓ ${LX('Cerita analisa AI sudah termasuk', 'AI analysis story included')}</span>
            <span class="plan-feat">✓ ${LX('Rekap hasil & file CSV ke email Anda', 'Results summary & CSV file to your email')}</span>
            <span class="plan-feat">✓ ${LX('Bisa tambah kuota kapan saja', 'Add quota any time')}</span>
            <span class="plan-feat">✓ ${LX('Link ajak sendiri: +' + REF_BONUS + ' kuota tiap host berbayar yang bergabung lewat link-mu', 'Your own invite link: +' + REF_BONUS + ' quota for every paying host who joins through it')}</span></button>`; };
    const bankHtml = () => `${payBoxHtml(u.uid, price(), ref ? ref.code : '', plan)}
          <ol class="gate-steps">
            <li>${LX('Transfer', 'Transfer')} <b class="r-amt">${rupiah(price())}</b> ${LX('ke rekening di atas. Tulis berita transfer', 'to the account above with the note')} <b>${hostRef(u.uid)}</b>.</li>
            <li>${LX('Isi formulir dan kirim.', 'Fill in the form and send it.')}</li>
            <li>${LX('Kirim <b>bukti transfer</b> lewat tombol WhatsApp di halaman berikutnya.', 'Send the <b>transfer proof</b> with the WhatsApp button on the next page.')}</li>
            <li>${LX('Setelah pembayaran dicek, akses HOST aktif. Halaman ini otomatis lanjut.', 'Once the payment is checked your HOST access goes live — this page continues by itself.')}</li>
          </ol>`;
    const PAYWAIT = `<div class="pay-wait">👆 ${LX('Pilih salah satu paket di atas. Total biaya dan rekening transfer muncul di sini.', 'Choose one of the packages above. The total and the bank account appear here.')}</div>`;
    const qrisHtml = () => `<div class="paybox">
            <div class="pb-k">${LX('Biaya akses HOST', 'HOST access fee')} • <span id="pb-plan">${esc(planName(plan || DEFAULT_PLAN))}</span></div>
            <div class="pb-price"><span id="pq-amt">${rupiah(qrisPrice(price()))}</span>
              <small>${LX('bayar QRIS • sudah termasuk biaya QRIS • sekali bayar', 'paid by QRIS • QRIS fee included • one-time')}</small>
              <small id="pb-refnote" class="pb-refnote" ${ref && !refOff() ? '' : 'hidden'}>🎟 ${LX('Potongan referal', 'Referral discount')} −${rupiah(REF_DISCOUNT)}${ref ? ' • ' + esc(ref.code) : ''}</small></div>
          </div>${qrisStepsHtml()}`;
    const methodsHtml = () => QRIS_ON ? `<div class="pay-methods">
            <button type="button" class="pm-btn ${method === 'qris' ? 'on' : ''}" data-m="qris"><span>⚡ QRIS</span><small>${LX('aktif otomatis', 'goes live by itself')}</small><b class="pm-q">${rupiah(qrisPrice(price()))}</b></button>
            <button type="button" class="pm-btn ${method === 'bank' ? 'on' : ''}" data-m="bank"><span>🏦 ${LX('Transfer BCA', 'BCA transfer')}</span><small>${LX('dicek manual', 'checked by hand')}</small><b class="pm-b">${rupiah(price())}</b></button>
          </div>` : '';
    const payHtml = () => plan ? methodsHtml() + (method === 'qris' ? qrisHtml() : bankHtml()) : PAYWAIT;
    const sendLabel = () => method === 'qris' ? '⚡ ' + LX('Lanjut bayar QRIS', 'Continue to QRIS payment') : LX('Kirim & lanjut konfirmasi pembayaran', 'Send & continue to payment confirmation');
    const draw = () => gateShell(`
      <div class="gate-grid">
        <div class="gate-card left">
          <h2>${v.plan === 'trial' ? LX('Upgrade akses HOST', 'Upgrade HOST access') : LX('Daftar sebagai HOST', 'Register as HOST')}</h2>
          ${v.plan === 'trial' || v.fromTrial ? `<div class="trial-note">🎁 ${LX('Kuota trial yang tersisa diganti dengan kuota paket barumu setelah pembayaran dicek. Bonus dari link ajakmu berlaku untuk host berbayar yang bergabung setelah upgrade.', 'Any trial quota left is replaced by your new package quota once the payment is checked. Your invite link earns bonuses for paying hosts who join after the upgrade.')}</div>` : ''}
          <p class="muted" style="font-weight:800">${QRIS_ON ? LX('Langkah 2 dari 3: isi data di sini, pilih paket di samping, lalu bayar.', 'Step 2 of 3: fill in your details here, choose a package alongside, then pay.') : LX('Langkah 2 dari 3: isi data di sini, pilih paket di samping, lalu transfer.', 'Step 2 of 3: fill in your details here, choose a package alongside, then transfer.')}</p>
          <p class="muted">${QRIS_ON ? LX('Bayar dengan QRIS dan akunmu langsung aktif, atau transfer BCA yang dicek manual.', 'Pay by QRIS and your account goes live at once, or make a BCA transfer that is checked by hand.') : LX('Isi data di bawah, transfer biaya akses, lalu kirim permintaan aktivasi. Akunmu aktif setelah pembayaran dicek.', 'Fill in your details, transfer the access fee, then send the activation request. Your account goes live once the payment is checked.')}</p>
          <div class="field"><label>${LX('Nama lengkap', 'Full name')} *</label><input id="r-name" maxlength="60" value="${esc(v.name || u.name || '')}"></div>
          <div class="field"><label>${LX('Sekolah / organisasi', 'School / organisation')} *</label><input id="r-org" maxlength="80" value="${esc(v.org || '')}"></div>
          <div class="field"><label>${LX('No. WhatsApp', 'WhatsApp no.')}</label><input id="r-wa" maxlength="20" inputmode="tel" value="${esc(v.wa || '')}" placeholder="08…"></div>
          <div class="field"><label>${LX('Email laporan (akun Google)', 'Report email (Google account)')}</label><input value="${esc(u.email)}" disabled></div>
          <div class="field"><label>🎟 ${LX('Kode referal (opsional)', 'Referral code (optional)')}</label>
            <div class="ref-row"><input id="r-ref" maxlength="12" value="${esc(refInput)}" placeholder="${LX('mis. BUDI', 'e.g. BUDI')}" autocapitalize="characters" ${refLocked ? 'readonly' : ''}>
              ${refLocked ? '' : `<button class="btn btn-ghost" id="r-ref-apply" type="button">${LX('Pakai', 'Apply')}</button>`}</div>
            <div class="ref-msg ${ref ? 'ok' : ''}" id="r-ref-msg">${ref ? refMsg() : LX('Punya kode dari host lain? Hemat ', 'Got a code from another host? Save ') + rupiah(REF_DISCOUNT) + '.'}</div></div>
          <div id="r-manual" ${method === 'qris' ? 'hidden' : ''}>
          <div class="field"><label>${LX('Nama pengirim di rekening', 'Name on the sending account')} *</label><input id="r-payer" maxlength="60" value="${esc(v.payer && v.payer !== 'QRIS' ? v.payer : '')}"></div>
          <div class="field"><label>${LX('Tanggal transfer', 'Transfer date')} *</label><input id="r-date" type="date" value="${esc(v.paidOn && v.payer !== 'QRIS' ? v.paidOn : new Date().toISOString().slice(0, 10))}"></div>
          <label class="team-check"><input type="checkbox" id="r-ok"> ${LX('Saya sudah mentransfer', 'I have transferred')} <b class="r-amt">${plan ? rupiah(price()) : '—'}</b> ${LX('ke rekening di samping.', 'to the account shown.')}</label>
          </div>
          <button class="btn btn-primary btn-xl" id="r-send" style="width:100%;margin-top:12px">${sendLabel()}</button>
          ${v.plan === 'trial' ? `<button class="gate-link trial-link" id="r-back" type="button">← ${LX('Kembali ke trial', 'Back to the trial')}</button>` : ''}
          ${v.plan === 'trial' || v.fromTrial ? '' : `<button class="gate-link trial-link" id="r-trial" type="button">🎁 ${LX('Belum yakin? Coba gratis dulu dengan ' + TRIAL_CREDITS + ' kuota pemain', 'Not sure yet? Try it free first with ' + TRIAL_CREDITS + '-player quota')}</button>`}
        </div>
        <div class="gate-card right">
          <h3 class="pk-title">${LX('Pilih paket HOST', 'Choose a HOST package')}</h3>
          <div class="plan-grid">${planCard('family')}${planCard('trainer')}</div>
          <div class="muted pk-note">${LX('1 kuota = 1 pemain ikut 1 game, dipotong saat game dimulai. Tambahan kuota: +50 pemain ' + rupiah(TOPUPS[0].price) + ' • +100 ' + rupiah(TOPUPS[1].price) + ' • +250 ' + rupiah(TOPUPS[2].price) + '.', 'Each player in each game uses 1 from the quota, taken when the game starts. Extra quota: +50 players ' + rupiah(TOPUPS[0].price) + ' • +100 ' + rupiah(TOPUPS[1].price) + ' • +250 ' + rupiah(TOPUPS[2].price) + '.')}</div>
          <div id="pay-area">${payHtml()}</div>
        </div>
      </div>`);
    function refMsg() {
      const who = '<b>' + esc((ref && (ref.name || ref.code)) || '') + '</b>';
      return refOff()
        ? '🤝 ' + LX('Diajak oleh ', 'Invited by ') + who + '. ' + LX('Link dari host yang masih trial tidak memberi potongan.', 'A link from a host on a trial gives no discount.')
        : '✅ ' + LX('Kode dari ', 'Code from ') + who + ' — ' + LX('potongan ', 'discount ') + rupiah(REF_DISCOUNT);
    }
    const showPrice = () => {
      const p = price();
      document.querySelectorAll('.r-amt').forEach(el => { el.textContent = rupiah(p); });
      const amt = document.getElementById('pb-amt'); if (amt) amt.textContent = rupiah(p);
      const old = document.getElementById('pb-old'); if (old) { old.hidden = !ref || refOff(); old.textContent = rupiah(full()); }
      const pn = document.getElementById('pb-plan'); if (pn) pn.textContent = planName(plan || DEFAULT_PLAN);
      const pq = document.getElementById('pq-amt'); if (pq) pq.textContent = rupiah(qrisPrice(p));
      document.querySelectorAll('.pm-q').forEach(el => { el.textContent = rupiah(qrisPrice(p)); });
      document.querySelectorAll('.pm-b').forEach(el => { el.textContent = rupiah(p); });
      const note = document.getElementById('pb-refnote');
      if (note) { note.hidden = !ref || refOff(); note.textContent = '🎟 ' + LX('Potongan referal', 'Referral discount') + ' −' + rupiah(REF_DISCOUNT) + (ref ? ' • ' + ref.code : ''); }
    };
    const setMsg = (html, cls) => { const m = document.getElementById('r-ref-msg'); m.className = 'ref-msg ' + (cls || ''); m.innerHTML = html; };
    const applyRef = async (quiet) => {
      const code = cleanRef(document.getElementById('r-ref').value);
      document.getElementById('r-ref').value = code; refInput = code;
      if (!code) { ref = null; setMsg(LX('Punya kode dari host lain? Hemat ', 'Got a code from another host? Save ') + rupiah(REF_DISCOUNT) + '.'); showPrice(); return true; }
      if (code === refCodeOf(u.uid) || (NET.hostRec && NET.hostRec.invite === code) || (v.invite && v.invite === code)) { ref = null; setMsg('⚠️ ' + LX('Tidak bisa memakai kode milik sendiri.', 'You can\'t use your own code.'), 'bad'); showPrice(); return false; }
      let r = null;
      try { r = await NET.api.get('refCodes/' + code); } catch (e) { r = null; }
      if (!r || !r.uid || r.uid === u.uid) { ref = null; setMsg('⚠️ ' + LX('Kode referal tidak ditemukan.', 'Referral code not found.'), 'bad'); showPrice(); return false; }
      // still a trial host, or this person first came through that host's link while it was a trial
      ref = { code, uid: r.uid, name: r.name || '', trial: !!r.trial || !!(v.refTrial && v.referrer === r.uid) };
      setMsg(refMsg(), 'ok');
      if (!quiet) sfx.lock();
      showPrice();
      return true;
    };
    const bindMethods = () => document.querySelectorAll('.pm-btn').forEach(b => { b.onclick = () => {
      method = b.dataset.m;
      document.getElementById('pay-area').innerHTML = payHtml(); bindMethods();
      document.getElementById('r-manual').hidden = method === 'qris';
      document.getElementById('r-send').textContent = sendLabel();
      sfx.tap(); showPrice();
    }; });
    const bind = () => {
      bindMethods();
      document.querySelectorAll('.plan-card').forEach(b => { b.onclick = () => {
        const first = !plan; plan = b.dataset.plan;
        document.querySelectorAll('.plan-card').forEach(x => x.classList.toggle('on', x === b));
        if (first) { document.getElementById('pay-area').innerHTML = payHtml(); bindMethods(); }
        sfx.tap(); showPrice();
      }; });
      { const ab = document.getElementById('r-ref-apply'); if (ab) ab.onclick = () => applyRef(false); }
      { const bb = document.getElementById('r-back'); if (bb) bb.onclick = () => { ssDel('cr_upgrade'); resolve('back'); }; }
      { const tb = document.getElementById('r-trial'); if (tb) tb.onclick = () => { try { sessionStorage.setItem('cr_trial', '1'); } catch (e) {} resolve('trial'); }; }
      document.getElementById('r-ref').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); applyRef(false); } };
      if (refInput) applyRef(true);
      document.getElementById('r-send').onclick = async () => {
        const val = id => (document.getElementById(id).value || '').trim();
        if (cleanRef(val('r-ref')) !== (ref ? ref.code : '') && !(await applyRef(true)) && cleanRef(val('r-ref'))) { toast(LX('Periksa kode referal atau kosongkan.', 'Check the referral code or leave it empty.'), 'bad'); return; }
        const qr = method === 'qris';
        const name = val('r-name'), org = val('r-org'), payer = qr ? 'QRIS' : val('r-payer'), paidOn = qr ? new Date().toISOString().slice(0, 10) : val('r-date');
        if (!plan) { toast(LX('Pilih paket dulu', 'Please choose a package'), 'bad'); return; }
        if (!name || !org || !payer || !paidOn) { toast(LX('Lengkapi data bertanda *', 'Please fill in the fields marked *'), 'bad'); return; }
        if (!qr && !document.getElementById('r-ok').checked) { toast(LX('Centang konfirmasi transfer dulu', 'Please tick the transfer confirmation'), 'bad'); return; }
        const data = { email: u.email, name, org, wa: val('r-wa'), payer, paidOn, ref: hostRef(u.uid), plan, price: price(), status: 'pending', requestedAt: NET.api.serverNow() };
        if (ref) {
          data.referral = ref.code; data.referrer = ref.uid;
          data.refAt = v.referrer === ref.uid && typeof v.refAt === 'number' ? v.refAt : NET.api.stamp();
          if (ref.trial) data.refTrial = true;
        }
        if (v.plan === 'trial' || v.fromTrial) data.fromTrial = true;
        if (v.invite) data.invite = v.invite;
        if (v.team) data.team = v.team;
        if (v.dev) data.dev = v.dev;
        try {
          await NET.api.set('hosts/' + u.uid, data);
          if (ref) { try { await NET.api.set('refCodes/' + ref.code + '/uses/' + u.uid, true); } catch (e) {} }
          try { localStorage.removeItem('cr_ref'); } catch (e) {}
          ssDel('cr_upgrade');
          if (qr) { if (!(await startQris('register', 0, document.getElementById('r-send')))) resolve(); return; }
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
    '• Paket: ' + planName(planOf(rec)) + ' (' + HOST_PLANS[planOf(rec)].cap + ' kuota pemain)\n' +
    '• Jumlah transfer: ' + rupiah(priceOf(rec)) + (rec.referral ? ' (kode referal ' + rec.referral + ')' : '') + '\n' +
    '• Pengirim: ' + rec.payer + ', tanggal ' + rec.paidOn + '\n' +
    '• Berita transfer: ' + rec.ref + '\n' +
    'Berikut saya lampirkan bukti transfernya. Mohon diaktifkan, terima kasih 🙏',
    'Hello CASHINO ROYALE Admin, I am *' + rec.name + '*' + (rec.org ? ' (' + rec.org + ')' : '') + ' and I have registered as a HOST.\n' +
    '• Email: ' + u.email + '\n' +
    '• Package: ' + planName(planOf(rec)) + ' (' + HOST_PLANS[planOf(rec)].cap + '-player quota)\n' +
    '• Amount transferred: ' + rupiah(priceOf(rec)) + (rec.referral ? ' (referral code ' + rec.referral + ')' : '') + '\n' +
    '• Sender: ' + rec.payer + ', date ' + rec.paidOn + '\n' +
    '• Transfer note: ' + rec.ref + '\n' +
    'Attached is my transfer proof. Please activate my account, thank you 🙏');
  return 'https://wa.me/' + OWNER_WA + '?text=' + encodeURIComponent(msg);
}

async function screenPending(u, rec) { await qrisOn(); return screenPendingCard(u, rec); }
function screenPendingCard(u, rec) {
  return new Promise(resolve => {
    let unsub = null;
    const qr = rec.payer === 'QRIS' && QRIS_ON;
    const back = new URLSearchParams(location.search).get('bayar') === 'ok';
    const drawQris = () => gateShell(`
      <div class="gate-card confirm-card">
        <div class="gate-ico">⚡</div>
        <h2>${back ? LX('Pembayaran sedang dikonfirmasi', 'Confirming your payment') : LX('Selesaikan pembayaran QRIS', 'Finish the QRIS payment')}</h2>
        <p class="muted">${back
          ? LX('Terima kasih, ' + esc(rec.name) + '! Begitu pembayaran masuk, akses HOST-mu aktif dan halaman ini lanjut sendiri. Biasanya hanya beberapa detik.', 'Thank you, ' + esc(rec.name) + '! As soon as the payment lands your HOST access goes live and this page moves on by itself. It usually takes a few seconds.')
          : LX('Data pendaftaranmu sudah tersimpan. Bayar dengan QRIS dan akses HOST langsung aktif, tanpa kirim bukti.', 'Your details are saved. Pay by QRIS and your HOST access goes live at once, no proof needed.')}</p>
        <div class="pend-info"><span>${LX('Paket', 'Package')}: <b>${esc(planName(planOf(rec)))}</b></span><span>${LX('Total QRIS', 'QRIS total')}: <b>${rupiah(qrisPrice(priceOf(rec)))}</b></span>${rec.referral ? `<span>🎟 <b class="mono">${esc(rec.referral)}</b></span>` : ''}</div>
        <button class="btn btn-primary btn-xl" id="p-qris" style="width:100%">⚡ ${back ? LX('Buka lagi halaman pembayaran', 'Open the payment page again') : LX('Bayar dengan QRIS', 'Pay by QRIS')}</button>
        <div class="wait-line"><span class="gate-ico spin" style="font-size:20px">⏳</span> ${LX('Menunggu pembayaran…', 'Waiting for the payment…')}</div>
        <button class="btn btn-ghost" id="p-edit">🏦 ${LX('Ganti ke transfer BCA / ubah data', 'Switch to BCA transfer / edit details')}</button>
      </div>`);
    const drawBank = () => gateShell(`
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
        <div class="pend-info"><span>${LX('Pengirim', 'Sender')}: <b>${esc(rec.payer)}</b></span><span>${LX('Tanggal', 'Date')}: <b>${esc(rec.paidOn)}</b></span><span>${LX('Paket', 'Package')}: <b>${esc(planName(planOf(rec)))}</b></span><span>Ref: <b class="mono">${esc(rec.ref)}</b></span>${rec.referral ? `<span>🎟 <b class="mono">${esc(rec.referral)}</b></span>` : ''}</div>
        ${payBoxHtml(u.uid, priceOf(rec), rec.referral || '', planOf(rec))}
        <div class="wait-line"><span class="gate-ico spin" style="font-size:20px">⏳</span> ${LX('Menunggu aktivasi…', 'Waiting for activation…')}</div>
        <button class="btn btn-ghost" id="p-edit">✏️ ${LX('Ubah data', 'Edit details')}</button>
      </div>`);
    const draw = () => qr ? drawQris() : drawBank();
    const bind = () => {
      document.getElementById('p-edit').onclick = () => { if (unsub) unsub(); resolve('edit'); };
      const q = document.getElementById('p-qris'); if (q) q.onclick = () => startQris('register', 0, q);
    };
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

// ---------- Free trial: sign up alone, TRIAL_CREDITS player quota, no transfer ----------
function screenTrial(u, rec) {
  return new Promise(resolve => {
    const v = rec || {};
    let teamInput = v.team || pendingTeam();
    let inv = null;   // the host whose invite link brought this person here
    const feat = (ok, txt) => `<li class="${ok ? 'ok' : 'no'}"><b>${ok ? '✓' : '✕'}</b><span>${txt}</span></li>`;
    const draw = () => gateShell(`
      <div class="gate-grid">
        <div class="gate-card left">
          <h2>🎁 ${LX('Coba gratis sebagai HOST', 'Try HOST for free')}</h2>
          <div id="t-inv">${inv ? invHtml() : ''}</div>
          <p class="muted" style="font-weight:800">${LX('Langkah 2 dari 2: isi data singkat ini. Akses trial langsung aktif, tanpa transfer.', 'Step 2 of 2: fill in these few details. Trial access goes live at once, no transfer.')}</p>
          <div class="field"><label>${LX('Nama lengkap', 'Full name')} *</label><input id="t-name" maxlength="60" value="${esc(v.name || u.name || '')}"></div>
          <div class="field"><label>${LX('Sekolah / organisasi', 'School / organisation')}</label><input id="t-org" maxlength="80" value="${esc(v.org || '')}"></div>
          <div class="field"><label>${LX('No. WhatsApp', 'WhatsApp no.')} *</label><input id="t-wa" maxlength="20" inputmode="tel" value="${esc(v.wa || '')}" placeholder="08…"></div>
          <div class="field"><label>${LX('Email (akun Google)', 'Email (Google account)')}</label><input value="${esc(u.email)}" disabled></div>
          <div class="field"><label>🤝 ${LX('Kode tim (opsional)', 'Team code (optional)')}</label><input id="t-team" maxlength="12" value="${esc(teamInput)}" placeholder="${LX('dari link yang kamu terima', 'from the link you received')}" autocapitalize="characters"></div>
          <button class="btn btn-primary btn-xl" id="t-send" style="width:100%;margin-top:12px">🎁 ${LX('Aktifkan trial gratis', 'Start the free trial')}</button>
          <p class="muted" style="font-size:12px;margin-top:8px">${LX('Satu akun trial untuk setiap orang. Nomor WhatsApp dipakai admin untuk menghubungimu.', 'One trial account per person. The admin uses your WhatsApp number to contact you.')}</p>
          <button class="gate-link trial-link" id="t-paid" type="button">👑 ${LX('Langsung daftar paket berbayar', 'Register for a paid package instead')}</button>
        </div>
        <div class="gate-card right">
          <h3 class="pk-title">${LX('Isi trial gratis', 'What the free trial includes')}</h3>
          <ul class="trial-feats">
            ${feat(true, LX(TRIAL_CREDITS + ' kuota pemain (1 kuota = 1 pemain ikut 1 game)', TRIAL_CREDITS + '-player quota (each player in each game uses 1)'))}
            ${feat(true, LX('Mode Coba dengan 5 bot, gratis tanpa memakai kuota', 'Practice Mode with 5 bots, free and uses no quota'))}
            ${feat(true, LX('Mode Sekolah, papan skor, dan analisa tiap pemain di layar', 'School mode, the scoreboard and each player\'s analysis on screen'))}
            ${feat(false, LX('Cerita analisa AI', 'AI analysis story'))}
            ${feat(false, LX('Laporan analisa ke email', 'Analysis reports by email'))}
            ${feat(false, LX('Mode Workshop dan profil BaZi & astrologi', 'Workshop mode and the BaZi & astrology profile'))}
            ${feat(true, LX('Link ajak sendiri untuk dibagikan ke teman', 'Your own invite link to share with friends'))}
            ${feat(false, LX('Bonus +' + REF_BONUS + ' kuota dari host berbayar yang kamu ajak (berlaku setelah upgrade)', '+' + REF_BONUS + ' quota bonus for paying hosts you invite (after you upgrade)'))}
          </ul>
          <div class="trial-up">👑 ${LX('Upgrade kapan saja ke Classic (' + rupiah(HOST_PLANS.family.price) + ', ' + HOST_PLANS.family.cap + ' kuota) atau Royale (' + rupiah(HOST_PLANS.trainer.price) + ', ' + HOST_PLANS.trainer.cap + ' kuota) untuk membuka semuanya.', 'Upgrade any time to Classic (' + rupiah(HOST_PLANS.family.price) + ', ' + HOST_PLANS.family.cap + ' quota) or Royale (' + rupiah(HOST_PLANS.trainer.price) + ', ' + HOST_PLANS.trainer.cap + ' quota) to unlock everything.')}</div>
        </div>
      </div>`);
    function invHtml() { return `<div class="invite-by">🤝 ${LX('Diajak oleh', 'Invited by')} <b>${esc(inv.name || inv.code)}</b></div>`; }
    const loadInv = async () => {
      const code = pendingRef();
      if (!code || inv) return;
      let r = null;
      try { r = await NET.api.get('refCodes/' + code); } catch (e) { r = null; }
      if (!r || !r.uid || r.uid === u.uid) return;
      inv = { code, uid: r.uid, name: r.name || '', trial: !!r.trial };
      const box = document.getElementById('t-inv'); if (box) box.innerHTML = invHtml();
    };
    const bind = () => {
      loadInv();
      document.getElementById('t-paid').onclick = () => { ssDel('cr_trial'); window.splashChoice = 'register'; resolve('paid'); };
      document.getElementById('t-send').onclick = async () => {
        const val = id => (document.getElementById(id).value || '').trim();
        const name = val('t-name'), org = val('t-org'), wa = val('t-wa'), team = cleanTeam(val('t-team'));
        teamInput = team;
        if (!name) { toast(LX('Isi nama dulu', 'Please enter your name'), 'bad'); return; }
        const digits = wa.replace(/\D/g, '');
        if (digits.length < 8 || digits.length > 15) { toast(LX('Isi nomor WhatsApp yang benar', 'Please enter a valid WhatsApp number'), 'bad'); return; }
        if (team) {
          let tc = null;
          try { tc = await NET.api.get('teamCodes/' + team); } catch (e) { tc = null; }
          if (!tc) { toast(LX('Kode tim tidak ditemukan. Periksa lagi atau kosongkan.', 'Team code not found. Check it or leave it empty.'), 'bad'); return; }
        }
        const data = { email: u.email, name, wa: wa.slice(0, 20), plan: 'trial', quota: TRIAL_CREDITS, status: 'active', requestedAt: NET.api.serverNow() };
        if (org) data.org = org.slice(0, 80);
        if (team) data.team = team;
        const dev = deviceId(); if (dev) data.dev = dev;
        if (inv) { data.referral = inv.code; data.referrer = inv.uid; data.refAt = NET.api.stamp(); if (inv.trial) data.refTrial = true; }
        try {
          await NET.api.set('hosts/' + u.uid, data);
          if (inv) { try { await NET.api.set('refCodes/' + inv.code + '/uses/' + u.uid, true); } catch (e) {} try { localStorage.removeItem('cr_ref'); } catch (e) {} }
          ssDel('cr_trial'); try { localStorage.removeItem('cr_team'); } catch (e) {}
          sfx.win();
          toast(LX('Trial HOST aktif! Kamu punya ' + TRIAL_CREDITS + ' kuota pemain gratis.', 'Your HOST trial is live! You have ' + TRIAL_CREDITS + '-player free quota.'), 'ok');
          resolve('active');
        } catch (e) { toast(await trialWhy(u, data, e), 'bad', 12000); }
      };
    };
    gateRerender = () => { draw(); bind(); };
    draw(); bind();
  });
}

// Why a trial sign-up was refused, in words the person (and the admin) can act on
async function trialWhy(u, data, e) {
  const code = (e && (e.code || e.message)) || '';
  let rec = null, readErr = '';
  try { rec = await NET.api.get('hosts/' + u.uid); } catch (x) { readErr = (x && (x.code || x.message)) || 'read failed'; }
  // Rules published with the trial (Dec 16) let any signed-in user read teamCodes/<code>; older rules refuse it
  let rulesOld = false;
  try { await NET.api.get('teamCodes/ZZPROBE'); } catch (x) { rulesOld = /permission/i.test((x && (x.code || x.message)) || ''); }
  const claims = NET.api.claims ? await NET.api.claims() : null;
  console.warn('[trial] refused', { code, uid: u.uid, email: u.email, verified: u.verified, claims, rulesOld, existing: rec, readErr, data });
  if (!/permission/i.test(code)) return LX('Gagal mengaktifkan: ', 'Could not activate: ') + code;
  if (rulesOld) return LX('Trial ditolak: aturan database yang AKTIF di Firebase masih versi lama. Admin perlu menekan Publish di Firebase → Realtime Database → Rules.', 'Trial refused: the database rules ACTIVE in Firebase are still an old version. The admin needs to press Publish in Firebase → Realtime Database → Rules.');
  if (claims && claims.email_verified !== true) u = Object.assign({}, u, { verified: false });
  if (!u.verified) return LX('Trial ditolak: Google belum memverifikasi email ' + u.email + '. Coba dengan akun Gmail lain.', 'Trial refused: Google has not verified the email ' + u.email + '. Please try another Gmail account.');
  if (rec && !(rec.status === 'pending' && !rec.fromTrial)) return LX('Trial ditolak: akun ' + u.email + ' sudah punya data HOST (status: ' + (rec.status || '?') + (rec.plan ? ', paket: ' + rec.plan : '') + '). Admin bisa menghapusnya dulu di halaman Admin.', 'Trial refused: ' + u.email + ' already has a HOST record (status: ' + (rec.status || '?') + (rec.plan ? ', package: ' + rec.plan : '') + '). The admin can delete it first on the Admin page.');
  return LX('Trial ditolak oleh database (' + code + '). Kirim pesan ini ke admin: ' + u.email, 'Trial refused by the database (' + code + '). Send this to the admin: ' + u.email);
}

// An account the MAIN HOST switched off: say so plainly instead of showing the sign-up form again
function screenDisabled(u, rec) {
  return new Promise(() => {
    const msg = LX('Halo Admin CASHINO ROYALE, akses HOST saya dinonaktifkan. Email: ' + u.email + '. Mohon bantuannya 🙏', 'Hello CASHINO ROYALE Admin, my HOST access was deactivated. Email: ' + u.email + '. Could you help me? 🙏');
    const draw = () => gateShell(`
      <div class="gate-card">
        <div class="gate-ico">⛔</div>
        <h2>${LX('Akses HOST dinonaktifkan', 'HOST access deactivated')}</h2>
        <p class="muted">${LX('Akses HOST untuk akun ' + esc(u.email) + ' sedang tidak aktif. Hubungi admin lewat WhatsApp kalau menurutmu ini keliru.', 'HOST access for ' + esc(u.email) + ' is switched off. Contact the admin on WhatsApp if you think this is a mistake.')}</p>
        <a class="btn btn-xl wa-btn" href="https://wa.me/${OWNER_WA}?text=${encodeURIComponent(msg)}" target="_blank" rel="noopener"><span class="wa-ico">✆</span> ${LX('Hubungi admin', 'Contact the admin')}</a>
        <a class="gate-link" href="${location.pathname}?join=1">📱 ${LX('Saya pemain — gabung ke permainan', 'I am a player — join a game')}</a>
      </div>`);
    gateRerender = draw;
    draw();
  });
}

// Returns { admin } once this device may host
async function hostGate() {
  const bayar = new URLSearchParams(location.search).get('bayar');
  if (bayar) {
    setTimeout(() => toast(bayar === 'ok' ? LX('Pembayaran QRIS diterima. Akses dan kuota diperbarui dalam beberapa detik.', 'QRIS payment received. Access and quota update in a few seconds.') : LX('Pembayaran QRIS dibatalkan atau gagal. Tidak ada yang ditagih.', 'The QRIS payment was cancelled or failed. Nothing was charged.'), bayar === 'ok' ? 'ok' : 'bad', 8000), 600);
    setTimeout(() => { try { const q = new URLSearchParams(location.search); q.delete('bayar'); history.replaceState(null, '', location.pathname + (q.toString() ? '?' + q : '') + location.hash); } catch (e) {} }, 60000);
  }
  let payChecked = bayar !== 'ok';
  for (;;) {
    const u = NET.api.user();
    if (!u || u.anon) { await screenSignIn(); continue; }
    // back from the payment page: ask the server to check the bill with Mayar now, in case the webhook is late
    if (!payChecked) { payChecked = true; checkQris(); }
    try { NET.isAdmin = (await NET.api.get('admins/' + u.uid)) === true; } catch (e) { NET.isAdmin = false; }
    if (NET.isAdmin) { ssDel('cr_trial'); ssDel('cr_upgrade'); ensureRefCode(u, null); ensureInvite(u, null); NET.plan = 'trainer'; return { admin: true }; }
    let rec = null;
    try { rec = await NET.api.get('hosts/' + u.uid); } catch (e) { rec = null; }
    if (rec && rec.status === 'disabled') { await screenDisabled(u, rec); continue; }
    // A trial host who pressed Upgrade: the paid sign-up form, prefilled
    if (rec && rec.status === 'active' && isTrialRec(rec) && ssGet('cr_upgrade') === '1') { ssDel('cr_trial'); await screenRegister(u, rec); continue; }
    if (rec && rec.status === 'active') { ssDel('cr_trial'); ssDel('cr_upgrade'); if (!isTrialRec(rec)) ensureRefCode(u, rec); ensureInvite(u, rec); watchHostRec(u, rec); return { admin: false }; }
    // Free access granted by the MAIN HOST to this Google email (coach / partner): activate straight away
    if (!rec || rec.status === 'pending') {
      let fp = null;
      try { fp = await NET.api.get('freePass/' + emailKey(u.email)); } catch (e) { fp = null; }
      if (fp && fp.role) {
        const data = { email: u.email, name: (rec && rec.name) || fp.name || u.name || u.email, status: 'active', role: fp.role, free: true, requestedAt: NET.api.serverNow() };
        if (fp.org || (rec && rec.org)) data.org = String((rec && rec.org) || fp.org).slice(0, 80);
        try {
          await NET.api.set('hosts/' + u.uid, data);
          ssDel('cr_trial');
          toast(LX('Selamat datang, ' + data.name + '! Akses HOST gratis sudah aktif.', 'Welcome, ' + data.name + '! Your free HOST access is live.'), 'ok');
          ensureRefCode(u, data);
          ensureInvite(u, data);
          watchHostRec(u, data);
          return { admin: false };
        } catch (e) { console.warn('free pass', e); }
      }
    }
    // Free trial: offered once per account (not after an upgrade request from a trial)
    if (wantsTrial() && (!rec || (rec.status === 'pending' && !rec.fromTrial))) {
      const r = await screenTrial(u, rec);
      if (r === 'active') { const nr = await NET.api.get('hosts/' + u.uid).catch(() => null); if (nr && nr.status === 'active') { ensureInvite(u, nr); watchHostRec(u, nr); return { admin: false }; } }
      continue;
    }
    ssDel('cr_trial');
    if (rec && rec.status === 'pending') {
      const r = await screenPending(u, rec);
      if (r === 'active') { const nr = await NET.api.get('hosts/' + u.uid).catch(() => null) || rec; ensureRefCode(u, nr); ensureInvite(u, nr); watchHostRec(u, nr); return { admin: false }; }
      await screenRegister(u, rec);
      continue;
    }
    await screenRegister(u, rec);
  }
}

// Trial host → paid package: reload into the prefilled sign-up form
function openUpgrade() {
  try { sessionStorage.setItem('cr_upgrade', '1'); } catch (e) {}
  location.href = location.pathname + '?host=1';
}

// Keeps this host's record (package, kuota) live while the app is open
function watchHostRec(u, rec) {
  NET.hostRec = rec; NET.plan = planOf(rec);
  if (NET.hostUnsub) NET.hostUnsub();
  NET.hostUnsub = NET.api.on('hosts/' + u.uid, v => {
    if (!v) return;
    NET.hostRec = v; NET.plan = planOf(v);
    if (typeof refreshPlayers === 'function') refreshPlayers();
    const tq = document.getElementById('topup-left'); if (tq) tq.textContent = leftOf(v);
    const hc = document.getElementById('hdr-credit'); if (hc) hc.textContent = leftOf(v);
  });
}

// ---------- "Isi kuota": buy more player quota (transfer + WhatsApp, added by the MAIN HOST) ----------
async function openTopup() {
  const u = NET.api.user(); if (!u || u.anon || NET.isAdmin) return;
  await qrisOn();
  if (isTrialHost()) { openTrialInfo(); return; }
  const prev = document.getElementById('topup-modal'); if (prev) prev.remove();
  let pick = 1;
  const m = document.createElement('div');
  m.className = 'modal'; m.id = 'topup-modal';
  const waLink = () => {
    const o = TOPUPS[pick], rec = NET.hostRec || {};
    const msg = LX(
      'Halo Admin CASHINO ROYALE, saya *' + (rec.name || u.name || u.email) + '* mau tambah kuota pemain.\n' +
      '• Email: ' + u.email + '\n• Tambah kuota: +' + o.n + ' pemain\n• Jumlah transfer: ' + rupiah(o.price) + '\n• Berita transfer: ' + hostRef(u.uid) + '\n' +
      'Berikut saya lampirkan bukti transfernya. Terima kasih 🙏',
      'Hello CASHINO ROYALE Admin, I am *' + (rec.name || u.name || u.email) + '* and I would like to add player quota.\n' +
      '• Email: ' + u.email + '\n• Extra quota: +' + o.n + ' players\n• Amount transferred: ' + rupiah(o.price) + '\n• Transfer note: ' + hostRef(u.uid) + '\n' +
      'Attached is my transfer proof. Thank you 🙏');
    return 'https://wa.me/' + OWNER_WA + '?text=' + encodeURIComponent(msg);
  };
  const draw = () => {
    m.innerHTML = `<div class="modal-card ref-card" onclick="event.stopPropagation()">
      <div class="card-title">🎫 ${LX('Tambah kuota pemain', 'Add player quota')}</div>
      <p class="card-sub">${LX('Sisa kuota sekarang', 'Quota left now')}: <b id="topup-left">${leftOf(NET.hostRec)}</b> ${LX('pemain', 'players')}. ${LX('1 kuota = 1 pemain ikut 1 game. Kuota tidak hangus.', 'Each player in each game uses 1 from the quota. Quota never expire.')}</p>
      <div class="plan-grid topup-grid">${TOPUPS.map((o, i) => `<button type="button" class="plan-card ${pick === i ? 'on' : ''}" data-i="${i}"><span class="plan-name">+${o.n} ${LX('pemain', 'players')}</span><span class="plan-price">${rupiah(QRIS_ON ? qrisPrice(o.price) : o.price)}</span>${QRIS_ON ? `<small class="plan-alt">QRIS • BCA ${rupiah(o.price)}</small>` : ''}</button>`).join('')}</div>
      ${QRIS_ON ? `<div class="qris-top">
        <button class="btn btn-primary btn-xl" id="tq-go" style="width:100%">⚡ ${LX('Bayar QRIS', 'Pay by QRIS')} ${rupiah(qrisPrice(TOPUPS[pick].price))}</button>
        <small class="muted">${LX('Sudah termasuk biaya QRIS. Kuota langsung bertambah begitu pembayaran masuk.', 'QRIS fee included. Quota is added as soon as the payment lands.')}</small>
        <div class="or-line">${LX('atau transfer BCA, dicek manual', 'or BCA transfer, checked by hand')}</div>
      </div>` : ''}
      <div class="paybox" style="margin-top:12px">
        <div class="pb-k">${LX('Transfer ke', 'Transfer to')}</div>
        <div class="pb-price"><span>${rupiah(TOPUPS[pick].price)}</span></div>
        <div class="pb-row"><span>${LX('Bank', 'Bank')}</span><b>${HOST_BANK.bank}</b></div>
        <div class="pb-row"><span>${LX('No. rekening', 'Account no.')}</span><b class="mono">${HOST_BANK.number}</b><button class="btn btn-ghost pb-copy" onclick="navigator.clipboard && navigator.clipboard.writeText('${HOST_BANK.number}'); toast('${LX('Disalin', 'Copied')}', 'ok')">⧉</button></div>
        <div class="pb-row"><span>${LX('Atas nama', 'Account name')}</span><b>${esc(HOST_BANK.name)}</b></div>
        <div class="pb-row"><span>${LX('Berita transfer', 'Transfer note')}</span><b class="mono">${hostRef(u.uid)}</b></div>
      </div>
      <p class="muted" style="font-size:13px">${LX('Setelah transfer, kirim bukti lewat WhatsApp. Kuota ditambahkan setelah pembayaran dicek, dan langsung terlihat di layar ini.', 'After transferring, send the proof on WhatsApp. Quota is added once the payment is checked and shows up on this screen right away.')}</p>
      <div style="display:flex;gap:10px;justify-content:flex-end;margin-top:12px;flex-wrap:wrap">
        <button class="btn btn-ghost" onclick="this.closest('.modal').remove()">${LX('Tutup', 'Close')}</button>
        <a class="btn wa-btn" href="${waLink()}" target="_blank" rel="noopener"><span class="wa-ico">✆</span> ${LX('Kirim bukti via WhatsApp', 'Send proof on WhatsApp')}</a>
      </div></div>`;
    m.querySelectorAll('.plan-card[data-i]').forEach(b => { b.onclick = () => { pick = Number(b.dataset.i); draw(); }; });
    const go = m.querySelector('#tq-go'); if (go) go.onclick = () => startQris('topup', TOPUPS[pick].n, go);
  };
  m.onclick = () => m.remove();
  draw();
  document.body.appendChild(m);
}

// Trial host: quota left, what the trial leaves out, and the way to upgrade
function openTrialInfo(fromReferral) {
  const prev = document.getElementById('trial-modal'); if (prev) prev.remove();
  const left = leftOf(NET.hostRec);
  const m = document.createElement('div');
  m.className = 'modal'; m.id = 'trial-modal';
  m.innerHTML = `<div class="modal-card ref-card" onclick="event.stopPropagation()">
    <div class="card-title">🎁 ${LX('Trial HOST gratis', 'Free HOST trial')}</div>
    <p class="card-sub">${fromReferral
      ? LX('Kode referal terbuka setelah upgrade. Setelah itu kamu dapat +' + REF_BONUS + ' kuota pemain setiap kali host baru bergabung lewat link-mu, dan mereka hemat ' + rupiah(REF_DISCOUNT) + '.', 'Your referral code opens after the upgrade. Then you get +' + REF_BONUS + ' player quota every time a new host joins through your link, and they save ' + rupiah(REF_DISCOUNT) + '.')
      : LX('Sisa kuota trial: <b>' + left + ' dari ' + quotaOf(NET.hostRec) + '</b>. Kuota trial tidak bisa ditambah. Upgrade untuk membuka semuanya.', 'Trial quota left: <b>' + left + ' of ' + quotaOf(NET.hostRec) + '</b>. Trial quota can\'t be increased. Upgrade to unlock everything.')}</p>
    <ul class="trial-feats">
      <li class="ok"><b>✓</b><span>${LX('Classic: ' + HOST_PLANS.family.cap + ' kuota, ' + rupiah(HOST_PLANS.family.price) + ' sekali bayar', 'Classic: ' + HOST_PLANS.family.cap + '-player quota, ' + rupiah(HOST_PLANS.family.price) + ' one-time')}</span></li>
      <li class="ok"><b>✓</b><span>${LX('Royale: ' + HOST_PLANS.trainer.cap + ' kuota, ' + rupiah(HOST_PLANS.trainer.price) + ' sekali bayar', 'Royale: ' + HOST_PLANS.trainer.cap + '-player quota, ' + rupiah(HOST_PLANS.trainer.price) + ' one-time')}</span></li>
      <li class="ok"><b>✓</b><span>${LX('Cerita analisa AI, laporan ke email, Mode Workshop dengan BaZi & astrologi', 'AI analysis story, email reports, Workshop mode with BaZi & astrology')}</span></li>
      <li class="ok"><b>✓</b><span>${LX('Bonus +' + REF_BONUS + ' kuota untuk tiap host berbayar yang bergabung lewat link-mu setelah upgrade', '+' + REF_BONUS + ' quota for every paying host who joins through your link after the upgrade')}</span></li>
    </ul>
    <div style="display:flex;gap:10px;justify-content:flex-end;margin-top:14px;flex-wrap:wrap">
      <button class="btn btn-ghost" onclick="this.closest('.modal').remove()">${LX('Nanti saja', 'Later')}</button>
      <button class="btn btn-primary" onclick="openUpgrade()">👑 ${LX('Upgrade sekarang', 'Upgrade now')}</button>
    </div></div>`;
  m.onclick = () => m.remove();
  document.body.appendChild(m);
}

// Every active host gets a public referral code entry (refCodes/{code} → uid, name)
async function ensureRefCode(u, rec) {
  if (NET.mode !== 'firebase' || !u || u.anon || isTrialRec(rec)) return;
  const code = refCodeOf(u.uid);
  try {
    const cur = await NET.api.get('refCodes/' + code);
    if (!cur) await NET.api.set('refCodes/' + code, { uid: u.uid, name: String((rec && rec.name) || u.name || 'Host').slice(0, 60) });
  } catch (e) { console.warn('refCode', e); }
}

// Every active host (trial too) gets one invite code made from their name, e.g. BUDI or BUDI2.
// A trial host's code carries trial:true, so it gives no discount and earns no bonus; the flag goes once they are paid.
let INVITE = { uid: '', code: '' };
async function ensureInvite(u, rec) {
  if (!u || u.anon) return '';
  if (INVITE.uid === u.uid && INVITE.code && !rec) return INVITE.code;
  const trial = isTrialRec(rec);
  const sync = async (code, c) => {
    try {
      if (trial && !c.trial) await NET.api.set('refCodes/' + code + '/trial', true);
      else if (!trial && c.trial) await NET.api.remove('refCodes/' + code + '/trial');
    } catch (e) {}
  };
  const read = async code => { try { return await NET.api.get('refCodes/' + code); } catch (e) { return undefined; } };
  let code = '';
  if (rec && rec.invite) { const c = await read(rec.invite); if (c && c.uid === u.uid) { code = rec.invite; await sync(code, c); } }
  if (!code) {
    const base = inviteBase((rec && rec.name) || u.name || String(u.email || '').split('@')[0]);
    for (let i = 0; i < 40 && !code; i++) {
      const cand = (base + (i ? String(i + 1) : '')).slice(0, 12);
      const c = await read(cand);
      if (c === undefined) break;
      if (c && c.uid === u.uid) { code = cand; await sync(cand, c); }
      else if (!c) {
        const data = { uid: u.uid, name: String((rec && rec.name) || u.name || 'Host').slice(0, 60) };
        if (trial) data.trial = true;
        try { await NET.api.set('refCodes/' + cand, data); code = cand; } catch (e) {}
      }
    }
    if (code && rec && !NET.isAdmin) { try { await NET.api.set('hosts/' + u.uid + '/invite', code); } catch (e) {} }
  }
  if (code) INVITE = { uid: u.uid, code };
  return code;
}

// ---------- "Ajak host": one link per host; the friend chooses the free trial or a paid package ----------
async function openReferral() {
  const u = NET.api.user(); if (!u || u.anon) return;
  const trial = isTrialHost();
  const code = await ensureInvite(u, NET.isAdmin ? null : NET.hostRec);
  if (!code) { toast(LX('Link ajak belum bisa dibuat. Coba lagi sebentar.', 'Your invite link could not be made yet. Try again shortly.'), 'bad'); return; }
  const link = inviteLink(code), oldCode = trial ? '' : refCodeOf(u.uid);
  let uses = 0, credited = 0;
  const count = async c => { try { const r = await NET.api.get('refCodes/' + c + '/uses'); return r ? Object.keys(r).length : 0; } catch (e) { return 0; } };
  uses = await count(code) + (oldCode ? await count(oldCode) : 0);
  try { credited = Number(await NET.api.get('hosts/' + u.uid + '/refBonus')) || 0; } catch (e) {}
  const F = HOST_PLANS.family.price, T = HOST_PLANS.trainer.price;
  const intro = LX('Halo! Saya memakai *CASHINO ROYALE*, simulasi keuangan, pengambilan keputusan & risiko untuk kelas dan workshop. Setiap pemain dapat laporan analisa pribadi di akhir permainan.\n\n',
    'Hi! I use *CASHINO ROYALE*, a finance, decision & risk simulation for classes and workshops. Every player gets a personal analysis report at the end.\n\n');
  const msg = intro + (trial
    ? LX('Coba jadi HOST *gratis* dengan ' + TRIAL_CREDITS + ' kuota pemain lewat link saya:\n\n👉 ' + link,
         'Try being a HOST *for free* with ' + TRIAL_CREDITS + '-player quota through my link:\n\n👉 ' + link)
    : LX('Coba jadi HOST *gratis* dulu (' + TRIAL_CREDITS + ' kuota pemain), atau langsung daftar paket dengan potongan ' + rupiah(REF_DISCOUNT) + ' (Classic ' + rupiah(F) + ' → ' + rupiah(F - REF_DISCOUNT) + ', Royale ' + rupiah(T) + ' → ' + rupiah(T - REF_DISCOUNT) + '; sekali bayar, kuota tidak hangus).\n\n👉 ' + link,
         'Try being a HOST *for free* first (' + TRIAL_CREDITS + '-player quota), or register for a package straight away and save ' + rupiah(REF_DISCOUNT) + ' (Classic ' + rupiah(F) + ' → ' + rupiah(F - REF_DISCOUNT) + ', Royale ' + rupiah(T) + ' → ' + rupiah(T - REF_DISCOUNT) + '; one-time fee, quota never expires).\n\n👉 ' + link));
  const copy = (txt) => `navigator.clipboard && navigator.clipboard.writeText(${JSON.stringify(txt).replace(/"/g, '&quot;')}); toast('${LX('Disalin', 'Copied')}', 'ok')`;
  const m = document.createElement('div');
  m.className = 'modal';
  m.innerHTML = `<div class="modal-card ref-card" onclick="event.stopPropagation()">
    <div class="card-title">🤝 ${LX('Ajak host lain', 'Invite another host')}</div>
    <p class="card-sub">${trial
      ? LX('Teman yang membuka link-mu bisa coba gratis atau langsung daftar paket. Selama kamu masih trial, host berbayar yang bergabung lewat link-mu tidak memberi bonus, juga setelah kamu upgrade. Bonus +' + REF_BONUS + ' kuota berlaku untuk host berbayar yang bergabung setelah kamu upgrade.',
           'Friends who open your link can try it free or register for a package. While you are on the trial, paying hosts who join through your link earn you no bonus, not even after you upgrade. The +' + REF_BONUS + ' quota bonus counts for paying hosts who join after you upgrade.')
      : LX('Teman yang membuka link-mu bisa coba gratis dulu, atau langsung daftar paket dengan potongan ' + rupiah(REF_DISCOUNT) + '. Kamu dapat +' + REF_BONUS + ' kuota pemain setiap kali host yang bergabung lewat link-mu membayar dan diaktifkan.',
           'Friends who open your link can try it free first, or register for a package and save ' + rupiah(REF_DISCOUNT) + '. You get +' + REF_BONUS + ' player quota every time a host who joined through your link pays and is activated.')}</p>
    <div class="ref-code"><span>${LX('Kode ajakmu', 'Your invite code')}</span><b class="mono">${esc(code)}</b><button class="btn btn-ghost" onclick="${copy(code)}">⧉ ${LX('Salin', 'Copy')}</button></div>
    <div class="ref-code link"><span>Link</span><b class="mono">${esc(link)}</b><button class="btn btn-ghost" onclick="${copy(link)}">⧉ ${LX('Salin', 'Copy')}</button></div>
    ${oldCode ? `<div class="muted" style="font-size:12px;margin-top:6px">${LX('Kode lama', 'Old code')} <b class="mono">${esc(oldCode)}</b> ${LX('tetap berlaku.', 'still works.')}</div>` : ''}
    <div class="ref-stats"><div><b>${uses}</b><span>${LX('Bergabung lewat link-mu', 'Joined through your link')}</span></div><div><b>+${credited}</b><span>${LX('Bonus kuota diterima', 'Bonus quota received')}</span></div></div>
    <div style="display:flex;gap:10px;justify-content:flex-end;margin-top:16px;flex-wrap:wrap">
      <button class="btn btn-ghost" onclick="this.closest('.modal').remove()">${LX('Tutup', 'Close')}</button>
      ${trial ? `<button class="btn btn-ghost" onclick="openUpgrade()">👑 Upgrade</button>` : ''}
      <a class="btn wa-btn" href="https://wa.me/?text=${encodeURIComponent(msg)}" target="_blank" rel="noopener"><span class="wa-ico">✆</span> ${LX('Bagikan via WhatsApp', 'Share on WhatsApp')}</a>
    </div></div>`;
  m.onclick = () => m.remove();
  document.body.appendChild(m);
}

// ---------- MAIN HOST: activate new hosts with one click ----------
let ADM = { tab: 'pending', hosts: {}, passes: {}, teams: {}, unsub: null, unsubP: null, unsubT: null };
function adminOpen() {
  const prev = document.getElementById('admin-view'); if (prev) prev.remove();
  const el = document.createElement('div');
  el.id = 'admin-view'; el.className = 'admin-view';
  document.body.appendChild(el);
  if (ADM.unsub) ADM.unsub();
  ADM.unsub = NET.api.on('hosts', v => { ADM.hosts = v || {}; adminRender(); });
  if (ADM.unsubP) ADM.unsubP();
  ADM.unsubP = NET.api.on('freePass', v => { ADM.passes = v || {}; adminRender(); });
  if (ADM.unsubT) ADM.unsubT();
  ADM.unsubT = NET.api.on('teamCodes', v => { ADM.teams = v || {}; adminRender(); });
  adminRender();
}
function adminClose() { if (ADM.unsubT) { ADM.unsubT(); ADM.unsubT = null; } if (ADM.unsubP) { ADM.unsubP(); ADM.unsubP = null; } if (ADM.unsub) { ADM.unsub(); ADM.unsub = null; } const el = document.getElementById('admin-view'); if (el) el.remove(); }
function adminTab(tab) { ADM.tab = tab; adminRender(); }
async function adminSet(uid, status) {
  const h = ADM.hosts[uid]; if (!h) return;
  if (status !== 'active' && !confirm(LX('Nonaktifkan akses HOST untuk ' + h.email + '?', 'Deactivate HOST access for ' + h.email + '?'))) return;
  const me = NET.api.user();
  try {
    const upd = status === 'active'
      ? { status: 'active', activatedAt: NET.api.serverNow(), activatedBy: me.email }
      : { status: 'disabled', disabledAt: NET.api.serverNow() };
    if (status === 'active' && typeof h.quota !== 'number') upd.quota = quotaOf(h);
    await NET.api.update('hosts/' + uid, upd);
    // an upgraded trial host's invite code now earns bonuses for hosts who join from here on
    if (status === 'active' && h.invite && !isTrialRec(h)) { try { await NET.api.remove('refCodes/' + h.invite + '/trial'); } catch (e) {} }
    // referral bonus: the host whose link was used gets +REF_BONUS players, once per referred host,
    // but never for someone who joined while that host was still on a trial (not even after the upgrade)
    if (status === 'active' && h.referrer && !h.refCredited) {
      const r = await NET.api.get('hosts/' + h.referrer);
      if (r && !referralEarns(h, r)) toast(LX('Tanpa bonus referal: ' + (r.name || r.email) + ' masih trial saat host ini bergabung.', 'No referral bonus: ' + (r.name || r.email) + ' was on a trial when this host joined.'), '');
      else if (r) {
        await NET.api.update('hosts/' + h.referrer, { quota: quotaOf(r) + REF_BONUS, refBonus: (Number(r.refBonus) || 0) + REF_BONUS });
        await NET.api.update('hosts/' + uid, { refCredited: true });
        toast(LX('Bonus +' + REF_BONUS + ' kuota untuk ', 'Bonus +' + REF_BONUS + ' quota to ') + (r.name || r.email), 'ok');
      }
    }
    sfx.lock(); toast(status === 'active' ? LX('Diaktifkan: ', 'Activated: ') + h.email : LX('Dinonaktifkan: ', 'Deactivated: ') + h.email, 'ok');
  } catch (e) { toast(e.code || e.message, 'bad'); }
}
// A referrer earns the bonus only as a paid host, and only for people who came after their own upgrade
function referralEarns(h, r) {
  if (!r || isTrialRec(r) || r.status !== 'active' || h.refTrial) return false;
  if (r.fromTrial && typeof r.activatedAt === 'number' && typeof h.refAt === 'number' && h.refAt < r.activatedAt) return false;
  return true;
}
// MAIN HOST removes a sign-up that never paid (pending) or an old disabled entry. Nothing else changes:
// Total received only counts active paid hosts, and no referral bonus was given for a host never activated.
async function adminDelete(uid) {
  const h = ADM.hosts[uid]; if (!h || h.status === 'active') return;
  if (!confirm(LX('Hapus pendaftaran ' + (h.name || '') + ' (' + h.email + ')? Data ini hilang permanen. Orang ini bisa mendaftar lagi nanti.', 'Delete the registration of ' + (h.name || '') + ' (' + h.email + ')? This is permanent. The person can register again later.'))) return;
  try {
    await NET.api.remove('hosts/' + uid);
    sfx.tap(); toast(LX('Dihapus: ', 'Deleted: ') + h.email, 'ok');
  } catch (e) { toast(e.code || e.message, 'bad'); }
}
// MAIN HOST adds player quota after checking a top-up transfer
async function adminTopup(uid, n) {
  const h = ADM.hosts[uid]; if (!h || !(n > 0)) return;
  const opt = TOPUPS.find(o => o.n === n);
  if (!confirm(LX('Tambah ' + n + ' kuota pemain untuk ' + h.email + '?' + (opt ? ' (transfer ' + rupiah(opt.price) + ')' : ''), 'Add ' + n + ' players to the quota of ' + h.email + '?' + (opt ? ' (transfer ' + rupiah(opt.price) + ')' : '')))) return;
  try {
    const cur = await NET.api.get('hosts/' + uid);
    await NET.api.update('hosts/' + uid, { quota: quotaOf(cur) + n, toppedUp: (Number(cur && cur.toppedUp) || 0) + n });
    sfx.lock(); toast(LX('+' + n + ' kuota untuk ', '+' + n + ' player quota for ') + h.email, 'ok');
  } catch (e) { toast(e.code || e.message, 'bad'); }
}
async function adminPlan(uid, plan) {
  const h = ADM.hosts[uid]; if (!h || !HOST_PLANS[plan] || planOf(h) === plan && h.plan && !isTrialRec(h)) return;
  if (!confirm(LX('Ubah paket ' + h.email + ' menjadi ' + planName(plan) + '?' + (isTrialRec(h) ? ' (trial → berbayar: kuota menjadi ' + HOST_PLANS[plan].cap + ')' : ''), 'Change ' + h.email + '\'s package to ' + planName(plan) + '?' + (isTrialRec(h) ? ' (trial → paid: quota becomes ' + HOST_PLANS[plan].cap + ')' : '')))) { adminRender(); return; }
  // the package's quota moves with it (e.g. Classic → Royale adds 450); a trial's leftover is replaced by the full package
  const upd = { plan };
  if (isTrialRec(h)) { upd.quota = usedOf(h) + HOST_PLANS[plan].cap; upd.fromTrial = true; upd.activatedAt = NET.api.serverNow(); upd.activatedBy = NET.api.user().email; }
  else if (typeof h.quota === 'number') upd.quota = Math.max(usedOf(h), h.quota + HOST_PLANS[plan].cap - HOST_PLANS[planOf(h)].cap);
  try { await NET.api.update('hosts/' + uid, upd); if (isTrialRec(h) && h.invite) { try { await NET.api.remove('refCodes/' + h.invite + '/trial'); } catch (e) {} } sfx.lock(); toast(LX('Paket diubah: ', 'Package changed: ') + h.email + ' → ' + planName(plan), 'ok'); }
  catch (e) { toast(e.code || e.message, 'bad'); adminRender(); }
}
// Team links: each team member shares ?tim=CODE; trial hosts who came through it are counted per code
async function adminAddTeam() {
  const name = (document.getElementById('tm-name').value || '').trim();
  if (!name) { toast(LX('Isi nama anggota tim', 'Enter the team member\'s name'), 'bad'); return; }
  const base = cleanTeam(name.normalize('NFD').replace(/[\u0300-\u036f]/g, '')).slice(0, 6) || 'TIM';
  let code = '';
  for (let i = 0; i < 20 && (!code || ADM.teams[code]); i++) code = base + String(Math.floor(10 + Math.random() * 90));
  try {
    await NET.api.set('teamCodes/' + code, { name: name.slice(0, 60), addedAt: NET.api.serverNow() });
    sfx.lock(); toast(LX('Link tim dibuat: ', 'Team link created: ') + code, 'ok');
  } catch (e) { toast(e.code || e.message, 'bad'); }
}
async function adminRemoveTeam(code) {
  const t = ADM.teams[code]; if (!t) return;
  if (!confirm(LX('Hapus link tim ' + code + ' (' + t.name + ')? Host yang sudah bergabung tetap aktif, tapi link ini tidak bisa dipakai lagi.', 'Remove team link ' + code + ' (' + t.name + ')? Hosts who already joined stay active, but the link stops working.'))) return;
  try { await NET.api.remove('teamCodes/' + code); toast(LX('Link tim dihapus', 'Team link removed'), 'ok'); } catch (e) { toast(e.code || e.message, 'bad'); }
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
  const trials = act.filter(h => isTrialRec(h)), paidAct = act.filter(h => !isTrialRec(h));
  const paid = paidAct.filter(h => !h.free), passes = Object.entries(ADM.passes || {}).map(([key, p]) => ({ key, ...p }));
  const usedBy = em => all.find(h => String(h.email || '').toLowerCase() === em);
  const meUid = (NET.api.user() || {}).uid;
  const nameOf = id => { const r = ADM.hosts[id]; return r ? (r.name || r.email) : id === meUid ? 'MAIN HOST (' + LX('kode Anda', 'your code') + ')' : id; };
  const invited = id => all.filter(x => x.referrer === id);
  const list = { pending: pend, active: paidAct, trial: trials, other: off, free: [], team: [] }[ADM.tab] || [];
  // Same WhatsApp number or same browser on several accounts → shown as a warning on each of them
  const waMap = {}, devMap = {};
  all.forEach(h => { const w = normWa(h.wa); if (w.length >= 8) (waMap[w] = waMap[w] || []).push(h.uid); if (h.dev) (devMap[h.dev] = devMap[h.dev] || []).push(h.uid); });
  const dupOf = h => { const w = normWa(h.wa), a = (w.length >= 8 && waMap[w] || []).filter(x => x !== h.uid), b = (h.dev && devMap[h.dev] || []).filter(x => x !== h.uid); return { wa: a, dev: b }; };
  const dupHtml = h => { const d = dupOf(h); if (!d.wa.length && !d.dev.length) return ''; const names = ids => ids.map(id => esc((ADM.hosts[id] || {}).email || id)).join(', ');
    return `<div class="adm-sub adm-dup">⚠️ ${d.wa.length ? LX('No. WA sama dengan', 'Same WhatsApp no. as') + ' ' + names(d.wa) : ''}${d.wa.length && d.dev.length ? ' • ' : ''}${d.dev.length ? LX('Perangkat sama dengan', 'Same device as') + ' ' + names(d.dev) : ''}</div>`; };
  const dupCount = all.filter(h => { const d = dupOf(h); return d.wa.length || d.dev.length; }).length;
  const teamName = c => (ADM.teams[c] || {}).name || '';
  const teams = Object.entries(ADM.teams || {}).map(([code, t]) => ({ code, ...t, hosts: all.filter(h => h.team === code) })).sort((a, b) => (b.addedAt || 0) - (a.addedAt || 0));
  const d = ms => ms ? new Date(ms).toLocaleString(LANG === 'en' ? 'en-GB' : 'id-ID', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—';
  const hostsList = `<div class="admin-list">${list.length ? list.map(h => `
      <div class="adm-row ${h.status}">
        <div class="adm-main">
          <div class="adm-name">${esc(h.name || '—')}${h.role ? ` <span class="role-badge">${esc(roleName(h.role))}</span>` : ''}${h.free ? ` <span class="role-badge free">${LX('Gratis', 'Free')}</span>` : ''} <span class="role-badge ${isTrialRec(h) ? 'trial' : ''}">${isTrialRec(h) ? '🎁 ' : ''}${esc(planLabel(h))}${h.plan ? '' : '*'}</span>${h.fromTrial ? ` <span class="role-badge trial">${LX('dari trial', 'from trial')}</span>` : ''} <span class="muted">${h.org ? '• ' + esc(h.org) : ''}</span></div>
          <div class="adm-sub">📧 ${esc(h.email || '')}${h.wa ? ` • 📱 <a href="https://wa.me/${esc(String(h.wa).replace(/\D/g, '').replace(/^0/, '62'))}" target="_blank" rel="noopener">${esc(h.wa)}</a>` : ''}</div>
          ${h.team ? `<div class="adm-sub">🤝 ${LX('Link tim', 'Team link')} <b class="mono">${esc(h.team)}</b>${teamName(h.team) ? ' • ' + esc(teamName(h.team)) : ''}</div>` : ''}
          ${dupHtml(h)}
          ${h.free || isTrialRec(h) ? '' : `<div class="adm-sub">💸 <b class="adm-amt">${rupiah(priceOf(h))}</b> • ${LX('Pengirim', 'Sender')}: <b>${esc(h.payer || '—')}</b> • ${esc(h.paidOn || '')} • Ref <b class="mono">${esc(h.ref || '')}</b></div>`}
          ${h.referral ? `<div class="adm-sub">🤝 ${LX('Diajak lewat', 'Invited with')} <b class="mono">${esc(h.referral)}</b> ${LX('oleh', 'by')} <b>${esc(nameOf(h.referrer))}</b>${h.refTrial ? ' • ' + LX('pengajak masih trial, tanpa bonus', 'inviter was on a trial, no bonus') : ''}</div>` : ''}
          ${invited(h.uid).length ? `<div class="adm-sub">🤝 ${LX('Mengajak', 'Invited')} <b>${invited(h.uid).length}</b> ${LX('host', 'host(s)')} (${invited(h.uid).filter(x => x.status === 'active').length} ${LX('aktif', 'active')})</div>` : ''}
          <div class="adm-sub">🎫 ${LX('Kuota', 'Quota')}: <b>${leftOf(h)}</b> ${LX('sisa dari', 'left of')} ${quotaOf(h)} • ${LX('terpakai', 'used')} ${usedOf(h)}${h.toppedUp ? ' • ' + LX('tambahan kuota', 'extra quota') + ' +' + h.toppedUp : ''}${h.refBonus ? ' • ' + LX('bonus referal', 'referral bonus') + ' +' + h.refBonus : ''}</div>
          <div class="adm-sub muted">${LX('Diminta', 'Requested')} ${d(h.requestedAt)}${h.activatedAt ? ' • ' + LX('Aktif sejak', 'Active since') + ' ' + d(h.activatedAt) : ''}</div>
        </div>
        <div class="adm-act"><select class="adm-plan" title="${LX('Paket', 'Package')}" onchange="adminPlan('${esc(h.uid)}', this.value)">${isTrialRec(h) ? `<option value="trial" selected disabled>${esc(planLabel(h))} (${quotaOf(h)})</option>` : ''}${Object.keys(HOST_PLANS).map(k => `<option value="${k}" ${planOf(h) === k && !isTrialRec(h) ? 'selected' : ''}>${esc(planName(k))} (${HOST_PLANS[k].cap})</option>`).join('')}</select>${h.status === 'active'
          ? `${TOPUPS.map(o => `<button class="btn btn-ghost adm-top" onclick="adminTopup('${esc(h.uid)}', ${o.n})" title="${rupiah(o.price)}">+${o.n}</button>`).join('')}<button class="btn btn-ghost" onclick="adminSet('${esc(h.uid)}', 'disabled')">⛔ ${LX('Nonaktifkan', 'Deactivate')}</button>`
          : `<button class="btn btn-primary" onclick="adminSet('${esc(h.uid)}', 'active')">✅ ${LX('Aktifkan', 'Activate')}</button><button class="btn btn-ghost adm-del" onclick="adminDelete('${esc(h.uid)}')">🗑 ${LX('Hapus', 'Delete')}</button>`}</div>
      </div>`).join('') : `<div class="empty-state"><div style="font-size:34px">🗂</div><div style="font-weight:800;margin-top:6px">${LX('Belum ada data', 'Nothing here yet')}</div></div>`}</div>`;
  el.innerHTML = `<div class="admin-in">
    <div class="admin-head">
      <div><div class="card-title" style="font-size:26px">👑 MAIN HOST</div><div class="muted" style="font-weight:700">${LX('Aktivasi host berbayar', 'Paid host activation')} • ${esc((NET.api.user() || {}).email || '')}</div></div>
      <button class="btn btn-ghost" onclick="adminClose()">✕ ${LX('Tutup', 'Close')}</button>
    </div>
    <div class="admin-stats">
      <div><b>${pend.length}</b><span>${LX('Menunggu', 'Pending')}</span></div>
      <div><b>${paidAct.length}</b><span>${LX('Host aktif', 'Active hosts')}</span></div>
      <div><b>${trials.length}</b><span>🎁 ${LX('Trial aktif', 'Active trials')}${dupCount ? ' • ⚠️ ' + dupCount + ' ' + LX('ganda', 'duplicate') : ''}</span></div>
      <div><b>${rupiah(paid.reduce((s, h) => s + priceOf(h), 0))}</b><span>${LX('Total diterima', 'Total received')}${paidAct.length > paid.length ? ' (' + (paidAct.length - paid.length) + ' ' + LX('gratis', 'free') + ')' : ''}</span></div>
    </div>
    <div class="seg admin-tabs">
      <button class="${ADM.tab === 'pending' ? 'on' : ''}" onclick="adminTab('pending')">${LX('Menunggu', 'Pending')} (${pend.length})</button>
      <button class="${ADM.tab === 'active' ? 'on' : ''}" onclick="adminTab('active')">${LX('Aktif', 'Active')} (${paidAct.length})</button>
      <button class="${ADM.tab === 'trial' ? 'on' : ''}" onclick="adminTab('trial')">🎁 Trial (${trials.length})</button>
      <button class="${ADM.tab === 'other' ? 'on' : ''}" onclick="adminTab('other')">${LX('Nonaktif', 'Disabled')} (${off.length})</button>
      <button class="${ADM.tab === 'free' ? 'on' : ''}" onclick="adminTab('free')">🎟 ${LX('Akses gratis', 'Free access')} (${passes.length})</button>
      <button class="${ADM.tab === 'team' ? 'on' : ''}" onclick="adminTab('team')">🤝 ${LX('Link tim', 'Team links')} (${teams.length})</button>
    </div>
    ${ADM.tab === 'free' ? `<div class="gate-card left" style="max-width:none;margin-bottom:12px">
      <div class="card-title" style="font-size:18px">🎟 ${LX('Beri akses HOST gratis', 'Give free HOST access')}</div>
      <p class="muted" style="margin:4px 0 10px">${LX('Untuk coach atau partner. Begitu orang ini masuk dengan akun Google di bawah, akses HOST-nya langsung aktif tanpa bayar. Paketnya Royale dengan 500 kuota pemain; tambah kuota di tab Aktif kapan saja.', 'For coaches or partners. As soon as this person signs in with the Google account below, their HOST access goes live without payment, on the Royale package with 500 player quota; add more in the Active tab any time.')}</p>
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
    ${ADM.tab === 'team' ? `<div class="gate-card left" style="max-width:none;margin-bottom:12px">
      <div class="card-title" style="font-size:18px">🤝 ${LX('Link trial untuk tim', 'Trial links for your team')}</div>
      <p class="muted" style="margin:4px 0 10px">${LX('Buat satu link per anggota tim. Orang yang membuka link itu langsung diarahkan ke trial HOST gratis (' + TRIAL_CREDITS + ' kuota), dan tercatat di sini sebagai hasil ajakan anggota tim tersebut.', 'Make one link per team member. People who open it go straight to the free HOST trial (' + TRIAL_CREDITS + ' quota), and are counted here for that team member.')}</p>
      <div style="display:grid;grid-template-columns:1fr auto;gap:10px;align-items:end">
        <div class="field"><label>${LX('Nama anggota tim', 'Team member\'s name')}</label><input id="tm-name" maxlength="60" placeholder="${LX('mis. Budi', 'e.g. Budi')}"></div>
        <button class="btn btn-primary" onclick="adminAddTeam()">${LX('Buat link', 'Create link')}</button>
      </div></div>
      <div class="admin-list">${teams.length ? teams.map(t => { const lk = teamLink(t.code), tr = t.hosts.filter(h => isTrialRec(h) && h.status === 'active').length, up = t.hosts.filter(h => !isTrialRec(h) && h.status === 'active').length, wt = t.hosts.filter(h => h.status === 'pending').length; return `
        <div class="adm-row active">
          <div class="adm-main"><div class="adm-name">${esc(t.name)} <span class="role-badge mono">${esc(t.code)}</span></div>
            <div class="adm-sub mono team-link">${esc(lk)}</div>
            <div class="adm-sub">👥 <b>${t.hosts.length}</b> ${LX('pendaftar', 'sign-ups')} • 🎁 ${tr} trial • 👑 ${up} ${LX('sudah upgrade', 'upgraded')}${wt ? ' • ⏳ ' + wt + ' ' + LX('menunggu bayar', 'awaiting payment') : ''}</div>
            <div class="adm-sub muted">${LX('Dibuat', 'Created')} ${d(t.addedAt)}</div></div>
          <div class="adm-act"><button class="btn btn-ghost" onclick="navigator.clipboard && navigator.clipboard.writeText('${esc(lk)}'); toast('${LX('Link disalin', 'Link copied')}', 'ok')">⧉ ${LX('Salin link', 'Copy link')}</button><button class="btn btn-ghost adm-del" onclick="adminRemoveTeam('${esc(t.code)}')">🗑</button></div>
        </div>`; }).join('') : `<div class="empty-state"><div style="font-size:34px">🤝</div><div style="font-weight:800;margin-top:6px">${LX('Belum ada link tim', 'No team links yet')}</div></div>`}</div>` : ''}
    ${ADM.tab === 'free' || ADM.tab === 'team' ? '' : hostsList}
    <div class="muted" style="font-size:12px;margin-top:10px">${LX('Cocokkan jumlah, nama pengirim, tanggal, dan berita transfer dengan bukti di WhatsApp & mutasi BCA sebelum menekan Aktifkan. Kode referal memotong ' + rupiah(REF_DISCOUNT) + ' (Classic ' + rupiah(HOST_PLANS.family.price - REF_DISCOUNT) + ', Royale ' + rupiah(HOST_PLANS.trainer.price - REF_DISCOUNT) + '). * = host lama tanpa paket, dihitung Royale (500 kuota). Tombol +50/+100/+250 menambah kuota setelah transfer tambahan kuota dicek (' + TOPUPS.map(o => '+' + o.n + ' = ' + rupiah(o.price)).join(', ') + '). Setiap host yang diaktifkan dengan kode referal memberi pemilik kode +' + REF_BONUS + ' kuota secara otomatis (kecuali kode milik MAIN HOST, dan kecuali pengajaknya masih trial saat host itu bergabung). Pendaftar yang tidak jadi bayar: tekan Hapus.', 'Match the amount, sender name, date and transfer note against the WhatsApp proof & your BCA statement before pressing Activate. A referral code takes off ' + rupiah(REF_DISCOUNT) + ' (Classic ' + rupiah(HOST_PLANS.family.price - REF_DISCOUNT) + ', Royale ' + rupiah(HOST_PLANS.trainer.price - REF_DISCOUNT) + '). * = older host without a package, counted as Royale (500 quota). The +50/+100/+250 buttons add quota after an extra-quota transfer is checked (' + TOPUPS.map(o => '+' + o.n + ' = ' + rupiah(o.price)).join(', ') + '). Each host activated with a referral code gives the code owner +' + REF_BONUS + ' quota automatically (except the MAIN HOST\'s own code, and except when the inviter was on a trial when that host joined). Sign-ups that never paid: press Delete.')}</div>
  </div>`;
}
