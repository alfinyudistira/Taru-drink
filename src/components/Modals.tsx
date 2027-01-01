import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ReactElement,
} from 'react';
import { ArrowDown, ArrowUp, Trash2, X } from 'lucide-react';
import { variants } from '../data/variants';
import { canSrc } from '../data/assets';
import { BUNDLE_SIZE, priceBreakdown, rp, type Shared } from './Shared';

/* ============================================================
   Constants
   ============================================================ */
export type ModalName = 'search' | 'box' | 'about' | null;

const TITLES: Record<Exclude<ModalName, null>, string> = {
  search: 'Cari varian & bahan',
  box: 'Kotak & favorit',
  about: 'Tentang eksperimen ini',
};

const SUGGESTIONS = ['pandan', 'jahe', 'kopi', 'kayu manis'] as const;

const RECENT_KEY = 'taru-search-recent';
const MAX_RECENT = 5;

type Variant = (typeof variants)[number];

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
  window.scrollTo({
    top: 0,
    behavior: prefersReducedMotion() ? 'auto' : 'smooth',
  });
}

function scrollToCatalog() {
  const el = document.getElementById('varian');
  el?.scrollIntoView({
    behavior: prefersReducedMotion() ? 'auto' : 'smooth',
    block: 'start',
  });
}

function loadRecent(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_KEY);
    if (!raw) return [];
    const arr: unknown = JSON.parse(raw);
    if (!Array.isArray(arr)) return [];
    return arr
      .filter((x): x is string => typeof x === 'string' && x.length > 0)
      .slice(0, MAX_RECENT);
  } catch {
    return [];
  }
}

function saveRecent(q: string): void {
  const trimmed = q.trim();
  if (!trimmed) return;
  try {
    const prev = loadRecent().filter(
      (x) => x.toLowerCase() !== trimmed.toLowerCase(),
    );
    const next = [trimmed, ...prev].slice(0, MAX_RECENT);
    localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {
    /* storage blocked - ignore */
  }
}

/**
 * Score match relevance:
 * 100 = exact, 70 = prefix, 55 = word boundary, 35 = substring.
 */
function scoreField(text: string, query: string): number {
  if (!query) return 1;
  const h = text.toLowerCase();
  const q = query.toLowerCase();
  if (h === q) return 100;
  if (h.startsWith(q)) return 70;
  if (h.includes(' ' + q) || h.includes('-' + q)) return 55;
  if (h.includes(q)) return 35;
  return 0;
}

/**
 * Score highest relevant field in a variant.
 * Field weights: name > blend > note/parts > tags > bits.
 */
function scoreVariant(v: Variant, query: string): number {
  if (!query) return 1;
  let best = 0;
  const tryField = (text: string, weight: number) => {
    const s = scoreField(text, query) * weight;
    if (s > best) best = s;
  };
  tryField(v.name, 1.5);
  tryField(v.blend, 1.2);
  tryField(v.note, 1.0);
  v.parts.forEach((p) => tryField(p, 1.0));
  (v.tags ?? []).forEach((t) => tryField(t, 0.8));
  v.bits.flat().forEach((b) => tryField(b, 0.6));
  return best;
}

/* ============================================================
   Highlight — wrap every match in <mark>
   ============================================================ */
function Highlight({ text, q }: { text: string; q: string }): ReactElement {
  const query = q.trim();
  if (!query) return <>{text}</>;

  const lower = text.toLowerCase();
  const lowerQ = query.toLowerCase();
  const parts: ReactElement[] = [];
  let cursor = 0;
  let key = 0;

  while (cursor < text.length) {
    const idx = lower.indexOf(lowerQ, cursor);
    if (idx === -1) {
      parts.push(<span key={`t-${key++}`}>{text.slice(cursor)}</span>);
      break;
    }
    if (idx > cursor) {
      parts.push(<span key={`t-${key++}`}>{text.slice(cursor, idx)}</span>);
    }
    parts.push(
      <mark
        key={`m-${key++}`}
        className="rounded bg-[var(--accent)]/30 px-0.5 text-current"
      >
        {text.slice(idx, idx + query.length)}
      </mark>,
    );
    cursor = idx + query.length;
  }

  return <>{parts}</>;
}

/* ============================================================
   Props
   ============================================================ */
export interface ModalProps extends Shared {
  name: ModalName;
  close: () => void;
  toast: string;
  /** Optional — bila disediakan, tampilkan CTA Checkout di tab box. */
  onCheckout?: () => void;
}

/* ============================================================
   Component
   ============================================================ */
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
  onCheckout,
}: ModalProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const prevFocusRef = useRef<HTMLElement | null>(null);
  const rawId = useId();
  const idPrefix = rawId.replace(/[^a-zA-Z0-9]/g, '');
  const titleId = `${idPrefix}-title`;

  const [q, setQ] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const [recents, setRecents] = useState<string[]>(() => loadRecent());

  /* ---------------- Open / close dialog ---------------- */

  useEffect(() => {
    const d = ref.current;
    if (!d) return;

    if (name && !d.open) {
      // Capture previous focus for return-on-close
      const active = document.activeElement;
      if (active instanceof HTMLElement && !d.contains(active)) {
        prevFocusRef.current = active;
      }

      setQ('');
      setActiveIndex(0);
      setRecents(loadRecent());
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

  /* ---------------- Focus return on close ---------------- */

  useEffect(() => {
    if (name) return;
    const el = prevFocusRef.current;
    prevFocusRef.current = null;
    if (!el) return;
    requestAnimationFrame(() => {
      if (el.isConnected) {
        try {
          el.focus();
        } catch {
          /* ignore */
        }
      }
    });
  }, [name]);

  /* ---------------- `/` shortcut to focus search ---------------- */

  useEffect(() => {
    if (name !== 'search') return;
    const handler = (e: KeyboardEvent) => {
      if (e.key !== '/') return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }
      e.preventDefault();
      inputRef.current?.focus({ preventScroll: true });
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [name]);

  /* ---------------- Search: scored + sorted ---------------- */

  const found = useMemo(() => {
    const query = q.trim().toLowerCase();
    if (!query) {
      return variants.map((v, i) => ({ v, i, score: 1 }));
    }
    return variants
      .map((v, i) => ({ v, i, score: scoreVariant(v, query) }))
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score);
  }, [q]);

  useEffect(() => {
    setActiveIndex(0);
  }, [q]);

  useEffect(() => {
    if (name !== 'search' || found.length === 0) return;
    const el = document.getElementById(`${idPrefix}-result-${activeIndex}`);
    el?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex, found.length, name, idPrefix]);

  const handlePickSearch = useCallback(
    (foundIdx: number) => {
      const pick = found[foundIdx];
      if (!pick) return;
      saveRecent(q);
      setRecents(loadRecent());
      select(pick.i);
      close();
      scrollToHero();
    },
    [found, q, select, close],
  );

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
        handlePickSearch(activeIndex);
      }
    },
    [found, activeIndex, handlePickSearch],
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

  const moveBoxSlot = useCallback(
    (from: number, to: number) => {
      setBox((prev) => {
        if (from === to) return prev;
        if (from < 0 || to < 0 || from >= prev.length || to >= prev.length) {
          return prev;
        }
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

  const goToCatalog = useCallback(() => {
    close();
    requestAnimationFrame(() => scrollToCatalog());
  }, [close]);

  const handleCheckout = useCallback(() => {
    if (!onCheckout) return;
    onCheckout();
    close();
  }, [onCheckout, close]);

  /* ---------------- Row renderer ---------------- */

  const renderVariantRow = (
    variantIndex: number,
    opts?: {
      onRemove?: () => void;
      onPick?: () => void;
      id?: string;
      active?: boolean;
      highlight?: string;
    },
  ) => {
    const v = variants[variantIndex];
    if (!v) return null;

    const qStr = opts?.highlight ?? '';
    const handlePick = opts?.onPick ?? (() => selectAndClose(variantIndex));

    return (
      <div
        key={`${opts?.id ?? 'row'}-${v.id}`}
        id={opts?.id}
        className={`flex min-h-14 w-full items-center gap-2 rounded-xl border p-2 transition-colors ${
          opts?.active
            ? 'border-current/60 bg-current/10 ring-2 ring-[var(--accent)]/40'
            : 'border-current/20'
        }`}
      >
        <button
          type="button"
          onClick={handlePick}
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
            <b className="block text-base">
              <Highlight text={v.name} q={qStr} />
            </b>
            <span className="text-sm">
              <Highlight text={v.blend} q={qStr} />
            </span>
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
        {/* Sticky header — tetap terlihat saat list scroll */}
        <div className="sticky top-0 z-10 -mx-5 -mt-5 flex items-center justify-between gap-3 bg-[var(--bg)] px-5 pb-3 pt-5">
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

        {toast && (
          <p role="status" className="text-sm font-semibold">
            {toast}
          </p>
        )}

        {/* ==================== SEARCH ==================== */}
        {name === 'search' && (
          <>
            <div className="relative">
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
                className="min-h-11 w-full rounded-xl border border-current/30 bg-transparent px-4 pr-10 text-base"
              />
              {q && (
                <button
                  type="button"
                  onClick={() => {
                    setQ('');
                    inputRef.current?.focus({ preventScroll: true });
                  }}
                  aria-label="Hapus pencarian"
                  className="absolute right-2 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-full hover:bg-current/10"
                >
                  <X size={14} />
                </button>
              )}
            </div>

            {/* Recent searches saat query kosong */}
            {q === '' && recents.length > 0 && (
              <div className="grid gap-1">
                <div className="flex items-center justify-between">
                  <p className="text-[11px] font-semibold uppercase tracking-wider opacity-70">
                    Pencarian terakhir
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      try {
                        localStorage.removeItem(RECENT_KEY);
                      } catch {
                        /* ignore */
                      }
                      setRecents([]);
                    }}
                    className="text-[10px] underline opacity-60 hover:opacity-100"
                  >
                    Hapus
                  </button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {recents.map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setQ(r)}
                      className="rounded-full border border-current/25 px-3 py-1 text-xs hover:bg-current/10"
                    >
                      {r}
                    </button>
                  ))}
                </div>
              </div>
            )}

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
                  highlight: q,
                  onPick: () => handlePickSearch(idx),
                }),
              )}
            </div>

            {found.length === 0 && (
              <div className="grid gap-2">
                <p className="text-sm">
                  Tidak ada yang cocok. Coba kata kunci ini:
                </p>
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

        {/* ==================== BOX ==================== */}
        {name === 'box' && (
          <>
            <div className="rounded-xl border border-current/20 p-3 text-sm">
              <p className="flex justify-between gap-2">
                <span>
                  Tasting Box {box.length}/{BUNDLE_SIZE} (Estimasi Demo)
                </span>
                <b className="tabular-nums">{rp(breakdown.total)}</b>
              </p>
              {breakdown.savings > 0 && (
                <p className="mt-1 text-xs opacity-80">
                  Hemat {rp(breakdown.savings)} dengan paket {BUNDLE_SIZE}{' '}
                  kaleng.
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
                        className="flex items-center justify-between gap-2 rounded-xl border border-current/20 px-3 py-2"
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <img
                            src={canSrc(v.id)}
                            alt=""
                            decoding="async"
                            loading="lazy"
                            className="can-thumb h-10 shrink-0"
                          />
                          <span className="truncate text-sm font-medium">
                            Slot {idx + 1} · {v.name}
                          </span>
                        </div>
                        <div className="flex shrink-0 items-center gap-0.5">
                          <button
                            type="button"
                            onClick={() => moveBoxSlot(idx, idx - 1)}
                            disabled={idx === 0}
                            aria-label={`Naikkan ${v.name} ke slot ${idx}`}
                            className="grid h-9 w-9 place-items-center rounded-lg hover:bg-current/10 disabled:opacity-30 disabled:hover:bg-transparent"
                          >
                            <ArrowUp size={14} />
                          </button>
                          <button
                            type="button"
                            onClick={() => moveBoxSlot(idx, idx + 1)}
                            disabled={idx === box.length - 1}
                            aria-label={`Turunkan ${v.name} ke slot ${idx + 2}`}
                            className="grid h-9 w-9 place-items-center rounded-lg hover:bg-current/10 disabled:opacity-30 disabled:hover:bg-transparent"
                          >
                            <ArrowDown size={14} />
                          </button>
                          <button
                            type="button"
                            onClick={() => removeBoxAt(idx)}
                            aria-label={`Keluarkan ${v.name} dari slot ${idx + 1}`}
                            className="grid h-9 w-9 place-items-center rounded-lg hover:bg-current/10"
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={clearBox}
                    className="rounded-full border border-current/30 px-4 py-2 text-xs font-medium hover:bg-current/10"
                  >
                    Kosongkan kotak
                  </button>
                  {onCheckout && (
                    <button
                      type="button"
                      onClick={handleCheckout}
                      className="cta ml-auto"
                    >
                      Checkout · {rp(breakdown.total)}
                    </button>
                  )}
                </div>
              </>
            ) : (
              <div className="grid gap-2">
                <p className="text-sm">Kotak masih kosong.</p>
                <button
                  type="button"
                  onClick={goToCatalog}
                  className="self-start rounded-full border border-current/30 px-4 py-2 text-xs font-medium hover:bg-current/10"
                >
                  Jelajahi katalog →
                </button>
              </div>
            )}

            <h3 className="mt-2 font-serif text-lg">
              Favorit{fav.length > 0 && ` (${fav.length})`}
            </h3>
            {fav.length > 0 ? (
              <div className="grid gap-2">
                {variants.map((v, i) =>
                  fav.includes(v.id)
                    ? renderVariantRow(i, { onRemove: () => removeFav(v.id) })
                    : null,
                )}
              </div>
            ) : (
              <p className="text-sm">
                Belum ada favorit. Ketuk ikon hati di katalog.
              </p>
            )}
          </>
        )}

        {/* ==================== ABOUT ==================== */}
        {name === 'about' && (
          <p className="text-sm leading-relaxed">
            Situs ini adalah Personal UI &amp; Motion Concept Showcase oleh Alfin
            Yudistira (@alvyxr). TARU bukan brand komersial, dan harga hanya
            simulasi.{' '}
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
