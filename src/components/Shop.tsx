import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, Copy, Minus, Plus, Search, X } from 'lucide-react';
import { getVariantById } from '../data/variants';
import { formatCustomizationSummary } from '../data/customizer';
import { calculateCartTotals, DEFAULT_PROMO_CODES } from '../services/cart';
import {
  clearOrders,
  estimatePointsEarned,
  getOrderItemsForReorder,
  isCancellable,
  nextSuggestedStatus,
  redeemPoints,
  resetOrdersAndLoyalty,
  restorePoints,
  toOrderSummary,
} from '../services/orders';
import type { UseCartResult } from '../hooks/useCart';
import { useOrders } from '../hooks/useOrders';
import {
  totalDiscount,
  type CartItem,
  type FulfillmentMethod,
  type OrderStatus,
  type PaymentMethod,
} from '../types/domain';
import { rp } from './Shared';
import { BRAND } from '../config';
import { hasStorage } from '../services/storage';
import { Club, Stock } from './Club';
import { loadCustomer, moveStock, REWARDS, shortage } from '../services/club';

/* ============================================================
   Constants
   ============================================================ */
export type ShopTab = 'cart' | 'orders' | 'club' | 'stock';

const SHIPPING = BRAND.shipping;
const POINT_VALUE_RP = 100;

const STATUS: Record<OrderStatus, string> = {
  pending: 'Menunggu',
  confirmed: 'Dikonfirmasi',
  preparing: 'Disiapkan',
  ready: 'Siap diambil',
  shipped: 'Dikirim',
  delivered: 'Selesai',
  cancelled: 'Dibatalkan',
};

const PICKUP_STEPS: readonly OrderStatus[] = [
  'pending',
  'confirmed',
  'preparing',
  'ready',
  'delivered',
];

const DELIVERY_STEPS: readonly OrderStatus[] = [
  'pending',
  'confirmed',
  'preparing',
  'shipped',
  'delivered',
];

const TAB_KEYS: readonly ShopTab[] = ['cart', 'orders', 'club', 'stock'];

const field =
  'min-h-11 w-full rounded-xl border border-current/30 bg-transparent px-3 text-sm';

const MOCK_ASYNC_MS = 280;

/* ============================================================
   Props
   ============================================================ */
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

/* ============================================================
   Component
   ============================================================ */
export function Shop({ tab, setTab, close, cart, add, setQty, toast, setToast }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const { findById, active, history, stats, loyalty, create, cancel, advance, markPaid } =
    useOrders();

  const [promo, setPromo] = useState('');
  const [usePoints, setUsePoints] = useState(false);
  const [mode, setMode] = useState<FulfillmentMethod>('pickup');
  const [pay, setPay] = useState<PaymentMethod>('qris');
  const [form, setForm] = useState(() => {
    const c = loadCustomer();
    return {
      name: c?.name ?? '',
      phone: c?.phone ?? '',
      street: c?.address?.street ?? '',
      city: c?.address?.city ?? '',
      postalCode: c?.address?.postalCode ?? '',
    };
  });
  const [rewardId, setRewardId] = useState('');
  const [lastId, setLastId] = useState('');
  const [orderQuery, setOrderQuery] = useState('');
  const [orderFilter, setOrderFilter] = useState<'all' | 'active' | 'history'>('all');
  const [confirmReset, setConfirmReset] = useState(false);
  const [pending, setPending] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    if (ref.current && !ref.current.open) ref.current.showModal();
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!ref.current?.open) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      const n = Number.parseInt(e.key, 10);
      if (Number.isFinite(n) && n >= 1 && n <= TAB_KEYS.length) {
        e.preventDefault();
        const next = TAB_KEYS[n - 1];
        if (next) setTab(next);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [setTab]);

  const totals = calculateCartTotals(cart.items, {
    promoCode: promo,
    pointsToRedeem: usePoints ? loyalty.points : 0,
    shippingFee: mode === 'delivery' ? SHIPPING : 0,
  });

  const reward = REWARDS.find((r) => r.id === rewardId && r.pointsCost <= loyalty.points);
  const rewardCut = Math.min(Math.max(0, totals.total - totals.shippingFee), reward?.value ?? 0);
  const due = Math.max(0, totals.total - rewardCut);
  const estimatedPts = estimatePointsEarned(due);
  const pointsSpentByCheckbox =
    !reward && usePoints && totals.pointsDiscount > 0
      ? Math.round(totals.pointsDiscount / POINT_VALUE_RP)
      : 0;

  const copyId = useCallback(
    (id: string) => {
      const clip = navigator.clipboard;
      if (!clip) {
        setToast('Clipboard tidak tersedia');
        return;
      }
      void clip
        .writeText(id)
        .then(() => {
          setCopiedId(id);
          setToast(`ID ${id} disalin`);
          window.setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 1800);
        })
        .catch(() => setToast('Gagal menyalin'));
    },
    [setToast],
  );

  const input = (key: keyof typeof form, label: string, type = 'text') => (
    <input
      required
      type={type}
      aria-label={label}
      placeholder={label}
      className={field}
      value={form[key]}
      onChange={(e) => setForm((f) => ({ ...f, [key]: e.target.value }))}
    />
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
      pointsEarned: estimatedPts,
      items: cart.items,
      fulfillment: mode,
      customerName: form.name.trim(),
      customerPhone: form.phone.trim(),
      pickupLocation: mode === 'pickup' ? 'Booth TARU (simulasi)' : undefined,
      address:
        mode === 'delivery'
          ? {
              street: form.street.trim(),
              city: form.city.trim(),
              postalCode: form.postalCode.trim(),
            }
          : undefined,
      payment: { method: pay, status: 'pending', amount: due },
      promoCode: [promoEvaluation.code, reward?.id].filter(Boolean).join('+') || undefined,
    });

    if (!res.ok) return setToast(res.error);

    if (reward) {
      redeemPoints(reward.pointsCost);
    } else if (pointsSpentByCheckbox > 0) {
      redeemPoints(pointsSpentByCheckbox);
    }

    moveStock(cart.items, -1);
    setRewardId('');
    cart.clear();
    setPromo('');
    setUsePoints(false);
    setLastId(res.value.id);
    setTab('orders');
    setToast(`Pesanan simulasi ${res.value.id} dibuat`);
  };

  const orderViaWhatsApp = (formEl: HTMLFormElement | null) => {
    if (!formEl?.reportValidity()) return;
    // Poin & hadiah tidak dihitung: belum bisa diverifikasi lewat chat.
    const { total } = calculateCartTotals(cart.items, {
      promoCode: promo,
      shippingFee: mode === 'delivery' ? SHIPPING : 0,
    });
    const lines = [
      `Halo ${BRAND.name}, saya mau pesan:`,
      ...cart.items.map(
        (i) =>
          `- ${i.qty}x ${getVariantById(i.variantId)?.name ?? i.variantId} (${formatCustomizationSummary(i.customization)})`,
      ),
      `Total: ${rp(total)}`,
      `Nama: ${form.name.trim()}`,
      `Telepon: ${form.phone.trim()}`,
      mode === 'delivery'
        ? `Kirim ke: ${form.street}, ${form.city} ${form.postalCode}`
        : 'Ambil sendiri',
    ];
    // Simpan ke database tanpa ditunggu, supaya WhatsApp tidak diblokir browser.
    void fetch(`${BRAND.supabaseUrl}/rest/v1/taru_orders`, {
      method: 'POST',
      keepalive: true,
      headers: {
        apikey: BRAND.supabaseKey,
        'Content-Type': 'application/json',
        Prefer: 'return=minimal',
      },
      body: JSON.stringify({
        customer_name: form.name.trim().slice(0, 80),
        customer_phone: form.phone.trim().slice(0, 20),
        address:
          mode === 'delivery'
            ? `${form.street}, ${form.city} ${form.postalCode}`.slice(0, 300)
            : null,
        items: cart.items.map((i) => ({
          name: getVariantById(i.variantId)?.name ?? i.variantId,
          qty: i.qty,
          note: formatCustomizationSummary(i.customization),
        })),
        total,
      }),
    })
      .then((r) => {
        if (!r.ok) throw new Error(String(r.status));
      })
      .catch(() => setToast('Pesanan belum tersimpan di database, kirim lewat WhatsApp ya'));
    window.open(
      `https://wa.me/${BRAND.waNumber}?text=${encodeURIComponent(lines.join('\n'))}`,
      '_blank',
      'noopener',
    );
  };

  const last = findById(lastId);
  const allOrders = useMemo(() => [...active, ...history], [active, history]);

  const filteredOrders = useMemo(() => {
    let list = allOrders;
    if (orderFilter === 'active') list = active;
    else if (orderFilter === 'history') list = history;

    const q = orderQuery.trim().toLowerCase();
    if (q) {
      list = list.filter((o) => o.id.toLowerCase().includes(q));
    }
    return list;
  }, [allOrders, active, history, orderFilter, orderQuery]);

  const report = (r: { ok: boolean; error?: string }, ok: string) =>
    setToast(r.ok ? ok : r.error ?? 'Gagal');

  const runAsync = useCallback(
    (actionKey: string, fn: () => void) => {
      if (pending) return;
      setPending(actionKey);
      window.setTimeout(() => {
        try {
          fn();
        } finally {
          setPending(null);
        }
      }, MOCK_ASYNC_MS);
    },
    [pending],
  );

  const tabClass = (activeTab: boolean) =>
    `chip ${activeTab ? 'bg-[var(--ink)] text-[var(--bg)]' : ''}`;

  return (
    <dialog
      ref={ref}
      onClose={close}
      onClick={(e) => e.target === ref.current && close()}
      data-lenis-prevent
      aria-label="Belanja"
      className={`transition-[width] duration-300 ${
        tab === 'orders' ? 'w-[min(94vw,560px)]' : 'w-[min(94vw,520px)]'
      }`}
    >
      <div className="grid gap-3 p-5">
        <div
          className="flex flex-wrap items-center gap-2"
          role="tablist"
          aria-label="Panel belanja"
        >
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'cart'}
            aria-controls="shop-panel-cart"
            className={tabClass(tab === 'cart')}
            onClick={() => setTab('cart')}
            title="Tekan 1"
          >
            Keranjang ({cart.itemCount})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'orders'}
            aria-controls="shop-panel-orders"
            className={tabClass(tab === 'orders')}
            onClick={() => setTab('orders')}
            title="Tekan 2"
          >
            Pesanan ({active.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'club'}
            aria-controls="shop-panel-club"
            className={tabClass(tab === 'club')}
            onClick={() => setTab('club')}
            title="Tekan 3"
          >
            Klub
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'stock'}
            aria-controls="shop-panel-stock"
            className={tabClass(tab === 'stock')}
            onClick={() => setTab('stock')}
            title="Tekan 4"
          >
            Stok
          </button>
          <button
            type="button"
            onClick={close}
            aria-label="Tutup"
            className="ml-auto grid h-11 w-11 place-items-center"
          >
            <X size={18} />
          </button>
        </div>

        {toast && (
          <p role="status" aria-live="polite" className="text-sm font-semibold">
            {toast}
          </p>
        )}
        {BRAND.demo && (
          <p className="text-xs opacity-75">
            Demo: tidak ada pembayaran. Pesanan via WhatsApp disimpan ke database toko, jadi jangan isi data asli.
          </p>
        )}
        {!hasStorage() && (
          <p className="text-sm font-semibold">
            Penyimpanan browser diblokir: data tidak akan tersimpan.
          </p>
        )}
        <p className="text-sm">
          Poin: <b className="tabular-nums">{loyalty.points}</b> · Level {loyalty.tier}
        </p>

        {/* ============ CART ============ */}
        {tab === 'cart' && (
          <div id="shop-panel-cart" role="tabpanel" aria-label="Keranjang belanja">
            {cart.items.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-current/30 p-6 text-center">
                <p className="text-sm opacity-80">Keranjang masih kosong.</p>
                <button type="button" onClick={close} className="chip mt-3">
                  Jelajahi varian
                </button>
              </div>
            ) : (
              <form onSubmit={submit} className="grid gap-3">
                {cart.items.map((item) => (
                  <div
                    key={item.key}
                    className="rounded-xl border border-current/20 p-3 text-sm"
                  >
                    <p className="flex justify-between gap-2">
                      <b>{getVariantById(item.variantId)?.name}</b>
                      <span className="tabular-nums">{rp(item.unitPrice * item.qty)}</span>
                    </p>
                    <p className="text-xs opacity-80">
                      {formatCustomizationSummary(item.customization)}
                    </p>
                    <div className="mt-1 flex items-center gap-2">
                      <button
                        type="button"
                        aria-label="Kurangi"
                        className="grid h-10 w-10 place-items-center"
                        onClick={() => setQty(item.key, item.qty - 1)}
                      >
                        <Minus size={15} />
                      </button>
                      <span className="tabular-nums">{item.qty}</span>
                      <button
                        type="button"
                        aria-label="Tambah"
                        className="grid h-10 w-10 place-items-center"
                        onClick={() => setQty(item.key, item.qty + 1)}
                      >
                        <Plus size={15} />
                      </button>
                      <button
                        type="button"
                        className="ml-auto text-xs underline"
                        onClick={() => cart.remove(item.key)}
                      >
                        Hapus
                      </button>
                    </div>
                  </div>
                ))}

                <button
                  type="button"
                  className="w-fit text-left text-xs underline"
                  onClick={() => {
                    cart.clear();
                    setToast('Keranjang dikosongkan');
                  }}
                >
                  Kosongkan keranjang
                </button>

                <input
                  aria-label="Kode promo"
                  placeholder="Kode promo"
                  className={field}
                  value={promo}
                  onChange={(e) => setPromo(e.target.value)}
                />
                <div className="flex flex-wrap gap-2">
                  {DEFAULT_PROMO_CODES.map((p) => {
                    const selected = promo.toUpperCase() === p.code;
                    return (
                      <button
                        key={p.code}
                        type="button"
                        title={p.description}
                        className="chip"
                        aria-pressed={selected}
                        onClick={() => setPromo(selected ? '' : p.code)}
                      >
                        {p.code}
                      </button>
                    );
                  })}
                </div>
                {totals.promoEvaluation.reason && (
                  <p className="text-xs opacity-85">{totals.promoEvaluation.reason}</p>
                )}

                <select
                  aria-label="Hadiah"
                  className={field}
                  value={rewardId}
                  onChange={(e) => {
                    setRewardId(e.target.value);
                    setUsePoints(false);
                  }}
                >
                  <option value="">Tanpa hadiah</option>
                  {REWARDS.map((r) => (
                    <option
                      key={r.id}
                      value={r.id}
                      disabled={r.pointsCost > loyalty.points}
                    >
                      {r.name} ({r.pointsCost} poin)
                    </option>
                  ))}
                </select>

                {loyalty.points > 0 && !reward && (
                  <label className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={usePoints}
                      onChange={(e) => setUsePoints(e.target.checked)}
                    />
                    <span>
                      Pakai poin (1 poin = {rp(POINT_VALUE_RP)}) ·{' '}
                      <span className="tabular-nums">
                        −{rp(Math.min(totals.total - totals.shippingFee, loyalty.points * POINT_VALUE_RP))}
                      </span>
                    </span>
                  </label>
                )}

                <select
                  aria-label="Cara terima"
                  className={field}
                  value={mode}
                  onChange={(e) => setMode(e.target.value as FulfillmentMethod)}
                >
                  <option value="pickup">Ambil sendiri</option>
                  <option value="delivery">Diantar (+{rp(SHIPPING)})</option>
                </select>
                {input('name', 'Nama (boleh samaran)')}
                {input('phone', 'Nomor telepon (boleh palsu)', 'tel')}
                {mode === 'delivery' && (
                  <>
                    {input('street', 'Alamat')}
                    {input('city', 'Kota')}
                    {input('postalCode', 'Kode pos')}
                  </>
                )}
                <select
                  aria-label="Metode bayar"
                  className={field}
                  value={pay}
                  onChange={(e) => setPay(e.target.value as PaymentMethod)}
                >
                  <option value="qris">QRIS</option>
                  <option value="cash">Tunai</option>
                  <option value="card">Kartu</option>
                  <option value="transfer">Transfer</option>
                  <option value="ewallet">E-wallet</option>
                </select>

                <div className="grid gap-1 rounded-xl border border-current/20 p-3 text-sm tabular-nums">
                  <p className="flex justify-between">
                    <span>Subtotal</span>
                    <span>{rp(totals.subtotal)}</span>
                  </p>
                  {totals.bundleSavings > 0 && (
                    <p className="flex justify-between">
                      <span>Hemat paket</span>
                      <span>−{rp(totals.bundleSavings)}</span>
                    </p>
                  )}
                  {totals.promoDiscount > 0 && (
                    <p className="flex justify-between">
                      <span>Promo</span>
                      <span>−{rp(totals.promoDiscount)}</span>
                    </p>
                  )}
                  {totals.pointsDiscount > 0 && (
                    <p className="flex justify-between">
                      <span>Tukar poin ({pointsSpentByCheckbox} poin)</span>
                      <span>−{rp(totals.pointsDiscount)}</span>
                    </p>
                  )}
                  {rewardCut > 0 && (
                    <p className="flex justify-between">
                      <span>Hadiah</span>
                      <span>−{rp(rewardCut)}</span>
                    </p>
                  )}
                  {totals.shippingFee > 0 && (
                    <p className="flex justify-between">
                      <span>Ongkir</span>
                      <span>{rp(totals.shippingFee)}</span>
                    </p>
                  )}
                  <p className="mt-1 flex justify-between border-t border-current/20 pt-2 font-bold">
                    <span>Total</span>
                    <span>{rp(due)}</span>
                  </p>
                  {estimatedPts > 0 && (
                    <p className="text-xs opacity-75">
                      Estimasi +{estimatedPts} poin masuk setelah pesanan berstatus Selesai.
                    </p>
                  )}
                </div>

                <button
                  type="button"
                  className="cta w-full"
                  onClick={(e) => orderViaWhatsApp(e.currentTarget.form)}
                >
                  Pesan via WhatsApp
                </button>
                <button type="submit" className="chip w-full">
                  Buat pesanan · {rp(due)}
                </button>
              </form>
            )}
          </div>
        )}

        {/* ============ CLUB & STOCK ============ */}
        {tab === 'club' && (
          <div id="shop-panel-club" role="tabpanel" aria-label="Klub">
            <Club setToast={setToast} />
          </div>
        )}
        {tab === 'stock' && (
          <div id="shop-panel-stock" role="tabpanel" aria-label="Stok">
            <Stock setToast={setToast} />
          </div>
        )}

        {/* ============ ORDERS ============ */}
        {tab === 'orders' && (
          <div
            id="shop-panel-orders"
            role="tabpanel"
            aria-label="Pesanan"
            className="grid gap-3"
          >
            {last && (
              <p className="text-sm font-semibold">
                Pesanan terakhirmu: {last.id} · {STATUS[last.status]}
              </p>
            )}
            <p className="text-xs tabular-nums">
              {stats.totalOrders} pesanan · {stats.completedOrders} selesai · total belanja{' '}
              {rp(stats.totalSpent)}
            </p>

            {allOrders.length > 0 && (
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <div className="relative flex-1">
                  <Search
                    size={14}
                    aria-hidden="true"
                    className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 opacity-60"
                  />
                  <input
                    type="search"
                    value={orderQuery}
                    onChange={(e) => setOrderQuery(e.target.value)}
                    placeholder="Cari ID pesanan…"
                    aria-label="Cari ID pesanan"
                    className={`${field} pl-9`}
                  />
                </div>
                <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter pesanan">
                  {(
                    [
                      ['all', `Semua (${allOrders.length})`],
                      ['active', `Aktif (${active.length})`],
                      ['history', `Riwayat (${history.length})`],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      className="chip"
                      aria-pressed={orderFilter === key}
                      onClick={() => setOrderFilter(key)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {allOrders.length === 0 && (
              <div className="rounded-2xl border border-dashed border-current/30 p-6 text-center">
                <p className="text-sm opacity-80">Belum ada pesanan simulasi.</p>
                <button
                  type="button"
                  onClick={() => setTab('cart')}
                  className="chip mt-3"
                >
                  Isi keranjang dulu
                </button>
              </div>
            )}

            {allOrders.length > 0 && filteredOrders.length === 0 && (
              <p className="text-sm opacity-80">
                Tidak ada pesanan yang cocok dengan filter atau pencarian.
              </p>
            )}

            {filteredOrders.map((o) => {
              const next = nextSuggestedStatus(o);
              const totalDisc = totalDiscount(o);
              const discParts: string[] = [];
              if (o.bundleSavings > 0) discParts.push(`paket ${rp(o.bundleSavings)}`);
              if (o.promoDiscount > 0) discParts.push(`promo/hadiah ${rp(o.promoDiscount)}`);
              if (o.pointsDiscount > 0) discParts.push(`poin ${rp(o.pointsDiscount)}`);

              const isCancelled = o.status === 'cancelled';
              const steps = o.fulfillment === 'delivery' ? DELIVERY_STEPS : PICKUP_STEPS;
              const currentStepIdx = steps.indexOf(o.status);

              return (
                <article
                  key={o.id}
                  className="rounded-xl border border-current/20 p-3 text-sm"
                >
                  <p className="flex justify-between gap-2">
                    <b className="flex items-center gap-1.5">
                      <span className="font-mono text-xs">{o.id}</span>
                      <button
                        type="button"
                        aria-label={`Salin ID pesanan ${o.id}`}
                        title="Salin ID"
                        onClick={() => copyId(o.id)}
                        className="grid h-6 w-6 place-items-center rounded opacity-60 transition-opacity hover:opacity-100"
                      >
                        {copiedId === o.id ? (
                          <Check size={12} aria-hidden="true" />
                        ) : (
                          <Copy size={12} aria-hidden="true" />
                        )}
                      </button>
                    </b>
                    <span>{STATUS[o.status]}</span>
                  </p>

                  {!isCancelled && (
                    <div
                      className="mt-2 flex items-center gap-1"
                      aria-label={`Progres: ${STATUS[o.status]}`}
                      role="img"
                    >
                      {steps.map((step, idx) => {
                        const reached = currentStepIdx >= idx;
                        return (
                          <span
                            key={step}
                            title={STATUS[step]}
                            className={`h-1.5 flex-1 rounded-full transition-colors ${
                              reached ? 'bg-current' : 'bg-current/20'
                            }`}
                          />
                        );
                      })}
                    </div>
                  )}

                  <p className="mt-2 tabular-nums">
                    {toOrderSummary(o).itemCount} item · {rp(o.total)}
                    {totalDisc > 0 && ` · hemat ${rp(totalDisc)}`}
                  </p>
                  {discParts.length > 0 && (
                    <p className="text-xs opacity-75">
                      Rincian hemat: {discParts.join(' + ')}
                    </p>
                  )}
                  <p className="text-xs opacity-80">
                    Bayar: {o.payment.method} ({o.payment.status})
                    {o.pointsEarned > 0 && o.status !== 'cancelled' && (
                      <>
                        {' '}
                        ·{' '}
                        {o.status === 'delivered'
                          ? `+${o.pointsEarned}`
                          : `estimasi +${o.pointsEarned}`}{' '}
                        poin
                      </>
                    )}
                  </p>
                  <ol className="mt-1 text-xs opacity-80">
                    {o.timeline.map((t) => (
                      <li key={t.at + t.status}>
                        {new Date(t.at).toLocaleString('id-ID')} · {STATUS[t.status]}
                      </li>
                    ))}
                  </ol>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {next && (
                      <button
                        type="button"
                        className="chip disabled:opacity-40"
                        disabled={pending !== null}
                        onClick={() =>
                          runAsync(`advance-${o.id}`, () => {
                            report(advance(o.id, next), `Status: ${STATUS[next]}`);
                          })
                        }
                      >
                        {pending === `advance-${o.id}`
                          ? 'Memproses…'
                          : `Simulasikan: ${STATUS[next]}`}
                      </button>
                    )}
                    {o.payment.status === 'pending' && o.status !== 'cancelled' && (
                      <button
                        type="button"
                        className="chip disabled:opacity-40"
                        disabled={pending !== null}
                        onClick={() =>
                          runAsync(`pay-${o.id}`, () => {
                            report(markPaid(o.id), 'Ditandai lunas');
                          })
                        }
                      >
                        {pending === `pay-${o.id}` ? 'Memproses…' : 'Bayar (demo)'}
                      </button>
                    )}
                    {isCancellable(o) && (
                      <button
                        type="button"
                        className="chip disabled:opacity-40"
                        disabled={pending !== null}
                        onClick={() =>
                          runAsync(`cancel-${o.id}`, () => {
                            const r = cancel(o.id);
                            if (r.ok) {
                              moveStock(o.items, 1);
                              const usedReward = REWARDS.find((x) =>
                                o.promoCode?.includes(x.id),
                              );
                              if (usedReward) restorePoints(usedReward.pointsCost);
                              if (o.pointsDiscount > 0) {
                                restorePoints(Math.round(o.pointsDiscount / POINT_VALUE_RP));
                              }
                            }
                            report(r, 'Pesanan dibatalkan');
                          })
                        }
                      >
                        {pending === `cancel-${o.id}` ? 'Membatalkan…' : 'Batalkan'}
                      </button>
                    )}
                    <button
                      type="button"
                      className="chip"
                      onClick={() => {
                        const ok = getOrderItemsForReorder(o.id).map(add).every(Boolean);
                        setTab('cart');
                        if (ok) setToast('Masuk keranjang lagi');
                      }}
                    >
                      Pesan lagi
                    </button>
                  </div>
                </article>
              );
            })}

            {history.length > 0 && active.length === 0 && (
              <button
                type="button"
                className="w-fit text-xs underline"
                onClick={() => {
                  clearOrders();
                  setToast('Riwayat dihapus, poin tetap');
                }}
              >
                Hapus riwayat (poin tetap)
              </button>
            )}

            {stats.totalOrders > 0 && (
              <>
                {confirmReset ? (
                  <div className="rounded-xl border border-current/30 bg-current/5 p-3 text-sm">
                    <p className="mb-2 font-semibold">
                      Reset seluruh riwayat pesanan dan poin simulasi?
                    </p>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        className="chip"
                        onClick={() => {
                          resetOrdersAndLoyalty();
                          setToast('Riwayat dan poin direset');
                          setConfirmReset(false);
                          setOrderQuery('');
                          setOrderFilter('all');
                        }}
                      >
                        Ya, reset
                      </button>
                      <button
                        type="button"
                        className="chip"
                        onClick={() => setConfirmReset(false)}
                      >
                        Batal
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    className="w-fit text-xs underline"
                    onClick={() => setConfirmReset(true)}
                  >
                    Reset riwayat &amp; poin
                  </button>
                )}
              </>
            )}
          </div>
        )}
      </div>
    </dialog>
  );
}
