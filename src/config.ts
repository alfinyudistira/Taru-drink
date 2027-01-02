// Pengaturan brand: ganti di sini untuk tiap pembeli/klien.
export const BRAND = {
  name: 'TARU',
  // Format 628xxxxxxxxxx (tanpa + atau 0 di depan).
  // Kosong = pengunjung memilih sendiri kontak tujuan di WhatsApp (aman untuk demo).
  waNumber: '',
  priceCan: 28000,
  priceBox: 79000, // harga paket 3 kaleng
  shipping: 10000,
  // Aman ditaruh di web (dilindungi RLS). JANGAN isi dengan secret/service_role key.
  supabaseUrl: 'https://wlzmrcfqxeodjgfiugcv.supabase.co',
  supabaseKey: 'sb_publishable_pF7tQkkH94cS9FEd7bkyXA_gaVz8YBk',
  demo: true, // false = sembunyikan label "konsep/simulasi"
};
