import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from 'react';
import { motion } from 'framer-motion';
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
  hasTopping,
  isToppingFull,
  remainingToppingSlots,
  toppingCount,
} from '../data/customizer';
import type {
  CartItem,
  DrinkCustomization,
  ToppingId,
  VariantId,
} from '../types/domain';
import { rp } from './Shared';

/* ============================================================
   Constants
   ============================================================ */
const MAX_QTY = 20;
const MIN_QTY = 1;

/** Prefix `taru:` selaras dengan konvensi storage aplikasi. */
const storageKey = (vid: string): string => `taru:custom:${vid}`;

const VALID_SIZE_IDS = new Set(
  SIZE_OPTIONS.filter((o) => !o.disabled).map((o) => o.id),
);
const VALID_SUGAR_IDS = new Set(SUGAR_OPTIONS.map((o) => o.id));
const VALID_ICE_IDS = new Set(ICE_OPTIONS.map((o) => o.id));
const VALID_TOPPING_IDS = new Set(
  TOPPING_OPTIONS.filter((o) => !o.disabled).map((o) => o.id),
);

/* ============================================================
   Helpers
   ============================================================ */

function freshDefault(): DrinkCustomization {
  return {
    size: DEFAULT_CUSTOMIZATION.size,
    sugar: DEFAULT_CUSTOMIZATION.sugar,
    ice: DEFAULT_CUSTOMIZATION.ice,
    toppings: [],
    note: '',
  };
}

/** Deep equality — urutan topping dipertahankan agar selaras dengan cart key. */
function customEqual(a: DrinkCustomization, b: DrinkCustomization): boolean {
  return (
    a.size === b.size &&
    a.sugar === b.sugar &&
    a.ice === b.ice &&
    (a.note ?? '') === (b.note ?? '') &&
    a.toppings.length === b.toppings.length &&
    a.toppings.every((t, i) => b.toppings[i] === t)
  );
}

/** Muat racikan terakhir yang tervalidasi terhadap opsi aktif saat ini. */
function loadLastCustom(vid: string): DrinkCustomization | null {
  try {
    const raw = localStorage.getItem(storageKey(vid));
    if (!raw) return null;
    const p = JSON.parse(raw) as Partial<DrinkCustomization> | null;
    if (!p || typeof p !== 'object') return null;

    const size =
      p.size && VALID_SIZE_IDS.has(p.size)
        ? p.size
        : DEFAULT_CUSTOMIZATION.size;
    const sugar =
      p.sugar && VALID_SUGAR_IDS.has(p.sugar)
        ? p.sugar
        : DEFAULT_CUSTOMIZATION.sugar;
    const ice =
      p.ice && VALID_ICE_IDS.has(p.ice) ? p.ice : DEFAULT_CUSTOMIZATION.ice;

    const seenToppings = new Set<ToppingId>();
    const toppings: ToppingId[] = [];
    if (Array.isArray(p.toppings)) {
      for (const id of p.toppings) {
        if (toppings.length >= MAX_TOPPINGS) break;
        if (VALID_TOPPING_IDS.has(id) && !seenToppings.has(id)) {
          seenToppings.add(id);
          toppings.push(id);
        }
      }
    }

    const note =
      typeof p.note === 'string' ? p.note.slice(0, MAX_NOTE_LENGTH) : '';

    return { size, sugar, ice, toppings, note };
  } catch {
    return null;
  }
}

/** Simpan racikan terakhir yang dikonfirmasi (abaikan jika storage diblokir). */
function saveLastCustom(vid: string, custom: DrinkCustomization): void {
  try {
    localStorage.setItem(storageKey(vid), JSON.stringify(custom));
  } catch {
    /* storage diblokir / quota penuh — abaikan */
  }
}

/* ============================================================
   Keyboard navigation for radiogroup (WAI-ARIA pattern)
   ============================================================ */

interface RadioOpt<T extends string> {
  id: T;
  disabled?: boolean;
}

/**
 * Navigasi keyboard radiogroup WAI-ARIA:
 * ArrowLeft/Up = sebelumnya, ArrowRight/Down = berikutnya, Home/End = awal/akhir.
 */
function useRadioGroupNav<T extends string>(
  options: readonly RadioOpt<T>[],
  value: T,
  onChange: (v: T) => void,
  containerRef: RefObject<HTMLDivElement | null>,
) {
  return useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      const container = containerRef.current;
      if (!container) return;

      const enabled = options.filter((o) => !o.disabled);
      if (enabled.length === 0) return;

      const currentIdx = enabled.findIndex((o) => o.id === value);
      if (currentIdx === -1) return;

      let nextIdx = -1;
      switch (e.key) {
        case 'ArrowRight':
        case 'ArrowDown':
          nextIdx = (currentIdx + 1) % enabled.length;
          break;
        case 'ArrowLeft':
        case 'ArrowUp':
          nextIdx = (currentIdx - 1 + enabled.length) % enabled.length;
          break;
        case 'Home':
          nextIdx = 0;
          break;
        case 'End':
          nextIdx = enabled.length - 1;
          break;
        default:
          return;
      }

      e.preventDefault();
      const next = enabled[nextIdx];
      if (!next) return;
      onChange(next.id);

      requestAnimationFrame(() => {
        const btn = container.querySelector<HTMLElement>(
          `[data-radio-id="${next.id}"]`,
        );
        btn?.focus();
      });
    },
    [options, value, onChange, containerRef],
  );
}

/* ============================================================
   Props
   ============================================================ */
export interface CustomizerProps {
  open: boolean;
  variantId: VariantId;
  onClose: () => void;
  onAddToCart: (item: CartItem) => void;
  /**
   * Kalau true (default), note yang berbeda membuat item TERPISAH di cart.
   * Kalau false, note jadi annotation (item merge).
   */
  separateByNote?: boolean;
}

/* ============================================================
   Component
   ============================================================ */
export function Customizer({
  open,
  variantId,
  onClose,
  onAddToCart,
  separateByNote = true,
}: CustomizerProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const sizeGroupRef = useRef<HTMLDivElement>(null);
  const sugarGroupRef = useRef<HTMLDivElement>(null);
  const iceGroupRef = useRef<HTMLDivElement>(null);

  const titleId = useId();
  const noteId = useId();
  const noteCounterId = useId();
  const priceLiveId = useId();
  const exitTitleId = useId();

  const [custom, setCustom] = useState<DrinkCustomization>(freshDefault);
  const [qty, setQty] = useState<number>(MIN_QTY);
  const [exitConfirm, setExitConfirm] = useState(false);

  const initialCustomRef = useRef<DrinkCustomization>(freshDefault());
  const initialQtyRef = useRef<number>(MIN_QTY);
  const variantIdRef = useRef<VariantId>(variantId);
  variantIdRef.current = variantId;

  const variant = useMemo(
    () => variants.find((v) => v.id === variantId) ?? null,
    [variantId],
  );

  const resetForVariant = useCallback((vid: VariantId) => {
    const restored = loadLastCustom(vid) ?? freshDefault();
    setCustom(restored);
    setQty(MIN_QTY);
    setExitConfirm(false);
    initialCustomRef.current = restored;
    initialQtyRef.current = MIN_QTY;
  }, []);

  /* ---------------- Open/close lifecycle (terpisah dari variantId) ---------------- */

  useEffect(() => {
    const d = dialogRef.current;
    if (!d) return;

    if (open && !d.open) {
      resetForVariant(variantIdRef.current);
      d.showModal();
    } else if (!open && d.open) {
      d.close();
    }

    return () => {
      if (d.open) d.close();
    };
  }, [open, resetForVariant]);

  /* ---------------- Ganti varian saat dialog sudah terbuka ---------------- */

  useEffect(() => {
    if (open && dialogRef.current?.open) {
      resetForVariant(variantId);
    }
  }, [open, variantId, resetForVariant]);

  /* ---------------- Derived ---------------- */

  const unitPrice = useMemo(
    () => calcCustomUnitPrice(custom, PRICE.can),
    [custom],
  );
  const lineTotal = unitPrice * qty;

  const maxToppingsReached = isToppingFull(custom);
  const slotsLeft = remainingToppingSlots(custom);
  const noteLength = (custom.note ?? '').length;
  const isNoteNearMax = noteLength >= MAX_NOTE_LENGTH - 20;

  const isDirty = useMemo(
    () =>
      qty !== initialQtyRef.current ||
      !customEqual(custom, initialCustomRef.current),
    [custom, qty],
  );

  const sizeChanged = custom.size !== DEFAULT_CUSTOMIZATION.size;
  const sugarChanged = custom.sugar !== DEFAULT_CUSTOMIZATION.sugar;
  const iceChanged = custom.ice !== DEFAULT_CUSTOMIZATION.ice;
  const toppingsChanged = custom.toppings.length > 0;

  /* ---------------- Keyboard nav (radiogroups) ---------------- */

  const onSizeKeyDown = useRadioGroupNav(
    SIZE_OPTIONS,
    custom.size,
    (v) => setCustom((p) => ({ ...p, size: v })),
    sizeGroupRef,
  );
  const onSugarKeyDown = useRadioGroupNav(
    SUGAR_OPTIONS,
    custom.sugar,
    (v) => setCustom((p) => ({ ...p, sugar: v })),
    sugarGroupRef,
  );
  const onIceKeyDown = useRadioGroupNav(
    ICE_OPTIONS,
    custom.ice,
    (v) => setCustom((p) => ({ ...p, ice: v })),
    iceGroupRef,
  );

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

  const handleCloseAttempt = useCallback(() => {
    if (isDirty) {
      setExitConfirm(true);
      return;
    }
    dialogRef.current?.close();
  }, [isDirty]);

  const handleDiscard = useCallback(() => {
    setExitConfirm(false);
    dialogRef.current?.close();
  }, []);

  const handleKeepEditing = useCallback(() => {
    setExitConfirm(false);
  }, []);

  const handleCancel = useCallback(
    (e: React.SyntheticEvent<HTMLDialogElement>) => {
      if (isDirty) {
        e.preventDefault();
        setExitConfirm(true);
      }
    },
    [isDirty],
  );

  const handleDialogClick = useCallback(
    (e: React.MouseEvent<HTMLDialogElement>) => {
      if (e.target !== dialogRef.current) return;
      handleCloseAttempt();
    },
    [handleCloseAttempt],
  );

  const handleConfirm = useCallback(() => {
    if (!variant) return;

    const trimmedNote = (custom.note ?? '').trim().slice(0, MAX_NOTE_LENGTH);
    const finalCustom: DrinkCustomization = {
      ...custom,
      note: trimmedNote || undefined,
    };

    saveLastCustom(variant.id, finalCustom);

    onAddToCart({
      key: buildCartKey(variant.id, finalCustom, {
        includeNote: separateByNote,
      }),
      variantId: variant.id,
      qty,
      unitPrice,
      basePrice: PRICE.can,
      customization: finalCustom,
      addedAt: new Date().toISOString(),
    });

    // Cukup panggil onClose() — useEffect [open] yang akan menutup <dialog>
    onClose();
  }, [variant, custom, qty, unitPrice, onAddToCart, onClose, separateByNote]);

  if (!variant) return null;

  /* ---------------- Summary preview ---------------- */
  const summaryParts: string[] = [
    SIZE_OPTIONS.find((o) => o.id === custom.size)?.label ?? custom.size,
    `${SUGAR_OPTIONS.find((o) => o.id === custom.sugar)?.label ?? custom.sugar} gula`,
    `${ICE_OPTIONS.find((o) => o.id === custom.ice)?.label ?? custom.ice} es`,
  ];
  if (custom.toppings.length > 0) {
    summaryParts.push(`${custom.toppings.length} topping`);
  }

  const trimmedNotePreview = (custom.note ?? '').trim();

  return (
    <dialog
      ref={dialogRef}
      onClose={onClose}
      onCancel={handleCancel}
      onClick={handleDialogClick}
      data-lenis-prevent
      aria-labelledby={titleId}
      className="w-[min(94vw,520px)]"
    >
      <div className="grid gap-5 p-5">
        {exitConfirm ? (
          <div
            role="alertdialog"
            aria-labelledby={exitTitleId}
            aria-describedby={`${exitTitleId}-desc`}
            className="grid gap-3 rounded-2xl border border-current/30 bg-current/5 p-4"
          >
            <h3 id={exitTitleId} className="font-serif text-lg">
              Buang perubahan?
            </h3>
            <p id={`${exitTitleId}-desc`} className="text-sm opacity-80">
              Racikan belum ditambahkan ke keranjang. Perubahan akan hilang jika
              kamu keluar.
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className="chip"
                onClick={handleKeepEditing}
                autoFocus
              >
                Lanjut edit
              </button>
              <button type="button" className="chip" onClick={handleDiscard}>
                Ya, buang
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* HEADER */}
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
                onClick={handleCloseAttempt}
                aria-label="Tutup customizer"
                className="grid h-11 w-11 shrink-0 place-items-center"
              >
                <X size={18} />
              </button>
            </div>

            {/* UKURAN */}
            <fieldset className="grid gap-2">
              <div className="flex items-center justify-between">
                <legend className="text-xs font-semibold uppercase tracking-wider opacity-80">
                  Ukuran
                  {sizeChanged && (
                    <span
                      className="ml-1.5 inline-block h-1.5 w-1.5 rounded-full bg-[var(--accent)] align-middle"
                      aria-label="diubah dari default"
                    />
                  )}
                </legend>
                {sizeChanged && (
                  <button
                    type="button"
                    onClick={() =>
                      setCustom((p) => ({
                        ...p,
                        size: DEFAULT_CUSTOMIZATION.size,
                      }))
                    }
                    className="text-[11px] underline opacity-70 hover:opacity-100"
                  >
                    Reset
                  </button>
                )}
              </div>
              <div
                ref={sizeGroupRef}
                role="radiogroup"
                aria-label="Pilih ukuran"
                onKeyDown={onSizeKeyDown}
                className="grid grid-cols-3 gap-2"
              >
                {SIZE_OPTIONS.map((opt) => {
                  const selected = custom.size === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      tabIndex={selected ? 0 : -1}
                      data-radio-id={opt.id}
                      disabled={opt.disabled}
                      onClick={() =>
                        setCustom((p) => ({ ...p, size: opt.id }))
                      }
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

            {/* KADAR GULA */}
            <fieldset className="grid gap-2">
              <div className="flex items-center justify-between">
                <legend className="text-xs font-semibold uppercase tracking-wider opacity-80">
                  Kadar gula
                  {sugarChanged && (
                    <span
                      className="ml-1.5 inline-block h-1.5 w-1.5 rounded-full bg-[var(--accent)] align-middle"
                      aria-label="diubah dari default"
                    />
                  )}
                </legend>
                {sugarChanged && (
                  <button
                    type="button"
                    onClick={() =>
                      setCustom((p) => ({
                        ...p,
                        sugar: DEFAULT_CUSTOMIZATION.sugar,
                      }))
                    }
                    className="text-[11px] underline opacity-70 hover:opacity-100"
                  >
                    Reset
                  </button>
                )}
              </div>
              <div
                ref={sugarGroupRef}
                role="radiogroup"
                aria-label="Pilih kadar gula"
                onKeyDown={onSugarKeyDown}
                className="grid grid-cols-5 gap-1.5"
              >
                {SUGAR_OPTIONS.map((opt) => {
                  const selected = custom.sugar === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      tabIndex={selected ? 0 : -1}
                      data-radio-id={opt.id}
                      onClick={() =>
                        setCustom((p) => ({ ...p, sugar: opt.id }))
                      }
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

            {/* TINGKAT ES */}
            <fieldset className="grid gap-2">
              <div className="flex items-center justify-between">
                <legend className="text-xs font-semibold uppercase tracking-wider opacity-80">
                  Tingkat es
                  {iceChanged && (
                    <span
                      className="ml-1.5 inline-block h-1.5 w-1.5 rounded-full bg-[var(--accent)] align-middle"
                      aria-label="diubah dari default"
                    />
                  )}
                </legend>
                {iceChanged && (
                  <button
                    type="button"
                    onClick={() =>
                      setCustom((p) => ({
                        ...p,
                        ice: DEFAULT_CUSTOMIZATION.ice,
                      }))
                    }
                    className="text-[11px] underline opacity-70 hover:opacity-100"
                  >
                    Reset
                  </button>
                )}
              </div>
              <div
                ref={iceGroupRef}
                role="radiogroup"
                aria-label="Pilih tingkat es"
                onKeyDown={onIceKeyDown}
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
                      tabIndex={selected ? 0 : -1}
                      data-radio-id={opt.id}
                      onClick={() =>
                        setCustom((p) => ({ ...p, ice: opt.id }))
                      }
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

            {/* TOPPING */}
            <fieldset className="grid gap-2">
              <div className="flex items-center justify-between">
                <legend className="text-xs font-semibold uppercase tracking-wider opacity-80">
                  Topping ({toppingCount(custom)}/{MAX_TOPPINGS})
                  {!maxToppingsReached && slotsLeft <= 1 && (
                    <span className="ml-1 font-normal normal-case opacity-70">
                      · sisa {slotsLeft}
                    </span>
                  )}
                </legend>
                {toppingsChanged && (
                  <button
                    type="button"
                    onClick={resetToppings}
                    className="text-[11px] underline opacity-70 hover:opacity-100"
                  >
                    Reset topping
                  </button>
                )}
              </div>
              {maxToppingsReached && (
                <p
                  role="status"
                  className="rounded-lg bg-[var(--accent)]/15 px-2 py-1 text-[11px] font-semibold text-[var(--accent)]"
                >
                  Slot topping penuh — hapus salah satu untuk menambah.
                </p>
              )}
              <div className="grid gap-2">
                {TOPPING_OPTIONS.map((opt) => {
                  const selected = hasTopping(custom, opt.id);
                  const disabled =
                    opt.disabled || (!selected && maxToppingsReached);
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
                          <span className="block text-[11px] opacity-75">
                            {opt.description}
                          </span>
                        )}
                      </span>
                      <span className="shrink-0 text-xs tabular-nums">
                        +{rp(opt.priceDelta)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </fieldset>

            {/* CATATAN */}
            <div className="grid gap-1.5">
              <div className="flex justify-between text-xs opacity-80">
                <label
                  htmlFor={noteId}
                  className="font-semibold uppercase tracking-wider"
                >
                  Catatan khusus
                </label>
                <span
                  id={noteCounterId}
                  className={`tabular-nums ${
                    isNoteNearMax ? 'font-semibold text-[var(--accent)]' : ''
                  }`}
                >
                  {noteLength}/{MAX_NOTE_LENGTH}
                </span>
              </div>
              <textarea
                id={noteId}
                rows={2}
                maxLength={MAX_NOTE_LENGTH}
                value={custom.note ?? ''}
                onChange={(e) =>
                  setCustom((p) => ({ ...p, note: e.target.value }))
                }
                placeholder="Contoh: pisahkan es, sedikit lebih hangat..."
                aria-describedby={noteCounterId}
                className="resize-none rounded-xl border border-current/30 bg-transparent px-3 py-2 text-sm"
              />
            </div>
          </>
        )}

        {/* STICKY FOOTER — sesuaikan bg jika surface <dialog> bukan --bg */}
        {!exitConfirm && (
          <div className="sticky bottom-0 z-10 -mx-5 -mb-5 mt-1 grid gap-3 border-t border-current/15 bg-[var(--bg)] px-5 pb-5 pt-4">
            <p className="text-[11px] leading-snug opacity-75">
              {summaryParts.join(' · ')}
              {trimmedNotePreview.length > 0 && (
                <>
                  {' · '}
                  <span className="italic">
                    &ldquo;{trimmedNotePreview.slice(0, 40)}
                    {trimmedNotePreview.length > 40 ? '…' : ''}&rdquo;
                  </span>
                </>
              )}
            </p>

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
                <span
                  className="w-6 text-center text-sm font-semibold tabular-nums"
                  aria-live="polite"
                >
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
                disabled={!isDirty}
                className="flex items-center gap-1.5 text-xs opacity-80 hover:opacity-100 disabled:opacity-30"
              >
                <RotateCcw size={13} />
                Reset
              </button>
            </div>

            <div
              id={priceLiveId}
              aria-live="polite"
              aria-atomic="true"
              className="sr-only"
            >
              Total: {rp(lineTotal)}
            </div>

            <button
              type="button"
              onClick={handleConfirm}
              className="cta w-full"
            >
              Tambah ke Keranjang ·{' '}
              <motion.span
                key={lineTotal}
                initial={{ scale: 0.9, opacity: 0.6 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ duration: 0.22, ease: [0.2, 0.8, 0.2, 1] }}
                className="inline-block tabular-nums"
              >
                {rp(lineTotal)}
              </motion.span>
            </button>
          </div>
        )}
      </div>
    </dialog>
  );
}
