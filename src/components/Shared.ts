import type { Dispatch, SetStateAction } from 'react';
import { PRICE, formatIDR } from '../data/variants';

export interface Shared {
  box: string[];
  setBox: Dispatch<SetStateAction<string[]>>;
  addId: (id: string) => void;
  fav: string[];
  setFav: Dispatch<SetStateAction<string[]>>;
  select: (i: number) => void;
  current: number;
  setToast: (t: string) => void;
}

/**
 * Format Rupiah — satu sumber untuk seluruh app.
 * Catatan: `Intl.NumberFormat('id-ID')` menghasilkan spasi non-breaking,
 * contoh: `rp(28000)` → `"Rp 28.000"`.
 */
export const rp = formatIDR;

/** Jumlah kaleng per bundle kotak */
export const BUNDLE_SIZE = 3;

export interface PriceBreakdown {
  qty: number;
  bundles: number;
  singles: number;
  subtotal: number; // harga sebelum bundling (qty × PRICE.can)
  total: number;
  savings: number;
}

/**
 * Breakdown harga lengkap — sumber tunggal untuk total & ringkasan checkout.
 * - 1 kaleng  → Rp 28.000
 * - 3 kaleng  → Rp 79.000 (hemat Rp 5.000)
 * - 4 kaleng  → Rp 107.000 (1 bundle + 1 kaleng)
 * - 0 / negatif / NaN / Infinity → 0
 */
export const priceBreakdown = (n: number): PriceBreakdown => {
  const qty = Math.max(0, Math.floor(Number.isFinite(n) ? n : 0));
  const bundles = Math.floor(qty / BUNDLE_SIZE);
  const singles = qty % BUNDLE_SIZE;
  const subtotal = qty * PRICE.can;
  const final = bundles * PRICE.box + singles * PRICE.can;

  return {
    qty,
    bundles,
    singles,
    subtotal,
    total: final,
    savings: Math.max(0, subtotal - final),
  };
};

/** Hitung total harga dengan bundling otomatis per 3 kaleng. */
export const total = (n: number): number => priceBreakdown(n).total;
