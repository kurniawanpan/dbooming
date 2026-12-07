# D'booming: Take Risk to Win — Digital Edition v4

## Isi folder
| File | Fungsi |
|---|---|
| `index.html` | Kerangka aplikasi (mode Host/Peserta ditentukan dari URL sebelum halaman tampil) |
| `css/app.css` | Tampilan |
| `js/data.js` | Karakter, peta 50 petak, teks ID/EN, suara |
| `js/net.js` | Koneksi Firebase / mode lokal |
| `js/board.js` | Gambar papan + sorotan + animasi pion |
| `js/engine.js` | Aturan hasil ronde, validasi taruhan, analisis arketipe |
| `js/host.js` | Layar guru/proyektor |
| `js/player.js` | Layar HP peserta |
| `assets/board.webp` | Gambar papan asli dari PPTX |
| `assets/art/*.webp` | Ilustrasi karakter asli yang dipotong dari papan |
| `assets/firebase-bundle.js` | Firebase SDK v12 (App, Auth, Realtime Database), dibundel lokal tanpa CDN |
| `firebase-config.example.js` | Template konfigurasi → salin jadi `firebase-config.js` |
| `database.rules.json` | Security rules Realtime Database |

Tanpa `firebase-config.js`, aplikasi berjalan di **Mode Lokal**: Host dan "HP" harus berupa tab di browser yang sama. Mode ini cocok untuk uji coba.

## Setup Firebase (sekali, ±10 menit)
1. https://console.firebase.google.com → **Add project** (Google Analytics tidak perlu).
2. **Build → Realtime Database → Create database** → lokasi **Singapore (asia-southeast1)** → mulai di *locked mode*.
3. Tab **Rules** → hapus isinya → tempel isi `database.rules.json` → **Publish**.
4. **Build → Authentication → Get started → Sign-in method → Anonymous → Enable**.
5. **Project settings (⚙) → General → Your apps → ikon `</>` (Web)** → daftarkan app (Hosting tidak perlu) → salin objek `firebaseConfig`.
6. Salin `firebase-config.example.js` → `firebase-config.js`, lalu isi dengan nilai `firebaseConfig`.
   Pastikan `databaseURL` sama dengan URL di halaman Realtime Database.
   Cara lain: tempel config di tombol **☁ Online / Firebase** di aplikasi → **Unduh firebase-config.js**.
7. Deploy folder ini ke Vercel (drag & drop folder atau `vercel deploy`).
8. **Authentication → Settings → Authorized domains** → tambahkan domain Vercel Anda (mis. `dbooming.vercel.app`).

Catatan: `apiKey` Firebase untuk web bukan rahasia. Keamanan data dijaga oleh security rules dan login anonim.

## Alur main
1. Guru membuka `https://<domain>/` di laptop/proyektor. Room dibuat otomatis (badge **● Firebase Online**).
2. Siswa memindai QR → `/?room=DBM-1234&join=1` → mengisi nama → masuk lobi. Tekan **🧹 Hapus Bot** bila tidak butuh pemain simulasi.
3. Host menekan **Mulai** → HP siswa menampilkan papan, kartu hewan, chip, asuransi, dan tombol kunci.
4. Host melempar dadu → hasil, modal, klasemen, dan riwayat tampil di setiap HP. Di akhir, tiap HP menampilkan arketipe keputusan.

## Arsitektur data (rooms/{kode})
- `meta` {hostUid, status: lobby|playing|ended}, `config` (mode, visibilitas, peta petak)
- `roster/{uid}` ← ditulis pemain (nama, email/tgl lahir opsional)
- `presence/{uid}` ← online/offline (onDisconnect)
- `game` ← host: ronde, fase, posisi pion, dadu, timer, aturan meja
- `bets/r{n}/{uid}` ← pemain, **hanya saat fase BETTING**; hanya bisa dibaca pemilik & host
- `scores/{uid}`, `ledger/{uid}`, `standings` ← host (otoritas tunggal hasil)

Host memvalidasi ulang setiap taruhan (min/max/slot/modal/jangkauan) sebelum menghitung hasil.
