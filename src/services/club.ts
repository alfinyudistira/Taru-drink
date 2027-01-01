import { variants, getVariantById } from '../data/variants';
import { TOPPING_OPTIONS } from '../data/customizer';
import { generateId, readStorage, writeStorage } from './storage';
import { loadLoyalty } from './orders';
import type {
  CartItem,
  Customer,
  InventoryItem,
  Reward,
  VariantId,
  WishlistItem,
} from '../types/domain';

export const REWARDS: readonly Reward[] = [
  { id: 'RWD-TOPPING', name: 'Gratis topping', pointsCost: 5, type: 'topping', value: 5000, active: true },
  { id: 'RWD-DISKON', name: 'Potongan Rp 15.000', pointsCost: 10, type: 'discount', value: 15000, active: true },
  { id: 'RWD-KALENG', name: 'Gratis 1 kaleng', pointsCost: 15, type: 'free-drink', value: 28000, active: true },
];

const seed = (): InventoryItem[] => {
  const updatedAt = new Date().toISOString();
  return [
    ...variants.map((v) => ({
      id: v.id,
      refId: v.id,
      name: v.name,
      category: 'base' as const,
      stock: v.stock ?? 0,
      unit: 'kaleng',
      minThreshold: v.lowStockThreshold ?? 12,
      updatedAt,
    })),
    ...TOPPING_OPTIONS.map((t) => ({
      id: t.id,
      refId: t.id,
      name: t.label,
      category: 'topping' as const,
      stock: 30,
      unit: 'porsi',
      minThreshold: 5,
      updatedAt,
    })),
  ];
};

export const loadInventory = () => readStorage<InventoryItem[]>('inventory', seed());

const usage = (items: CartItem[]) => {
  const need = new Map<string, number>();
  for (const i of items) {
    for (const id of [i.variantId, ...i.customization.toppings]) {
      need.set(id, (need.get(id) ?? 0) + i.qty);
    }
  }
  return need;
};

export const shortage = (items: CartItem[]) => {
  const need = usage(items);
  return loadInventory().find((s) => (need.get(s.id) ?? 0) > s.stock);
};

/** sign -1 = terjual, +1 = dikembalikan */
export const moveStock = (items: CartItem[], sign: 1 | -1) => {
  const need = usage(items);
  writeStorage(
    'inventory',
    loadInventory().map((s) => ({
      ...s,
      stock: Math.max(0, s.stock + sign * (need.get(s.id) ?? 0)),
      updatedAt: new Date().toISOString(),
    })),
  );
};

/** Tambah atau kurangi stok manual (delta negatif dipakai untuk Undo restock). */
export const restock = (id: string, delta = 12) =>
  writeStorage(
    'inventory',
    loadInventory().map((s) =>
      s.id === id
        ? { ...s, stock: Math.max(0, s.stock + delta), updatedAt: new Date().toISOString() }
        : s,
    ),
  );

export const stockOf = (id: VariantId) =>
  loadInventory().find((s) => s.id === id)?.stock ?? getVariantById(id)?.stock ?? 0;

export const loadCustomer = () => readStorage<Customer | null>('customer', null);

export const saveCustomer = (
  name: string,
  phone: string,
  email: string,
  street: string,
  city: string,
  postalCode: string,
) => {
  const old = loadCustomer();
  return writeStorage<Customer>('customer', {
    id: old?.id ?? generateId('CUST'),
    name,
    phone,
    email,
    address: { street, city, postalCode },
    loyalty: loadLoyalty(),
    createdAt: old?.createdAt ?? new Date().toISOString(),
  });
};

export const syncWishlist = (ids: string[]) => {
  const old = readStorage<WishlistItem[]>('wishlist', []);
  writeStorage(
    'wishlist',
    ids.map(
      (id) =>
        old.find((w) => w.variantId === id) ?? {
          variantId: id as VariantId,
          addedAt: new Date().toISOString(),
        },
    ),
  );
};

export const removeWishlist = (variantId: VariantId) => {
  const next = loadWishlist().filter((w) => w.variantId !== variantId);
  writeStorage('wishlist', next);
  return next;
};

export const loadWishlist = () => readStorage<WishlistItem[]>('wishlist', []);
