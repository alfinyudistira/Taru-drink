import type { Variant } from '../data/variants';

export type VariantId = Variant['id'];

/* ============================================================
   MASTERPIECE: Single source of truth constants
   (types derived from these — no more literal duplication)
   ============================================================ */

export const DRINK_SIZES = ['250ml', '330ml', '500ml'] as const;
export type DrinkSize = (typeof DRINK_SIZES)[number];

export const SUGAR_LEVELS = [0, 25, 50, 75, 100] as const;
export type SugarLevel = (typeof SUGAR_LEVELS)[number];

export const ICE_LEVELS = ['none', 'less', 'normal', 'extra'] as const;
export type IceLevel = (typeof ICE_LEVELS)[number];

export const TOPPING_IDS = [
  'jelly-pandan',
  'boba-aren',
  'orange-peel',
  'ginger-crystallized',
  'espresso-foam',
] as const;
export type ToppingId = (typeof TOPPING_IDS)[number];

export const PAYMENT_METHODS = [
  'cash',
  'qris',
  'card',
  'transfer',
  'ewallet',
] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const PAYMENT_STATUSES = [
  'pending',
  'paid',
  'refunded',
  'failed',
] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export const ACTIVE_ORDER_STATUSES = [
  'pending',
  'confirmed',
  'preparing',
  'ready',
  'shipped',
] as const;
export const TERMINAL_ORDER_STATUSES = ['delivered', 'cancelled'] as const;
export type OrderStatus =
  | (typeof ACTIVE_ORDER_STATUSES)[number]
  | (typeof TERMINAL_ORDER_STATUSES)[number];

export const FULFILLMENT_METHODS = ['pickup', 'delivery'] as const;
export type FulfillmentMethod = (typeof FULFILLMENT_METHODS)[number];

export const LOYALTY_TIERS = ['seedling', 'sprout', 'botanical'] as const;
export type LoyaltyTier = (typeof LOYALTY_TIERS)[number];

export const REWARD_TYPES = [
  'discount',
  'free-drink',
  'topping',
  'merch',
] as const;
export type RewardType = (typeof REWARD_TYPES)[number];

export const INVENTORY_CATEGORIES = [
  'base',
  'topping',
  'packaging',
] as const;
export type InventoryCategory = (typeof INVENTORY_CATEGORIES)[number];

export const TIMELINE_ACTORS = ['customer', 'system', 'staff'] as const;
export type TimelineActor = (typeof TIMELINE_ACTORS)[number];

/* ============================================================
   CORE — Options & Customization
   ============================================================ */

export interface DrinkCustomization {
  size: DrinkSize;
  sugar: SugarLevel;
  ice: IceLevel;
  toppings: ToppingId[];
  /** catatan khusus, max 200 karakter */
  note?: string;
}

/** Utility generic untuk picker di UI */
export interface CustomizerOption<T extends string | number = string> {
  id: T;
  label: string;
  /** tambahan / pengurangan harga dalam Rupiah */
  priceDelta: number;
  description?: string;
  /** kalau true → tidak bisa dipilih */
  disabled?: boolean;
  /** kalau true → terpilih saat default */
  defaultSelected?: boolean;
}

export type SizeOption = CustomizerOption<DrinkSize>;
export type SugarOption = CustomizerOption<SugarLevel>;
export type IceOption = CustomizerOption<IceLevel>;
export type ToppingOption = CustomizerOption<ToppingId>;

/* ============================================================
   CART & WISHLIST
   ============================================================ */

export interface CartItem {
  /** `${variantId}::${hash(customization)}` — stabil antar render */
  key: string;
  variantId: VariantId;
  qty: number;
  /** harga per item setelah customizer: basePrice + Σ priceDelta */
  unitPrice: number;
  /** snapshot harga base saat ditambahkan (audit) */
  basePrice: number;
  customization: DrinkCustomization;
  /** ISO 8601 datetime */
  addedAt: string;
}

export interface WishlistItem {
  variantId: VariantId;
  /** ISO 8601 datetime */
  addedAt: string;
}

/* ============================================================
   CUSTOMER & ADDRESS
   ============================================================ */

export interface Address {
  street: string;
  city: string;
  postalCode: string;
  province?: string;
  /** mis. "pagar hijau", "titip satpam" */
  notes?: string;
}

export interface CustomerLoyalty {
  points: number;
  tier: LoyaltyTier;
  totalEarned: number;
  totalRedeemed: number;
  /** ISO 8601 datetime */
  memberSince: string;
}

export interface Customer {
  id: string;
  name: string;
  /** nomor telepon, disarankan format E.164 atau lokal konsisten */
  phone: string;
  email?: string;
  address?: Address;
  loyalty: CustomerLoyalty;
  createdAt: string;
}

/* ============================================================
   LOYALTY & REWARDS
   ============================================================ */

export interface Reward {
  id: string;
  name: string;
  description?: string;
  pointsCost: number;
  type: RewardType;
  /** nominal Rupiah (fixed) atau persen (0–100) jika applicable */
  value?: number;
  active: boolean;
}

/* ============================================================
   PROMO
   ============================================================ */

export type PromoDiscount =
  | { type: 'percent'; value: number } // 0–100
  | { type: 'fixed'; value: number }; // Rupiah

export interface PromoCode {
  code: string;
  description: string;
  discount: PromoDiscount;
  minSubtotal: number;
  /** batas maksimum potongan (untuk tipe percent) */
  maxDiscount?: number;
  /** batasi hanya ke variant tertentu (kosong = semua) */
  applicableVariants?: VariantId[];
  /** ISO 8601 datetime */
  expiresAt?: string;
  usageLimit?: number;
  usageCount?: number;
  active: boolean;
}

/* ============================================================
   PAYMENT
   ============================================================ */

export interface Payment {
  method: PaymentMethod;
  status: PaymentStatus;
  /** jumlah dibayar (nominal) */
  amount: number;
  paidAt?: string;
  /** ID transaksi gateway / referensi bank */
  reference?: string;
}

/* ============================================================
   ORDERS & TRACKING
   ============================================================ */

export interface OrderTimelineEntry {
  status: OrderStatus;
  /** ISO 8601 datetime */
  at: string;
  note?: string;
  /** siapa yang memicu perubahan status */
  by?: TimelineActor;
}

/** Field yang dimiliki semua order (pickup maupun delivery) */
export interface OrderBase {
  id: string; // mis. "TARU-20270101-A4F2"
  items: CartItem[];
  customerName: string;
  customerPhone: string;

  /* --- Pricing breakdown --- */
  promoCode?: string;
  promoDiscount: number; // potongan dari promo
  pointsDiscount: number; // potongan dari loyalty points
  bundleSavings: number; // potongan otomatis bundling
  shippingFee: number; // 0 untuk pickup

  /**
   * Rumus:
   *   subtotal = Σ(unitPrice × qty)
   *   discount = promoDiscount + pointsDiscount
   *   total    = subtotal − discount − bundleSavings + shippingFee
   */
  subtotal: number;
  discount: number;
  total: number;

  /* --- Loyalty --- */
  pointsEarned: number;
  pointsUsed: number;

  /* --- Status & Payment --- */
  status: OrderStatus;
  timeline: OrderTimelineEntry[];
  payment: Payment;

  /** ISO 8601 datetime */
  createdAt: string;

  /* --- Cancellation --- */
  cancelledAt?: string;
  cancelReason?: string;
}

export interface PickupOrder extends OrderBase {
  fulfillment: 'pickup';
  /** alamat/lokasi pengambilan */
  pickupLocation: string;
  /** jadwal pickup (opsional, kalau bukan ASAP) */
  pickupAt?: string;
}

export interface DeliveryOrder extends OrderBase {
  fulfillment: 'delivery';
  address: Address;
  courier?: string;
  trackingNumber?: string;
  /** ISO 8601 datetime */
  estimatedArrival?: string;
}

/** Discriminated union — TS akan paksa cek `fulfillment` sebelum akses address/pickupLocation */
export type Order = PickupOrder | DeliveryOrder;

/* ============================================================
   INVENTORY
   ============================================================ */

export interface InventoryItem {
  id: string;
  name: string;
  category: InventoryCategory;
  /** link ke variant (base) atau topping — untuk traceability */
  refId?: VariantId | ToppingId;
  stock: number;
  unit: string; // "kaleng", "porsi", "gram", "pcs"
  minThreshold: number;
  /** harga modal per unit — untuk margin calc */
  costPrice?: number;
  /** ISO 8601 datetime */
  updatedAt: string;
}

/* ============================================================
   BASIC HELPERS (existing)
   ============================================================ */

/** Item dianggap low stock jika di bawah threshold */
export const isLowStock = (item: InventoryItem): boolean =>
  item.stock > 0 && item.stock <= item.minThreshold;

/** Item dianggap out of stock */
export const isOutOfStock = (item: InventoryItem): boolean => item.stock <= 0;

/** Total potongan gabungan (promo + points) */
export const totalDiscount = (order: OrderBase): number =>
  order.promoDiscount + order.pointsDiscount;

/* ============================================================
   MASTERPIECE: TYPE GUARDS
   ============================================================ */

/** Narrowing guard untuk `Order` union → akses `pickupLocation`/`pickupAt`. */
export const isPickupOrder = (o: Order): o is PickupOrder =>
  o.fulfillment === 'pickup';

/** Narrowing guard untuk `Order` union → akses `address`/`courier`. */
export const isDeliveryOrder = (o: Order): o is DeliveryOrder =>
  o.fulfillment === 'delivery';

/** Narrowing guard untuk `PromoDiscount` → akses `value` sebagai persen. */
export const isPercentPromo = (
  d: PromoDiscount,
): d is Extract<PromoDiscount, { type: 'percent' }> => d.type === 'percent';

/** Narrowing guard untuk `PromoDiscount` → akses `value` sebagai Rupiah. */
export const isFixedPromo = (
  d: PromoDiscount,
): d is Extract<PromoDiscount, { type: 'fixed' }> => d.type === 'fixed';

/** True bila order masih dalam pipeline aktif (belum final). */
export const isActiveOrderStatus = (status: OrderStatus): boolean =>
  (ACTIVE_ORDER_STATUSES as readonly string[]).includes(status);

/** True bila order sudah final (delivered atau cancelled). */
export const isTerminalOrderStatus = (status: OrderStatus): boolean =>
  (TERMINAL_ORDER_STATUSES as readonly string[]).includes(status);

/* ============================================================
   MASTERPIECE: LOYALTY HELPERS
   ============================================================ */

/** Threshold per tier — single source of truth (menggantikan hardcoded di Club.tsx). */
export const TIER_THRESHOLDS: Record<LoyaltyTier, number> = {
  seedling: 0,
  sprout: 500,
  botanical: 2000,
};

/** Derive tier dari totalEarned — inverse lookup. */
export function tierForPoints(totalEarned: number): LoyaltyTier {
  if (totalEarned >= TIER_THRESHOLDS.botanical) return 'botanical';
  if (totalEarned >= TIER_THRESHOLDS.sprout) return 'sprout';
  return 'seedling';
}

/** Tier berikutnya, atau `null` bila sudah tertinggi. */
export function nextTier(tier: LoyaltyTier): LoyaltyTier | null {
  const idx = LOYALTY_TIERS.indexOf(tier);
  if (idx < 0 || idx >= LOYALTY_TIERS.length - 1) return null;
  return LOYALTY_TIERS[idx + 1] ?? null;
}

/** Berapa poin lagi untuk naik tier? `0` bila sudah tertinggi. */
export function pointsForNextTier(totalEarned: number): number {
  const tier = tierForPoints(totalEarned);
  const next = nextTier(tier);
  if (!next) return 0;
  return Math.max(0, TIER_THRESHOLDS[next] - totalEarned);
}

/** Progress 0–100 dalam tier saat ini (untuk progress bar). */
export function tierProgress(totalEarned: number): number {
  const tier = tierForPoints(totalEarned);
  const next = nextTier(tier);
  if (!next) return 100;
  const from = TIER_THRESHOLDS[tier];
  const to = TIER_THRESHOLDS[next];
  const range = to - from;
  if (range <= 0) return 100;
  return Math.min(100, Math.max(0, ((totalEarned - from) / range) * 100));
}

/* ============================================================
   MASTERPIECE: CART HELPERS
   ============================================================ */

/** Total qty di cart (sum semua item.qty, bukan unique count). */
export const cartItemCount = (items: readonly CartItem[]): number =>
  items.reduce((n, i) => n + i.qty, 0);

/** Total harga cart sebelum diskon. */
export const cartTotal = (items: readonly CartItem[]): number =>
  items.reduce((n, i) => n + i.unitPrice * i.qty, 0);

/** Cari 1 item di cart by key — O(n). */
export const findCartItem = (
  items: readonly CartItem[],
  key: string,
): CartItem | undefined => items.find((i) => i.key === key);

/** Semua item di cart untuk variant tertentu (multi-customization). */
export const cartByVariant = (
  items: readonly CartItem[],
  variantId: VariantId,
): CartItem[] => items.filter((i) => i.variantId === variantId);

/* ============================================================
   MASTERPIECE: ORDER MONEY HELPERS
   ============================================================ */

/**
 * Total hemat = promo + points + bundle.
 * Berbeda dari `totalDiscount` yang hanya promo + points.
 */
export const totalSavings = (order: OrderBase): number =>
  order.promoDiscount + order.pointsDiscount + order.bundleSavings;

/**
 * Subtotal bersih sebelum ongkir.
 * `subtotal − totalSavings` → harga yang benar-benar dibayar untuk item.
 */
export const netSubtotal = (order: OrderBase): number =>
  order.subtotal -
  order.promoDiscount -
  order.pointsDiscount -
  order.bundleSavings;

/** True bila pembayaran sudah lunas (tidak pending/refunded/failed). */
export const isPaymentComplete = (order: OrderBase): boolean =>
  order.payment.status === 'paid';

/* ============================================================
   MASTERPIECE: TIMELINE HELPERS
   ============================================================ */

/** Entry terakhir di timeline (asumsi kronologis). */
export const latestTimelineEntry = (
  order: OrderBase,
): OrderTimelineEntry | undefined =>
  order.timeline.length > 0
    ? order.timeline[order.timeline.length - 1]
    : undefined;

/** True bila status pernah tercapai (ada di timeline). */
export const hasReachedStatus = (
  order: OrderBase,
  status: OrderStatus,
): boolean => order.timeline.some((t) => t.status === status);

/* ============================================================
   MASTERPIECE: UTILITY TYPES
   ============================================================ */

/** Recursive readonly — untuk snapshot immutable / frozen state. */
export type DeepReadonly<T> = T extends (...args: never[]) => unknown
  ? T
  : T extends readonly (infer U)[]
    ? readonly DeepReadonly<U>[]
    : T extends object
      ? { readonly [K in keyof T]: DeepReadonly<T[K]> }
      : T;

/** Flatten intersection types — bikin IDE tooltip lebih readable. */
export type Prettify<T> = { [K in keyof T]: T[K] } & {};

/** Buat sebagian field jadi optional, sisanya wajib. */
export type Optional<T, K extends keyof T> = Omit<T, K> &
  Partial<Pick<T, K>>;

/** Pastikan hanya field tertentu yang wajib, sisanya optional. */
export type RequiredOnly<T, K extends keyof T> = Required<Pick<T, K>> &
  Partial<Omit<T, K>>;

/**
 * Exhaustive check — throw bila switch tidak lengkap.
 * Compile-time error bila ada case baru yang belum dihandle.
 *
 * @example
 * switch (status) {
 *   case 'pending': return 'Menunggu';
 *   case 'delivered': return 'Selesai';
 *   default: return assertNever(status);  // TS error bila ada status baru
 * }
 */
export function assertNever(x: never): never {
  throw new Error(`Unexpected value: ${String(x)}`);
}

/* ============================================================
   MASTERPIECE: BRAND TYPES (opt-in, future migration)
   ============================================================
   Brand types = nominal typing untuk primitives.
   Mencegah `orderId` tertukar dengan `variantId`, atau
   `rupiah` (number) tertukar dengan `points` (number).

   Migrasi bertahap:
   - Sekarang: `id: string` (existing) — pakai `asOrderId('...')` saat passing
   - Nanti: `id: OrderId` — TS akan paksa factory di semua call site

   @example
   const o = { id: asOrderId('TARU-2027-001'), ... };
   const total = asRupiah(79000);
   ============================================================ */

type Brand<T, B extends string> = T & { readonly __brand: B };

/** Order ID yang di-brand — mencegah cross-assignment dengan string lain. */
export type OrderId = Brand<string, 'OrderId'>;

/** Rupiah amount — mencegah cross-assignment dengan poin / qty. */
export type Rupiah = Brand<number, 'Rupiah'>;

/** Loyalty poin — beda domain dari Rupiah meski sama-sama number. */
export type Points = Brand<number, 'Points'>;

/** Factory untuk OrderId — satu-satunya jalan untuk membuat. */
export const asOrderId = (s: string): OrderId => s as OrderId;

/** Factory untuk Rupiah. */
export const asRupiah = (n: number): Rupiah => n as Rupiah;

/** Factory untuk Points. */
export const asPoints = (n: number): Points => n as Points;
