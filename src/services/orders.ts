// src/services/orders.ts

import { generateId, readStorage, subscribeStorage, writeStorage } from './storage';
import type {
  Address,
  CartItem,
  CustomerLoyalty,
  FulfillmentMethod,
  LoyaltyTier,
  Order,
  OrderStatus,
  OrderTimelineEntry,
  Payment,
} from '../types/domain';

/* ============================================================
   CONSTANTS
   ============================================================ */

const ORDERS_KEY = 'orders';
const LOYALTY_KEY = 'loyalty';

const MAX_ORDERS = 100;
const RUPIAH_PER_POINT = 100;
const TIER_SPROUT = 500;
const TIER_BOTANICAL = 2000;

const CANCELLABLE_STATUSES: readonly OrderStatus[] = [
  'pending',
  'confirmed',
  'preparing',
];

/* ============================================================
   LOYALTY — tier, points, storage
   ============================================================ */

export function computeTier(totalEarned: number): LoyaltyTier {
  if (totalEarned >= TIER_BOTANICAL) return 'botanical';
  if (totalEarned >= TIER_SPROUT) return 'sprout';
  return 'seedling';
}

export function estimatePointsEarned(totalRp: number): number {
  return Math.floor(Math.max(0, totalRp) / 10000);
}

function isValidLoyalty(raw: unknown): raw is CustomerLoyalty {
  if (!raw || typeof raw !== 'object') return false;
  const l = raw as Partial<CustomerLoyalty>;
  return (
    typeof l.points === 'number' &&
    Number.isFinite(l.points) &&
    l.points >= 0 &&
    typeof l.totalEarned === 'number' &&
    Number.isFinite(l.totalEarned) &&
    l.totalEarned >= 0 &&
    typeof l.totalRedeemed === 'number' &&
    Number.isFinite(l.totalRedeemed) &&
    l.totalRedeemed >= 0 &&
    typeof l.memberSince === 'string' &&
    (l.tier === 'seedling' || l.tier === 'sprout' || l.tier === 'botanical')
  );
}

const EMPTY_LOYALTY: CustomerLoyalty = {
  points: 0,
  tier: 'seedling',
  totalEarned: 0,
  totalRedeemed: 0,
  memberSince: '',
};

function ensureMemberSince(l: CustomerLoyalty): CustomerLoyalty {
  if (l.memberSince) return l;
  return { ...l, memberSince: new Date().toISOString() };
}

export function loadLoyalty(): CustomerLoyalty {
  return readStorage<CustomerLoyalty>(LOYALTY_KEY, EMPTY_LOYALTY, {
    validate: isValidLoyalty,
  });
}

export function saveLoyalty(l: CustomerLoyalty): boolean {
  return writeStorage(LOYALTY_KEY, ensureMemberSince(l));
}

export function subscribeLoyalty(
  onChange: (loyalty: CustomerLoyalty) => void,
): () => void {
  return subscribeStorage((key) => {
    if (key === LOYALTY_KEY || key === '*') {
      onChange(loadLoyalty());
    }
  });
}

export function awardPoints(amount: number): CustomerLoyalty {
  if (!Number.isFinite(amount) || amount <= 0) return loadLoyalty();
  const loyalty = loadLoyalty();
  const totalEarned = loyalty.totalEarned + amount;
  const next = ensureMemberSince({
    ...loyalty,
    points: loyalty.points + amount,
    totalEarned,
    tier: computeTier(totalEarned),
  });
  saveLoyalty(next);
  return next;
}

export function redeemPoints(amount: number): CustomerLoyalty {
  if (!Number.isFinite(amount) || amount <= 0) return loadLoyalty();
  const loyalty = loadLoyalty();
  if (loyalty.points < amount) {
    throw new Error(`Poin tidak cukup: punya ${loyalty.points}, butuh ${amount}.`);
  }
  const next = ensureMemberSince({
    ...loyalty,
    points: loyalty.points - amount,
    totalRedeemed: loyalty.totalRedeemed + amount,
  });
  saveLoyalty(next);
  return next;
}

export function restorePoints(amount: number): CustomerLoyalty {
  if (!Number.isFinite(amount) || amount <= 0) return loadLoyalty();
  const loyalty = loadLoyalty();
  const next = ensureMemberSince({
    ...loyalty,
    points: loyalty.points + amount,
    totalRedeemed: Math.max(0, loyalty.totalRedeemed - amount),
  });
  saveLoyalty(next);
  return next;
}

export function canRedeemPoints(points: number): { ok: boolean; reason?: string } {
  if (!Number.isFinite(points) || points <= 0) return { ok: true };
  const loyalty = loadLoyalty();
  if (loyalty.points < points) {
    return {
      ok: false,
      reason: `Poin tidak cukup. Kamu punya ${loyalty.points} poin, butuh ${points}.`,
    };
  }
  return { ok: true };
}

/* ============================================================
   ORDERS — validation & storage
   ============================================================ */

function isValidCartItem(raw: unknown): raw is CartItem {
  if (!raw || typeof raw !== 'object') return false;
  const c = raw as Partial<CartItem>;
  return (
    typeof c.key === 'string' &&
    typeof c.variantId === 'string' &&
    typeof c.qty === 'number' &&
    Number.isFinite(c.qty) &&
    c.qty > 0 &&
    typeof c.unitPrice === 'number' &&
    Number.isFinite(c.unitPrice) &&
    c.unitPrice >= 0 &&
    typeof c.customization === 'object' &&
    c.customization !== null
  );
}

function isValidPayment(raw: unknown): raw is Payment {
  if (!raw || typeof raw !== 'object') return false;
  const p = raw as Partial<Payment>;
  return (
    typeof p.method === 'string' &&
    typeof p.status === 'string' &&
    typeof p.amount === 'number' &&
    Number.isFinite(p.amount) &&
    p.amount >= 0
  );
}

function isValidTimeline(raw: unknown): raw is OrderTimelineEntry[] {
  return (
    Array.isArray(raw) &&
    raw.every((e) => {
      if (!e || typeof e !== 'object') return false;
      const t = e as Partial<OrderTimelineEntry>;
      return typeof t.status === 'string' && typeof t.at === 'string';
    })
  );
}

function isValidOrder(raw: unknown): raw is Order {
  if (!raw || typeof raw !== 'object') return false;
  const o = raw as Partial<Order>;
  if (
    typeof o.id !== 'string' ||
    !Array.isArray(o.items) ||
    !o.items.every(isValidCartItem) ||
    typeof o.customerName !== 'string' ||
    typeof o.customerPhone !== 'string' ||
    typeof o.subtotal !== 'number' ||
    typeof o.total !== 'number' ||
    typeof o.status !== 'string' ||
    !isValidTimeline(o.timeline) ||
    !isValidPayment(o.payment) ||
    typeof o.createdAt !== 'string'
  ) {
    return false;
  }

  if (o.fulfillment === 'pickup') {
    return typeof (o as { pickupLocation?: unknown }).pickupLocation === 'string';
  }
  if (o.fulfillment === 'delivery') {
    const a = (o as { address?: Partial<Address> }).address;
    return (
      !!a &&
      typeof a === 'object' &&
      typeof a.street === 'string' &&
      typeof a.city === 'string' &&
      typeof a.postalCode === 'string'
    );
  }
  return false;
}

export function loadOrders(): Order[] {
  return readStorage<Order[]>(ORDERS_KEY, [], {
    validate: (raw): raw is Order[] =>
      Array.isArray(raw) && raw.every(isValidOrder),
    migrate: (raw) => {
      if (!Array.isArray(raw)) return undefined;
      return raw.filter(isValidOrder);
    },
  });
}

export function saveOrders(orders: Order[]): boolean {
  return writeStorage(ORDERS_KEY, orders.slice(-MAX_ORDERS));
}

export function clearOrders(): boolean {
  return writeStorage(ORDERS_KEY, []);
}

export function subscribeOrders(
  onChange: (orders: Order[]) => void,
): () => void {
  return subscribeStorage((key) => {
    if (key === ORDERS_KEY || key === '*') {
      onChange(loadOrders());
    }
  });
}

export function getOrderById(id: string): Order | undefined {
  return loadOrders().find((o) => o.id === id);
}

export function getActiveOrders(): Order[] {
  return loadOrders()
    .filter((o) => o.status !== 'delivered' && o.status !== 'cancelled')
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function getHistoryOrders(): Order[] {
  return loadOrders()
    .filter((o) => o.status === 'delivered' || o.status === 'cancelled')
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/* ============================================================
   STATE MACHINE
   ============================================================ */

export function isTerminalStatus(status: OrderStatus): boolean {
  return status === 'delivered' || status === 'cancelled';
}

function getValidTransitions(
  current: OrderStatus,
  fulfillment: FulfillmentMethod,
): OrderStatus[] {
  if (isTerminalStatus(current)) return [];
  const next: OrderStatus[] = [];

  switch (current) {
    case 'pending':
      next.push('confirmed');
      break;
    case 'confirmed':
      next.push('preparing');
      break;
    case 'preparing':
      next.push(fulfillment === 'pickup' ? 'ready' : 'shipped');
      break;
    case 'ready':
      if (fulfillment === 'pickup') next.push('delivered');
      break;
    case 'shipped':
      if (fulfillment === 'delivery') next.push('delivered');
      break;
  }

  next.push('cancelled');
  return next;
}

export function canTransitionTo(
  order: Order,
  next: OrderStatus,
): { ok: boolean; reason?: string } {
  const valid = getValidTransitions(order.status, order.fulfillment);
  if (!valid.includes(next)) {
    return {
      ok: false,
      reason: `Transisi "${order.status}" → "${next}" tidak diizinkan. Valid: ${
        valid.join(', ') || '(tidak ada)'
      }.`,
    };
  }
  return { ok: true };
}

export function nextSuggestedStatus(order: Order): OrderStatus | null {
  const valid = getValidTransitions(order.status, order.fulfillment).filter(
    (s) => s !== 'cancelled',
  );
  return valid[0] ?? null;
}

/* ============================================================
   ORDER CREATION
   ============================================================ */

export interface CreateOrderInput {
  items: CartItem[];
  fulfillment: FulfillmentMethod;
  customerName: string;
  customerPhone: string;

  // Pickup-specific
  pickupLocation?: string;
  pickupAt?: string;

  // Delivery-specific
  address?: Address;

  // Payment
  payment: Payment;

  // Promo
  promoCode?: string;

  // Totals breakdown (from cart.calculateCartTotals)
  subtotal: number;
  promoDiscount: number;
  pointsDiscount: number; // Rp
  bundleSavings: number;
  shippingFee: number;
  total: number;
  pointsEarned: number;
}

export function createOrder(input: CreateOrderInput): Order {
  if (!input.items.length) {
    throw new Error('Tidak bisa membuat order dengan keranjang kosong.');
  }
  if (!input.customerName.trim()) {
    throw new Error('Nama customer harus diisi.');
  }
  if (!input.customerPhone.trim()) {
    throw new Error('Nomor telepon harus diisi.');
  }
  if (!Number.isFinite(input.total) || input.total < 0) {
    throw new Error('Total order tidak valid.');
  }

  // Normalize points discount → multiple of 100 Rp (1 poin = Rp 100)
  const pointsDiscount =
    Math.max(0, Math.floor((input.pointsDiscount || 0) / RUPIAH_PER_POINT)) *
    RUPIAH_PER_POINT;
  const pointsUsed = pointsDiscount / RUPIAH_PER_POINT;

  if (pointsUsed > 0) {
    const check = canRedeemPoints(pointsUsed);
    if (!check.ok) throw new Error(check.reason);
  }

  if (input.fulfillment === 'pickup' && !input.pickupLocation) {
    throw new Error('Lokasi pengambilan wajib untuk pickup.');
  }
  if (input.fulfillment === 'delivery' && !input.address) {
    throw new Error('Alamat wajib untuk delivery.');
  }

  const now = new Date().toISOString();
  const id = generateId('TARU');
  const discount = input.promoDiscount + pointsDiscount;

  const base = {
    id,
    items: input.items,
    customerName: input.customerName,
    customerPhone: input.customerPhone,
    promoCode: input.promoCode,
    promoDiscount: input.promoDiscount,
    pointsDiscount,
    pointsUsed,
    bundleSavings: input.bundleSavings,
    shippingFee: input.shippingFee,
    subtotal: input.subtotal,
    discount,
    total: input.total,
    pointsEarned: input.pointsEarned,
    status: 'pending' as OrderStatus,
    timeline: [
      {
        status: 'pending' as OrderStatus,
        at: now,
        by: 'customer' as const,
        note: 'Order dibuat',
      },
    ],
    payment: input.payment,
    createdAt: now,
  };

  let order: Order;
  if (input.fulfillment === 'pickup') {
    order = {
      ...base,
      fulfillment: 'pickup',
      pickupLocation: input.pickupLocation!,
      pickupAt: input.pickupAt,
    };
  } else {
    order = {
      ...base,
      fulfillment: 'delivery',
      address: input.address!,
    };
  }

  // Redeem points immediately (atomic-ish: check first, then save)
  if (pointsUsed > 0) {
    redeemPoints(pointsUsed);
  }

  const existing = loadOrders();
  saveOrders([...existing, order]);

  return order;
}

/* ============================================================
   STATUS UPDATES
   ============================================================ */

export interface UpdateStatusOptions {
  by?: 'customer' | 'system' | 'staff';
  note?: string;
}

export function updateOrderStatus(
  orderId: string,
  nextStatus: OrderStatus,
  opts?: UpdateStatusOptions,
): Order {
  if (nextStatus === 'cancelled') {
    throw new Error('Gunakan cancelOrder() untuk pembatalan.');
  }

  const orders = loadOrders();
  const idx = orders.findIndex((o) => o.id === orderId);
  if (idx < 0) throw new Error(`Order "${orderId}" tidak ditemukan.`);

  const order = orders[idx];
  if (!order) throw new Error(`Order "${orderId}" tidak valid.`);

  const check = canTransitionTo(order, nextStatus);
  if (!check.ok) throw new Error(check.reason);

  const now = new Date().toISOString();
  const timelineEntry: OrderTimelineEntry = {
    status: nextStatus,
    at: now,
    by: opts?.by ?? 'system',
    note: opts?.note,
  };

  let updated: Order = {
    ...order,
    status: nextStatus,
    timeline: [...order.timeline, timelineEntry],
  };

  // Side effects on delivery
  if (nextStatus === 'delivered') {
    if (order.pointsEarned > 0) {
      awardPoints(order.pointsEarned);
    }
    // Assume cash on delivery if payment still pending
    if (updated.payment.status === 'pending') {
      updated = {
        ...updated,
        payment: { ...updated.payment, status: 'paid', paidAt: now },
      };
    }
  }

  const next = [...orders];
  next[idx] = updated;
  saveOrders(next);

  return updated;
}

/* ============================================================
   CANCELLATION — "safe cancel"
   ============================================================ */

export interface CancelOrderOptions {
  reason?: string;
  by?: 'customer' | 'system' | 'staff';
}

export function isCancellable(order: Order): boolean {
  return CANCELLABLE_STATUSES.includes(order.status);
}

/**
 * Pembatalan aman:
 * 1. Customer self-service: hanya dari `pending | confirmed | preparing`.
 * 2. Staff bisa cancel dari non-terminal apapun (kecuali delivered).
 * 3. Restore poin yang sudah dipakai (jika `pointsDiscount > 0`).
 * 4. Refund payment kalau status `paid` → `refunded`.
 * 5. Update status → `cancelled` + timeline entry.
 *
 * Tidak diizinkan cancel dari `delivered` — harus lewat flow retur.
 */
export function cancelOrder(
  orderId: string,
  opts?: CancelOrderOptions,
): Order {
  const orders = loadOrders();
  const idx = orders.findIndex((o) => o.id === orderId);
  if (idx < 0) throw new Error(`Order "${orderId}" tidak ditemukan.`);

  const order = orders[idx];
  if (!order) throw new Error(`Order "${orderId}" tidak valid.`);

  const by = opts?.by ?? 'customer';

  if (order.status === 'delivered') {
    throw new Error(
      'Order sudah terkirim/diambil. Untuk pengembalian, gunakan flow retur.',
    );
  }
  if (order.status === 'cancelled') {
    throw new Error('Order sudah dibatalkan sebelumnya.');
  }

  if (by !== 'staff' && !isCancellable(order)) {
    throw new Error(
      `Order dengan status "${order.status}" hanya dapat dibatalkan oleh staff.`,
    );
  }

  const now = new Date().toISOString();

  // 1. Restore used points
  const pointsUsed = Math.floor(order.pointsDiscount / RUPIAH_PER_POINT);
  if (pointsUsed > 0) {
    restorePoints(pointsUsed);
  }

  // 2. Refund payment if already paid
  let payment = order.payment;
  if (payment.status === 'paid') {
    payment = { ...payment, status: 'refunded' };
  }

  // 3. Timeline
  const timelineEntry: OrderTimelineEntry = {
    status: 'cancelled',
    at: now,
    by,
    note: opts?.reason,
  };

  const updated: Order = {
    ...order,
    status: 'cancelled',
    cancelledAt: now,
    cancelReason: opts?.reason,
    payment,
    timeline: [...order.timeline, timelineEntry],
  };

  const next = [...orders];
  next[idx] = updated;
  saveOrders(next);

  return updated;
}

/* ============================================================
   PAYMENT
   ============================================================ */

export function markPaymentPaid(orderId: string, reference?: string): Order {
  const orders = loadOrders();
  const idx = orders.findIndex((o) => o.id === orderId);
  if (idx < 0) throw new Error(`Order "${orderId}" tidak ditemukan.`);

  const order = orders[idx];
  if (!order) throw new Error(`Order "${orderId}" tidak valid.`);

  if (order.payment.status === 'paid') return order;

  if (order.payment.status === 'refunded' || order.payment.status === 'failed') {
    throw new Error(
      `Pembayaran tidak bisa ditandai paid: status saat ini "${order.payment.status}".`,
    );
  }

  const now = new Date().toISOString();
  const updated: Order = {
    ...order,
    payment: {
      ...order.payment,
      status: 'paid',
      paidAt: now,
      reference: reference ?? order.payment.reference,
    },
  };

  const next = [...orders];
  next[idx] = updated;
  saveOrders(next);

  return updated;
}

/* ============================================================
   STATS & SUMMARY
   ============================================================ */

export interface OrderSummary {
  id: string;
  status: OrderStatus;
  fulfillment: FulfillmentMethod;
  total: number;
  itemCount: number;
  createdAt: string;
}

export function toOrderSummary(order: Order): OrderSummary {
  return {
    id: order.id,
    status: order.status,
    fulfillment: order.fulfillment,
    total: order.total,
    itemCount: order.items.reduce((sum, i) => sum + i.qty, 0),
    createdAt: order.createdAt,
  };
}

export interface OrderStats {
  totalOrders: number;
  activeOrders: number;
  completedOrders: number;
  cancelledOrders: number;
  totalSpent: number;
  averageOrderValue: number;
}

export function getOrderStats(): OrderStats {
  const orders = loadOrders();
  const activeOrders = orders.filter(
    (o) => o.status !== 'delivered' && o.status !== 'cancelled',
  ).length;
  const completed = orders.filter((o) => o.status === 'delivered');
  const cancelledOrders = orders.filter((o) => o.status === 'cancelled').length;

  const totalSpent = completed.reduce((sum, o) => sum + o.total, 0);
  const averageOrderValue =
    completed.length > 0 ? Math.round(totalSpent / completed.length) : 0;

  return {
    totalOrders: orders.length,
    activeOrders,
    completedOrders: completed.length,
    cancelledOrders,
    totalSpent,
    averageOrderValue,
  };
}

/* ============================================================
   UTILITIES
   ============================================================ */

/** Ambil item dari order untuk "re-order" (re-add ke cart). */
export function getOrderItemsForReorder(orderId: string): CartItem[] {
  const order = getOrderById(orderId);
  if (!order) return [];
  return order.items.map((item) => ({
    ...item,
    addedAt: new Date().toISOString(),
  }));
}

/** Reset semua order + loyalty (untuk testing / reset data app). */
export function resetOrdersAndLoyalty(): void {
  writeStorage(ORDERS_KEY, []);
  writeStorage(LOYALTY_KEY, EMPTY_LOYALTY);
}
