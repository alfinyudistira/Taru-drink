import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  cancelOrder,
  createOrder,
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

/* ---------------- Result wrapper ---------------- */

export type Result<T> =
  | { ok: true; value: T }
  | { ok: false; error: string };

function toResult<T>(fn: () => T): Result<T> {
  try {
    return { ok: true, value: fn() };
  } catch (e) {
    return {
      ok: false,
      error: e instanceof Error ? e.message : 'Terjadi kesalahan.',
    };
  }
}

/* ---------------- Hook result ---------------- */

export interface UseOrdersResult {
  /** Semua orders, terbaru di akhir */
  orders: Order[];

  /** Order aktif (pending → shipped), newest first */
  active: Order[];

  /** History (delivered | cancelled), newest first */
  history: Order[];

  /** Statistik agregat */
  stats: OrderStats;

  /** Loyalty state (poin, tier) */
  loyalty: CustomerLoyalty;

  /** Cari 1 order by id */
  findById: (id: string) => Order | undefined;

  /** Buat order baru — return Result untuk error handling */
  create: (input: CreateOrderInput) => Result<Order>;

  /** Cancel order (safe cancel) — restore poin + refund */
  cancel: (id: string, opts?: CancelOrderOptions) => Result<Order>;

  /** Advance status (staff/system) */
  advance: (id: string, status: OrderStatus, opts?: UpdateStatusOptions) => Result<Order>;

  /** Tandai pembayaran lunas */
  markPaid: (id: string, reference?: string) => Result<Order>;
}

export function useOrders(): UseOrdersResult {
  const [orders, setOrders] = useState<Order[]>(() => loadOrders());
  const [loyalty, setLoyalty] = useState<CustomerLoyalty>(() => loadLoyalty());

  useEffect(() => subscribeOrders(setOrders), []);
  useEffect(() => subscribeLoyalty(setLoyalty), []);

  const active = useMemo(
    () =>
      orders
        .filter((o) => o.status !== 'delivered' && o.status !== 'cancelled')
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [orders],
  );

  const history = useMemo(
    () =>
      orders
        .filter((o) => o.status === 'delivered' || o.status === 'cancelled')
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [orders],
  );

  const stats = useMemo(() => getOrderStats(), [orders]);

  const findById = useCallback(
    (id: string) => orders.find((o) => o.id === id),
    [orders],
  );

  const create = useCallback(
    (input: CreateOrderInput): Result<Order> => toResult(() => createOrder(input)),
    [],
  );

  const cancel = useCallback(
    (id: string, opts?: CancelOrderOptions): Result<Order> =>
      toResult(() => cancelOrder(id, opts)),
    [],
  );

  const advance = useCallback(
    (id: string, status: OrderStatus, opts?: UpdateStatusOptions): Result<Order> =>
      toResult(() => updateOrderStatus(id, status, opts)),
    [],
  );

  const markPaid = useCallback(
    (id: string, reference?: string): Result<Order> =>
      toResult(() => markPaymentPaid(id, reference)),
    [],
  );

  return {
    orders,
    active,
    history,
    stats,
    loyalty,
    findById,
    create,
    cancel,
    advance,
    markPaid,
  };
}
