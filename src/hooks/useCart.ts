import { useCallback, useEffect, useRef, useState } from 'react';
import { clearCart, loadCart, removeCartItem, saveCart, subscribeCart, updateCartQty, upsertCartItem } from '../services/cart';
import type { CartItem } from '../types/domain';

export function useCart() {
  const [items, setItems] = useState<CartItem[]>(loadCart);
  const ref = useRef(items);
  const sync = useCallback((next: CartItem[]) => { ref.current = next; setItems(next); }, []);
  useEffect(() => subscribeCart(sync), [sync]);

  // Simpan di luar updater React agar tidak ada efek samping ganda.
  const apply = useCallback((fn: (prev: CartItem[]) => CartItem[]) => {
    const next = fn(ref.current);
    sync(next);
    saveCart(next);
  }, [sync]);

  const upsert = useCallback((item: CartItem) => apply((p) => upsertCartItem(p, item)), [apply]);
  const setQty = useCallback((key: string, qty: number) => apply((p) => updateCartQty(p, key, qty)), [apply]);
  const remove = useCallback((key: string) => apply((p) => removeCartItem(p, key)), [apply]);
  const clear = useCallback(() => { clearCart(); sync([]); }, [sync]);
  const itemCount = items.reduce((sum, i) => sum + i.qty, 0);
  const current = useCallback(() => ref.current, []);

  return { items, itemCount, upsert, setQty, remove, clear, current };
}

export type UseCartResult = ReturnType<typeof useCart>;
