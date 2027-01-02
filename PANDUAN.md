# Panduan ganti brand

1. `src/config.ts`: nama di pesan WhatsApp, nomor WA, harga, ongkir, mode demo.
2. `src/data/variants.ts`: nama rasa, deskripsi, warna, stok.
3. `index.html`: judul halaman dan deskripsi.
4. Gambar kaleng: ubah teks/warna di `render_cans.py` (perlu file font), jalankan, lalu `python3 spin.py`.
   Teks "bukan produk dijual" di belakang kaleng juga ada di `render_cans.py`.
5. Teks brand lain di halaman: cari "TARU" di folder `src`.
6. `src/services/cart.ts`: kode promo (hapus/ganti yang contoh).
7. Cek: `npm run build`.

## Belum termasuk
Admin, database bersama, dan pembayaran otomatis. Pesanan dikonfirmasi manual lewat WhatsApp.
