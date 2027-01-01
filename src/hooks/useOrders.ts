import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  cancelOrder,
  createOrder,
  getActiveOrders,
  getHistoryOrders,
  getOrderStats,
  loadLoyalty,
  loadOrders,
  markPaymentPaid,
  subscribeLoyalty,
  subscribeOrders,
  updateOrderStatus,
  type CancelOrderOptions,
  type CreateOrderInput,
  type OrderStats,
  type UpdateStatusOptions,
} from '../services/orders';
import type { CustomerLoyalty, Order, OrderStatus } from '../types/domain';

/* ============================================================
   Result wrapper
   ============================================================ */

export type Result<T> =
  | { ok: true; value: T }
  | { ok: false; error: string; cause?: unknown };

function toResult<T>(fn: () => T): Result<T> {
  try {
    return { ok: true, value: fn() };
  } catch (e) {
    return {
      ok: false,
      error: e instanceof Error ? e.message : 'Terjadi kesalahan.',
      cause: e,
    };
  }
}

/* ============================================================
   Hook result
   ============================================================ */

export interface UseOrdersResult {
  /** Semua orders, terbaru di akhir */
  orders: Order[];

  /** Index O(1) by id — dibangun sekali per orders change */
  ordersById: ReadonlyMap<string, Order>;

  /** Order aktif (pending → shipped), newest first */
  active: Order[];

  /** History (delivered | cancelled), newest first */
  history: Order[];

  /** Statistik agregat */
  stats: OrderStats;

  /** Loyalty state (poin, tier) */
  loyalty: CustomerLoyalty;

  /** True setelah subscription pertama aktif (hydration complete) */
  isReady: boolean;

  /** Shortcut: ada order aktif? */
  hasActive: boolean;

  /** Shortcut: jumlah order aktif */
  activeCount: number;

  /** Cari 1 order by id — O(1) via ordersById */
  findById: (id: string) => Order | undefined;

  /** Buat order baru — return Result untuk error handling */
  create: (input: CreateOrderInput) => Result<Order>;

  /** Cancel order (safe cancel) — restore poin + refund */
  cancel: (id: string, opts?: CancelOrderOptions) => Result<Order>;

  /** Advance status (staff/system) */
  advance: (
    id: string,
    status: OrderStatus,
    opts?: UpdateStatusOptions,
  ) => Result<Order>;

  /** Tandai pembayaran lunas */
  markPaid: (id: string, reference?: string) => Result<Order>;

  /** Force reload dari service — untuk manual refresh (cross-tab) */
  refresh: () => void;
}

/* ============================================================
   Hook
   ============================================================ */

export function useOrders(): UseOrdersResult {
  // SSR-safe init: kalau di server, return [] daripada crash
  const [orders, setOrders] = useState<Order[]>(() =>
    typeof window === 'undefined' ? [] : loadOrders(),
  );
  const [loyalty, setLoyalty] = useState<CustomerLoyalty>(() =>
    loadLoyalty(),
  );
  const [isReady, setIsReady] = useState(false);

  /* ---------------- Subscribe (with cleanup guard) ---------------- */
  useEffect(() => {
    const unsubOrders = subscribeOrders((next) => {
      // Guard: kalau subscribe tidak pass value, load fresh
      setOrders(next ?? loadOrders());
    });
    const unsubLoyalty = subscribeLoyalty((next) => {
      setLoyalty(next ?? loadLoyalty());
    });

    setIsReady(true);

    return () => {
      if (typeof unsubOrders === 'function') unsubOrders();
      if (typeof unsubLoyalty === 'function') unsubLoyalty();
    };
  }, []);

  /* ---------------- O(1) lookup map ---------------- */
  const ordersById = useMemo(() => {
    const m = new Map<string, Order>();
    for (const o of orders) m.set(o.id, o);
    return m;
  }, [orders]);

  /* ---------------- Derived ---------------- */
  // Recompute saat orders berubah — service baca latest state
  const active = useMemo(() => getActiveOrders(), [orders]);
  const history = useMemo(() => getHistoryOrders(), [orders]);
  const stats = useMemo(() => getOrderStats(), [orders]);

  /* ---------------- Lookup ---------------- */
  const findById = useCallback(
    (id: string) => ordersById.get(id),
    [ordersById],
  );

  /* ---------------- Actions (stable, no deps) ---------------- */
  const create = useCallback(
    (input: CreateOrderInput): Result<Order> =>
      toResult(() => createOrder(input)),
    [],
  );

  const cancel = useCallback(
    (id: string, opts?: CancelOrderOptions): Result<Order> =>
      toResult(() => cancelOrder(id, opts)),
    [],
  );

  const advance = useCallback(
    (
      id: string,
      status: OrderStatus,
      opts?: UpdateStatusOptions,
    ): Result<Order> =>
      toResult(() => updateOrderStatus(id, status, opts)),
    [],
  );

  const markPaid = useCallback(
    (id: string, reference?: string): Result<Order> =>
      toResult(() => markPaymentPaid(id, reference)),
    [],
  );

  const refresh = useCallback(() => {
    setOrders(loadOrders());
    setLoyalty(loadLoyalty());
  }, []);

  return {
    orders,
    ordersById,
    active,
    history,
    stats,
    loyalty,
    isReady,
    hasActive: active.length > 0,
    activeCount: active.length,
    findById,
    create,
    cancel,
    advance,
    markPaid,
    refresh,
  };
}
