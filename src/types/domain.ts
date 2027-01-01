import type { Variant } from '../data/variants';

export type VariantId = Variant['id'];

/* ============================================================
   CORE — Options & Customization
   ============================================================ */

export type DrinkSize = '250ml' | '330ml' | '500ml';
export type SugarLevel = 0 | 25 | 50 | 75 | 100;
export type IceLevel = 'none' | 'less' | 'normal' | 'extra';

export type ToppingId =
  | 'jelly-pandan'
  | 'boba-aren'
  | 'orange-peel'
  | 'ginger-crystallized'
  | 'espresso-foam';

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

/** Typed aliases — siap pakai untuk props `options` */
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

export type LoyaltyTier = 'seedling' | 'sprout' | 'botanical';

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
  type: 'discount' | 'free-drink' | 'topping' | 'merch';
  /** nominal Rupiah (fixed) atau persen (0–100) jika applicable */
  value?: number;
  active: boolean;
}

/* ============================================================
   PROMO
   ============================================================ */

export type PromoDiscount =
  | { type: 'percent'; value: number } // 0–100
  | { type: 'fixed'; value: number };   // Rupiah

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

export type PaymentMethod = 'cash' | 'qris' | 'card' | 'transfer' | 'ewallet';
export type PaymentStatus = 'pending' | 'paid' | 'refunded' | 'failed';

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

export type OrderStatus =
  | 'pending'
  | 'confirmed'
  | 'preparing'
  | 'ready'
  | 'shipped'
  | 'delivered'
  | 'cancelled';

export type FulfillmentMethod = 'pickup' | 'delivery';

export interface OrderTimelineEntry {
  status: OrderStatus;
  /** ISO 8601 datetime */
  at: string;
  note?: string;
  /** siapa yang memicu perubahan status */
  by?: 'customer' | 'system' | 'staff';
}

/** Field yang dimiliki semua order (pickup maupun delivery) */
export interface OrderBase {
  id: string; // mis. "TARU-20270101-A4F2"
  items: CartItem[];
  customerName: string;
  customerPhone: string;

  /* --- Pricing breakdown --- */
  promoCode?: string;
  promoDiscount: number;    // potongan dari promo
  pointsDiscount: number;   // potongan dari loyalty points
  bundleSavings: number;    // potongan otomatis bundling
  shippingFee: number;      // 0 untuk pickup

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
  category: 'base' | 'topping' | 'packaging';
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
   HELPERS (computed / derived)
   ============================================================ */

/** Item dianggap low stock jika di bawah threshold */
export const isLowStock = (item: InventoryItem): boolean =>
  item.stock > 0 && item.stock <= item.minThreshold;

/** Item dianggap out of stock */
export const isOutOfStock = (item: InventoryItem): boolean => item.stock <= 0;

/** Total potongan gabungan (promo + points) */
export const totalDiscount = (order: OrderBase): number =>
  order.promoDiscount + order.pointsDiscount;

/** Apakah order bisa di-cancel? */
export const isCancellable = (order: Order): boolean =>
  order.status === 'pending' || order.status === 'confirmed';
