import { useCallback, useEffect, useRef, useState } from 'react';
import {
  clearCart,
  loadCart,
  removeCartItem,
  saveCart,
  subscribeCart,
  updateCartQty,
  upsertCartItem,
} from '../services/cart';
import type { CartItem } from '../types/domain';

/* ============================================================
   Constants
   ============================================================ */

/** Cap per-item qty — konsisten dengan Shop.tsx guard. */
const MAX_QTY = 20;

/* ============================================================
   Types
   ============================================================ */

/** Snapshot untuk undo/redo capability. */
export interface CartSnapshot {
  items: CartItem[];
  version: number;
}

/* ============================================================
   Hook
   ============================================================ */

export function useCart() {
  /* SSR-safe init */
  const [items, setItems] = useState<CartItem[]>(() =>
    typeof window === 'undefined' ? [] : loadCart(),
  );

  /** Version counter — increment setiap sync, useful untuk change tracking. */
  const [version, setVersion] = useState(0);

  /** Ref untuk imperative reads (event handlers) — selalu up-to-date. */
  const ref = useRef(items);

  /* ---------------- Sync primitive ---------------- */
  const sync = useCallback((next: CartItem[]) => {
    ref.current = next;
    setItems(next);
    setVersion((v) => v + 1);
  }, []);

  /* ---------------- Subscribe (with cleanup guard) ---------------- */
  useEffect(() => {
    const unsub = subscribeCart((next) => {
      // Guard: kalau subscribe tidak pass value, load fresh
      sync(next ?? loadCart());
    });
    return () => {
      if (typeof unsub === 'function') unsub();
    };
  }, [sync]);

  /* ---------------- Apply primitive ---------------- */
  // Simpan di luar updater React agar tidak ada efek samping ganda.
  const apply = useCallback(
    (fn: (prev: CartItem[]) => CartItem[]) => {
      const next = fn(ref.current);
      sync(next);
      saveCart(next);
    },
    [sync],
  );

  /* ---------------- Mutations ---------------- */

  const upsert = useCallback(
    (item: CartItem) => apply((p) => upsertCartItem(p, item)),
    [apply],
  );

  /** Bulk upsert — untuk orderBox (loop dulu di luar, atau pass array). */
  const upsertMany = useCallback(
    (batch: CartItem[]) =>
      apply((p) => batch.reduce((acc, item) => upsertCartItem(acc, item), p)),
    [apply],
  );

  const setQty = useCallback(
    (key: string, qty: number) => {
      // Clamp: 0 ≤ qty ≤ MAX_QTY, integer
      const clamped = Math.min(MAX_QTY, Math.max(0, Math.floor(qty)));
      apply((p) => updateCartQty(p, key, clamped));
    },
    [apply],
  );

  const remove = useCallback(
    (key: string) => apply((p) => removeCartItem(p, key)),
    [apply],
  );

  /** Bulk remove — untuk "hapus semua varian X" atau clear partial. */
  const removeMany = useCallback(
    (keys: string[]) => {
      const keySet = new Set(keys);
      apply((p) => p.filter((i) => !keySet.has(i.key)));
    },
    [apply],
  );

  const clear = useCallback(() => {
    clearCart();
    sync([]);
  }, [sync]);

  /* ---------------- Derived (reactive from state) ---------------- */

  const itemCount = items.reduce((sum, i) => sum + i.qty, 0);
  const isEmpty = items.length === 0;
  const length = items.length;

  /* ---------------- Lookups (reactive — recompute when items change) ---------------- */

  const has = useCallback(
    (key: string) => items.some((i) => i.key === key),
    [items],
  );

  const getByKey = useCallback(
    (key: string) => items.find((i) => i.key === key),
    [items],
  );

  const getByVariant = useCallback(
    (variantId: string) => items.filter((i) => i.variantId === variantId),
    [items],
  );

  /* ---------------- Imperative read (always latest, ignores React state lag) ---------------- */

  const current = useCallback(() => ref.current, []);

  /* ---------------- Undo/redo support ---------------- */

  /** Snapshot state — kirim ke `restore()` untuk undo. */
  const snapshot = useCallback(
    (): CartSnapshot => ({ items: [...ref.current], version }),
    [version],
  );

  /** Restore snapshot — apply → sync → save. */
  const restore = useCallback(
    (snap: CartSnapshot) => {
      apply(() => [...snap.items]);
    },
    [apply],
  );

  /* ---------------- Return ---------------- */
  return {
    // State
    items,
    itemCount,
    isEmpty,
    length,
    version,

    // Mutations
    upsert,
    upsertMany,
    setQty,
    remove,
    removeMany,
    clear,

    // Lookups (reactive)
    has,
    getByKey,
    getByVariant,

    // Imperative read
    current,

    // Undo/redo
    snapshot,
    restore,
  };
}

export type UseCartResult = ReturnType<typeof useCart>;
