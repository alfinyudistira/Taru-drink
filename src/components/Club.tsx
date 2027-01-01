import { useState } from 'react';
import { getVariantById } from '../data/variants';
import { loadCustomer, loadInventory, loadWishlist, restock, REWARDS, saveCustomer } from '../services/club';
import { loadLoyalty } from '../services/orders';
import { clearAllStorage } from '../services/storage';
import { isLowStock, isOutOfStock } from '../types/domain';
import { bit } from './Bit';
import { botanicals, countBotanicals } from './Botanicals';

const LABELS = ['Nama', 'Telepon', 'Email', 'Alamat', 'Kota', 'Kode pos'];

export function Club({ setToast }: { setToast: (t: string) => void }) {
  const c = loadCustomer();
  const [f, setF] = useState([c?.name ?? '', c?.phone ?? '', c?.email ?? '', c?.address?.street ?? '', c?.address?.city ?? '', c?.address?.postalCode ?? '']);
  const loyalty = loadLoyalty();
  const goal = loyalty.totalEarned < 500 ? 500 : 2000;
  const wish = loadWishlist();

  return (
    <div className="grid gap-3 text-sm">
      <p>Level <b>{loyalty.tier}</b> · {loyalty.totalEarned}/{goal} poin terkumpul</p>
      <progress className="w-full" max={goal} value={Math.min(goal, loyalty.totalEarned)} />
      <h3 className="font-serif text-lg">Hadiah (tukar saat checkout)</h3>
      {REWARDS.map((r, i) => (
        <p key={r.id} className="flex items-center gap-3">
          <span className="h-8 w-8">{botanicals.kala[i]}</span>{r.name} · {r.pointsCost} poin
        </p>
      ))}
      <h3 className="font-serif text-lg">Wishlist</h3>
      {wish.length === 0 && <p>Ketuk ikon hati di katalog.</p>}
      {wish.map((w) => (
        <div key={w.variantId} className="flex items-center gap-2">
          {Array.from({ length: countBotanicals(w.variantId) }, (_, i) => <span key={i} className="h-6 w-6">{bit(w.variantId, i)}</span>)}
          <span>{getVariantById(w.variantId)?.name} · {new Date(w.addedAt).toLocaleDateString('id-ID')}</span>
          <button type="button" className="ml-auto underline" onClick={() => {
            const url = `${location.origin}${location.pathname}#${w.variantId}`;
            navigator.clipboard?.writeText(url).then(() => setToast('Tautan disalin'), () => setToast(url));
          }}>Salin tautan</button>
        </div>
      ))}
      <form className="grid gap-2" onSubmit={(e) => {
        e.preventDefault();
        const ok = saveCustomer(f[0]!, f[1]!, f[2]!, f[3]!, f[4]!, f[5]!);
        setToast(ok ? 'Profil disimpan' : 'Gagal menyimpan');
      }}>
        <h3 className="font-serif text-lg">Profil (boleh data palsu)</h3>
        {LABELS.map((label, i) => (
          <input key={label} aria-label={label} placeholder={label} required={i < 2} type={i === 2 ? 'email' : 'text'}
            className="min-h-11 rounded-xl border border-current/30 bg-transparent px-3" value={f[i]}
            onChange={(e) => setF((p) => p.map((x, k) => (k === i ? e.target.value : x)))} />
        ))}
        <button type="submit" className="cta">Simpan profil</button>
      </form>
      <button type="button" className="text-xs underline" onClick={() => {
        if (!window.confirm('Hapus semua data TARU di browser ini? Tidak bisa dibatalkan.')) return;
        clearAllStorage();
        try { localStorage.removeItem('taru-box'); localStorage.removeItem('taru-fav'); } catch { /* diblokir */ }
        window.location.reload();
      }}>Reset semua data</button>
    </div>
  );
}

export function Stock({ setToast }: { setToast: (t: string) => void }) {
  const [list, setList] = useState(loadInventory);
  return (
    <div className="grid gap-2 text-sm">
      <p className="text-xs">Panel dapur (demo)</p>
      {list.map((s) => (
        <div key={s.id} className="flex items-center gap-2">
          <span>{s.name}: <b>{s.stock}</b> {s.unit}{isOutOfStock(s) ? ' · habis' : isLowStock(s) ? ' · menipis' : ''}</span>
          <button type="button" className="chip ml-auto" onClick={() => { restock(s.id); setList(loadInventory()); setToast(`${s.name} +12`); }}>+12</button>
        </div>
      ))}
    </div>
  );
}
