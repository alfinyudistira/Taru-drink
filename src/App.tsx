import { BRAND } from './config';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import {
  AnimatePresence,
  motion,
  useMotionValue,
  useReducedMotion,
  useSpring,
} from 'framer-motion';
import {
  ChevronLeft,
  ChevronRight,
  Menu,
  Package,
  Redo2,
  Search,
  ShoppingBag,
  Undo2,
  X,
} from 'lucide-react';
import Lenis from 'lenis';
import { PRICE, formatIDR, isOutOfStock, variants } from './data/variants';
import { preloadCan } from './data/assets';
import { useCart } from './hooks/useCart';
import { stockOf, syncWishlist } from './services/club';
import { total as boxTotal } from './components/Shared';
import { createCartItemFromPreset, getItemByKey } from './services/cart';
import { Customizer } from './components/Customizer';
import { Shop, type ShopTab } from './components/Shop';
import type { CartItem, VariantId } from './types/domain';
import { useCurtain, type Geo, type Layer } from './hooks/useCurtain';
import { Front, Scene } from './components/Scene';
import { Fx } from './components/Fx';
import { Sections } from './components/Sections';
import { Modal, type ModalName } from './components/Modals';
import { Can } from './components/Can';

/* ============================================================
   Constants
   ============================================================ */
const MAX_HISTORY = 20;
const VALID_IDS = new Set<string>(variants.map((item) => item.id));

const SWIPE_HINT_KEY = 'taru-swipe-hint-seen';
const SWIPE_HINT_DURATION = 5_000;

const NAV_LINKS: readonly (readonly [label: string, id: string])[] = [
  ['Varian', 'varian'],
  ['Profil Rasa', 'rasa'],
  ['Rakit Kotak', 'kotak'],
] as const;

/* ============================================================
   Storage helpers
   ============================================================ */
const loadBox = (): string[] => {
  try {
    const x = JSON.parse(localStorage.getItem('taru-box') ?? '[]');
    return Array.isArray(x)
      ? x
          .filter(
            (item): item is string =>
              typeof item === 'string' && VALID_IDS.has(item),
          )
          .slice(0, 3)
      : [];
  } catch {
    return [];
  }
};

const loadFav = (): string[] => {
  try {
    const x = JSON.parse(localStorage.getItem('taru-fav') ?? '[]');
    return Array.isArray(x)
      ? x.filter(
          (item): item is string =>
            typeof item === 'string' && VALID_IDS.has(item),
        )
      : [];
  } catch {
    return [];
  }
};

const isEditableTarget = (target: EventTarget | null) => {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.isContentEditable ||
    target.tagName === 'INPUT' ||
    target.tagName === 'TEXTAREA' ||
    target.tagName === 'SELECT'
  );
};

const haptic = (ms = 6) => {
  try {
    navigator.vibrate?.(ms);
  } catch {
    /* tidak didukung */
  }
};

/* ============================================================
   Box history type
   ============================================================ */
interface BoxHistory {
  past: string[][];
  present: string[];
  future: string[][];
}

/* ============================================================
   AppContent
   ============================================================ */
function AppContent() {
  const reduce = !!useReducedMotion();
  const { layers, push, settle, cancel, go, jump } = useCurtain(
    variants.length,
    reduce,
  );
  const top = layers[layers.length - 1];
  const topIndex = top?.i ?? 0;
  const safeIndex =
    topIndex >= 0 && topIndex < variants.length ? topIndex : 0;
  const v = variants[safeIndex] ?? variants[0];

  const stage = useRef<HTMLElement>(null);
  const can = useRef<HTMLDivElement>(null);
  const drawerRef = useRef<HTMLElement>(null);
  const menuBtnRef = useRef<HTMLButtonElement>(null);
  const restoreFocusRef = useRef(true);
  const geo = useRef<Geo>({ w: 1, left: 0, right: 1 });
  const drag = useRef<{
    x: number;
    y: number;
    t: number;
    lock?: 'x' | 'y';
    l?: Layer;
    v: number;
    last: number;
  } | null>(null);
  const lenis = useRef<Lenis | null>(null);
  const storageWarnedRef = useRef(false);
  const firstAnnounce = useRef(true);
  /** Fix #3: guard prefetch agar hanya jalan sekali per sesi. */
  const triggeredRef = useRef(false);

  const [history, setHistory] = useState<BoxHistory>(() => ({
    past: [],
    present: loadBox(),
    future: [],
  }));
  const historyRef = useRef(history);
  historyRef.current = history;
  const box = history.present;

  const [fav, setFav] = useState<string[]>(loadFav);
  const [toast, setToast] = useState('');
  const [loading, setLoading] = useState(!reduce);
  const [mobileNav, setMobileNav] = useState(false);
  const [modal, setModal] = useState<ModalName>(null);
  const [pick, setPick] = useState<{
    name: string;
    note: string;
    side: number;
  } | null>(null);
  const [announce, setAnnounce] = useState('');
  const [online, setOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );

  // First-visit swipe hint
  const [showSwipeHint, setShowSwipeHint] = useState(() => {
    try {
      return !localStorage.getItem(SWIPE_HINT_KEY);
    } catch {
      return false;
    }
  });

  const cart = useCart();
  const [shop, setShop] = useState<ShopTab | null>(null);
  const [racik, setRacik] = useState<VariantId | null>(null);

  /* ---------------- Cart capacity ---------------- */
  const fits = (id: VariantId, extra: number) => {
    const stock = stockOf(id);
    const used = cart
      .current()
      .filter((i) => i.variantId === id)
      .reduce((n, i) => n + i.qty, 0);
    if (used + extra <= stock) return true;
    setToast(`Stok ${id.toUpperCase()} tinggal ${stock}`);
    return false;
  };

  const addToCart = (item: CartItem) => {
    if (!fits(item.variantId, item.qty)) return false;
    const old = getItemByKey(cart.current(), item.key);
    if ((old?.qty ?? 0) + item.qty > 20) {
      setToast('Maksimal 20 per racikan');
      return false;
    }
    cart.upsert(item);
    setToast('Masuk keranjang');
    return true;
  };

  const setCartQty = (key: string, qty: number) => {
    const item = getItemByKey(cart.current(), key);
    if (item && (qty < item.qty || fits(item.variantId, qty - item.qty))) {
      cart.setQty(key, qty);
    }
  };

  const orderBox = () => {
    const ids = historyRef.current.present as VariantId[];
    const ok = ids.every((id) =>
      fits(id, ids.filter((x) => x === id).length),
    );
    if (!ok) return;
    ids.forEach((id) => cart.upsert(createCartItemFromPreset(id)));
    setBox([]);
    setShop('cart');
  };

  useEffect(() => {
    syncWishlist(fav);
  }, [fav]);

  /* ---------------- Hash-based deep link ---------------- */
  useEffect(() => {
    const open = () => {
      const i = variants.findIndex(
        (x) => `#${x.id}` === window.location.hash,
      );
      if (i >= 0) jump(i);
    };
    open();
    window.addEventListener('hashchange', open);
    return () => window.removeEventListener('hashchange', open);
  }, [jump]);

  const px = useMotionValue(0);
  const py = useMotionValue(0);
  const glow = useSpring(0, { stiffness: 120, damping: 20 });

  const closeDrawer = useCallback((restoreFocus = true) => {
    restoreFocusRef.current = restoreFocus;
    setMobileNav(false);
  }, []);

  /* ---------------- Box history (Undo / Redo) ---------------- */
  const setBox: React.Dispatch<React.SetStateAction<string[]>> = useCallback(
    (action) => {
      setHistory((h) => {
        const next =
          typeof action === 'function' ? action(h.present) : action;
        const safe = next.slice(0, 3);
        const same =
          safe.length === h.present.length &&
          safe.every((item, idx) => item === h.present[idx]);
        if (same) return h;
        return {
          past: [...h.past.slice(-(MAX_HISTORY - 1)), h.present],
          present: safe,
          future: [],
        };
      });
    },
    [],
  );

  const undoBox = useCallback(() => {
    if (historyRef.current.past.length === 0) return;
    setHistory((h) => {
      const prev = h.past[h.past.length - 1];
      if (!prev) return h;
      return {
        past: h.past.slice(0, -1),
        present: prev,
        future: [h.present, ...h.future.slice(0, MAX_HISTORY - 1)],
      };
    });
    setToast('Perubahan kotak dibatalkan');
  }, []);

  const redoBox = useCallback(() => {
    if (historyRef.current.future.length === 0) return;
    setHistory((h) => {
      const next = h.future[0];
      if (!next) return h;
      return {
        past: [...h.past.slice(-(MAX_HISTORY - 1)), h.present],
        present: next,
        future: h.future.slice(1),
      };
    });
    setToast('Perubahan kotak dikembalikan');
  }, []);

  /* ---------------- Preloader (font-aware) ---------------- */
  useEffect(() => {
    if (reduce) {
      setLoading(false);
      return;
    }
    let done = false;
    const finish = () => {
      if (!done) {
        done = true;
        setLoading(false);
      }
    };
    const timer = window.setTimeout(finish, 450);
    const fonts = document.fonts?.ready;
    if (fonts) {
      fonts.then(() => window.setTimeout(finish, 100)).catch(finish);
    }
    return () => {
      done = true;
      clearTimeout(timer);
    };
  }, [reduce]);

  /* ---------------- document.title ---------------- */
  useEffect(() => {
    if (!v) return;
    const count = cart.itemCount;
    const prefix = count > 0 ? `(${count}) ` : '';
    document.title = `${prefix}${v.name} · TARU`;
  }, [v, cart.itemCount]);

  /* ---------------- Online/offline toast ---------------- */
  useEffect(() => {
    const onOnline = () => {
      setOnline(true);
      setToast('Kembali online');
    };
    const onOffline = () => {
      setOnline(false);
      setToast('Offline — data tetap lokal');
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  /* ---------------- Swipe hint auto-dismiss ---------------- */
  useEffect(() => {
    if (!showSwipeHint) return;
    const dismiss = () => {
      setShowSwipeHint(false);
      try {
        localStorage.setItem(SWIPE_HINT_KEY, '1');
      } catch {
        /* ignore */
      }
    };
    const timer = window.setTimeout(dismiss, SWIPE_HINT_DURATION);
    const opts: AddEventListenerOptions = { once: true, passive: true };
    window.addEventListener('pointerdown', dismiss, opts);
    window.addEventListener('keydown', dismiss, opts);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('pointerdown', dismiss);
      window.removeEventListener('keydown', dismiss);
    };
  }, [showSwipeHint]);

  /* ---------------- Prefetch other variants (one-time) ----------------
     Fix #3: triggeredRef di luar effect → tidak re-trigger saat
     variant berpindah. Dep kosong → jalan sekali per mount.
     StrictMode double-invoke aman karena triggeredRef guard.
  ------------------------------------------------------------------- */
  useEffect(() => {
    const conn = (
      navigator as Navigator & {
        connection?: { saveData?: boolean; effectiveType?: string };
      }
    ).connection;

    if (conn?.saveData) return;
    if (
      conn?.effectiveType &&
      /^(slow-2g|2g|3g)$/.test(conn.effectiveType)
    ) {
      return;
    }

    const prefetch = () => {
      if (triggeredRef.current) return;
      triggeredRef.current = true;

      const currentId = variants[safeIndex]?.id;

for (const variant of variants) {
  if (variant.id === currentId) continue;
  preloadCan(variant.id);
}
    };

    const opts: AddEventListenerOptions = { once: true, passive: true };
    window.addEventListener('pointerdown', prefetch, opts);
    window.addEventListener('keydown', prefetch, opts);
    window.addEventListener('scroll', prefetch, opts);

    let idleId: number | undefined;
    if (typeof requestIdleCallback === 'function') {
      idleId = requestIdleCallback(prefetch, { timeout: 5000 });
    } else {
      idleId = window.setTimeout(prefetch, 3000);
    }

    return () => {
      window.removeEventListener('pointerdown', prefetch);
      window.removeEventListener('keydown', prefetch);
      window.removeEventListener('scroll', prefetch);
      if (idleId !== undefined) {
        if (typeof cancelIdleCallback === 'function')
          cancelIdleCallback(idleId);
        else window.clearTimeout(idleId);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* ---------------- Persistence + storage error feedback ---------------- */
  useEffect(() => {
    try {
      localStorage.setItem('taru-fav', JSON.stringify(fav));
    } catch {
      if (!storageWarnedRef.current) {
        storageWarnedRef.current = true;
        setToast('Penyimpanan browser diblokir — data tidak tersimpan');
      }
    }
  }, [fav]);

  useEffect(() => {
    try {
      localStorage.setItem('taru-box', JSON.stringify(box));
    } catch {
      if (!storageWarnedRef.current) {
        storageWarnedRef.current = true;
        setToast('Penyimpanan browser diblokir — data tidak tersimpan');
      }
    }
  }, [box]);

  /* ---------------- Cross-tab sync ---------------- */
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === 'taru-fav') {
        setFav(loadFav());
      } else if (e.key === 'taru-box') {
        const synced = loadBox();
        setHistory((h) => {
          const same =
            synced.length === h.present.length &&
            synced.every((item, idx) => item === h.present[idx]);
          return same ? h : { past: [], present: synced, future: [] };
        });
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  /* ---------------- Lenis smooth scroll ---------------- */
  useEffect(() => {
    if (reduce) return;
    const l = new Lenis({ autoRaf: true });
    lenis.current = l;
    return () => {
      l.destroy();
      lenis.current = null;
    };
  }, [reduce]);

  useEffect(() => {
    const locked = Boolean(modal || mobileNav || shop || racik);
    if (locked) lenis.current?.stop();
    else lenis.current?.start();
    document.documentElement.style.overflow = locked ? 'hidden' : '';
    return () => {
      document.documentElement.style.overflow = '';
    };
  }, [modal, mobileNav, shop, racik]);

  /* ---------------- Scroll restoration ---------------- */
  useEffect(() => {
    if (!('scrollRestoration' in window.history)) return;
    const prev = window.history.scrollRestoration;
    window.history.scrollRestoration = 'manual';
    return () => {
      window.history.scrollRestoration = prev;
    };
  }, []);

  /* ---------------- theme-color lifecycle ---------------- */
  useEffect(() => {
    if (!v) return;
    let meta = document.querySelector<HTMLMetaElement>(
      'meta[name="theme-color"]',
    );
    const created = !meta;
    if (!meta) {
      meta = document.createElement('meta');
      meta.name = 'theme-color';
      document.head.appendChild(meta);
    }
    meta.content = v.bg;
    return () => {
      if (created && meta?.parentNode) {
        meta.parentNode.removeChild(meta);
      }
    };
  }, [v]);

  /* ---------------- Pick tooltip + glow ---------------- */
  useEffect(() => {
    glow.set((pick?.side ?? 0) * 60);
    if (!pick) return;
    const t = window.setTimeout(() => setPick(null), 2600);
    return () => clearTimeout(t);
  }, [pick, glow]);

  useEffect(() => {
    setPick(null);
  }, [safeIndex]);

  /* ---------------- Toast auto-dismiss ---------------- */
  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(''), 2200);
    return () => clearTimeout(t);
  }, [toast]);

  /* ---------------- Debounced a11y announcement ---------------- */
  useEffect(() => {
    if (!v) return;
    if (firstAnnounce.current) {
      firstAnnounce.current = false;
      return;
    }
    const t = window.setTimeout(
      () => setAnnounce(`Varian ${v.name}: ${v.blend}`),
      350,
    );
    return () => clearTimeout(t);
  }, [v]);

  /* ---------------- Navigation helpers ---------------- */
  const scrollToId = useCallback(
    (id: string) => {
      closeDrawer(false);
      document.documentElement.style.overflow = '';
      const l = lenis.current;
      l?.start();
      requestAnimationFrame(() => {
        const el = document.getElementById(id);
        if (!el) return;
        if (l) l.scrollTo(el);
        else el.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth' });
      });
    },
    [closeDrawer, reduce],
  );

  const select = useCallback(
    (i: number) => {
      setModal(null);
      closeDrawer(false);
      if (i !== safeIndex) settle(push(i > safeIndex ? 1 : -1, i));
    },
    [closeDrawer, push, safeIndex, settle],
  );

  const selectRef = useRef(select);
  selectRef.current = select;

  /* ---------------- Geometry measurement ---------------- */
  useLayoutEffect(() => {
    const stageEl = stage.current;
    const canEl = can.current;
    if (!stageEl || !canEl) return;
    const measure = () => {
      const s = stageEl.getBoundingClientRect();
      const c = canEl.getBoundingClientRect();
      geo.current = {
        w: Math.max(1, s.width),
        left: c.left - s.left,
        right: c.right - s.left,
      };
    };
    measure();
    const o = new ResizeObserver(measure);
    o.observe(stageEl);
    o.observe(canEl);
    return () => o.disconnect();
  }, []);

  /* ---------------- Keyboard + wheel ---------------- */
  useEffect(() => {
    let sum = 0;
    let locked = false;
    let idle = 0;

    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (mobileNav) {
          closeDrawer(true);
          return;
        }
        if (modal && !document.querySelector('dialog[open]')) {
          setModal(null);
          return;
        }
      }

      if (isEditableTarget(e.target)) return;

      // `?` shortcut → about modal
      if (e.key === '?' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        setModal('about');
        return;
      }

      // Undo / Redo kotak
      if ((e.metaKey || e.ctrlKey) && !e.altKey) {
        const lower = e.key.toLowerCase();
        if (lower === 'z' && !e.shiftKey) {
          e.preventDefault();
          undoBox();
          return;
        }
        if ((lower === 'z' && e.shiftKey) || lower === 'y') {
          e.preventDefault();
          redoBox();
          return;
        }
      }

      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (
        e.repeat ||
        document.querySelector('dialog[open]') ||
        mobileNav
      )
        return;

      const r = stage.current?.getBoundingClientRect();
      const heroVisible = r ? r.bottom > window.innerHeight * 0.5 : false;
      if (!heroVisible) return;

      if (e.key === 'ArrowRight') go(1);
      else if (e.key === 'ArrowLeft') go(-1);
      else if (e.key === '1' && variants.length > 0) selectRef.current(0);
      else if (e.key === '2' && variants.length > 1) selectRef.current(1);
      else if (e.key === '3' && variants.length > 2) selectRef.current(2);
    };

    const wheel = (e: WheelEvent) => {
      if (document.querySelector('dialog[open]') || mobileNav) return;
      if (e.ctrlKey || Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
      e.preventDefault();
      e.stopPropagation();
      clearTimeout(idle);
      idle = window.setTimeout(() => {
        sum = 0;
        locked = false;
      }, 220);
      sum += e.deltaX;
      if (!locked && Math.abs(sum) > 50) {
        locked = true;
        go(sum > 0 ? 1 : -1);
      }
    };

    const el = stage.current;
    window.addEventListener('keydown', key);
    el?.addEventListener('wheel', wheel, { passive: false });
    return () => {
      window.removeEventListener('keydown', key);
      el?.removeEventListener('wheel', wheel);
      clearTimeout(idle);
    };
  }, [closeDrawer, go, mobileNav, modal, redoBox, undoBox]);

  /* ---------------- Focus trap untuk drawer ---------------- */
  useEffect(() => {
    if (!mobileNav) return;
    const drawer = drawerRef.current;
    if (!drawer) return;

    const getFocusables = () =>
      Array.from(
        drawer.querySelectorAll<HTMLElement>(
          'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
        ),
      ).filter(
        (el) =>
          !el.hasAttribute('disabled') &&
          el.getAttribute('aria-hidden') !== 'true',
      );

    getFocusables()[0]?.focus();

    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Tab') return;
      const items = getFocusables();
      const first = items[0];
      const last = items[items.length - 1];
      if (!first || !last) return;

      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      if (restoreFocusRef.current) menuBtnRef.current?.focus();
      restoreFocusRef.current = true;
    };
  }, [mobileNav]);

  /* ---------------- Pointer (drag) handlers ---------------- */
  const down = (e: React.PointerEvent) => {
    if (
      !e.isPrimary ||
      e.button ||
      (e.target as Element).closest('button,a,[data-bot]')
    )
      return;
    drag.current = {
      x: e.clientX,
      y: e.clientY,
      t: e.timeStamp,
      v: 0,
      last: e.clientX,
    };
  };

  const move = (e: React.PointerEvent) => {
    if (!reduce && (e.pointerType !== 'touch' || drag.current)) {
      px.set(e.clientX / Math.max(1, window.innerWidth) - 0.5);
      py.set(e.clientY / Math.max(1, window.innerHeight) - 0.5);
    }
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (!d.lock) {
      if (Math.hypot(dx, dy) < 9) return;
      d.lock = Math.abs(dx) > Math.abs(dy) * 1.25 ? 'x' : 'y';
      if (d.lock === 'x') e.currentTarget.setPointerCapture(e.pointerId);
    }
    if (d.lock !== 'x' || !dx) return;
    d.v = (e.clientX - d.last) / Math.max(1, e.timeStamp - d.t);
    d.last = e.clientX;
    d.t = e.timeStamp;
    const dir = dx < 0 ? 1 : -1;
    if (d.l && d.l.dir !== dir) {
      cancel(d.l);
      d.l = undefined;
    }
    d.l ??= push(dir);
    d.l.p.set(Math.min(0.98, Math.abs(dx) / Math.max(1, geo.current.w)));
  };

  const up = (e: React.PointerEvent) => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    if (d.l) {
      const p = d.l.p.get();
      const speed = -d.v * d.l.dir;
      const idle = e.timeStamp - d.t > 90 ? 0 : speed;
      if (
        e.type !== 'pointercancel' &&
        (idle > 0.4 || (p > 0.3 && idle > -0.2))
      ) {
        haptic(6);
        settle(
          d.l,
          (Math.max(0, idle) * 1000) / Math.max(1, geo.current.w),
        );
      } else {
        cancel(d.l);
      }
    } else if (!d.lock && e.type === 'pointerup') {
      const r = e.clientX / Math.max(1, geo.current.w);
      if (r < 0.14) go(-1);
      if (r > 0.86) go(1);
    }
  };

  /* ---------------- Add to box ---------------- */
  const addId = useCallback(
    (id: string) => {
      const current = historyRef.current.present;
      if (current.length >= 3) {
        setToast('Kotak sudah penuh');
        return;
      }
      haptic(4);
      setBox((prev) => (prev.length >= 3 ? prev : [...prev, id]));
      setToast(
        `${id.toUpperCase()} masuk kotak (${Math.min(
          current.length + 1,
          3,
        )}/3)`,
      );
    },
    [setBox],
  );

  if (!v) return null;

  const shared = {
    box,
    setBox,
    addId,
    fav,
    setFav,
    select,
    current: safeIndex,
    setToast,
  };

  const vars = {
    '--ink': v.ink,
    '--muted': v.muted,
    '--accent': v.accent,
    '--accent-fg': v.accentFg,
    '--bg': v.bg,
  } as React.CSSProperties;

  const canUndo = history.past.length > 0;
  const canRedo = history.future.length > 0;

  /** Fix #4b: compute out-of-stock sekali untuk dua tombol. */
  const outOfStock = isOutOfStock({ ...v, stock: stockOf(v.id) });
  const canAddToBox = !outOfStock;

  return (
    <div
      style={vars}
      data-variant={v.id}
      data-online={online}
      aria-busy={loading || undefined}
      className="text-ink"
    >
      {/* Skip link */}
      <a
        href="#main-stage"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[70] focus:rounded-full focus:bg-accent focus:px-4 focus:py-2 focus:text-sm focus:font-bold focus:text-accent-fg"
      >
        Lewati ke konten utama
      </a>

      {/* Announcement */}
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {announce}
      </div>

      <p className="sr-only">
        Gunakan panah kiri dan kanan, atau tombol 1, 2, 3 untuk berpindah
        varian. Tekan tanda tanya untuk membuka tentang.
      </p>

      {/* Preloader */}
      <AnimatePresence>
        {loading && (
          <motion.div
            key="loader"
            initial={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.25 }}
            className="fixed inset-0 z-[65] grid place-content-center justify-items-center gap-4 bg-[#EDE0D1] text-[#24140D]"
          >
            <span className="font-serif text-4xl tracking-[.3em]">TARU</span>
            <div className="h-px w-40 overflow-hidden bg-current/15">
              <div className="load h-full bg-current" />
            </div>
            <small className="text-[11px] text-[#5E463A]">
              An interactive study · alvyxr
            </small>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Header */}
      <header className="site-head fixed inset-x-0 top-0 z-50 mx-auto flex max-w-[1440px] items-center justify-between px-[clamp(16px,4vw,56px)] pt-[max(12px,env(safe-area-inset-top))]">
        <a
          href="#main-stage"
          onClick={(e) => {
            e.preventDefault();
            closeDrawer(false);
            if (lenis.current) {
              lenis.current.start();
              lenis.current.scrollTo(0);
            } else {
              window.scrollTo({
                top: 0,
                behavior: reduce ? 'auto' : 'smooth',
              });
            }
          }}
          className="font-serif text-2xl tracking-[.18em]"
        >
          TARU
        </a>

        <nav
          aria-label="Navigasi utama"
          className="hidden gap-8 text-sm font-medium md:flex"
        >
          {NAV_LINKS.map(([label, id]) => (
            <button
              key={id}
              type="button"
              onClick={() => scrollToId(id)}
              className="min-h-11 hover:underline"
            >
              {label}
            </button>
          ))}
        </nav>

        <div className="flex items-center">
          {(canUndo || canRedo) && (
            <>
              <button
                type="button"
                onClick={undoBox}
                disabled={!canUndo}
                title="Batalkan (Ctrl+Z)"
                aria-label="Batalkan perubahan kotak"
                className="grid h-11 w-9 place-items-center disabled:opacity-35"
              >
                <Undo2 size={17} />
              </button>
              <button
                type="button"
                onClick={redoBox}
                disabled={!canRedo}
                title="Ulangi (Ctrl+Shift+Z)"
                aria-label="Ulangi perubahan kotak"
                className="grid h-11 w-9 place-items-center disabled:opacity-35"
              >
                <Redo2 size={17} />
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => {
              closeDrawer(false);
              setModal('search');
            }}
            aria-label="Cari varian"
            className="grid h-11 w-11 place-items-center"
          >
            <Search size={19} />
          </button>
          <button
            type="button"
            onClick={() => {
              closeDrawer(false);
              setModal('box');
            }}
            aria-label={`Kotak, ${box.length} dari 3`}
            aria-describedby="box-desc"
            className="relative grid h-11 w-11 place-items-center"
          >
            <Package size={19} />
            {box.length > 0 && (
              <motion.b
                key={box.length}
                initial={{ scale: 0.4 }}
                animate={{ scale: 1 }}
                className="absolute right-0 top-0 grid h-[18px] w-[18px] place-items-center rounded-full bg-accent text-[10px] text-accent-fg"
              >
                {box.length}
              </motion.b>
            )}
          </button>
          <span id="box-desc" className="sr-only">
            {box.length === 0
              ? 'Kotak masih kosong'
              : `Kotak berisi ${box.length} dari 3 kaleng`}
          </span>
          <button
            type="button"
            onClick={() => setShop('cart')}
            aria-label={`Keranjang, ${cart.itemCount} item`}
            aria-describedby="cart-desc"
            className="relative grid h-11 w-11 place-items-center"
          >
            <ShoppingBag size={19} />
            {cart.itemCount > 0 && (
              <motion.b
                key={cart.itemCount}
                initial={{ scale: 0.4 }}
                animate={{ scale: 1 }}
                className="absolute right-0 top-0 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-accent text-[10px] text-accent-fg"
              >
                {cart.itemCount}
              </motion.b>
            )}
          </button>
          <span id="cart-desc" className="sr-only">
            {cart.itemCount === 0
              ? 'Keranjang masih kosong'
              : `Keranjang berisi ${cart.itemCount} item`}
          </span>
          <button
            ref={menuBtnRef}
            type="button"
            onClick={() => setMobileNav(true)}
            aria-label="Buka menu"
            aria-expanded={mobileNav}
            aria-controls="mobile-nav"
            className="grid h-11 w-11 place-items-center md:hidden"
          >
            <Menu size={20} />
          </button>
        </div>
      </header>

      {/* Mobile drawer */}
      <AnimatePresence>
        {mobileNav && (
          <motion.div
            key="mobile-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={() => closeDrawer(true)}
            className="fixed inset-0 z-[54] bg-[#24140d66] backdrop-blur-sm md:hidden"
          >
            <motion.nav
              ref={drawerRef}
              id="mobile-nav"
              aria-label="Navigasi seluler"
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ type: 'spring', stiffness: 280, damping: 30 }}
              onClick={(e) => e.stopPropagation()}
              className="ml-auto flex h-full w-[min(78vw,300px)] flex-col gap-2 bg-bg px-6 pb-8 pt-[max(12px,env(safe-area-inset-top))] text-ink shadow-2xl"
            >
              <div className="mb-3 flex items-center justify-between border-b border-current/15 pb-3">
                <span className="font-serif text-lg tracking-[.18em]">
                  TARU
                </span>
                <button
                  type="button"
                  onClick={() => closeDrawer(true)}
                  aria-label="Tutup menu"
                  className="grid h-11 w-11 place-items-center rounded-full"
                >
                  <X size={20} />
                </button>
              </div>
              {NAV_LINKS.map(([label, id]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => scrollToId(id)}
                  className="flex min-h-12 items-center border-b border-current/15 text-left font-serif text-2xl"
                >
                  {label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => {
                  closeDrawer(false);
                  setModal('about');
                }}
                className="mt-4 min-h-11 rounded-full border border-current/35 px-4 text-sm font-medium"
              >
                Tentang TARU
              </button>
            </motion.nav>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Main stage */}
      <main
        id="main-stage"
        tabIndex={-1}
        ref={stage}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        onDragStart={(e) => e.preventDefault()}
        className="stage"
      >
        {layers.map((l) => (
          <Scene
            key={l.id}
            layer={l}
            reduce={reduce}
            mx={px}
            my={py}
            glow={glow}
            onPick={setPick}
          />
        ))}
        <Can
          tilt={pick?.side ?? 0}
          ref={can}
          layers={layers}
          geo={geo}
          reduce={reduce}
        />
        {layers.map((l, k) => (
          <Front
            key={l.id}
            layer={l}
            above={layers[k + 1]}
            reduce={reduce}
            mx={px}
            my={py}
            onPick={setPick}
          />
        ))}

        {pick && (
          <motion.div
            key={pick.name + pick.note}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            role="status"
            className="note-card"
          >
            <b className="block text-sm">{pick.name}</b>
            <span className="text-xs text-muted">{pick.note}</span>
          </motion.div>
        )}

        {/* Info */}
        <section className="info">
          {/* Fix #4c: AnimatePresence mode="wait" — swap judul tanpa patah */}
          <AnimatePresence mode="wait" initial={false}>
            <motion.h1
              key={v.id}
              className="font-serif text-[clamp(20px,2.4vw,38px)] leading-tight"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.25, ease: [0.2, 0.8, 0.2, 1] }}
            >
              {v.blend}
            </motion.h1>
          </AnimatePresence>

          <p className="note text-sm text-muted">{v.note}</p>
          <p className="micro">330 ml · 0% Alkohol</p>
          <button
            type="button"
            onClick={() => setRacik(v.id)}
            disabled={outOfStock}
            className="min-h-11 text-sm underline disabled:opacity-40"
          >
            Racik sendiri
          </button>
          {/* Fix #4b: guard out-of-stock saat box belum penuh */}
          <button
            type="button"
            onClick={() =>
              box.length >= 3 ? scrollToId('kotak') : addId(v.id)
            }
            disabled={box.length < 3 && !canAddToBox}
            className="min-h-11 rounded-full bg-accent px-6 text-sm font-bold text-accent-fg transition-transform active:scale-95 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {box.length >= 3
              ? 'Lihat kotakmu'
              : outOfStock
                ? 'Stok habis'
                : 'Tambah ke Kotak'}
          </button>
          <p className="micro opacity-85">
            {formatIDR(PRICE.can)} / kaleng · 3 kaleng {formatIDR(PRICE.box)} ·
            {BRAND.demo ? 'Harga Konsep' : 'Harga resmi'}
            {box.length > 0 && ` · Kotakmu ${formatIDR(boxTotal(box.length))}`}
          </p>
        </section>

        {/* Profil rasa */}
        <aside className="spec" aria-label="Profil rasa">
          {v.scores.map(([k, n]) => (
            <div key={k}>
              <div className="mb-1 flex justify-between text-xs">
                <span>{k}</span>
                <span className="tabular-nums">{n}</span>
              </div>
              <div className="h-[3px] bg-current/15">
                <div
                  className="h-full origin-left bg-current transition-transform duration-700"
                  style={{ transform: `scaleX(${n / 100})` }}
                />
              </div>
            </div>
          ))}
        </aside>

        {/* Controls */}
        <div className="controls" role="group" aria-label="Navigasi varian">
          <button
            type="button"
            onClick={() => go(-1)}
            aria-label="Varian sebelumnya"
            className="pill"
          >
            <ChevronLeft size={20} />
          </button>
          <div className="grid justify-items-center gap-1.5 text-xs tabular-nums">
            <span>
              0{safeIndex + 1} / 0{variants.length}
            </span>
            <span className="flex gap-1" role="tablist" aria-label="Pilih varian">
              {variants.map((x, i) => (
                <button
                  key={x.id}
                  type="button"
                  role="tab"
                  aria-selected={i === safeIndex}
                  aria-label={`Pilih varian ${x.name}`}
                  aria-keyshortcuts={`${i + 1}`}
                  onClick={() => select(i)}
                  className="grid h-6 w-6 place-items-center rounded-full"
                >
                  <span
                    className="h-1.5 w-1.5 rounded-full bg-current transition-opacity"
                    style={{ opacity: i === safeIndex ? 1 : 0.3 }}
                  />
                </button>
              ))}
            </span>
          </div>
          <button
            type="button"
            onClick={() => go(1)}
            aria-label="Varian berikutnya"
            className="pill"
          >
            <ChevronRight size={20} />
          </button>
        </div>

        {/* First-visit swipe hint */}
        <AnimatePresence>
          {showSwipeHint && !reduce && !loading && (
            <motion.p
              key="swipe-hint"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 8 }}
              transition={{ delay: 0.6, duration: 0.35 }}
              aria-hidden="true"
              className="pointer-events-none absolute left-1/2 z-20 -translate-x-1/2 whitespace-nowrap rounded-full px-3 py-1.5 text-[11px] tracking-[0.12em]"
              style={{
                bottom:
                  'max(112px, calc(env(safe-area-inset-bottom, 0px) + 96px))',
                background: 'color-mix(in srgb, var(--bg) 72%, transparent)',
                border:
                  '1px solid color-mix(in srgb, var(--ink) 25%, transparent)',
                color: 'var(--ink)',
                opacity: 0.9,
                backdropFilter: 'blur(6px)',
                WebkitBackdropFilter: 'blur(6px)',
              }}
            >
              ← geser · 1–3 pindah →
            </motion.p>
          )}
        </AnimatePresence>

        <p className="credit">Concept · Alfin Yudistira</p>
      </main>

      {/* Fx, Sections & Modal */}
      {!loading && (
        <Fx reduce={reduce} variant={safeIndex} color={v.accent} />
      )}
      <Sections
        {...shared}
        about={() => setModal('about')}
        customize={setRacik}
        orderBox={orderBox}
      />
      {/* Fix #4a: onCheckout diteruskan ke Modal box tab */}
      <Modal
        name={modal}
        close={() => setModal(null)}
        {...shared}
        toast={toast}
        onCheckout={orderBox}
      />
      <Customizer
        open={racik !== null}
        variantId={racik ?? v.id}
        onClose={() => setRacik(null)}
        onAddToCart={addToCart}
      />
      {shop && (
        <Shop
          tab={shop}
          setTab={setShop}
          close={() => setShop(null)}
          cart={cart}
          add={addToCart}
          setQty={setCartQty}
          toast={toast}
          setToast={setToast}
        />
      )}

      {/* Toast */}
      <div
        role="status"
        aria-live="polite"
        className={`pointer-events-none fixed inset-x-0 top-[max(4.25rem,calc(env(safe-area-inset-top)+3.75rem))] z-[55] flex justify-center transition-opacity ${
          toast ? 'opacity-100' : 'opacity-0'
        }`}
      >
        <span className="rounded-full bg-ink px-4 py-2 text-xs text-bg">
          {toast}
        </span>
      </div>

      {/* Grain */}
      <svg className="grain" aria-hidden="true">
        <filter id="n">
          <feTurbulence baseFrequency=".8" numOctaves="2" />
        </filter>
        <rect width="100%" height="100%" filter="url(#n)" />
      </svg>
    </div>
  );
}

/* ============================================================
   Root export — delegate error handling to main.tsx
   (ErrorBoundary di main.tsx lebih lengkap: retry, error ID,
    reload-loop guard, copy details, network awareness)
   ============================================================ */
export default function App() {
  return <AppContent />;
}
