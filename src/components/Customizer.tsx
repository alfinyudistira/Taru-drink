import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Minus, Plus, RotateCcw, X } from 'lucide-react';
import { PRICE, variants } from '../data/variants';
import { canSrc } from '../data/assets';
import {
  DEFAULT_CUSTOMIZATION,
  ICE_OPTIONS,
  MAX_NOTE_LENGTH,
  MAX_TOPPINGS,
  SIZE_OPTIONS,
  SUGAR_OPTIONS,
  TOPPING_OPTIONS,
  buildCartKey,
  calcCustomUnitPrice,
  remainingToppingSlots,
} from '../data/customizer';
import type {
  CartItem,
  DrinkCustomization,
  ToppingId,
  VariantId,
} from '../types/domain';
import { rp } from './Shared';

const MAX_QTY = 20;
const MIN_QTY = 1;

/** Clone default customization agar tidak share reference dengan module const. */
function freshDefault(): DrinkCustomization {
  return {
    size: DEFAULT_CUSTOMIZATION.size,
    sugar: DEFAULT_CUSTOMIZATION.sugar,
    ice: DEFAULT_CUSTOMIZATION.ice,
    toppings: [],
    note: '',
  };
}

export interface CustomizerProps {
  open: boolean;
  variantId: VariantId;
  onClose: () => void;
  onAddToCart: (item: CartItem) => void;
  /**
   * Kalau true (default), note yang berbeda akan membuat item TERPISAH di cart.
   * Kalau false, item dengan note berbeda akan MERGE (note jadi annotation).
   * Rekomendasi: true untuk flow customizer, karena user secara eksplisit
   * memilih note per kaleng.
   */
  separateByNote?: boolean;
}

export function Customizer({
  open,
  variantId,
  onClose,
  onAddToCart,
  separateByNote = true,
}: CustomizerProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const noteId = useId();
  const noteCounterId = useId();
  const priceLiveId = useId();

  const [custom, setCustom] = useState<DrinkCustomization>(freshDefault);
  const [qty, setQty] = useState(MIN_QTY);

  // Ambil variant — fallback ke null (JANGAN ke variants[0]) agar tidak
  // misleading kalau variantId tidak valid.
  const variant = useMemo(
    () => variants.find((v) => v.id === variantId) ?? null,
    [variantId],
  );

  /* ---------------- Open/close lifecycle ---------------- */

  useEffect(() => {
    const d = dialogRef.current;
    if (!d) return;

    if (open && !d.open) {
      setCustom(freshDefault());
      setQty(MIN_QTY);
      d.showModal();
    } else if (!open && d.open) {
      d.close();
    }

    // Cleanup: kalau unmount saat dialog masih open → close dulu
    return () => {
      if (d.open) d.close();
    };
  }, [open]);

  // Reset kalau variantId berubah saat dialog masih open
  // (mis. parent pindah varian via shortcut sambil customizer terbuka)
  useEffect(() => {
    if (open) {
      setCustom(freshDefault());
      setQty(MIN_QTY);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [variantId]);

  /* ---------------- Derived ---------------- */

  const unitPrice = useMemo(
    () => calcCustomUnitPrice(custom, PRICE.can),
    [custom],
  );
  const lineTotal = unitPrice * qty;

  const maxToppingsReached = custom.toppings.length >= MAX_TOPPINGS;
  const slotsLeft = remainingToppingSlots(custom);
  const noteLength = (custom.note ?? '').length;
  const isNoteNearMax = noteLength >= MAX_NOTE_LENGTH - 20;

  /* ---------------- Handlers ---------------- */

  const toggleTopping = useCallback((id: ToppingId) => {
    setCustom((prev) => {
      const exists = prev.toppings.includes(id);
      if (exists) {
        return { ...prev, toppings: prev.toppings.filter((t) => t !== id) };
      }
      if (prev.toppings.length >= MAX_TOPPINGS) return prev;
      return { ...prev, toppings: [...prev.toppings, id] };
    });
  }, []);

  const resetToppings = useCallback(() => {
    setCustom((p) => ({ ...p, toppings: [] }));
  }, []);

  const resetAll = useCallback(() => {
    setCustom(freshDefault());
    setQty(MIN_QTY);
  }, []);

  const handleConfirm = useCallback(() => {
    if (!variant) return;

    const trimmedNote = (custom.note ?? '').trim().slice(0, MAX_NOTE_LENGTH);
    const finalCustom: DrinkCustomization = {
      ...custom,
      note: trimmedNote || undefined,
    };

    onAddToCart({
      key: buildCartKey(variant.id, finalCustom, { includeNote: separateByNote }),
      variantId: variant.id,
      qty,
      unitPrice,
      basePrice: PRICE.can,
      customization: finalCustom,
      addedAt: new Date().toISOString(),
    });

    onClose();
  }, [variant, custom, qty, unitPrice, onAddToCart, onClose, separateByNote]);

  if (!variant) return null;

  return (
    <dialog
      ref={dialogRef}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === dialogRef.current) onClose();
      }}
      data-lenis-prevent
      aria-labelledby={titleId}
      className="w-[min(94vw,520px)]"
    >
      <div className="grid gap-5 p-5">
        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <img
              src={canSrc(variant.id)}
              alt=""
              decoding="async"
              className="can-thumb h-16 shrink-0"
            />
            <div>
              <h2 id={titleId} className="font-serif text-2xl">
                Racik {variant.name}
              </h2>
              <p className="text-xs opacity-80">{variant.blend}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup customizer"
            className="grid h-11 w-11 shrink-0 place-items-center"
          >
            <X size={18} />
          </button>
        </div>

        {/* Ukuran — single-select (radiogroup untuk a11y yang lebih benar) */}
        <fieldset className="grid gap-2">
          <legend className="text-xs font-semibold uppercase tracking-wider opacity-80">
            Ukuran
          </legend>
          <div role="radiogroup" aria-label="Pilih ukuran" className="grid grid-cols-3 gap-2">
            {SIZE_OPTIONS.map((opt) => {
              const selected = custom.size === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  aria-pressed={selected}
                  disabled={opt.disabled}
                  onClick={() => setCustom((p) => ({ ...p, size: opt.id }))}
                  className={`rounded-xl border px-3 py-2.5 text-center text-sm transition-colors disabled:opacity-40 ${
                    selected
                      ? 'border-current bg-[var(--accent)] font-bold text-[var(--accent-fg)]'
                      : 'border-current/25 hover:bg-current/10'
                  }`}
                >
                  <span className="block">{opt.label}</span>
                  <span className="block text-[11px] opacity-80">
                    {opt.priceDelta === 0
                      ? 'Dasar'
                      : `${opt.priceDelta > 0 ? '+' : ''}${rp(opt.priceDelta)}`}
                  </span>
                </button>
              );
            })}
          </div>
        </fieldset>

        {/* Kadar gula */}
        <fieldset className="grid gap-2">
          <legend className="text-xs font-semibold uppercase tracking-wider opacity-80">
            Kadar gula
          </legend>
          <div role="radiogroup" aria-label="Pilih kadar gula" className="grid grid-cols-5 gap-1.5">
            {SUGAR_OPTIONS.map((opt) => {
              const selected = custom.sugar === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  aria-pressed={selected}
                  onClick={() => setCustom((p) => ({ ...p, sugar: opt.id }))}
                  className={`min-h-10 rounded-xl border text-xs font-medium transition-colors ${
                    selected
                      ? 'border-current bg-[var(--accent)] font-bold text-[var(--accent-fg)]'
                      : 'border-current/25 hover:bg-current/10'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </fieldset>

        {/* Es */}
        <fieldset className="grid gap-2">
          <legend className="text-xs font-semibold uppercase tracking-wider opacity-80">
            Tingkat es
          </legend>
          <div
            role="radiogroup"
            aria-label="Pilih tingkat es"
            className="grid grid-cols-2 gap-2 sm:grid-cols-4"
          >
            {ICE_OPTIONS.map((opt) => {
              const selected = custom.ice === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  aria-pressed={selected}
                  onClick={() => setCustom((p) => ({ ...p, ice: opt.id }))}
                  className={`min-h-10 rounded-xl border px-2 text-xs font-medium transition-colors ${
                    selected
                      ? 'border-current bg-[var(--accent)] font-bold text-[var(--accent-fg)]'
                      : 'border-current/25 hover:bg-current/10'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </fieldset>

        {/* Topping */}
        <fieldset className="grid gap-2">
          <div className="flex items-center justify-between">
            <legend className="text-xs font-semibold uppercase tracking-wider opacity-80">
              Topping ({custom.toppings.length}/{MAX_TOPPINGS})
              {!maxToppingsReached && slotsLeft <= 1 && (
                <span className="ml-1 font-normal normal-case opacity-70">
                  · sisa {slotsLeft}
                </span>
              )}
            </legend>
            {custom.toppings.length > 0 && (
              <button
                type="button"
                onClick={resetToppings}
                className="text-xs underline opacity-80 hover:opacity-100"
              >
                Reset topping
              </button>
            )}
          </div>
          <div className="grid gap-2">
            {TOPPING_OPTIONS.map((opt) => {
              const selected = custom.toppings.includes(opt.id);
              const disabled = opt.disabled || (!selected && maxToppingsReached);
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={selected}
                  disabled={disabled}
                  onClick={() => toggleTopping(opt.id)}
                  className={`flex items-center justify-between gap-3 rounded-xl border px-3 py-2.5 text-left text-sm transition-colors disabled:opacity-40 ${
                    selected
                      ? 'border-current bg-current/15 font-semibold'
                      : 'border-current/20 hover:bg-current/5'
                  }`}
                >
                  <span>
                    <span className="block">{opt.label}</span>
                    {opt.description && (
                      <span className="block text-[11px] opacity-75">{opt.description}</span>
                    )}
                  </span>
                  <span className="shrink-0 text-xs tabular-nums">+{rp(opt.priceDelta)}</span>
                </button>
              );
            })}
          </div>
        </fieldset>

        {/* Catatan */}
        <div className="grid gap-1.5">
          <div className="flex justify-between text-xs opacity-80">
            <label htmlFor={noteId} className="font-semibold uppercase tracking-wider">
              Catatan khusus
            </label>
            <span
              id={noteCounterId}
              className={`tabular-nums ${isNoteNearMax ? 'font-semibold text-[var(--accent)]' : ''}`}
            >
              {noteLength}/{MAX_NOTE_LENGTH}
            </span>
          </div>
          <textarea
            id={noteId}
            rows={2}
            maxLength={MAX_NOTE_LENGTH}
            value={custom.note ?? ''}
            onChange={(e) => setCustom((p) => ({ ...p, note: e.target.value }))}
            placeholder="Contoh: pisahkan es, sedikit lebih hangat..."
            aria-describedby={noteCounterId}
            className="resize-none rounded-xl border border-current/30 bg-transparent px-3 py-2 text-sm"
          />
        </div>

        {/* Footer */}
        <div className="grid gap-3 border-t border-current/15 pt-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                aria-label="Kurangi jumlah"
                disabled={qty <= MIN_QTY}
                onClick={() => setQty((n) => Math.max(MIN_QTY, n - 1))}
                className="grid h-10 w-10 place-items-center rounded-full border border-current/30 disabled:opacity-35"
              >
                <Minus size={15} />
              </button>
              <span className="w-6 text-center text-sm font-semibold tabular-nums" aria-live="polite">
                {qty}
              </span>
              <button
                type="button"
                aria-label="Tambah jumlah"
                disabled={qty >= MAX_QTY}
                onClick={() => setQty((n) => Math.min(MAX_QTY, n + 1))}
                className="grid h-10 w-10 place-items-center rounded-full border border-current/30 disabled:opacity-35"
              >
                <Plus size={15} />
              </button>
            </div>

            <button
              type="button"
              onClick={resetAll}
              className="flex items-center gap-1.5 text-xs opacity-80 hover:opacity-100"
            >
              <RotateCcw size={13} />
              Reset
            </button>
          </div>

          {/* Aria-live untuk total price */}
          <div id={priceLiveId} aria-live="polite" aria-atomic="true" className="sr-only">
            Total: {rp(lineTotal)}
          </div>

          <button type="button" onClick={handleConfirm} className="cta w-full">
            Tambah ke Keranjang · {rp(lineTotal)}
          </button>
        </div>
      </div>
    </dialog>
  );
}
