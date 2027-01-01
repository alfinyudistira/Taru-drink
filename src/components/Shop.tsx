import { useEffect, useRef, useState } from 'react';
import { Minus, Plus, X } from 'lucide-react';
import { getVariantById } from '../data/variants';
import { formatCustomizationSummary } from '../data/customizer';
import { calculateCartTotals, DEFAULT_PROMO_CODES } from '../services/cart';
import { estimatePointsEarned, clearOrders, getOrderItemsForReorder, isCancellable, nextSuggestedStatus, resetOrdersAndLoyalty, toOrderSummary } from '../services/orders';
import type { UseCartResult } from '../hooks/useCart';
import { useOrders } from '../hooks/useOrders';
import { totalDiscount, type CartItem, type FulfillmentMethod, type OrderStatus, type PaymentMethod } from '../types/domain';
import { rp } from './Shared';
import { hasStorage } from '../services/storage';
import { Club, Stock } from './Club';
import { loadCustomer, moveStock, REWARDS, shortage } from '../services/club';
import { redeemPoints, restorePoints } from '../services/orders';

export type ShopTab = 'cart' | 'orders' | 'club' | 'stock';
const SHIPPING = 10000;
const STATUS: Record<OrderStatus, string> = { pending: 'Menunggu', confirmed: 'Dikonfirmasi', preparing: 'Disiapkan', ready: 'Siap diambil', shipped: 'Dikirim', delivered: 'Selesai', cancelled: 'Dibatalkan' };
const field = 'min-h-11 w-full rounded-xl border border-current/30 bg-transparent px-3 text-sm';

interface Props {
  tab: ShopTab;
  setTab: (t: ShopTab) => void;
  close: () => void;
  cart: UseCartResult;
  add: (item: CartItem) => boolean;
  setQty: (key: string, qty: number) => void;
  toast: string;
  setToast: (t: string) => void;
}

export function Shop({ tab, setTab, close, cart, add, setQty, toast, setToast }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const { findById, active, history, stats, loyalty, create, cancel, advance, markPaid } = useOrders();
  const [promo, setPromo] = useState('');
  const [usePoints, setUsePoints] = useState(false);
  const [mode, setMode] = useState<FulfillmentMethod>('pickup');
  const [pay, setPay] = useState<PaymentMethod>('qris');
  const [form, setForm] = useState(() => {
    const c = loadCustomer();
    return { name: c?.name ?? '', phone: c?.phone ?? '', street: c?.address?.street ?? '', city: c?.address?.city ?? '', postalCode: c?.address?.postalCode ?? '' };
  });
  const [rewardId, setRewardId] = useState('');
  const [lastId, setLastId] = useState('');

  useEffect(() => {
    if (ref.current && !ref.current.open) ref.current.showModal();
  }, []);

  const totals = calculateCartTotals(cart.items, {
    promoCode: promo,
    pointsToRedeem: usePoints ? loyalty.points : 0,
    shippingFee: mode === 'delivery' ? SHIPPING : 0,
  });

  const reward = REWARDS.find((r) => r.id === rewardId && r.pointsCost <= loyalty.points);
  const rewardCut = Math.min(totals.total - totals.shippingFee, reward?.value ?? 0);
  const due = totals.total - rewardCut;

  const input = (key: keyof typeof form, label: string, type = 'text') => (
    <input required type={type} aria-label={label} placeholder={label} className={field}
      value={form[key]} onChange={(e) => setForm((f) => ({ ...f, [key]: e.target.value }))} />
  );

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const { promoEvaluation, itemCount: _n, ...money } = totals;
    const empty = shortage(cart.items);
    if (empty) return setToast(`Stok ${empty.name} tinggal ${empty.stock}`);
    const res = create({
      ...money,
      total: due,
      promoDiscount: money.promoDiscount + rewardCut,
      pointsEarned: estimatePointsEarned(due),
      items: cart.items,
      fulfillment: mode,
      customerName: form.name,
      customerPhone: form.phone,
      pickupLocation: mode === 'pickup' ? 'Booth TARU (simulasi)' : undefined,
      address: mode === 'delivery' ? { street: form.street, city: form.city, postalCode: form.postalCode } : undefined,
      payment: { method: pay, status: 'pending', amount: due },
      promoCode: [promoEvaluation.code, reward?.id].filter(Boolean).join('+') || undefined,
    });
    if (!res.ok) return setToast(res.error);
    if (reward) redeemPoints(reward.pointsCost);
    moveStock(cart.items, -1);
    setRewardId('');
    cart.clear();
    setPromo('');
    setUsePoints(false);
    setLastId(res.value.id);
    setTab('orders');
    setToast(`Pesanan simulasi ${res.value.id} dibuat`);
  };

  const last = findById(lastId);

  const report = (r: { ok: boolean; error?: string }, ok: string) => setToast(r.ok ? ok : r.error ?? 'Gagal');

  return (
    <dialog ref={ref} onClose={close} onClick={(e) => e.target === ref.current && close()} data-lenis-prevent aria-label="Belanja" className="w-[min(94vw,520px)]">
      <div className="grid gap-3 p-5">
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className="chip" aria-pressed={tab === 'cart'} onClick={() => setTab('cart')}>Keranjang ({cart.itemCount})</button>
          <button type="button" className="chip" aria-pressed={tab === 'orders'} onClick={() => setTab('orders')}>Pesanan ({active.length})</button>
          <button type="button" className="chip" aria-pressed={tab === 'club'} onClick={() => setTab('club')}>Klub</button>
          <button type="button" className="chip" aria-pressed={tab === 'stock'} onClick={() => setTab('stock')}>Stok</button>
          <button type="button" onClick={close} aria-label="Tutup" className="ml-auto grid h-11 w-11 place-items-center"><X size={18} /></button>
        </div>
        <p role="status" className="text-sm font-semibold">{toast}</p>
        <p className="text-xs opacity-75">Simulasi: tidak ada pembayaran atau pengiriman. Data hanya tersimpan di browser ini.</p>
        {!hasStorage() && <p className="text-sm font-semibold">Penyimpanan browser diblokir: data tidak akan tersimpan.</p>}
        <p className="text-sm">Poin: <b>{loyalty.points}</b> · Level {loyalty.tier}</p>

        {tab === 'cart' && (cart.items.length === 0 ? <p className="text-sm">Keranjang masih kosong.</p> : (
          <form onSubmit={submit} className="grid gap-3">
            {cart.items.map((item) => (
              <div key={item.key} className="rounded-xl border border-current/20 p-3 text-sm">
                <p className="flex justify-between gap-2"><b>{getVariantById(item.variantId)?.name}</b><span>{rp(item.unitPrice * item.qty)}</span></p>
                <p className="text-xs opacity-80">{formatCustomizationSummary(item.customization)}</p>
                <div className="flex items-center gap-2">
                  <button type="button" aria-label="Kurangi" className="grid h-10 w-10 place-items-center" onClick={() => setQty(item.key, item.qty - 1)}><Minus size={15} /></button>
                  <span>{item.qty}</span>
                  <button type="button" aria-label="Tambah" className="grid h-10 w-10 place-items-center" onClick={() => setQty(item.key, item.qty + 1)}><Plus size={15} /></button>
                  <button type="button" className="ml-auto text-xs underline" onClick={() => cart.remove(item.key)}>Hapus</button>
                </div>
              </div>
            ))}

            <button type="button" className="text-left text-xs underline" onClick={() => { cart.clear(); setToast('Keranjang dikosongkan'); }}>Kosongkan keranjang</button>
            <input aria-label="Kode promo" placeholder="Kode promo" className={field} value={promo} onChange={(e) => setPromo(e.target.value)} />
            <div className="flex flex-wrap gap-2">
              {DEFAULT_PROMO_CODES.map((p) => (
                <button key={p.code} type="button" title={p.description} className="chip" aria-pressed={promo.toUpperCase() === p.code} onClick={() => setPromo(p.code)}>{p.code}</button>
              ))}
            </div>
            {totals.promoEvaluation.reason && <p className="text-xs">{totals.promoEvaluation.reason}</p>}
            <select aria-label="Hadiah" className={field} value={rewardId} onChange={(e) => { setRewardId(e.target.value); setUsePoints(false); }}>
              <option value="">Tanpa hadiah</option>
              {REWARDS.map((r) => <option key={r.id} value={r.id} disabled={r.pointsCost > loyalty.points}>{r.name} ({r.pointsCost} poin)</option>)}
            </select>
            {loyalty.points > 0 && !reward && (
              <label className="flex gap-2 text-sm"><input type="checkbox" checked={usePoints} onChange={(e) => setUsePoints(e.target.checked)} />Pakai poin (1 poin = Rp 100)</label>
            )}

            <select aria-label="Cara terima" className={field} value={mode} onChange={(e) => setMode(e.target.value as FulfillmentMethod)}>
              <option value="pickup">Ambil sendiri</option>
              <option value="delivery">Diantar (+{rp(SHIPPING)})</option>
            </select>
            {input('name', 'Nama (boleh samaran)')}
            {input('phone', 'Nomor telepon (boleh palsu)', 'tel')}
            {mode === 'delivery' && <>{input('street', 'Alamat')}{input('city', 'Kota')}{input('postalCode', 'Kode pos')}</>}
            <select aria-label="Metode bayar" className={field} value={pay} onChange={(e) => setPay(e.target.value as PaymentMethod)}>
              <option value="qris">QRIS</option><option value="cash">Tunai</option><option value="card">Kartu</option>
              <option value="transfer">Transfer</option><option value="ewallet">E-wallet</option>
            </select>

            <div className="text-sm">
              <p>Subtotal: {rp(totals.subtotal)}</p>
              {totals.bundleSavings > 0 && <p>Hemat paket: −{rp(totals.bundleSavings)}</p>}
              {totals.promoDiscount > 0 && <p>Promo: −{rp(totals.promoDiscount)}</p>}
              {totals.pointsDiscount > 0 && <p>Poin: −{rp(totals.pointsDiscount)}</p>}
              {rewardCut > 0 && <p>Hadiah: −{rp(rewardCut)}</p>}
              {totals.shippingFee > 0 && <p>Ongkir: {rp(totals.shippingFee)}</p>}
            </div>
            <button type="submit" className="cta w-full">Buat pesanan · {rp(due)}</button>
          </form>
        ))}

        {tab === 'club' && <Club setToast={setToast} />}
        {tab === 'stock' && <Stock setToast={setToast} />}

        {tab === 'orders' && (
          <>
            {last && <p className="text-sm font-semibold">Pesanan terakhirmu: {last.id} · {STATUS[last.status]}</p>}
            <p className="text-xs">{stats.totalOrders} pesanan · {stats.completedOrders} selesai · total belanja {rp(stats.totalSpent)}</p>
            {[...active, ...history].map((o) => {
              const next = nextSuggestedStatus(o);
              return (
                <article key={o.id} className="rounded-xl border border-current/20 p-3 text-sm">
                  <p className="flex justify-between gap-2"><b>{o.id}</b><span>{STATUS[o.status]}</span></p>
                  <p>{toOrderSummary(o).itemCount} item · {rp(o.total)}{totalDiscount(o) > 0 && ` · diskon ${rp(totalDiscount(o))}`}</p>
                  <p className="text-xs opacity-80">Bayar: {o.payment.method} ({o.payment.status})</p>
                  <ol className="text-xs opacity-80">
                    {o.timeline.map((t) => <li key={t.at + t.status}>{new Date(t.at).toLocaleString('id-ID')} · {STATUS[t.status]}</li>)}
                  </ol>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {next && <button type="button" className="chip" onClick={() => report(advance(o.id, next), `Status: ${STATUS[next]}`)}>Simulasikan: {STATUS[next]}</button>}
                    {o.payment.status === 'pending' && o.status !== 'cancelled' && <button type="button" className="chip" onClick={() => report(markPaid(o.id), 'Ditandai lunas')}>Bayar (demo)</button>}
                    {isCancellable(o) && <button type="button" className="chip" onClick={() => {
                      const r = cancel(o.id);
                      if (r.ok) {
                        moveStock(o.items, 1);
                        const used = REWARDS.find((x) => o.promoCode?.includes(x.id));
                        if (used) restorePoints(used.pointsCost);
                      }
                      report(r, 'Pesanan dibatalkan');
                    }}>Batalkan</button>}
                    <button type="button" className="chip" onClick={() => {
                      const ok = getOrderItemsForReorder(o.id).map(add).every(Boolean);
                      setTab('cart');
                      if (ok) setToast('Masuk keranjang lagi');
                    }}>Pesan lagi</button>
                  </div>
                </article>
              );
            })}
            {history.length > 0 && active.length === 0 && <button type="button" className="text-xs underline" onClick={() => { clearOrders(); setToast('Riwayat dihapus, poin tetap'); }}>Hapus riwayat (poin tetap)</button>}
            {stats.totalOrders > 0 && <button type="button" className="text-xs underline" onClick={() => { resetOrdersAndLoyalty(); setToast('Riwayat dan poin direset'); }}>Reset riwayat & poin</button>}
          </>
        )}
      </div>
    </dialog>
  );
}
