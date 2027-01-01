import { PRICE } from '../data/variants';
import {
  buildCartKey,
  calcCustomUnitPrice,
  normalizeCustomization,
} from '../data/customizer';
import { BUNDLE_SIZE } from '../components/Shared';
import { readStorage, subscribeStorage, writeStorage } from './storage';
import type {
  CartItem,
  DrinkCustomization,
  PromoCode,
  VariantId,
} from '../types/domain';

const CART_STORAGE_KEY = 'cart';
const MAX_ITEM_QTY = 20;

/* ============================================================
   PROMO CATALOG
   ============================================================ */

export const DEFAULT_PROMO_CODES: readonly PromoCode[] = [
  {
    code: 'TARU10',
    description: 'Diskon 10% untuk pesanan minimal Rp 75.000',
    discount: { type: 'percent', value: 10 },
    minSubtotal: 75000,
    maxDiscount: 35000,
    active: true,
  },
  {
    code: 'BOTANI15K',
    description: 'Potongan Rp 15.000 untuk minimal Rp 110.000',
    discount: { type: 'fixed', value: 15000 },
    minSubtotal: 110000,
    active: true,
  },
  {
    code: 'KALAFIRST',
    description: 'Diskon 15% khusus varian KALA (maks. Rp 25.000)',
    discount: { type: 'percent', value: 15 },
    minSubtotal: 28000,
    maxDiscount: 25000,
    applicableVariants: ['kala'],
    active: true,
  },
];

/* ============================================================
   VALIDATION
   ============================================================ */

function isValidCartItem(raw: unknown): raw is CartItem {
  if (!raw || typeof raw !== 'object') return false;
  const item = raw as Partial<CartItem>;
  return (
    typeof item.key === 'string' &&
    typeof item.variantId === 'string' &&
    typeof item.qty === 'number' &&
    Number.isFinite(item.qty) &&
    item.qty > 0 &&
    typeof item.unitPrice === 'number' &&
    Number.isFinite(item.unitPrice) &&
    item.unitPrice >= 0 &&
    typeof item.customization === 'object' &&
    item.customization !== null
  );
}

function clampQty(n: number): number {
  if (!Number.isFinite(n)) return 1;
  return Math.min(MAX_ITEM_QTY, Math.max(1, Math.floor(n)));
}

/* ============================================================
   LOAD / SAVE / SUBSCRIBE
   ============================================================ */

export function loadCart(): CartItem[] {
  return readStorage<CartItem[]>(CART_STORAGE_KEY, [], {
    validate: (raw): raw is CartItem[] =>
      Array.isArray(raw) && raw.every(isValidCartItem),
    migrate: (raw) => {
      if (!Array.isArray(raw)) return undefined;
      const byKey = new Map<string, CartItem>();

      for (const entry of raw) {
        if (!entry || typeof entry !== 'object') continue;
        const r = entry as Partial<CartItem>;
        if (typeof r.variantId !== 'string') continue;

        const variantId = r.variantId as VariantId;
        const customization = normalizeCustomization(r.customization);
        const qty = clampQty(typeof r.qty === 'number' ? r.qty : 1);
        const basePrice =
          typeof r.basePrice === 'number' && Number.isFinite(r.basePrice)
            ? r.basePrice
            : PRICE.can;
        const unitPrice = calcCustomUnitPrice(customization, basePrice);
        const key =
          typeof r.key === 'string' && r.key
            ? r.key
            : buildCartKey(variantId, customization, { includeNote: true });

        const cleanedItem: CartItem = {
          key,
          variantId,
          qty,
          unitPrice,
          basePrice,
          customization,
          addedAt:
            typeof r.addedAt === 'string' ? r.addedAt : new Date().toISOString(),
        };

        // Dedup by key — merge qty kalau ada duplikat
        const existing = byKey.get(key);
        if (existing) {
          byKey.set(key, {
            ...existing,
            qty: Math.min(MAX_ITEM_QTY, existing.qty + cleanedItem.qty),
          });
        } else {
          byKey.set(key, cleanedItem);
        }
      }

      return Array.from(byKey.values());
    },
  });
}

export function saveCart(items: CartItem[]): boolean {
  return writeStorage(CART_STORAGE_KEY, items);
}

export function clearCart(): boolean {
  return writeStorage(CART_STORAGE_KEY, []);
}

export function subscribeCart(onChange: (items: CartItem[]) => void): () => void {
  return subscribeStorage((key) => {
    if (key === CART_STORAGE_KEY || key === '*') {
      onChange(loadCart());
    }
  });
}

/* ============================================================
   CART OPERATIONS
   ============================================================ */

/** Tambah item custom ke keranjang; gabungkan qty jika `key` sudah ada. */
export function upsertCartItem(items: CartItem[], incoming: CartItem): CartItem[] {
  const safeQty = clampQty(incoming.qty);
  const safeCustom = normalizeCustomization(incoming.customization);
  const safeBasePrice =
    Number.isFinite(incoming.basePrice) && incoming.basePrice >= 0
      ? incoming.basePrice
      : PRICE.can;
  const safeUnitPrice = calcCustomUnitPrice(safeCustom, safeBasePrice);

  const index = items.findIndex((item) => item.key === incoming.key);

  if (index >= 0) {
    const existing = items[index];
    if (!existing) return items;
    const next = [...items];
    next[index] = {
      ...existing,
      qty: Math.min(MAX_ITEM_QTY, existing.qty + safeQty),
      // KEEP existing.unitPrice & basePrice — snapshot dari saat ditambahkan.
      // Jangan menimpa dengan incoming yang bisa punya harga baru.
    };
    return next;
  }

  return [
    ...items,
    {
      ...incoming,
      qty: safeQty,
      unitPrice: safeUnitPrice,
      basePrice: safeBasePrice,
      customization: safeCustom,
    },
  ];
}

export function updateCartQty(items: CartItem[], key: string, qty: number): CartItem[] {
  const nextQty = Math.floor(qty);
  if (!Number.isFinite(nextQty) || nextQty <= 0) {
    return items.filter((item) => item.key !== key);
  }
  const clamped = Math.min(MAX_ITEM_QTY, nextQty);
  return items.map((item) =>
    item.key === key ? { ...item, qty: clamped } : item,
  );
}

export function removeCartItem(items: CartItem[], key: string): CartItem[] {
  return items.filter((item) => item.key !== key);
}

export function getItemByKey(items: CartItem[], key: string): CartItem | undefined {
  return items.find((item) => item.key === key);
}

/* ============================================================
   PROMO EVALUATION
   ============================================================ */

export interface PromoEvaluation {
  valid: boolean;
  code?: string;
  discount: number;
  reason?: string;
}

/** Format ringkas untuk pesan error (konsisten dengan rp helper). */
function formatRp(n: number): string {
  return 'Rp ' + Math.round(n).toLocaleString('id-ID');
}

export function evaluatePromo(
  codeInput: string,
  items: CartItem[],
  catalog: readonly PromoCode[] = DEFAULT_PROMO_CODES,
  opts?: { now?: number },
): PromoEvaluation {
  const normalized = codeInput.trim().toUpperCase();
  if (!normalized) return { valid: false, discount: 0 };

  const promo = catalog.find(
    (entry) => entry.active && entry.code.toUpperCase() === normalized,
  );
  if (!promo) {
    return { valid: false, discount: 0, reason: 'Kode promo tidak ditemukan.' };
  }

  // Cek expiration
  if (promo.expiresAt) {
    const now = opts?.now ?? Date.now();
    const expiry = new Date(promo.expiresAt).getTime();
    if (Number.isFinite(expiry) && expiry < now) {
      return { valid: false, discount: 0, reason: 'Kode promo sudah kedaluwarsa.' };
    }
  }

  // Cek usage limit
  if (
    promo.usageLimit !== undefined &&
    promo.usageCount !== undefined &&
    promo.usageCount >= promo.usageLimit
  ) {
    return {
      valid: false,
      discount: 0,
      reason: 'Kode promo sudah mencapai batas penggunaan.',
    };
  }

  if (items.length === 0) {
    return { valid: false, discount: 0, reason: 'Keranjang masih kosong.' };
  }

  // Cek variant applicability
  const applicable = promo.applicableVariants;
  if (applicable && applicable.length > 0) {
    const hasApplicable = items.some((item) => applicable.includes(item.variantId));
    if (!hasApplicable) {
      return {
        valid: false,
        discount: 0,
        reason: `Kode ini hanya berlaku untuk varian ${applicable
          .map((v) => v.toUpperCase())
          .join(', ')}.`,
      };
    }
  }

  const eligibleItems =
    applicable && applicable.length > 0
      ? items.filter((item) => applicable.includes(item.variantId))
      : items;

  const eligibleSubtotal = eligibleItems.reduce(
    (sum, item) => sum + item.unitPrice * item.qty,
    0,
  );

  if (eligibleSubtotal < promo.minSubtotal) {
    const missing = promo.minSubtotal - eligibleSubtotal;
    return {
      valid: false,
      discount: 0,
      reason: `Minimal belanja ${formatRp(promo.minSubtotal)} (kurang ${formatRp(missing)}).`,
    };
  }

  let rawDiscount =
    promo.discount.type === 'percent'
      ? Math.round((eligibleSubtotal * promo.discount.value) / 100)
      : promo.discount.value;

  if (promo.discount.type === 'percent' && promo.maxDiscount !== undefined) {
    rawDiscount = Math.min(rawDiscount, promo.maxDiscount);
  }

  return {
    valid: true,
    code: promo.code,
    discount: Math.max(0, Math.min(eligibleSubtotal, rawDiscount)),
  };
}

/* ============================================================
   CART TOTALS
   ============================================================ */

export interface CartTotals {
  itemCount: number;
  subtotal: number;
  bundleSavings: number;
  promoDiscount: number;
  pointsDiscount: number;
  shippingFee: number;
  total: number;
  pointsEarned: number;
  /** Detail evaluasi promo — untuk menampilkan reason saat invalid */
  promoEvaluation: PromoEvaluation;
}

export interface CartTotalsOptions {
  promoCode?: string;
  pointsToRedeem?: number;
  shippingFee?: number;
}

/**
 * Hitung total keranjang:
 * - Bundling otomatis per 3 kaleng standar (330ml, tanpa topping)
 * - Potongan promo + penukaran poin loyalitas (1 poin = Rp 100)
 * - Poin didapat: 1 poin per Rp 10.000 total akhir
 */
export function calculateCartTotals(
  items: CartItem[],
  opts?: CartTotalsOptions,
): CartTotals {
  const itemCount = items.reduce((sum, item) => sum + item.qty, 0);
  const subtotal = items.reduce((sum, item) => sum + item.unitPrice * item.qty, 0);

  // Bundling: hanya 330ml tanpa topping
  const standardBoxQty = items
    .filter(
      (item) =>
        item.customization.size === '330ml' &&
        item.customization.toppings.length === 0,
    )
    .reduce((sum, item) => sum + item.qty, 0);

  const unitDiff = Math.max(0, BUNDLE_SIZE * PRICE.can - PRICE.box);
  const bundleSavings = Math.floor(standardBoxQty / BUNDLE_SIZE) * unitDiff;

  const promoEvaluation = opts?.promoCode
    ? evaluatePromo(opts.promoCode, items)
    : { valid: false, discount: 0 };
  const promoDiscount = promoEvaluation.discount;

  const afterPromo = Math.max(0, subtotal - bundleSavings - promoDiscount);

  const rawPoints = opts?.pointsToRedeem;
  const requestedPoints =
    typeof rawPoints === 'number' && Number.isFinite(rawPoints)
      ? Math.max(0, Math.floor(rawPoints))
      : 0;
  const pointsDiscount = Math.min(afterPromo, requestedPoints * 100);

  const rawShipping = opts?.shippingFee;
  const shippingFee =
    typeof rawShipping === 'number' && Number.isFinite(rawShipping)
      ? Math.max(0, Math.floor(rawShipping))
      : 0;

  const total = Math.max(0, afterPromo - pointsDiscount + shippingFee);
  const pointsEarned = Math.floor(total / 10000);

  return {
    itemCount,
    subtotal,
    bundleSavings,
    promoDiscount,
    pointsDiscount,
    shippingFee,
    total,
    pointsEarned,
    promoEvaluation,
  };
}

/* ============================================================
   PRESETS
   ============================================================ */

export function createCartItemFromPreset(
  variantId: VariantId,
  qty = 1,
  customization: DrinkCustomization = {
    size: '330ml',
    sugar: 50,
    ice: 'normal',
    toppings: [],
  },
): CartItem {
  const safeCustom = normalizeCustomization(customization);
  const safeQty = clampQty(qty);
  const unitPrice = calcCustomUnitPrice(safeCustom, PRICE.can);
  return {
    key: buildCartKey(variantId, safeCustom, { includeNote: true }),
    variantId,
    qty: safeQty,
    unitPrice,
    basePrice: PRICE.can,
    customization: safeCustom,
    addedAt: new Date().toISOString(),
  };
}
