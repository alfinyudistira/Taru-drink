import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Trash2, X } from 'lucide-react';
import { variants } from '../data/variants';
import { canSrc } from '../data/assets';
import { BUNDLE_SIZE, priceBreakdown, rp, type Shared } from './Shared';

export type ModalName = 'search' | 'box' | 'about' | null;

const TITLES: Record<Exclude<ModalName, null>, string> = {
  search: 'Cari varian & bahan',
  box: 'Kotak & favorit',
  about: 'Tentang eksperimen ini',
};

const SUGGESTIONS = ['pandan', 'jahe', 'kopi', 'kayu manis'] as const;

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

function scrollToHero() {
  window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
}

export interface ModalProps extends Shared {
  name: ModalName;
  close: () => void;
  toast: string;
}

export function Modal({
  name,
  close,
  box,
  setBox,
  fav,
  setFav,
  select,
  setToast,
  toast,
}: ModalProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const rawId = useId();
  const idPrefix = rawId.replace(/[^a-zA-Z0-9]/g, '');
  const titleId = `${idPrefix}-title`;

  const [q, setQ] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);

  /* ---------------- Open / close dialog ---------------- */

  useEffect(() => {
    const d = ref.current;
    if (!d) return;

    if (name && !d.open) {
      setQ('');
      setActiveIndex(0);
      d.showModal();
      if (name === 'search') {
        requestAnimationFrame(() => {
          inputRef.current?.focus({ preventScroll: true });
        });
      }
    } else if (!name && d.open) {
      d.close();
    }
  }, [name]);

  /* ---------------- Search ---------------- */

  const found = useMemo(() => {
    const query = q.trim().toLowerCase();
    return variants
      .map((v, i) => ({ v, i }))
      .filter(({ v }) => {
        if (!query) return true;
        const haystack = [
          v.name,
          v.blend,
          v.note,
          ...v.parts,
          ...(v.tags ?? []),  // ← FIX: guard untuk tags opsional
          ...v.bits.flat(),
        ]
          .join(' ')
          .toLowerCase();
        return haystack.includes(query);
      });
  }, [q]);

  // Reset activeIndex saat query berubah
  useEffect(() => {
    setActiveIndex(0);
  }, [q]);

  // Scroll active row ke view saat navigasi keyboard
  useEffect(() => {
    if (name !== 'search' || found.length === 0) return;
    const el = document.getElementById(`${idPrefix}-result-${activeIndex}`);
    el?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex, found.length, name, idPrefix]);

  const handleSearchKey = useCallback(
    (e: React.KeyboardEvent<HTMLInputElement>) => {
      if (found.length === 0) return;
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIndex((prev) => (prev + 1) % found.length);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex((prev) => (prev - 1 + found.length) % found.length);
      } else if (e.key === 'Enter') {
        e.preventDefault();
        const pick = found[activeIndex];
        if (pick) {
          select(pick.i);
          close();
          scrollToHero();
        }
      }
    },
    [found, activeIndex, select, close],
  );

  /* ---------------- Box helpers ---------------- */

  const breakdown = useMemo(() => priceBreakdown(box.length), [box.length]);

  const removeBoxAt = useCallback(
    (index: number) => {
      setBox((prev) => prev.filter((_, k) => k !== index));
      setToast('Item dikeluarkan dari kotak');
    },
    [setBox, setToast],
  );

  const clearBox = useCallback(() => {
    if (box.length === 0) return;
    setBox([]);
    setToast('Kotak dikosongkan');
  }, [box.length, setBox, setToast]);

  const removeFav = useCallback(
    (id: string) => {
      setFav((prev) => prev.filter((item) => item !== id));
      setToast('Favorit dihapus');
    },
    [setFav, setToast],
  );

  const selectAndClose = useCallback(
    (i: number) => {
      select(i);
      close();
      scrollToHero();
    },
    [select, close],
  );

  /* ---------------- Row renderer ---------------- */

  const renderVariantRow = (
    i: number,
    opts?: { onRemove?: () => void; id?: string; active?: boolean },
  ) => {
    const v = variants[i];
    if (!v) return null;

    return (
      <div
        key={`${opts?.id ?? 'row'}-${v.id}`}
        id={opts?.id}
        className={`flex min-h-14 w-full items-center gap-2 rounded-xl border p-2 transition-colors ${
          opts?.active ? 'border-current/60 bg-current/10' : 'border-current/20'
        }`}
      >
        <button
          type="button"
          onClick={() => selectAndClose(i)}
          className="flex flex-1 items-center gap-3 p-1 text-left"
        >
          <img
            src={canSrc(v.id)}
            alt=""
            decoding="async"
            loading="lazy"
            className="can-thumb h-14 shrink-0"
          />
          <span>
            <b className="block text-base">{v.name}</b>
            <span className="text-sm">{v.blend}</span>
          </span>
        </button>

        {opts?.onRemove && (
          <button
            type="button"
            onClick={opts.onRemove}
            aria-label={`Hapus ${v.name}`}
            className="grid h-10 w-10 shrink-0 place-items-center rounded-lg hover:bg-current/10"
          >
            <Trash2 size={16} />
          </button>
        )}
      </div>
    );
  };

  /* ---------------- Render ---------------- */

  return (
    <dialog
      ref={ref}
      onClose={close}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
      data-lenis-prevent
      aria-labelledby={titleId}
    >
      <div className="grid gap-3 p-5">
        <div className="flex items-center justify-between gap-3">
          <h2 id={titleId} className="font-serif text-2xl">
            {name ? TITLES[name] : ''}
          </h2>
          <button
            type="button"
            onClick={close}
            aria-label="Tutup"
            className="grid h-11 w-11 shrink-0 place-items-center"
          >
            <X size={18} />
          </button>
        </div>

        <p role="status" className="text-sm font-semibold">{toast}</p>

        {name === 'search' && (
          <>
            <input
              ref={inputRef}
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={handleSearchKey}
              aria-label="Cari varian atau bahan"
              aria-activedescendant={
                found[activeIndex]
                  ? `${idPrefix}-result-${activeIndex}`
                  : undefined
              }
              aria-controls={`${idPrefix}-results`}
              placeholder="pandan, jahe, gula aren, kopi"
              className="min-h-11 rounded-xl border border-current/30 bg-transparent px-4 text-base"
            />

            <div
              id={`${idPrefix}-results`}
              role="listbox"
              aria-label="Hasil pencarian"
              className="grid gap-2"
            >
              {found.map((f, idx) =>
                renderVariantRow(f.i, {
                  id: `${idPrefix}-result-${idx}`,
                  active: idx === activeIndex,
                }),
              )}
            </div>

            {found.length === 0 && (
              <div className="grid gap-2">
                <p className="text-sm">Tidak ada yang cocok. Coba kata kunci ini:</p>
                <div className="flex flex-wrap gap-2">
                  {SUGGESTIONS.map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setQ(s)}
                      className="rounded-full border border-current/30 px-3 py-1 text-xs hover:bg-current/10"
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div aria-live="polite" className="sr-only">
              {found.length === 0
                ? 'Tidak ada hasil'
                : `${found.length} varian ditemukan`}
            </div>
          </>
        )}

        {name === 'box' && (
          <>
            <div className="rounded-xl border border-current/20 p-3 text-sm">
              <p className="flex justify-between gap-2">
                <span>
                  Tasting Box {box.length}/{BUNDLE_SIZE} (Estimasi Demo)
                </span>
                <b>{rp(breakdown.total)}</b>
              </p>
              {breakdown.savings > 0 && (
                <p className="mt-1 text-xs opacity-80">
                  Hemat {rp(breakdown.savings)} dengan paket {BUNDLE_SIZE} kaleng.
                </p>
              )}
            </div>

            {box.length > 0 ? (
              <>
                <div className="grid gap-2">
                  {box.map((id, idx) => {
                    const v = variants.find((item) => item.id === id);
                    if (!v) return null;
                    return (
                      <div
                        key={`${idx}-${id}`}
                        className="flex items-center justify-between gap-3 rounded-xl border border-current/20 px-3 py-2"
                      >
                        <div className="flex items-center gap-3">
                          <img
                            src={canSrc(v.id)}
                            alt=""
                            decoding="async"
                            loading="lazy"
                            className="can-thumb h-10 shrink-0"
                          />
                          <span className="text-sm font-medium">
                            Slot {idx + 1} · {v.name}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => removeBoxAt(idx)}
                          aria-label={`Keluarkan ${v.name} dari slot ${idx + 1}`}
                          className="grid h-9 w-9 place-items-center rounded-lg hover:bg-current/10"
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    );
                  })}
                </div>
                <button
                  type="button"
                  onClick={clearBox}
                  className="self-start rounded-full border border-current/30 px-4 py-2 text-xs font-medium hover:bg-current/10"
                >
                  Kosongkan kotak
                </button>
              </>
            ) : (
              <p className="text-sm">Kotak masih kosong.</p>
            )}

            <h3 className="mt-2 font-serif text-lg">Favorit</h3>
            {fav.length > 0 ? (
              <div className="grid gap-2">
                {variants.map((v, i) =>
                  fav.includes(v.id)
                    ? renderVariantRow(i, { onRemove: () => removeFav(v.id) })
                    : null,
                )}
              </div>
            ) : (
              <p className="text-sm">Belum ada favorit. Ketuk ikon hati di katalog.</p>
            )}
          </>
        )}

        {name === 'about' && (
          <p className="text-sm leading-relaxed">
            Situs ini adalah Personal UI &amp; Motion Concept Showcase oleh Alfin Yudistira
            (@alvyxr). TARU bukan brand komersial, dan harga hanya simulasi.{' '}
            <a
              className="underline"
              href="https://github.com/alfinyudistira"
              target="_blank"
              rel="noreferrer"
            >
              GitHub
            </a>
          </p>
        )}
      </div>
    </dialog>
  );
}
