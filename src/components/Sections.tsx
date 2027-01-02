import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from 'react';
import { MotionConfig, motion } from 'framer-motion';
import { ChevronLeft, ChevronRight, Heart, X } from 'lucide-react';
import {
  isAvailable,
  isLowStock,
  isOutOfStock,
  variants,
  type VariantCategory,
} from '../data/variants';
import { stockOf } from '../services/club';
import type { VariantId } from '../types/domain';
import { canSrc, preloadCan } from '../data/assets';
import { Bit } from './Bit';
import { BUNDLE_SIZE, priceBreakdown, rp, type Shared } from './Shared';

/* ============================================================
   Constants
   ============================================================ */
const STEPS: readonly (readonly [title: string, desc: string])[] = [
  ['Seleksi botani', 'Kopi ceri, daun, dan rimpang dipilih saat aromanya penuh.'],
  ['Seduh dingin', 'Hingga 18 jam di suhu rendah, supaya rasa keluar pelan tanpa getir.'],
  ['Karbonasi mikro', 'Gelembung halus ditambahkan terakhir agar wangi tetap utuh.'],
];

const FILTERS: readonly (readonly [VariantCategory | 'all' | 'fav', string])[] = [
  ['all', 'Semua'],
  ['botanical-coffee', 'Kopi'],
  ['citrus-herbal', 'Sitrus & herbal'],
  ['spiced-root', 'Rempah'],
  ['fav', 'Favorit'],
];

const SLOTS = Array.from({ length: BUNDLE_SIZE }, (_, i) => i);
const VARIANT_BY_ID = new Map(variants.map((v) => [v.id, v] as const));

const UNDO_WINDOW_MS = 6_000;
const ANNOUNCE_DEBOUNCE_MS = 320;

/* ============================================================
   Helpers
   ============================================================ */
function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

function scrollToHero() {
  window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
}

/* ============================================================
   Props
   ============================================================ */
export interface SectionsProps extends Shared {
  about: () => void;
  customize: (id: VariantId) => void;
  orderBox: () => void;
}

/* ============================================================
   Component
   ============================================================ */
export function Sections({
  box,
  setBox,
  addId,
  fav,
  setFav,
  select,
  current,
  setToast,
  about,
  customize,
  orderBox,
}: SectionsProps) {
  const [filter, setFilter] = useState<(typeof FILTERS)[number][0]>('all');
  const [announcement, setAnnouncement] = useState('');
  const [recentlyRemoved, setRecentlyRemoved] = useState<{
    id: VariantId;
    index: number;
  } | null>(null);

  const undoTimeoutRef = useRef<number | undefined>(undefined);
  const prefetchedRef = useRef<Set<string>>(new Set());

  const v = variants[current] ?? variants[0];
  const breakdown = useMemo(() => priceBreakdown(box.length), [box.length]);

  // Selalu baca stok terbaru tiap render agar sinkron dengan checkout & restock
  const variantsWithStock = variants.map((base, originalIndex) => ({
    variant: { ...base, stock: stockOf(base.id) },
    originalIndex,
  }));

  
const filterCounts = new Map<string, number>();
filterCounts.set('all', variantsWithStock.length);
filterCounts.set('fav', fav.length);

for (const { variant } of variantsWithStock) {
  if (variant.category) {
    filterCounts.set(
      variant.category,
      (filterCounts.get(variant.category) ?? 0) + 1,
    );
  }
}

const visibleVariants = variantsWithStock.filter(({ variant }) => {
  if (filter === 'fav') return fav.includes(variant.id);
  if (filter === 'all') return true;
  return variant.category === filter;
});


  // Live announcement untuk screen reader (debounced)
  useEffect(() => {
    const t = window.setTimeout(() => {
      const count = visibleVariants.length;
      if (count === 0) {
        setAnnouncement('Tidak ada varian yang cocok dengan filter ini.');
      } else if (count === 1) {
        setAnnouncement('1 varian ditampilkan.');
      } else {
        setAnnouncement(`${count} varian ditampilkan.`);
      }
    }, ANNOUNCE_DEBOUNCE_MS);
    return () => window.clearTimeout(t);
  }, [visibleVariants.length]);

  useEffect(() => {
    return () => {
      if (undoTimeoutRef.current) window.clearTimeout(undoTimeoutRef.current);
    };
  }, []);

  const toggleFav = useCallback(
    (id: string) => {
      setFav((prev) =>
        prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
      );
    },
    [setFav],
  );

  // Side-effect undo dijalankan di luar updater setBox agar aman di React StrictMode
  const removeBoxAt = useCallback(
    (index: number) => {
      const removed = box[index];
      if (!removed) return;

      setBox((prev) => prev.filter((_, k) => k !== index));
      setRecentlyRemoved({ id: removed as VariantId, index });

      if (undoTimeoutRef.current) window.clearTimeout(undoTimeoutRef.current);
      undoTimeoutRef.current = window.setTimeout(() => {
        setRecentlyRemoved(null);
        undoTimeoutRef.current = undefined;
      }, UNDO_WINDOW_MS);

      setToast('Item dikeluarkan dari kotak');
    },
    [box, setBox, setToast],
  );

  const undoRemove = useCallback(() => {
    if (!recentlyRemoved) return;
    if (undoTimeoutRef.current) {
      window.clearTimeout(undoTimeoutRef.current);
      undoTimeoutRef.current = undefined;
    }

    if (box.length >= BUNDLE_SIZE) {
      setRecentlyRemoved(null);
      setToast('Kotak sudah penuh');
      return;
    }

    const { id, index } = recentlyRemoved;
    setBox((prev) => {
      const next = [...prev];
      next.splice(Math.min(index, next.length), 0, id);
      return next.slice(0, BUNDLE_SIZE);
    });
    setRecentlyRemoved(null);
    setToast('Item dikembalikan');
  }, [recentlyRemoved, box.length, setBox, setToast]);

  const moveSlot = useCallback(
    (from: number, to: number) => {
      setBox((prev) => {
        if (from < 0 || to < 0 || from >= prev.length || to >= prev.length) return prev;
        if (from === to) return prev;
        const next = [...prev];
        const a = next[from];
        const b = next[to];
        if (a === undefined || b === undefined) return prev;
        next[from] = b;
        next[to] = a;
        return next;
      });
    },
    [setBox],
  );

  const prefetchCan = useCallback((id: VariantId) => {
  if (prefetchedRef.current.has(id)) return;
  prefetchedRef.current.add(id);
  preloadCan(id);
}, []);

  const creamStyle = useMemo(
    () =>
      ({
        '--bg': '#FBF1E4',
        '--ink': '#2A160C',
        '--muted': '#5E463A',
        '--accent': v?.bg,
        '--accent-fg': '#FFF6EC',
        colorScheme: 'light',
      }) as CSSProperties,
    [v?.bg],
  );

  if (!v) return null;

  const isBoxFull = box.length >= BUNDLE_SIZE;
  const slotsLeft = Math.max(0, BUNDLE_SIZE - box.length);

  return (
    <MotionConfig reducedMotion="user">
      <div className="cream" style={creamStyle}>
        <p role="status" aria-live="polite" className="sr-only">
          {announcement}
        </p>

        <svg
          className="drip"
          viewBox="0 0 1200 120"
          preserveAspectRatio="none"
          aria-hidden="true"
          focusable="false"
        >
          <path
            fill={v.bg}
            d="M0 0H1200V40C1160 40 1160 96 1130 96S1100 34 1050 36S990 70 940 58S900 30 850 34S830 118 800 118S772 44 720 42S650 76 590 62S540 30 480 36S456 92 426 92S400 40 340 38S270 72 214 60S170 34 130 40S110 106 82 106S60 44 0 46Z"
          />
        </svg>

        {/* ============================== VARIAN ============================== */}
        <section id="varian" className="wrap">
          <h2 className="h2 mb-8">Pilih kalengmu</h2>

          <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Filter varian">
            {FILTERS.map(([key, label]) => (
              <button
                key={key}
                type="button"
                className="chip"
                aria-pressed={filter === key}
                onClick={() => setFilter(key)}
              >
                {label}
                <span className="ml-1.5 text-[10px] tabular-nums opacity-70">
                  {filterCounts.get(key) ?? 0}
                </span>
              </button>
            ))}
          </div>

          {visibleVariants.length === 0 && (
            <div className="mb-4 rounded-2xl border border-dashed border-current/30 p-6 text-center">
              <p className="text-sm text-[var(--muted)]">
                {filter === 'fav'
                  ? 'Belum ada favorit. Ketuk ikon hati pada varian yang kamu suka.'
                  : 'Tidak ada varian yang cocok dengan filter ini.'}
              </p>
              {filter !== 'all' && (
                <button type="button" onClick={() => setFilter('all')} className="chip mt-3">
                  Tampilkan semua varian
                </button>
              )}
            </div>
          )}

          <div className="flex snap-x snap-mandatory gap-4 overflow-x-auto pb-4 md:grid md:grid-cols-3 md:overflow-visible">
            {visibleVariants.map(({ variant: x, originalIndex }) => {
              const isFav = fav.includes(x.id);
              const available = isAvailable(x);
              const lowStockOnly = isLowStock(x) && !isOutOfStock(x);

              return (
                <article
                  key={x.id}
                  className={`card group shrink-0 snap-center md:w-auto ${
                    visibleVariants.length === 1 ? 'w-full' : 'w-[80%]'
                  }`}
                  style={{ background: x.bg, color: x.ink }}
                  onPointerEnter={() => prefetchCan(x.id)}
                  onPointerMove={(e) => {
                    if (e.pointerType !== 'mouse') return;
                    const el = e.currentTarget;
                    const r = el.getBoundingClientRect();
                    // -1 .. 1 dari tengah kartu
                    el.style.setProperty('--mx', String(((e.clientX - r.left) / r.width) * 2 - 1));
                    el.style.setProperty('--my', String(((e.clientY - r.top) / r.height) * 2 - 1));
                  }}
                  onPointerLeave={(e) => {
                    e.currentTarget.style.removeProperty('--mx');
                    e.currentTarget.style.removeProperty('--my');
                  }}
                >
                  <div className="flex items-start justify-between">
                    <h3 className="display text-6xl" style={{ color: x.accent }}>
                      {x.name}
                    </h3>
                    <button
                      type="button"
                      aria-pressed={isFav}
                      aria-label={
                        isFav ? `Hapus ${x.name} dari favorit` : `Favoritkan ${x.name}`
                      }
                      onClick={() => toggleFav(x.id)}
                      className="grid h-11 w-11 place-items-center"
                    >
                      <Heart size={18} fill={isFav ? 'currentColor' : 'none'} />
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      select(originalIndex);
                      scrollToHero();
                    }}
                    aria-label={`Lihat ${x.name} di panggung`}
                    className="relative mx-auto my-4 block h-64 w-full"
                  >
                    <img
                      src={canSrc(x.id)}
                      alt=""
                      loading="lazy"
                      decoding="async"
                      className="can-thumb mx-auto h-full"
                    />
                    <span
                      aria-hidden="true"
                      className="absolute left-2 top-6 w-20 -rotate-12 par"
                    >
                      <Bit id={x.id} index={0} lazy />
                    </span>
                    <span
                      aria-hidden="true"
                      className="absolute bottom-4 right-3 w-16 rotate-12 par par-back"
                    >
                      <Bit id={x.id} index={1} lazy />
                    </span>
                  </button>

                  <p className="mb-2 text-xs">
                    {x.tags?.join(' · ')}
                    {isOutOfStock(x) ? (
                      <b className="block">Stok habis</b>
                    ) : (
                      lowStockOnly && (
                        <b className="block">
                          <span
                            aria-hidden="true"
                            className="mr-1 inline-block h-2 w-2 animate-pulse rounded-full bg-amber-400 align-middle"
                          />
                          Stok menipis: {x.stock}
                        </b>
                      )
                    )}
                  </p>

                  <button
                    type="button"
                    className="mb-2 min-h-11 text-sm underline disabled:opacity-40"
                    disabled={!available}
                    onClick={() => customize(x.id)}
                  >
                    Racik sendiri
                  </button>

                  <div className="flex items-center justify-between gap-3">
                    <p className="text-sm">{x.blend}</p>
                    <button
                      type="button"
                      disabled={isBoxFull || !available}
                      onClick={() => addId(x.id)}
                      className="chip shrink-0 disabled:opacity-40"
                      style={{
                        background: x.accent,
                        color: x.accentFg,
                        borderColor: x.accent,
                      }}
                    >
                      {available ? '+ Kotak' : 'Habis'}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        </section>

        {/* ============================== STEPS ============================== */}
        <section className="wrap grid gap-10 lg:grid-cols-[5fr_7fr]">
          <h2 className="h2">
            Diseduh pelan.
            <br />
            Diteguk dingin.
          </h2>
          <ol>
            {STEPS.map(([title, desc], i) => (
              <motion.li
                key={title}
                initial={{ opacity: 0, y: 20 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, margin: '-10%' }}
                className="flex gap-6 border-t border-current/20 py-8"
              >
                <span className="font-serif text-5xl">{i + 1}</span>
                <div>
                  <h3 className="font-serif text-2xl">{title}</h3>
                  <p className="mt-2 max-w-md text-[var(--muted)]">{desc}</p>
                </div>
              </motion.li>
            ))}
          </ol>
        </section>

        {/* ============================== ATLAS RASA ============================== */}
        <section id="rasa" className="wrap">
          <h2 className="h2">Atlas rasa</h2>
          <div className="mt-6 flex flex-wrap gap-2">
            {variants.map((x, i) => (
              <button
                key={x.id}
                type="button"
                aria-pressed={i === current}
                onClick={() => select(i)}
                className="chip"
              >
                {x.name}
              </button>
            ))}
          </div>
          <div className="mt-6 grid gap-4 md:grid-cols-4">
            <div className="tile grid content-center gap-5 md:col-span-2 md:row-span-2">
              {v.scores.map(([k, n]) => (
                <div key={k}>
                  <div className="mb-1 flex justify-between text-sm">
                    <span>{k}</span>
                    <span className="tabular-nums">{n}</span>
                  </div>
                  <div
                    role="meter"
                    aria-valuenow={n}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-label={`${k} ${n} dari 100`}
                    className="h-2 overflow-hidden rounded-full bg-current/10"
                  >
                    <div
                      className="h-full origin-left rounded-full transition-transform duration-700"
                      style={{ background: v.bg, transform: `scaleX(${n / 100})` }}
                    />
                  </div>
                </div>
              ))}
            </div>
            <div
              className="tile md:col-span-2"
              style={{ background: v.bg, color: v.ink }}
            >
              <h3 className="font-serif text-2xl">Cara menyajikan</h3>
              <p className="mt-2">{v.ritual}</p>
            </div>
            <div className="tile">
              <p className="display text-6xl">0%</p>
              <p className="text-sm">Alkohol</p>
            </div>
            <div className="tile">
              <h3 className="font-serif text-xl">Bahan</h3>
              <p className="mt-2 text-sm">{v.parts.join(', ')}</p>
            </div>
          </div>
        </section>

        {/* ============================== BUNDLE BOX ============================== */}
        <section id="kotak" className="wrap grid items-center gap-10 lg:grid-cols-2">
          <div>
            <h2 className="h2">Rakit kotak tiga kaleng</h2>
            <p className="mt-3 text-[var(--muted)]">
              Campur sesukamu. Kotak isi {BUNDLE_SIZE} lebih hemat.
            </p>

            <div
              className="mt-6 h-2 overflow-hidden rounded-full bg-current/10"
              role="progressbar"
              aria-valuenow={box.length}
              aria-valuemin={0}
              aria-valuemax={BUNDLE_SIZE}
              aria-label={`Kotak terisi ${box.length} dari ${BUNDLE_SIZE}`}
            >
              <div
                className="h-full origin-left rounded-full transition-transform duration-500 ease-out"
                style={{
                  transform: `scaleX(${box.length / BUNDLE_SIZE})`,
                  background: v.bg,
                }}
              />
            </div>

            <div className="mt-6 flex flex-wrap gap-2">
              {variantsWithStock.map(({ variant: x }) => {
                const available = isAvailable(x);
                return (
                  <button
                    key={x.id}
                    type="button"
                    disabled={isBoxFull || !available}
                    onClick={() => addId(x.id)}
                    className="chip disabled:opacity-40"
                  >
                    {available ? `+ ${x.name}` : `${x.name} (habis)`}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            {recentlyRemoved && (
              <div
                className="mb-4 flex items-center justify-between gap-3 rounded-2xl border border-current/20 bg-white/45 px-4 py-3 text-sm"
                role="status"
              >
                <span>
                  Item dikeluarkan.{' '}
                  <span className="text-[var(--muted)]">Bisa di-undo.</span>
                </span>
                <button type="button" onClick={undoRemove} className="chip">
                  Urungkan
                </button>
              </div>
            )}

            <div className="grid grid-cols-3 gap-3">
              {SLOTS.map((i) => {
                const id = box[i];
                const x = id ? VARIANT_BY_ID.get(id as VariantId) : undefined;
                return x ? (
                  <motion.div
                    key={`${i}-${x.id}`}
                    initial={{ y: -16, opacity: 0 }}
                    animate={{ y: 0, opacity: 1 }}
                    className="relative aspect-[1/2]"
                  >
                    <img
                      src={canSrc(x.id)}
                      alt=""
                      loading="lazy"
                      decoding="async"
                      className="can-thumb h-full w-full object-contain"
                    />
                    <button
                      type="button"
                      onClick={() => removeBoxAt(i)}
                      aria-label={`Keluarkan ${x.name} dari slot ${i + 1}`}
                      className="absolute right-0 top-0 grid h-8 w-8 place-items-center rounded-full bg-black/45 text-white"
                    >
                      <X size={14} aria-hidden="true" />
                    </button>
                    {i > 0 && (
                      <button
                        type="button"
                        onClick={() => moveSlot(i, i - 1)}
                        aria-label={`Geser ${x.name} ke slot ${i}`}
                        className="absolute left-0 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-full bg-black/45 text-white"
                      >
                        <ChevronLeft size={14} aria-hidden="true" />
                      </button>
                    )}
                    {i < box.length - 1 && (
                      <button
                        type="button"
                        onClick={() => moveSlot(i, i + 1)}
                        aria-label={`Geser ${x.name} ke slot ${i + 2}`}
                        className="absolute right-0 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-full bg-black/45 text-white"
                      >
                        <ChevronRight size={14} aria-hidden="true" />
                      </button>
                    )}
                  </motion.div>
                ) : (
                  <div
                    key={i}
                    className="grid aspect-[1/2] place-items-center rounded-2xl border border-dashed border-current/40 text-xs"
                  >
                    Slot {i + 1}
                  </div>
                );
              })}
            </div>

            <p className="mt-5 flex justify-between gap-2 text-sm sm:text-base">
              <span>
                {box.length}/{BUNDLE_SIZE} · Estimasi Demo
              </span>
              <b className="tabular-nums">{rp(breakdown.total)}</b>
            </p>
            {breakdown.savings > 0 && (
              <p className="mt-1 text-right text-xs text-[var(--muted)]">
                Hemat {rp(breakdown.savings)} dengan paket {BUNDLE_SIZE} kaleng
              </p>
            )}
            <button
              type="button"
              disabled={!isBoxFull}
              onClick={orderBox}
              className="cta mt-3 w-full disabled:opacity-40"
            >
              {isBoxFull ? 'Checkout kotak' : `Isi ${slotsLeft} slot lagi`}
            </button>
          </div>
        </section>

        {/* ============================== FOOTER ============================== */}
        <footer className="wrap border-t border-current/20 text-sm">
          <p className="font-serif text-[clamp(64px,18vw,240px)] leading-none">TARU</p>
          <p className="mt-6">
            Concept, Design &amp; Engineering by Alfin Yudistira (@alvyxr) ·{' '}
            <a
              className="underline"
              href="https://github.com/alfinyudistira"
              target="_blank"
              rel="noreferrer"
            >
              GitHub
            </a>
          </p>
          <button type="button" onClick={about} className="chip mt-4">
            Tentang Eksperimen Ini
          </button>
        </footer>
      </div>
    </MotionConfig>
  );
}
