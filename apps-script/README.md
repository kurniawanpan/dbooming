# CASHINO ROYALE — layanan email (Google Apps Script)

Skrip ini berjalan sebagai akun MAIN HOST dan dipanggil oleh layar host:

- **Laporan akhir permainan** → dikirim ke email akun Google milik HOST yang sedang login (sudah aktif).
- **Pendaftaran host baru** → pemberitahuan ke MAIN HOST (pemilik skrip) berisi data transfer dan tautan ke halaman MAIN HOST (`?admin=1`).

Setiap permintaan membawa token login Firebase milik host. Skrip membaca `hosts/{uid}` di Realtime Database
dengan token itu, sehingga Firebase sendiri yang memverifikasinya. Alamat tujuan tidak pernah diambil dari isi permintaan.

Update kode: tempel `Code.gs`, Save, jalankan fungsi `authorize` sekali (izin akses ke database),
lalu **Deploy ▸ Manage deployments ▸ ✏️ ▸ Version: New version ▸ Deploy** (URL tetap sama).

MAIN HOST ditentukan oleh node `admins/{uid}: true` di database (diisi sekali lewat Firebase console).
