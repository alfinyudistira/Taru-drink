import type { Variant } from '../data/variants';

export type VariantId = Variant['id'];

/* ---------------- Drink Customizer ---------------- */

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
  note?: string;
}

export interface CustomizerOption<T extends string | number = string> {
  id: T;
  label: string;
  priceDelta: number; // tambahan / pengurangan harga dalam Rupiah
  description?: string;
}

/* ---------------- Cart & Wishlist ---------------- */

export interface CartItem {
  key: string; // hash unik dari variantId + customization
  variantId: VariantId;
  qty: number;
  unitPrice: number; // harga per item setelah customizer
  customization: DrinkCustomization;
  addedAt: string;
}

/* ---------------- Orders & Tracking ---------------- */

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
  at: string;
  note?: string;
}

export interface Order {
  id: string; // mis. "TARU-20270101-A4F2"
  items: CartItem[];
  fulfillment: FulfillmentMethod;
  customerName: string;
  customerPhone: string;
  address?: string;
  promoCode?: string;
  subtotal: number;
  discount: number;
  bundleSavings: number;
  total: number;
  pointsEarned: number;
  status: OrderStatus;
  timeline: OrderTimelineEntry[];
  createdAt: string;
}

/* ---------------- Loyalty & Promo ---------------- */

export interface PromoCode {
  code: string;
  description: string;
  type: 'percent' | 'fixed';
  value: number; // persen (0–100) atau nominal Rupiah
  minSubtotal: number;
  active: boolean;
}

/* ---------------- Inventory ---------------- */

export interface InventoryItem {
  id: string;
  name: string;
  category: 'base' | 'topping' | 'packaging';
  stock: number;
  minThreshold: number;
  unit: string;
}
