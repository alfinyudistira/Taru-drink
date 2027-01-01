import { useCallback, useMemo, useState, type CSSProperties } from 'react';
import { MotionConfig, motion } from 'framer-motion';
import { Heart, X } from 'lucide-react';
import { isAvailable, isLowStock, isOutOfStock, variants, type VariantCategory } from '../data/variants';
import { stockOf } from '../services/club';
import type { VariantId } from '../types/domain';
import { canSrc } from '../data/assets';
import { Bit } from './Bit';
import { BUNDLE_SIZE, priceBreakdown, rp, type Shared } from './Shared';

const STEPS: readonly (readonly [title: string, desc: string])[] = [
  ['Seleksi botani', 'Kopi ceri, daun, dan rimpang dipilih saat aromanya penuh.'],
  ['Seduh dingin', 'Hingga 18 jam di suhu rendah, supaya rasa keluar pelan tanpa getir.'],
  ['Karbonasi mikro', 'Gelembung halus ditambahkan terakhir agar wangi tetap utuh.'],
];

const FILTERS: readonly (readonly [VariantCategory | 'all' | 'fav', string])[] = [
  ['all', 'Semua'], ['botanical-coffee', 'Kopi'], ['citrus-herbal', 'Sitrus & herbal'], ['spiced-root', 'Rempah'], ['fav', 'Favorit'],
];
const SLOTS = Array.from({ length: BUNDLE_SIZE }, (_, i) => i);
const VARIANT_BY_ID = new Map(variants.map((v) => [v.id, v] as const));

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

function scrollToHero() {
  window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
}

export interface SectionsProps extends Shared {
  about: () => void;
  customize: (id: VariantId) => void;
  orderBox: () => void;
}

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
  const v = variants[current] ?? variants[0];
  const breakdown = useMemo(() => priceBreakdown(box.length), [box.length]);

  const toggleFav = useCallback(
    (id: string) => {
      setFav((prev) =>
        prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
      );
    },
    [setFav],
  );

  const removeBoxAt = useCallback(
    (index: number) => {
      setBox((prev) => prev.filter((_, k) => k !== index));
      setToast('Item dikeluarkan dari kotak');
    },
    [setBox, setToast],
  );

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

        <section id="varian" className="wrap">
          <h2 className="h2 mb-8">Pilih kalengmu</h2>
          <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Filter varian">
            {FILTERS.map(([key, label]) => (
              <button key={key} type="button" className="chip" aria-pressed={filter === key} onClick={() => setFilter(key)}>{label}</button>
            ))}
          </div>
          {filter === 'fav' && fav.length === 0 && <p className="mb-4 text-sm">Belum ada favorit.</p>}
          <div className="flex snap-x snap-mandatory gap-4 overflow-x-auto pb-4 md:grid md:grid-cols-3">
            {variants.map((base, i) => {
              const x = { ...base, stock: stockOf(base.id) };
              const isFav = fav.includes(x.id);
              if (filter !== 'all' && (filter === 'fav' ? !isFav : x.category !== filter)) return null;
              return (
                <article
                  key={x.id}
                  className="card group w-[78%] shrink-0 snap-center md:w-auto"
                  style={{ background: x.bg, color: x.ink }}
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
                      select(i);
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
                      className="absolute left-2 top-6 w-20 -rotate-12 transition-transform duration-500 group-hover:-translate-y-3"
                    >
                      <Bit id={x.id} index={0} lazy />
                    </span>
                    <span
                      aria-hidden="true"
                      className="absolute bottom-4 right-3 w-16 rotate-12 transition-transform duration-500 group-hover:translate-y-2"
                    >
                      <Bit id={x.id} index={1} lazy />
                    </span>
                  </button>

                  <p className="mb-2 text-xs">
                    {x.tags?.join(' · ')}
                    {isOutOfStock(x) ? <b className="block">Stok habis</b> : isLowStock(x) && <b className="block">Stok menipis: {x.stock}</b>}
                  </p>
                  <button type="button" className="mb-2 min-h-11 text-sm underline" disabled={!isAvailable(x)} onClick={() => customize(x.id)}>Racik sendiri</button>

                  <div className="flex items-center justify-between gap-3">
                    <p className="text-sm">{x.blend}</p>
                    <button
                      type="button"
                      disabled={isBoxFull || !isAvailable(x)}
                      onClick={() => addId(x.id)}
                      className="chip shrink-0 disabled:opacity-40"
                      style={{
                        background: x.accent,
                        color: x.accentFg,
                        borderColor: x.accent,
                      }}
                    >
                      + Kotak
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        </section>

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

        <section id="kotak" className="wrap grid items-center gap-10 lg:grid-cols-2">
          <div>
            <h2 className="h2">Rakit kotak tiga kaleng</h2>
            <p className="mt-3 text-[var(--muted)]">
              Campur sesukamu. Kotak isi {BUNDLE_SIZE} lebih hemat.
            </p>
            <div className="mt-6 flex flex-wrap gap-2">
              {variants.map((x) => (
                <button
                  key={x.id}
                  type="button"
                  disabled={isBoxFull}
                  onClick={() => addId(x.id)}
                  className="chip disabled:opacity-40"
                >
                  + {x.name}
                </button>
              ))}
            </div>
          </div>
          <div>
            <div className="grid grid-cols-3 gap-3">
              {SLOTS.map((i) => {
                const id = box[i];
                const x = id ? VARIANT_BY_ID.get(id as VariantId) : undefined;
                return x ? (
                  <motion.button
                    key={`${i}-${x.id}`}
                    type="button"
                    initial={{ y: -16, opacity: 0 }}
                    animate={{ y: 0, opacity: 1 }}
                    onClick={() => removeBoxAt(i)}
                    aria-label={`Keluarkan ${x.name} dari slot ${i + 1}`}
                    className="relative aspect-[1/2]"
                  >
                    <img
                      src={canSrc(x.id)}
                      alt=""
                      loading="lazy"
                      decoding="async"
                      className="can-thumb h-full w-full object-contain"
                    />
                    <X size={14} className="absolute right-0 top-0" aria-hidden="true" />
                  </motion.button>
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
              <b>{rp(breakdown.total)}</b>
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
