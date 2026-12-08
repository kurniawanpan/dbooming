# Laporan otomatis ke email guru (Google Apps Script)

1. Buka https://script.google.com → **New project**, beri nama `CASHINO ROYALE Report`.
2. Hapus isi `Code.gs`, tempel isi file `Code.gs` dari folder ini, lalu **Save**.
3. Klik **Deploy ▸ New deployment** → pilih jenis **Web app**.
   - Execute as: **Me**
   - Who has access: **Anyone**
4. Klik **Deploy**, izinkan akses (Gmail untuk kirim email, Drive/Sheets untuk arsip).
5. Salin **Web app URL** (berakhiran `/exec`).
6. Di layar host CASHINO ROYALE (lobby) → **📧 Laporan ke email guru** → tempel URL dan isi email guru.

Saat permainan selesai, laporan terkirim otomatis (tabel ringkas + lampiran CSV) dan setiap permainan
juga dicatat di Google Sheet "CASHINO ROYALE – Reports" di Drive kamu. Tombol **📧 Kirim ke email** di
halaman laporan akhir bisa dipakai untuk mengirim ulang.

Opsional: isi `ALLOWED_DOMAINS` (mis. `['morphoo.sch.id']`) agar hanya bisa mengirim ke alamat sekolah.

**Sudah ter-deploy** untuk akun kurniawanpan@gmail.com (proyek "CASHINO ROYALE Report"):
https://script.google.com/macros/s/AKfycbx_zPyaunt1xW5s6FOECPANvv-hdcOrTmcRSHyGPV2O5nSYuT8VHozIOBjDjPzNokQ/exec
URL ini sudah menjadi bawaan di layar host — cukup isi email guru di lobby.
