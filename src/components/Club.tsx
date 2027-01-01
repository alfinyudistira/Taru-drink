import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, Copy, Search, X } from 'lucide-react';
import { getVariantById } from '../data/variants';
import {
  loadCustomer,
  loadInventory,
  loadWishlist,
  removeWishlist,
  restock,
  REWARDS,
  saveCustomer,
} from '../services/club';
import { loadLoyalty } from '../services/orders';
import { clearAllStorage } from '../services/storage';
import { isLowStock, isOutOfStock, type VariantId } from '../types/domain';
import { Bit } from './Bit';
import { countBotanicals, renderBotanical } from './Botanicals';

/* ============================================================
   Constants
   ============================================================ */
const LABELS = ['Nama', 'Telepon', 'Email', 'Alamat', 'Kota', 'Kode pos'] as const;

const FIELD_CLASS =
  'min-h-11 rounded-xl border border-current/30 bg-transparent px-3 text-sm';

const COPY_FEEDBACK_MS = 1_800;
const UNDO_RESTOCK_MS = 5_000;
const RESTOCK_STEP = 12;

// Samakan dengan TIER_SPROUT / TIER_BOTANICAL di src/services/orders.ts
const TIER_SPROUT = 50;
const TIER_BOTANICAL = 150;

const TIER_STYLES: Record<string, string> = {
  seedling: 'bg-emerald-700/20 text-emerald-100 border-emerald-600/40',
  sprout: 'bg-lime-500/20 text-lime-100 border-lime-500/40',
  botanical: 'bg-amber-400/20 text-amber-100 border-amber-400/40',
};

function tierClass(tier: string): string {
  return (
    TIER_STYLES[tier.toLowerCase()] ??
    'bg-current/10 text-current border-current/30'
  );
}

/* ============================================================
   Props
   ============================================================ */
interface PanelProps {
  setToast: (t: string) => void;
}

/* ============================================================
   Club — Profil, Level, Hadiah, Wishlist
   ============================================================ */
export function Club({ setToast }: PanelProps) {
  const c = loadCustomer();
  const [f, setF] = useState<string[]>(() => [
    c?.name ?? '',
    c?.phone ?? '',
    c?.email ?? '',
    c?.address?.street ?? '',
    c?.address?.city ?? '',
    c?.address?.postalCode ?? '',
  ]);
  const initialRef = useRef(f.join('\u0000'));

  const [loyalty, setLoyalty] = useState(loadLoyalty);
  const [wish, setWish] = useState(loadWishlist);
  const [confirmReset, setConfirmReset] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState('');

  const isMaxTier = loyalty.totalEarned >= TIER_BOTANICAL;
  const goal = loyalty.totalEarned < TIER_SPROUT ? TIER_SPROUT : TIER_BOTANICAL;
  const pct = Math.min(100, Math.round((loyalty.totalEarned / goal) * 100));
  const nextTier = loyalty.totalEarned < TIER_SPROUT ? 'sprout' : 'botanical';
  const remaining = Math.max(0, goal - loyalty.totalEarned);

  const isDirty = useMemo(
    () => f.join('\u0000') !== initialRef.current,
    [f],
  );

  const sortedRewards = useMemo(() => {
    return [...REWARDS].sort((a, b) => {
      const aUnlocked = a.pointsCost <= loyalty.points ? 0 : 1;
      const bUnlocked = b.pointsCost <= loyalty.points ? 0 : 1;
      if (aUnlocked !== bUnlocked) return aUnlocked - bUnlocked;
      return a.pointsCost - b.pointsCost;
    });
  }, [loyalty.points]);

  const copyUrl = useCallback(
    (id: string) => {
      const url = `${location.origin}${location.pathname}#${id}`;
      const clip = navigator.clipboard;
      if (!clip) {
        setToast(url);
        return;
      }
      void clip
        .writeText(url)
        .then(() => {
          setCopiedId(id);
          setToast('Tautan disalin');
          window.setTimeout(
            () => setCopiedId((cur) => (cur === id ? null : cur)),
            COPY_FEEDBACK_MS,
          );
        })
        .catch(() => setToast(url));
    },
    [setToast],
  );

  // Permanen: hapus langsung dari localStorage lewat club.ts
  const handleRemoveWish = useCallback(
    (variantId: VariantId) => {
      const next = removeWishlist(variantId);
      setWish(next);
      setToast('Dihapus dari wishlist');
      setAnnouncement('Item dihapus dari wishlist');
    },
    [setToast],
  );

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isDirty) return;

    const ok = saveCustomer(
      f[0] ?? '',
      f[1] ?? '',
      f[2] ?? '',
      f[3] ?? '',
      f[4] ?? '',
      f[5] ?? '',
    );
    if (ok) {
      initialRef.current = f.join('\u0000');
      setToast('Profil disimpan');
      setAnnouncement('Profil tersimpan');
    } else {
      setToast('Gagal menyimpan');
    }
  };

  const doReset = () => {
    clearAllStorage();
    try {
      localStorage.removeItem('taru-box');
      localStorage.removeItem('taru-fav');
    } catch {
      /* diblokir */
    }
    window.location.reload();
  };

  useEffect(() => {
    if (!confirmReset) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setConfirmReset(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [confirmReset]);

  useEffect(() => {
    const refresh = () => setLoyalty(loadLoyalty());
    window.addEventListener('focus', refresh);
    return () => window.removeEventListener('focus', refresh);
  }, []);

  return (
    <div className="grid gap-3 text-sm">
      <p role="status" aria-live="polite" className="sr-only">
        {announcement}
      </p>

      {/* ============ Level & progress ============ */}
      <div>
        <p className="flex items-center justify-between gap-2 tabular-nums">
          <span className="flex items-center gap-2">
            Level{' '}
            <b
              className={`rounded-full border px-2 py-0.5 text-xs capitalize ${tierClass(loyalty.tier)}`}
            >
              {loyalty.tier}
            </b>
          </span>
          <span className="text-xs opacity-80">
            {loyalty.totalEarned}/{goal} poin
          </span>
        </p>
        <div
          role="progressbar"
          aria-valuenow={Math.min(goal, loyalty.totalEarned)}
          aria-valuemin={0}
          aria-valuemax={goal}
          aria-label="Progres level klub TARU"
          className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-current/15"
        >
          <div
            className="h-full origin-left rounded-full bg-accent transition-transform duration-500"
            style={{ transform: `scaleX(${pct / 100})` }}
          />
        </div>
        <p className="mt-1 flex justify-between gap-2 text-xs opacity-75">
          <span>
            {isMaxTier
              ? 'Level tertinggi tercapai'
              : `${remaining} poin lagi ke level ${nextTier}`}
          </span>
          <span className="tabular-nums">Poin aktif: {loyalty.points}</span>
        </p>
        <p className="mt-1 text-xs opacity-70">
          Poin masuk otomatis saat pesanan simulasi mencapai status Selesai.
        </p>
      </div>

      {/* ============ Rewards ============ */}
      <h3 className="font-serif text-lg">Hadiah (tukar saat checkout)</h3>
      <div className="grid gap-2">
        {sortedRewards.map((r, i) => {
          const unlocked = loyalty.points >= r.pointsCost;
          const missing = Math.max(0, r.pointsCost - loyalty.points);
          const progress = Math.min(100, (loyalty.points / r.pointsCost) * 100);
          const botCount = countBotanicals('kala') || 1;

          return (
            <div
              key={r.id}
              className={`flex items-start gap-3 rounded-xl border px-3 py-2 transition-colors ${
                unlocked
                  ? 'border-current/30 bg-current/5'
                  : 'border-current/15'
              }`}
            >
              <span className="h-8 w-8 shrink-0">
                {renderBotanical('kala', i % botCount)}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <p className="font-medium">{r.name}</p>
                  {unlocked && (
                    <span className="rounded-full bg-current/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider">
                      Siap
                    </span>
                  )}
                </div>
                <p className="text-xs tabular-nums opacity-75">
                  {r.pointsCost} poin ·{' '}
                  {unlocked ? 'Bisa ditukar sekarang' : `kurang ${missing} poin`}
                </p>
                <div
                  className="mt-1.5 h-1 overflow-hidden rounded-full bg-current/10"
                  aria-hidden="true"
                >
                  <div
                    className="h-full origin-left rounded-full bg-accent transition-transform duration-500"
                    style={{ transform: `scaleX(${progress / 100})` }}
                  />
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* ============ Wishlist ============ */}
      <h3 className="font-serif text-lg">Wishlist ({wish.length})</h3>
      {wish.length === 0 ? (
        <div className="rounded-xl border border-dashed border-current/30 p-4 text-center text-xs opacity-80">
          Ketuk ikon hati di katalog untuk menambah wishlist.
        </div>
      ) : (
        <div className="grid gap-2">
          {wish.map((w) => {
            const label = getVariantById(w.variantId)?.name ?? w.variantId;
            return (
              <div
                key={w.variantId}
                className="flex items-center gap-2 rounded-xl border border-current/15 px-3 py-2"
              >
                <div className="flex shrink-0 items-center gap-0.5">
                  {Array.from(
                    { length: countBotanicals(w.variantId) },
                    (_, i) => (
                      <span key={i} className="h-6 w-6">
                        <Bit id={w.variantId} index={i} lazy />
                      </span>
                    ),
                  )}
                </div>
                <span className="min-w-0 flex-1 truncate text-xs">
                  {label} · {new Date(w.addedAt).toLocaleDateString('id-ID')}
                </span>
                <button
                  type="button"
                  aria-label={`Salin tautan varian ${label}`}
                  title="Salin tautan"
                  className="grid h-8 w-8 shrink-0 place-items-center rounded opacity-70 transition-opacity hover:opacity-100"
                  onClick={() => copyUrl(w.variantId)}
                >
                  {copiedId === w.variantId ? (
                    <Check size={14} aria-hidden="true" />
                  ) : (
                    <Copy size={14} aria-hidden="true" />
                  )}
                </button>
                <button
                  type="button"
                  aria-label={`Hapus ${label} dari wishlist`}
                  title="Hapus dari wishlist"
                  className="grid h-8 w-8 shrink-0 place-items-center rounded opacity-70 transition-opacity hover:opacity-100"
                  onClick={() => handleRemoveWish(w.variantId)}
                >
                  <X size={14} aria-hidden="true" />
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* ============ Profil form ============ */}
      <form className="grid gap-2" onSubmit={onSubmit}>
        <h3 className="font-serif text-lg">Profil (boleh data palsu)</h3>
        {LABELS.map((label, i) => (
          <input
            key={label}
            aria-label={label}
            placeholder={label}
            required={i < 2}
            type={i === 2 ? 'email' : i === 1 ? 'tel' : 'text'}
            className={FIELD_CLASS}
            value={f[i] ?? ''}
            onChange={(e) =>
              setF((p) => p.map((x, k) => (k === i ? e.target.value : x)))
            }
          />
        ))}
        <button
          type="submit"
          className="cta disabled:opacity-40"
          disabled={!isDirty}
        >
          {isDirty ? 'Simpan profil' : 'Profil tersimpan'}
        </button>
      </form>

      {/* ============ Reset data ============ */}
      {confirmReset ? (
        <div className="rounded-xl border border-current/30 bg-current/5 p-3 text-xs">
          <p className="mb-2 font-semibold">
            Hapus semua data TARU di browser ini? Tidak bisa dibatalkan.
          </p>
          <div className="flex gap-2">
            <button type="button" className="chip" onClick={doReset}>
              Ya, hapus semua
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
          className="w-fit text-xs underline opacity-75"
          onClick={() => setConfirmReset(true)}
        >
          Reset semua data
        </button>
      )}
    </div>
  );
}

/* ============================================================
   Stock — Panel dapur (demo)
   ============================================================ */
interface UndoEntry {
  id: string;
  name: string;
}

export function Stock({ setToast }: PanelProps) {
  const [list, setList] = useState(loadInventory);
  const [query, setQuery] = useState('');
  const [undo, setUndo] = useState<UndoEntry | null>(null);
  const [announcement, setAnnouncement] = useState('');

  const undoTimeoutRef = useRef<number | undefined>(undefined);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const base = q ? list.filter((s) => s.name.toLowerCase().includes(q)) : list;
    return [...base].sort((a, b) => {
      const rank = (s: typeof a) =>
        isOutOfStock(s) ? 0 : isLowStock(s) ? 1 : 2;
      return rank(a) - rank(b);
    });
  }, [list, query]);

  const summary = useMemo(
    () => ({
      total: list.length,
      low: list.filter((s) => isLowStock(s) && !isOutOfStock(s)).length,
      out: list.filter((s) => isOutOfStock(s)).length,
    }),
    [list],
  );

  useEffect(() => {
    return () => {
      if (undoTimeoutRef.current) window.clearTimeout(undoTimeoutRef.current);
    };
  }, []);

  const handleRestock = useCallback(
    (id: string) => {
      const target = list.find((s) => s.id === id);
      if (!target) return;

      restock(id, RESTOCK_STEP);
      setList(loadInventory());
      setUndo({ id, name: target.name });
      setAnnouncement(`${target.name} ditambah ${RESTOCK_STEP}.`);
      setToast(`${target.name} +${RESTOCK_STEP}`);

      if (undoTimeoutRef.current) window.clearTimeout(undoTimeoutRef.current);
      undoTimeoutRef.current = window.setTimeout(() => {
        setUndo(null);
        undoTimeoutRef.current = undefined;
      }, UNDO_RESTOCK_MS);
    },
    [list, setToast],
  );

  // Permanen: kurangi kembali stok di localStorage memakai delta negatif
  const handleUndo = useCallback(() => {
    if (!undo) return;
    if (undoTimeoutRef.current) {
      window.clearTimeout(undoTimeoutRef.current);
      undoTimeoutRef.current = undefined;
    }

    restock(undo.id, -RESTOCK_STEP);
    setList(loadInventory());
    setToast(`Restock ${undo.name} dibatalkan`);
    setAnnouncement(`Restock ${undo.name} dibatalkan`);
    setUndo(null);
  }, [undo, setToast]);

  return (
    <div className="grid gap-2 text-sm">
      <p role="status" aria-live="polite" className="sr-only">
        {announcement}
      </p>

      <div className="flex items-center justify-between gap-2">
        <p className="text-xs opacity-75">Panel dapur (demo)</p>
        <p className="text-xs tabular-nums opacity-75">
          {summary.total} item
          {summary.low > 0 && (
            <span className="text-amber-500"> · {summary.low} menipis</span>
          )}
          {summary.out > 0 && (
            <span className="text-red-500"> · {summary.out} habis</span>
          )}
        </p>
      </div>

      <div className="relative">
        <Search
          size={14}
          aria-hidden="true"
          className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 opacity-60"
        />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Cari bahan…"
          aria-label="Cari bahan"
          className={`${FIELD_CLASS} w-full pl-9`}
        />
      </div>

      {undo && (
        <div
          role="status"
          className="flex items-center justify-between gap-2 rounded-xl border border-current/20 bg-current/5 px-3 py-2 text-xs"
        >
          <span>
            <b>{undo.name}</b> ditambah {RESTOCK_STEP}.
          </span>
          <button type="button" className="chip" onClick={handleUndo}>
            Urungkan
          </button>
        </div>
      )}

      {filtered.length === 0 && (
        <p className="rounded-xl border border-dashed border-current/30 p-4 text-center text-xs opacity-80">
          {query ? `Tidak ada bahan yang cocok dengan "${query}".` : 'Belum ada bahan.'}
        </p>
      )}

      {filtered.map((s) => (
        <div
          key={s.id}
          className={`flex items-center gap-2 rounded-xl border px-3 py-2 ${
            isOutOfStock(s)
              ? 'border-red-500/30 bg-red-500/5'
              : isLowStock(s)
                ? 'border-amber-500/30 bg-amber-500/5'
                : 'border-current/15'
          }`}
        >
          <span className="min-w-0 flex-1 tabular-nums">
            <span className="block truncate">
              {s.name}: <b>{s.stock}</b> {s.unit}
            </span>
            {(isOutOfStock(s) || isLowStock(s)) && (
              <span
                className={`text-[11px] ${
                  isOutOfStock(s) ? 'text-red-500' : 'text-amber-500'
                }`}
              >
                {isOutOfStock(s) ? 'Stok habis' : 'Stok menipis'}
              </span>
            )}
          </span>
          <button
            type="button"
            className="chip ml-auto shrink-0"
            aria-label={`Tambah stok ${s.name} ${RESTOCK_STEP}`}
            onClick={() => handleRestock(s.id)}
          >
            +{RESTOCK_STEP}
          </button>
        </div>
      ))}
    </div>
  );
}
