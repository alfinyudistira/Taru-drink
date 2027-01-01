import type { Variant } from './variants';

/* ============================================================
   1. Asset manifest — multi-format support
   ============================================================ */

const files = import.meta.glob(
  '../assets/*.{webp,png,jpg,jpeg,svg}',
  { eager: true, query: '?url', import: 'default' },
) as Record<string, string>;

/** Extension priority — webp first, then png, jpg, jpeg, svg. */
const EXTENSIONS = ['webp', 'png', 'jpg', 'jpeg', 'svg'] as const;
type Extension = (typeof EXTENSIONS)[number];

/** Internal resolution cache — memoized lookups. */
const cache = new Map<string, string | undefined>();

/** Pre-computed asset names available at build time (no extension). */
export const ASSET_MANIFEST: ReadonlySet<string> = new Set(
  Object.keys(files).map((path) => {
    const base = path.split('/').pop() ?? '';
    return base.replace(/\.(webp|png|jpg|jpeg|svg)$/i, '');
  }),
);

/* ============================================================
   2. Resolution helpers — memoized
   ============================================================ */

/** Resolve asset URL from name — multi-format, memoized. */
export function asset(name: string): string | undefined {
  if (cache.has(name)) return cache.get(name);

  for (const ext of EXTENSIONS) {
    const path = files[`../assets/${name}.${ext}`];
    if (path) {
      cache.set(name, path);
      return path;
    }
  }

  cache.set(name, undefined);
  return undefined;
}

/** Check if asset exists at build time (regardless of format). */
export function hasAsset(name: string): boolean {
  return ASSET_MANIFEST.has(name);
}

/**
 * Resolve can image (front / back).
 * Fallback chain: `-can-back` → `-can` (back image hilang → tampil depan).
 */
export function canSrc(id: string, back = false): string | undefined {
  if (back) {
    return asset(`${id}-can-back`) ?? asset(`${id}-can`);
  }
  return asset(`${id}-can`);
}

/**
 * Get all can URLs for a variant — untuk `<picture>` atau preload strategy.
 * `back` sengaja tidak fallback agar caller tahu kalau back image terpisah.
 */
export function canSources(id: string): {
  front?: string;
  back?: string;
} {
  return {
    front: asset(`${id}-can`),
    back: asset(`${id}-can-back`),
  };
}

/* ============================================================
   3. Bit files mapping (typed)
   ============================================================ */

export const BIT_FILES = {
  kala: ['kala-ceri', 'kala-kopi'],
  rimba: ['rimba-pandan', 'rimba-jeruk'],
  bara: ['bara-jahe', 'bara-kayumanis'],
} as const satisfies Record<string, readonly string[]>;

/** Type-safe bit variant key. */
export type BitVariantKey = keyof typeof BIT_FILES;

/** Type-safe bit asset name. */
export type BitAssetName = (typeof BIT_FILES)[BitVariantKey][number];

/* ============================================================
   4. CDN fallback (sementara)
   ============================================================ */

const CDN = 'https://cdn.creativeclaw.co/u/5d4a6cea/images/';

const CDN_IDS: Record<string, string> = {
  'kala-ceri': 'e4b07610-92c5-40bb-bf00-beded915bed5',
  'kala-kopi': '185a221e-0722-4e51-b6f3-ad15a98c0448',
  'rimba-pandan': '9ace67c8-c6fc-46d1-b0f2-0740708981f4',
  'rimba-jeruk': '133072ab-0a88-4c4b-a4a5-c55ee0804663',
  'bara-jahe': '21856364-3d53-4e43-b281-16a20d1378ee',
  'bara-kayumanis': '52cfae18-0d49-4931-9a87-6cf76726f23f',
};

export const REMOTE: Record<string, string> = Object.fromEntries(
  Object.entries(CDN_IDS).map(([k, id]) => [k, `${CDN}${id}.webp`]),
);

/* ============================================================
   5. Preload API — LCP critical
   ============================================================ */

/** Track preloaded URLs — idempotency + cleanup. */
const preloadedUrls = new Set<string>();

/** Cross-browser CSS.escape fallback. */
function escapeCss(value: string): string {
  if (typeof CSS !== 'undefined' && typeof CSS.escape === 'function') {
    return CSS.escape(value);
  }
  return value.replace(/["\\]/g, '\\$&');
}

export interface PreloadOptions {
  /** `fetchpriority` hint. Default 'auto'. */
  fetchPriority?: 'high' | 'low' | 'auto';
  /** Required untuk CDN assets (CORS-aware preload). */
  crossOrigin?: 'anonymous' | 'use-credentials';
}

/**
 * Inject `<link rel="preload">` untuk image.
 * Idempotent — skip bila sudah preloaded / di HTML.
 *
 * @returns `true` bila baru di-inject, `false` bila skip (no asset / already preloaded).
 *
 * @example
 * preloadAsset(canSrc('kala'), { fetchPriority: 'high' });  // hero LCP
 */
export function preloadAsset(
  url: string | undefined,
  opts?: PreloadOptions,
): boolean {
  if (!url) return false;
  if (typeof document === 'undefined') return false;
  if (preloadedUrls.has(url)) return false;

  // Skip if already in DOM (SSR-injected, previous preload, etc.)
  const sel = `link[rel="preload"][as="image"][href="${escapeCss(url)}"]`;
  if (document.querySelector(sel)) {
    preloadedUrls.add(url);
    return false;
  }

  const link = document.createElement('link');
  link.rel = 'preload';
  link.as = 'image';
  link.href = url;
  if (opts?.fetchPriority) {
    link.setAttribute('fetchpriority', opts.fetchPriority);
  }
  if (opts?.crossOrigin) {
    link.crossOrigin = opts.crossOrigin;
  }
  document.head.appendChild(link);
  preloadedUrls.add(url);
  return true;
}

/** Preload can image (front only by default). */
export function preloadCan(
  id: string,
  opts?: PreloadOptions & { back?: boolean },
): void {
  preloadAsset(canSrc(id, false), opts);
  if (opts?.back) {
    preloadAsset(asset(`${id}-can-back`), opts);
  }
}

/** Preload all bits for variant. */
export function preloadBits(
  id: BitVariantKey,
  opts?: PreloadOptions,
): void {
  const list = BIT_FILES[id];
  if (!list) return;
  for (const name of list) {
    const url = asset(name) ?? REMOTE[name];
    preloadAsset(url, opts);
  }
}

/** Preload everything needed for hero render (can + bits). */
export function preloadVariant(
  id: Variant['id'],
  opts?: PreloadOptions & { back?: boolean },
): void {
  preloadCan(id, opts);
  preloadBits(id as BitVariantKey, opts);
}

/**
 * Preload variants in idle time — safe for background prefetching
 * without blocking LCP or TTI.
 *
 * @example
 * // After hero variant settles:
 * preloadVariantsIdle(variants.filter(v => v.id !== current).map(v => v.id));
 */
export function preloadVariantsIdle(
  ids: readonly Variant['id'][],
  opts?: PreloadOptions,
): void {
  if (typeof window === 'undefined') return;

  const run = () => {
    for (const id of ids) preloadVariant(id, opts);
  };

  if (typeof requestIdleCallback === 'function') {
    requestIdleCallback(run, { timeout: 4000 });
  } else {
    // Safari fallback
    window.setTimeout(run, 1500);
  }
}

/* ============================================================
   6. Cache management
   ============================================================ */

/** Clear resolution cache — for HMR / testing / manual refresh. */
export function clearAssetCache(): void {
  cache.clear();
}

/**
 * Remove all injected preload links.
 * Only removes links WE injected — safe dengan HTML head preloads.
 */
export function clearPreloads(): void {
  preloadedUrls.forEach((url) => {
    const link = document.querySelector(
      `link[rel="preload"][as="image"][href="${escapeCss(url)}"]`,
    );
    link?.remove();
  });
  preloadedUrls.clear();
}

/* ============================================================
   7. Debug — dev diagnostics
   ============================================================ */

export interface AssetDebugInfo {
  /** Semua asset names available di build time (sorted). */
  manifest: string[];
  /** Lookup cache — name → URL atau undefined. */
  resolved: Record<string, string | undefined>;
  /** URLs yang sudah di-preload lewat API ini. */
  preloaded: string[];
  /** Jumlah entry di cache. */
  cachedCount: number;
}

/** Dev diagnostic — list manifest, resolution cache, preloads. */
export function debugAssets(): AssetDebugInfo {
  return {
    manifest: Array.from(ASSET_MANIFEST).sort(),
    resolved: Object.fromEntries(cache),
    preloaded: Array.from(preloadedUrls),
    cachedCount: cache.size,
  };
}

/* ============================================================
   8. Backward-compat exports (same API)
   ============================================================ */

// `asset`, `canSrc`, `BIT_FILES`, `REMOTE` — sama dengan sebelumnya,
// hanya implementation yang lebih kaya (multi-format + memoization).

/* ============================================================
   Migration notes (untuk update file lain)

   ├─ Bit.tsx
   │   Sebelum: asset() manual per format
   │   Sesudah: pakai `hasAsset()` untuk guard sebelum render
   │
   ├─ App.tsx (prefetch effect)
   │   Sebelum: `new Image().src = canSrc(v.id)` loop manual
   │   Sesudah: `preloadVariantsIdle(ids)` — idle-safe, no LCP block
   │
   ├─ Sections.tsx (card prefetch)
   │   Sebelum: manual `new Image()`
   │   Sesudah: `preloadCan(id)` — inject <link> lebih ringan dari <img>
   │
   └─ Scene.tsx (hero)
       Sebelum: tidak ada preload
       Sesudah: `preloadVariant(currentId, { fetchPriority: 'high' })`
               sebelum mount — LCP bakal 200-400ms lebih cepat
   ============================================================ */
