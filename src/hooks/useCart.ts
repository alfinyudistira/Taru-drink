import { useCallback, useEffect, useMemo, useState } from 'react';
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

export interface UseCartResult {
  items: CartItem[];
  itemCount: number;
  subtotal: number;

  /** Tambah item (merge qty kalau key sama) → return array baru */
  upsert: (item: CartItem) => CartItem[];

  /** Update qty; qty ≤ 0 → remove */
  setQty: (key: string, qty: number) => CartItem[];

  /** Hapus 1 item */
  remove: (key: string) => CartItem[];

  /** Kosongkan cart */
  clear: () => CartItem[];
}

export function useCart(): UseCartResult {
  const [items, setItems] = useState<CartItem[]>(() => loadCart());

  // Cross-tab sync + same-tab notify
  useEffect(() => subscribeCart(setItems), []);

  const upsert = useCallback((item: CartItem): CartItem[] => {
    let next: CartItem[] = [];
    setItems((prev) => {
      next = upsertCartItem(prev, item);
      saveCart(next);
      return next;
    });
    return next;
  }, []);

  const setQty = useCallback((key: string, qty: number): CartItem[] => {
    let next: CartItem[] = [];
    setItems((prev) => {
      next = updateCartQty(prev, key, qty);
      saveCart(next);
      return next;
    });
    return next;
  }, []);

  const remove = useCallback((key: string): CartItem[] => {
    let next: CartItem[] = [];
    setItems((prev) => {
      next = removeCartItem(prev, key);
      saveCart(next);
      return next;
    });
    return next;
  }, []);

  const clear = useCallback((): CartItem[] => {
    clearCart();
    setItems([]);
    return [];
  }, []);

  const itemCount = useMemo(
    () => items.reduce((sum, item) => sum + item.qty, 0),
    [items],
  );

  const subtotal = useMemo(
    () => items.reduce((sum, item) => sum + item.unitPrice * item.qty, 0),
    [items],
  );

  return { items, itemCount, subtotal, upsert, setQty, remove, clear };
}
