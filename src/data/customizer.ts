import { PRICE } from './variants';
import type {
  DrinkCustomization,
  DrinkSize,
  IceLevel,
  IceOption,
  SizeOption,
  SugarLevel,
  SugarOption,
  ToppingId,
  ToppingOption,
  VariantId,
} from '../types/domain';

/* ============================================================
   OPTIONS
   ============================================================ */

export const SIZE_OPTIONS: readonly SizeOption[] = [
  { id: '250ml', label: '250 ml', priceDelta: -4000, description: 'Porsi ringkas' },
  {
    id: '330ml',
    label: '330 ml',
    priceDelta: 0,
    description: 'Ukuran standar kaleng',
    defaultSelected: true,
  },
  {
    id: '500ml',
    label: '500 ml',
    priceDelta: 10000,
    description: 'Porsi besar, lebih puas',
  },
];

export const SUGAR_OPTIONS: readonly SugarOption[] = [
  { id: 0, label: '0%', priceDelta: 0, description: 'Tanpa tambahan manis' },
  { id: 25, label: '25%', priceDelta: 0, description: 'Tipis' },
  { id: 50, label: '50%', priceDelta: 0, description: 'Seimbang', defaultSelected: true },
  { id: 75, label: '75%', priceDelta: 0, description: 'Cukup manis' },
  { id: 100, label: '100%', priceDelta: 0, description: 'Manis penuh' },
];

export const ICE_OPTIONS: readonly IceOption[] = [
  { id: 'none', label: 'Tanpa es', priceDelta: 0 },
  { id: 'less', label: 'Sedikit es', priceDelta: 0 },
  { id: 'normal', label: 'Normal', priceDelta: 0, defaultSelected: true },
  { id: 'extra', label: 'Ekstra dingin', priceDelta: 0 },
];

export const TOPPING_OPTIONS: readonly ToppingOption[] = [
  {
    id: 'jelly-pandan',
    label: 'Jelly pandan',
    priceDelta: 5000,
    description: 'Kenyal, wangi pandan segar',
  },
  {
    id: 'boba-aren',
    label: 'Boba gula aren',
    priceDelta: 6000,
    description: 'Lembut dengan karamel aren',
  },
  {
    id: 'orange-peel',
    label: 'Kulit jeruk kering',
    priceDelta: 4000,
    description: 'Aroma sitrus pahit-segar',
  },
  {
    id: 'ginger-crystallized',
    label: 'Kristal jahe',
    priceDelta: 5000,
    description: 'Hangat & renyah',
  },
  {
    id: 'espresso-foam',
    label: 'Busa espresso',
    priceDelta: 7000,
    description: 'Crema dingin yang lembut',
  },
];

export const MAX_TOPPINGS = 3;
export const MAX_NOTE_LENGTH = 200;

/* ============================================================
   MAPS
   ============================================================ */

const SIZE_MAP = new Map<DrinkSize, SizeOption>(SIZE_OPTIONS.map((o) => [o.id, o]));
const SUGAR_MAP = new Map<SugarLevel, SugarOption>(SUGAR_OPTIONS.map((o) => [o.id, o]));
const ICE_MAP = new Map<IceLevel, IceOption>(ICE_OPTIONS.map((o) => [o.id, o]));
const TOPPING_MAP = new Map<ToppingId, ToppingOption>(TOPPING_OPTIONS.map((o) => [o.id, o]));

const ALL_TOPPING_IDS = new Set<ToppingId>(TOPPING_OPTIONS.map((o) => o.id));

/* ============================================================
   DEFAULT — derived dari options (bukan hardcoded)
   ============================================================ */

function pickDefault<T extends string | number>(
  options: readonly { id: T; defaultSelected?: boolean }[],
  fallback: T,
): T {
  return options.find((o) => o.defaultSelected)?.id ?? fallback;
}

export const DEFAULT_CUSTOMIZATION: DrinkCustomization = {
  size: pickDefault(SIZE_OPTIONS, '330ml'),
  sugar: pickDefault(SUGAR_OPTIONS, 50),
  ice: pickDefault(ICE_OPTIONS, 'normal'),
  toppings: [],
  note: '',
};

/* ============================================================
   VALIDATION & NORMALIZATION
   ============================================================ */

/** Cek apakah ID topping valid (ada di daftar resmi). */
export function isValidTopping(id: unknown): id is ToppingId {
  return typeof id === 'string' && ALL_TOPPING_IDS.has(id as ToppingId);
}

/**
 * Dedup + filter + limit toppings.
 * - Buang ID invalid (dari storage corrupt)
 * - Dedup (fix bug charge dobel)
 * - Limit ke MAX_TOPPINGS
 */
export function normalizeToppings(raw: unknown): ToppingId[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<ToppingId>();
  const out: ToppingId[] = [];
  for (const item of raw) {
    if (!isValidTopping(item)) continue;
    if (seen.has(item)) continue;
    if (out.length >= MAX_TOPPINGS) break;
    seen.add(item);
    out.push(item);
  }
  return out;
}

/**
 * Sanitize customization dari sumber tidak terpercaya
 * (localStorage, URL params, form user).
 * Field invalid → fallback ke default.
 */
export function normalizeCustomization(raw: unknown): DrinkCustomization {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_CUSTOMIZATION };
  const r = raw as Partial<Record<keyof DrinkCustomization, unknown>>;

  const size =
    typeof r.size === 'string' && SIZE_MAP.has(r.size as DrinkSize)
      ? (r.size as DrinkSize)
      : DEFAULT_CUSTOMIZATION.size;

  const sugar =
    typeof r.sugar === 'number' && SUGAR_MAP.has(r.sugar as SugarLevel)
      ? (r.sugar as SugarLevel)
      : DEFAULT_CUSTOMIZATION.sugar;

  const ice =
    typeof r.ice === 'string' && ICE_MAP.has(r.ice as IceLevel)
      ? (r.ice as IceLevel)
      : DEFAULT_CUSTOMIZATION.ice;

  const toppings = normalizeToppings(r.toppings);

  const rawNote = typeof r.note === 'string' ? r.note : '';
  const note = rawNote.slice(0, MAX_NOTE_LENGTH).trim();

  return { size, sugar, ice, toppings, note };
}

/* ============================================================
   PRICING
   ============================================================ */

/**
 * Hitung harga satuan setelah opsi ukuran & topping diterapkan.
 *
 * - Duplicate toppings di-dedup (fix bug charge dobel)
 * - Invalid size/topping ID → diabaikan (fallback 0)
 * - Cap di MAX_TOPPINGS
 */
export function calcCustomUnitPrice(
  customization: DrinkCustomization,
  basePrice: number = PRICE.can,
): number {
  const safe = normalizeCustomization(customization);

  const sizeDelta = SIZE_MAP.get(safe.size)?.priceDelta ?? 0;
  const toppingsDelta = safe.toppings.reduce(
    (sum, id) => sum + (TOPPING_MAP.get(id)?.priceDelta ?? 0),
    0,
  );

  return Math.max(0, basePrice + sizeDelta + toppingsDelta);
}

/* ============================================================
   CART KEY
   ============================================================ */

export interface CartKeyOptions {
  /**
   * Sertakan note di key?
   * - `false` (default): note TIDAK memecah grouping → KALA tanpa note
   *   dan KALA dengan note "kurang es" dianggap sama, merge qty.
   *   Note item yang tersimpan = note dari item pertama / atau override.
   * - `true`: setiap note berbeda → entry terpisah (untuk flow di mana
   *   user memang mau custom note per kaleng).
   */
  includeNote?: boolean;
}

/**
 * Kunci stabil untuk menggabungkan item keranjang dengan racikan yang identik.
 *
 * @example
 *   buildCartKey('kala', custom)                 // note tidak memecah
 *   buildCartKey('kala', custom, { includeNote: true })  // note memecah
 */
export function buildCartKey(
  variantId: VariantId,
  c: DrinkCustomization,
  opts?: CartKeyOptions,
): string {
  const safe = normalizeCustomization(c);
  const sortedToppings = [...safe.toppings].sort().join(',');

  const base = `${variantId}::${safe.size}|s${safe.sugar}|i${safe.ice}|t${sortedToppings}`;

  if (opts?.includeNote && safe.note) {
    return `${base}|n${safe.note.toLowerCase()}`;
  }

  return base;
}

/* ============================================================
   SUMMARY / DISPLAY
   ============================================================ */

/** Ringkasan singkat satu baris untuk ditampilkan di keranjang / riwayat order. */
export function formatCustomizationSummary(c: DrinkCustomization): string {
  const safe = normalizeCustomization(c);
  const sizeLabel = SIZE_MAP.get(safe.size)?.label ?? safe.size;
  const sugarLabel = SUGAR_MAP.get(safe.sugar)?.label ?? `${safe.sugar}%`;
  const iceLabel = ICE_MAP.get(safe.ice)?.label ?? safe.ice;

  const toppingLabels = safe.toppings
    .map((id) => TOPPING_MAP.get(id)?.label)
    .filter((label): label is string => Boolean(label));

  const parts = [sizeLabel, `Gula ${sugarLabel}`, iceLabel];

  if (toppingLabels.length > 0) {
    parts.push(`+ ${toppingLabels.join(', ')}`);
  }

  if (safe.note) {
    parts.push(`📝 ${safe.note}`);
  }

  return parts.join(' · ');
}

/* ============================================================
   HELPERS — UI
   ============================================================ */

/** Berapa topping lagi yang bisa ditambahkan (untuk disable di UI). */
export function remainingToppingSlots(c: DrinkCustomization): number {
  const safe = normalizeCustomization(c);
  return Math.max(0, MAX_TOPPINGS - safe.toppings.length);
}

/** Cek apakah sudah penuh topping. */
export function isToppingFull(c: DrinkCustomization): boolean {
  return remainingToppingSlots(c) === 0;
}

/** Cek apakah topping tertentu sudah dipilih. */
export function hasTopping(c: DrinkCustomization, id: ToppingId): boolean {
  return c.toppings.includes(id);
}

/** Total jumlah topping terpilih. */
export function toppingCount(c: DrinkCustomization): number {
  return normalizeToppings(c.toppings).length;
}
